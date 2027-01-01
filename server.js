'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const dgram = require('node:dgram');
const { WebSocketServer, WebSocket } = require('ws');
const QRCode = require('qrcode');
const { QuizGame } = require('./src/game');
const { QuestionGenerator } = require('./src/generator');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const HOST_FILE = path.join(PUBLIC_DIR, 'host.html');
const PLAY_FILE = path.join(PUBLIC_DIR, 'play.html');
const HISTORY_FILE = path.join(__dirname, 'data', 'history.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

const VIRTUAL_INTERFACE = /(virtualbox|vbox|vmware|vmnet|hyper-v|vethernet|wsl|docker|loopback|tailscale|zerotier|wireguard|openvpn|tap-|tun\d|wintun|utun|bluetooth|npcap|hamachi|radmin|sangfor|easyconnect)/i;

function getDefaultRouteAddress() {
  return new Promise((resolve) => {
    let socket;
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket?.close();
      } catch {
        /* ignore */
      }
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), 400);
    try {
      socket = dgram.createSocket('udp4');
      socket.on('error', () => finish(null));
      socket.connect(80, '8.8.8.8', () => {
        try {
          const address = socket.address();
          finish(address?.address && address.address !== '0.0.0.0' ? address.address : null);
        } catch {
          finish(null);
        }
      });
    } catch {
      finish(null);
    }
  });
}

function getLanUrls(port, preferredIp = null) {
  const urls = [];
  for (const [name, addresses] of Object.entries(os.networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.family !== 'IPv4' || address.internal) continue;
      if (address.address.startsWith('169.254.')) continue;
      if (address.address.startsWith('0.')) continue;
      urls.push({
        address: address.address,
        name,
        virtual: VIRTUAL_INTERFACE.test(name || ''),
        url: `http://${address.address}:${port}`,
      });
    }
  }
  const physical = urls.filter((entry) => !entry.virtual);
  const candidates = physical.length ? physical : urls;
  const score = (entry) => {
    const ip = entry.address;
    return ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3;
  };
  return candidates.sort((a, b) => {
    if (preferredIp) {
      if (a.address === preferredIp && b.address !== preferredIp) return -1;
      if (b.address === preferredIp && a.address !== preferredIp) return 1;
    }
    return score(a) - score(b);
  });
}

async function buildJoinInfo(port, previous = null) {
  const preferredIp = await getDefaultRouteAddress();
  const lan = getLanUrls(port, preferredIp);
  const primaryUrl = lan[0]?.url ?? `http://localhost:${port}`;
  const playUrl = `${primaryUrl}/play`;
  let qr = previous && previous.playUrl === playUrl ? previous.qr : '';
  if (!qr) {
    try {
      qr = await QRCode.toDataURL(playUrl, {
        width: 380,
        margin: 1,
        color: { dark: '#0b1026', light: '#ffffff' },
      });
    } catch (error) {
      console.warn('QR code generation failed:', error.message);
    }
  }
  return { playUrl, primaryUrl, urls: lan.map((entry) => entry.url), qr };
}

function joinInfoKey(info) {
  return JSON.stringify([info.primaryUrl, info.urls]);
}

function sendFile(res, filePath) {
  fs.readFile(filePath, (error, content) => {
    if (error) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const type = MIME_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    res.end(content);
  });
}

