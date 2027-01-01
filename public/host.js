(() => {
  'use strict';

  const SHAPES = ['▲', '◆', '●', '■'];
  const AVATAR_PALETTES = [
    { shirt: '#ef4444', skin: '#f7c9a3', hair: '#3b2416' },
    { shirt: '#3b82f6', skin: '#e8b184', hair: '#111827' },
    { shirt: '#22c55e', skin: '#f2c29b', hair: '#6b3f1d' },
    { shirt: '#f59e0b', skin: '#c98a5e', hair: '#1f2937' },
    { shirt: '#a855f7', skin: '#f7d0b2', hair: '#b45309' },
    { shirt: '#ec4899', skin: '#8d5524', hair: '#111827' },
    { shirt: '#06b6d4', skin: '#f0b98d', hair: '#78350f' },
    { shirt: '#f97316', skin: '#ffd7b5', hair: '#d97706' },
    { shirt: '#84cc16', skin: '#b97850', hair: '#1c1917' },
    { shirt: '#14b8a6', skin: '#f4c7a1', hair: '#3f2a1d' },
    { shirt: '#eab308', skin: '#6f4428', hair: '#0f172a' },
    { shirt: '#6366f1', skin: '#f9d1b3', hair: '#9a3412' },
  ];
  const app = document.getElementById('app');
  const conn = document.getElementById('conn');
  let ws = null;
  let state = null;
  let offset = 0;
  let settings = { count: '20', seconds: '20' };
  let lastPhase = null;
  let toastTimer = null;
  const avatarStyles = new Map();
  let nextAvatarStyle = 0;
  let currentQuestionKey = null;
  let celebratedAnswers = new Set();
  let jumpingPlayers = new Set();

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[char]));
  }

  function fmt(number) {
    return Number(number ?? 0).toLocaleString('it-IT');
  }

  function shape(index) {
    return SHAPES[index] ?? '●';
  }

  function avatarPaletteFor(player) {
    const key = player.id ?? player.name;
    let palette = avatarStyles.get(key);
    if (!palette) {
      palette = AVATAR_PALETTES[nextAvatarStyle % AVATAR_PALETTES.length];
      nextAvatarStyle += 1;
      avatarStyles.set(key, palette);
    }
    return palette;
  }

  function runnerFigure(player) {
    const { shirt, skin, hair } = avatarPaletteFor(player);
    return `
      <svg class="runner-svg" viewBox="0 0 80 100" aria-hidden="true">
        <ellipse cx="34" cy="90" rx="7" ry="4" fill="#111827"/>
        <ellipse cx="46" cy="90" rx="7" ry="4" fill="#111827"/>
        <rect x="30" y="64" width="8" height="24" rx="4" fill="#1e293b"/>
        <rect x="42" y="64" width="8" height="24" rx="4" fill="#1e293b"/>
        <path d="M26 45 Q18 55 15 68" fill="none" stroke="${skin}" stroke-width="8" stroke-linecap="round"/>
        <path d="M54 45 Q62 55 65 68" fill="none" stroke="${skin}" stroke-width="8" stroke-linecap="round"/>
        <path d="M23 43 Q40 36 57 43 L60 70 Q40 78 20 70 Z" fill="${shirt}"/>
        <path d="M33 41 Q40 47 47 41" fill="none" stroke="rgba(0,0,0,0.16)" stroke-width="3" stroke-linecap="round"/>
        <circle cx="25.5" cy="29" r="3.5" fill="${skin}"/>
        <circle cx="54.5" cy="29" r="3.5" fill="${skin}"/>
        <circle cx="40" cy="28" r="15" fill="${skin}"/>
        <path d="M25 27 Q25 11 40 11 Q55 11 55 27 Q50 19 41 19 Q32 19 25 27 Z" fill="${hair}"/>
        <ellipse cx="34.5" cy="29.5" rx="2.6" ry="3" fill="#fff"/>
        <ellipse cx="45.5" cy="29.5" rx="2.6" ry="3" fill="#fff"/>
        <circle cx="35" cy="29.8" r="1.35" fill="#1f2937"/>
        <circle cx="45" cy="29.8" r="1.35" fill="#1f2937"/>
        <path d="M35 35.5 Q40 39.5 45 35.5" fill="none" stroke="#7c2d12" stroke-width="2" stroke-linecap="round"/>
      </svg>`;
  }

  function renderArena(players) {
    return `
      <section class="arena card" aria-label="Giocatori in campo">
        <div class="arena-track">
          ${players
            .map(
              (player) => `
                <div class="runner-slot ${player.connected ? '' : 'offline'} ${player.hasAnswered ? 'answered' : ''} ${jumpingPlayers.has(player.id) ? 'jump' : ''}">
                  <div class="runner-stage">
                    <span class="runner-shadow"></span>
                    ${runnerFigure(player)}
                    <span class="runner-check">✓</span>
                  </div>
                  <span class="runner-name">${escapeHtml(player.name)}</span>
                </div>`,
            )
            .join('')}
        </div>
      </section>`;
  }

  function send(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}/ws/host`);
    ws.onopen = () => conn.classList.add('hidden');
    ws.onmessage = (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.type === 'state') {
        const nextState = message.state;
        const questionKey =
          nextState.phase === 'question'
            ? `${nextState.questionNumber}|${nextState.startedAt ?? ''}`
            : null;
        if (questionKey !== currentQuestionKey) {
          currentQuestionKey = questionKey;
          celebratedAnswers = new Set();
        }
        jumpingPlayers = new Set();
        if (nextState.phase === 'question') {
          for (const player of nextState.players || []) {
            if (player.hasAnswered && !celebratedAnswers.has(player.id)) {
              celebratedAnswers.add(player.id);
              jumpingPlayers.add(player.id);
            }
          }
        }
        state = nextState;
        offset = state.serverNow - Date.now();
        if (state.phase !== lastPhase) {
          const previousPhase = lastPhase;
          lastPhase = state.phase;
          if (state.phase === 'final' && previousPhase !== 'final') startConfetti();
        }
        render();
      } else if (message.type === 'error') {
        showToast(message.message);
      }
    };
    ws.onclose = () => {
      conn.classList.remove('hidden');
      setTimeout(connect, 1500);
    };
    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    };
  }

  function showToast(message) {
    let element = document.getElementById('toast');
    if (!element) {
      element = document.createElement('div');
      element.id = 'toast';
      document.body.appendChild(element);
    }
    element.textContent = message;
    element.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => element.classList.remove('show'), 2500);
  }

  function startConfetti() {
    const colors = ['#ffd166', '#7c5cff', '#22d3ee', '#f472b6', '#4ade80', '#fb923c'];
    const wrapper = document.createElement('div');
    wrapper.className = 'confetti';
    for (let i = 0; i < 80; i += 1) {
      const piece = document.createElement('span');
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.background = colors[i % colors.length];
      piece.style.animationDelay = `${Math.random() * 2.5}s`;
      piece.style.animationDuration = `${3 + Math.random() * 2.5}s`;
      piece.style.transform = `rotate(${Math.random() * 360}deg)`;
      wrapper.appendChild(piece);
    }
    document.body.appendChild(wrapper);
    setTimeout(() => wrapper.remove(), 8500);
  }

  function timerHeader() {
    return `
      <div class="timer" id="timer">
        <div class="timer-track"><span class="timer-fill" id="timer-fill"></span></div>
        <span class="timer-num" id="timer-num">--</span>
      </div>`;
  }

  function renderLobby() {
    const join = state.join || {};
    const players = state.players || [];
    const connected = players.filter((player) => player.connected).length;
    const altUrls = (join.urls || []).filter((url) => url !== join.primaryUrl);
    const chips = players.length
      ? `<ul class="chips">${players
          .map(
            (player) =>
              `<li class="chip ${player.connected ? '' : 'offline'}"><span class="chip-dot"></span>${escapeHtml(player.name)}</li>`,
          )
          .join('')}</ul>`
      : '<p class="empty">Nessuno ancora… scansionate il QR per entrare!</p>';

    return `
      <main class="lobby">
        <header class="brand">
          <div class="brand-mark">🎉</div>
          <div>
            <h1>QuizGame</h1>
            <p class="subtitle">Capodanno edition · tutti contro tutti</p>
          </div>
        </header>
        <section class="join-card card">
          <div class="qr-wrap">
            ${join.qr ? `<img src="${join.qr}" alt="QR code per entrare in partita">` : '<div class="qr-missing">QR non disponibile</div>'}
          </div>
          <div class="join-copy">
            <h2>Inquadra il QR col telefono</h2>
            <p class="join-url">${escapeHtml(join.playUrl || '')}</p>
            <p class="hint">Stessa rete Wi-Fi di questo PC · poi scegli un nickname</p>
            ${altUrls.length ? `<p class="alt-urls">Altri indirizzi: ${altUrls.map((url) => escapeHtml(url)).join(' · ')}</p>` : ''}
            <button class="btn ghost small join-refresh" data-action="refresh-join">Aggiorna indirizzi di rete</button>
          </div>
        </section>
        <section class="players-card card">
          <div class="section-head">
            <h2>Giocatori</h2>
            <span class="badge">${connected} ${connected === 1 ? 'pronto' : 'pronti'}</span>
          </div>
          ${chips}
        </section>
        <section class="controls card">
          <label class="field">Domande
            <select id="q-count">
              <option value="5" ${settings.count === '5' ? 'selected' : ''}>5</option>
              <option value="10" ${settings.count === '10' ? 'selected' : ''}>10</option>
              <option value="15" ${settings.count === '15' ? 'selected' : ''}>15</option>
              <option value="20" ${settings.count === '20' ? 'selected' : ''}>20</option>
              <option value="30" ${settings.count === '30' ? 'selected' : ''}>30</option>
            </select>
          </label>
          <label class="field">Secondi per domanda
            <select id="q-seconds">
              <option value="15" ${settings.seconds === '15' ? 'selected' : ''}>15</option>
              <option value="20" ${settings.seconds === '20' ? 'selected' : ''}>20</option>
              <option value="30" ${settings.seconds === '30' ? 'selected' : ''}>30</option>
              <option value="60" ${settings.seconds === '60' ? 'selected' : ''}>60 (1 minuto)</option>
            </select>
          </label>
          <button class="btn primary big" data-action="start" ${connected === 0 ? 'disabled' : ''}>Inizia la partita</button>
        </section>
      </main>`;
  }

  function renderQuestion() {
    const players = state.players || [];
    return `
      <main class="stage">
        <header class="stage-top">
          <div class="pills">
            <span class="pill">Domanda ${state.questionNumber} / ${state.totalQuestions}</span>
            <span class="pill cat">${escapeHtml(state.category)}</span>
          </div>
          ${timerHeader()}
        </header>
        <div class="stage-grid">
          <section class="main-col">
            <div class="question-card card">
              <h1 class="question-text">${escapeHtml(state.text)}</h1>
            </div>
            <div class="options-grid">
              ${state.options
                .map(
                  (option, index) => `
                    <div class="option opt-${index}">
                      <span class="opt-shape">${shape(index)}</span>
                      <span class="opt-text">${escapeHtml(option)}</span>
                    </div>`,
                )
                .join('')}
            </div>
            <footer class="stage-foot">
              <div class="answered"><strong>${state.answeredCount}</strong> / ${state.connectedCount} hanno risposto</div>
              <button class="btn ghost" data-action="reveal">Rivela ora</button>
            </footer>
          </section>
          <aside class="side-col card">
            <div class="side-head">
              <h2 class="side-title">Giocatori</h2>
              <span class="side-badge">${state.answeredCount}/${state.connectedCount}</span>
            </div>
            <ol class="player-list">
              ${players
                .map(
                  (player, index) => `
                    <li class="${player.connected ? '' : 'offline'} ${player.hasAnswered ? 'done' : ''}">
                      <span class="rank">${index + 1}</span>
                      <span class="p-name">${escapeHtml(player.name)}</span>
                      ${player.hasAnswered ? '<span class="p-done">✓</span>' : '<span class="p-wait"></span>'}
                      <span class="p-score">${fmt(player.score)}</span>
                    </li>`,
                )
                .join('')}
            </ol>
          </aside>
        </div>
        ${renderArena(players)}
      </main>`;
  }

  function renderReveal() {
    const standings = state.standings || [];
    const counts = state.counts || [];
    return `
      <main class="stage reveal">
        <header class="stage-top">
          <div class="pills">
            <span class="pill">Domanda ${state.questionNumber} / ${state.totalQuestions}</span>
            <span class="pill cat">${escapeHtml(state.category)}</span>
          </div>
          <span class="pill solved">✓ ${escapeHtml(state.options[state.correctIndex])}</span>
        </header>
        <div class="stage-grid">
          <section class="main-col">
            <div class="question-card card small">
              <h1 class="question-text">${escapeHtml(state.text)}</h1>
            </div>
            <div class="options-grid">
              ${state.options
                .map((option, index) => {
                  const isCorrect = index === state.correctIndex;
                  const count = counts[index] ?? 0;
                  return `
                    <div class="option opt-${index} reveal-opt ${isCorrect ? 'correct' : 'dim'}">
                      <span class="opt-shape">${shape(index)}</span>
                      <span class="opt-text">${escapeHtml(option)}</span>
                      <span class="opt-count">${count} ${count === 1 ? 'risposta' : 'risposte'}</span>
                    </div>`;
                })
                .join('')}
            </div>
            <footer class="stage-foot">
              <span class="hint">Risposta corretta: 500 punti + fino a 500 di bonus velocità</span>
              <button class="btn primary" data-action="next">
                ${state.questionNumber >= state.totalQuestions ? 'Vedi il podio' : 'Prossima domanda'}
              </button>
            </footer>
          </section>
          <aside class="side-col card">
            <h2 class="side-title">Classifica</h2>
            <ol class="player-list">
              ${standings
                .map(
                  (player) => `
                    <li class="${player.answerIndex === null ? 'no-answer' : ''}">
                      <span class="rank">${player.rank}</span>
                      <span class="p-name">${escapeHtml(player.name)}</span>
                      <span class="p-delta ${player.delta > 0 ? 'plus' : ''}">${player.delta > 0 ? `+${fmt(player.delta)}` : '—'}</span>
                      <span class="p-score">${fmt(player.score)}</span>
                    </li>`,
                )
                .join('')}
            </ol>
          </aside>
        </div>
      </main>`;
  }

  function renderFinal() {
    const standings = state.standings || [];
    const top = standings.slice(0, 3);
    const podiumOrder = [];
    if (top[1]) podiumOrder.push({ ...top[1], place: 2 });
    if (top[0]) podiumOrder.push({ ...top[0], place: 1 });
    if (top[2]) podiumOrder.push({ ...top[2], place: 3 });
    const rest = standings.slice(3);

    return `
      <main class="final">
        <header class="brand centered">
          <div class="brand-mark">🏆</div>
          <div>
            <h1>Podio finale</h1>
            <p class="subtitle">QuizGame · Capodanno edition</p>
          </div>
        </header>
        <section class="podium">
          ${podiumOrder
            .map(
              (player) => `
                <div class="podium-place place-${player.place}">
                  <div class="podium-name">${escapeHtml(player.name)}</div>
                  <div class="podium-bar">
                    <span class="podium-medal">${player.place === 1 ? '🥇' : player.place === 2 ? '🥈' : '🥉'}</span>
                    <span class="podium-pts">${fmt(player.score)}</span>
                  </div>
                </div>`,
            )
            .join('')}
        </section>
        ${
          rest.length
            ? `<section class="rest-list card">
                <h2>Classifica completa</h2>
                <ol class="player-list">
                  ${rest
                    .map(
                      (player) => `
                        <li>
                          <span class="rank">${player.rank}</span>
                          <span class="p-name">${escapeHtml(player.name)}</span>
                          <span class="p-score">${fmt(player.score)}</span>
                        </li>`,
                    )
                    .join('')}
                </ol>
              </section>`
            : ''
        }
        <button class="btn primary big" data-action="reset">Nuova partita</button>
      </main>`;
  }

  function render() {
    if (!state) return;
    if (state.phase === 'lobby') app.innerHTML = renderLobby();
    else if (state.phase === 'question') app.innerHTML = renderQuestion();
    else if (state.phase === 'reveal') app.innerHTML = renderReveal();
    else app.innerHTML = renderFinal();
    updateTimers();
  }

  function updateTimers() {
    if (!state || state.phase !== 'question' || state.deadline == null) return;
    const remaining = Math.max(0, state.deadline - (Date.now() + offset));
    const ratio = Math.max(0, Math.min(1, remaining / state.timeLimitMs));
    const timer = document.getElementById('timer');
    const fill = document.getElementById('timer-fill');
    const num = document.getElementById('timer-num');
    if (timer) timer.classList.toggle('low', remaining <= 5000);
    if (fill) fill.style.width = `${ratio * 100}%`;
    if (num) num.textContent = String(Math.ceil(remaining / 1000));
  }

  app.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button || button.disabled) return;
    const action = button.dataset.action;
    if (action === 'start') {
      send({ type: 'start', count: Number(settings.count), seconds: Number(settings.seconds) });
    } else if (action === 'reveal') {
      send({ type: 'reveal' });
    } else if (action === 'next') {
      send({ type: 'next' });
    } else if (action === 'reset') {
      send({ type: 'reset' });
    } else if (action === 'refresh-join') {
      send({ type: 'refresh-join' });
      showToast('Ricontrollo gli indirizzi di rete…');
    }
  });

  app.addEventListener('change', (event) => {
    if (event.target.id === 'q-count') settings.count = event.target.value;
    if (event.target.id === 'q-seconds') settings.seconds = event.target.value;
  });

  document.addEventListener('keydown', (event) => {
    if (event.code !== 'Space' && event.code !== 'Enter') return;
    const target = event.target;
    if (target && ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'A'].includes(target.tagName)) return;
    const button = app.querySelector('button[data-action]:not([disabled])');
    if (button) {
      event.preventDefault();
      button.click();
    }
  });

  setInterval(updateTimers, 100);
  connect();
})();