async function main() {
  let joinInfo = await buildJoinInfo(PORT);
  let joinInfoKeyValue = joinInfoKey(joinInfo);
  let joinRefresh = null;
  const generator = new QuestionGenerator({ historyFile: HISTORY_FILE });
  const game = new QuizGame({ generateQuestions: (count) => generator.generate(count) });
  const hostClients = new Set();
  const playerSockets = new Map();
  let questionTimer = null;

  async function refreshJoinInfo({ notify = true } = {}) {
    if (joinRefresh) return joinRefresh;
    joinRefresh = (async () => {
      try {
        const next = await buildJoinInfo(PORT, joinInfo);
        const nextKey = joinInfoKey(next);
        const changed = nextKey !== joinInfoKeyValue;
        joinInfo = next;
        joinInfoKeyValue = nextKey;
        if (changed && notify && game.phase === 'lobby') broadcast();
      } catch (error) {
        console.warn('Network address refresh failed:', error.message);
      }
      return joinInfo;
    })();
    try {
      return await joinRefresh;
    } finally {
      joinRefresh = null;
    }
  }

  function clearQuestionTimer() {
    if (questionTimer) {
      clearTimeout(questionTimer);
      questionTimer = null;
    }
  }

  function scheduleQuestionEnd(delayMs) {
    clearQuestionTimer();
    questionTimer = setTimeout(() => {
      questionTimer = null;
      if (game.finishQuestion()) broadcast();
    }, Math.max(0, delayMs));
  }

  function broadcast() {
    const hostState = game.hostState();
    if (hostState.phase === 'lobby') hostState.join = joinInfo;
    for (const ws of hostClients) sendJson(ws, { type: 'state', state: hostState });

    for (const [playerId, ws] of playerSockets) {
      const state = game.playerState(playerId);
      if (state) sendJson(ws, { type: 'state', state });
    }
  }

  const server = http.createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad request');
      return;
    }

    if (pathname === '/' || pathname === '/host') {
      sendFile(res, HOST_FILE);
      return;
    }
    if (pathname === '/play') {
      sendFile(res, PLAY_FILE);
      return;
    }

    const safePath = path.normalize(path.join(PUBLIC_DIR, pathname));
    if (!safePath.startsWith(PUBLIC_DIR + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }
    if (fs.existsSync(safePath) && fs.statSync(safePath).isFile()) {
      sendFile(res, safePath);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });

  const hostWss = new WebSocketServer({ noServer: true });
  hostWss.on('connection', (ws) => {
    hostClients.add(ws);
    ws.on('error', () => {});
    const initialState = game.hostState();
    if (initialState.phase === 'lobby') initialState.join = joinInfo;
    sendJson(ws, { type: 'state', state: initialState });
    refreshJoinInfo();

    ws.on('message', (raw) => {
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!message || typeof message.type !== 'string') return;
      const fail = (text) => sendJson(ws, { type: 'error', message: text });

      if (message.type === 'start') {
        const result = game.startGame({
          count: Number(message.count) || 0,
          seconds: Number(message.seconds),
        });
        if (!result.ok) {
          fail(result.error);
          return;
        }
        broadcast();
        scheduleQuestionEnd(game.remainingMs());
      } else if (message.type === 'reveal') {
        clearQuestionTimer();
        if (game.finishQuestion()) broadcast();
      } else if (message.type === 'next') {
        const result = game.next();
        if (!result.ok) {
          fail(result.error);
          return;
        }
        broadcast();
        if (result.phase === 'question') scheduleQuestionEnd(game.remainingMs());
      } else if (message.type === 'reset') {
        clearQuestionTimer();
        game.reset();
        broadcast();
        refreshJoinInfo();
      } else if (message.type === 'refresh-join') {
        refreshJoinInfo().then(() => {
          const fresh = game.hostState();
          if (fresh.phase === 'lobby') fresh.join = joinInfo;
          sendJson(ws, { type: 'state', state: fresh });
        });
      }
    });

    ws.on('close', () => {
      hostClients.delete(ws);
    });
  });

  const playWss = new WebSocketServer({ noServer: true });
  playWss.on('connection', (ws) => {
    let boundPlayerId = null;
    ws.on('error', () => {});
    sendJson(ws, {
      type: 'hello',
      canJoin: game.phase === 'lobby',
      phase: game.phase,
    });

    ws.on('message', (raw) => {
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (!message || typeof message.type !== 'string') return;

      if (message.type === 'join') {
        const result = game.addPlayer({ playerId: message.playerId, name: message.name });
        if (!result.ok) {
          sendJson(ws, { type: 'error', message: result.error });
          return;
        }
        if (
          boundPlayerId &&
          boundPlayerId !== result.playerId &&
          playerSockets.get(boundPlayerId) === ws
        ) {
          playerSockets.delete(boundPlayerId);
          game.setConnected(boundPlayerId, false);
        }
        const previous = playerSockets.get(result.playerId);
        if (previous && previous !== ws) previous.close();
        boundPlayerId = result.playerId;
        playerSockets.set(result.playerId, ws);
        sendJson(ws, {
          type: 'joined',
          playerId: result.playerId,
          name: result.player.name,
        });
        broadcast();
      } else if (message.type === 'answer') {
        if (!boundPlayerId) return;
        const result = game.submitAnswer(boundPlayerId, message.optionIndex);
        if (!result.ok) {
          sendJson(ws, { type: 'error', message: result.error });
          return;
        }
        broadcast();
        if (game.phase === 'question' && game.allConnectedAnswered()) {
          scheduleQuestionEnd(600);
        }
      }
    });

    ws.on('close', () => {
      if (boundPlayerId && playerSockets.get(boundPlayerId) === ws) {
        playerSockets.delete(boundPlayerId);
        game.setConnected(boundPlayerId, false);
        broadcast();
        if (game.phase === 'question' && game.allConnectedAnswered()) {
          scheduleQuestionEnd(600);
        }
      }
    });
  });

  server.on('upgrade', (req, socket, head) => {
    let pathname;
    try {
      pathname = new URL(req.url, 'http://localhost').pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (pathname === '/ws/host') {
      hostWss.handleUpgrade(req, socket, head, (ws) => hostWss.emit('connection', ws, req));
    } else if (pathname === '/ws/play') {
      playWss.handleUpgrade(req, socket, head, (ws) => playWss.emit('connection', ws, req));
    } else {
      socket.destroy();
    }
  });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use. Set PORT to another value.`);
    } else {
      console.error(error);
    }
    process.exit(1);
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log('QuizGame is ready!');
    console.log(`Host screen (PC/TV): http://localhost:${PORT}`);
    if (joinInfo.urls.length) {
      for (const url of joinInfo.urls) console.log(`Players: ${url}/play`);
    } else {
      console.log('No LAN address found: players may not be able to connect. Check your Wi-Fi.');
    }
    console.log('Phones must be on the same Wi-Fi network as this PC.');
    console.log('Network changes are detected automatically; the host QR/URLs update on their own.');

    const joinWatchTimer = setInterval(() => {
      refreshJoinInfo();
    }, 2500);
    joinWatchTimer.unref?.();
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
