(() => {
  'use strict';

  const SHAPES = ['▲', '◆', '●', '■'];
  const STORAGE_ID = 'quizgame.playerId';
  const STORAGE_NAME = 'quizgame.playerName';
  const app = document.getElementById('app');
  const conn = document.getElementById('conn');

  let ws = null;
  let myId = localStorage.getItem(STORAGE_ID) || null;
  let myName = localStorage.getItem(STORAGE_NAME) || null;
  let state = null;
  let offset = 0;
  let canJoin = true;
  let pendingAnswer = null;
  let joinError = '';
  let toastTimer = null;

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

  function send(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function sendJoin() {
    send({ type: 'join', playerId: myId || undefined, name: myName });
  }

  function persistIdentity() {
    if (myId) localStorage.setItem(STORAGE_ID, myId);
    if (myName) localStorage.setItem(STORAGE_NAME, myName);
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

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}/ws/play`);
    ws.onopen = () => {
      conn.classList.add('hidden');
      if (myName) sendJoin();
    };
    ws.onmessage = (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.type === 'hello') {
        canJoin = Boolean(message.canJoin);
        updateJoinHint();
      } else if (message.type === 'joined') {
        myId = message.playerId;
        myName = message.name;
        joinError = '';
        persistIdentity();
        render();
      } else if (message.type === 'state') {
        state = message.state;
        offset = state.serverNow - Date.now();
        if (state.you) {
          myId = state.you.id;
          myName = state.you.name;
          persistIdentity();
        }
        pendingAnswer = null;
        render();
      } else if (message.type === 'error') {
        if (!state) {
          joinError = message.message;
          updateJoinError();
          resetJoinButton();
        } else {
          pendingAnswer = null;
          render();
          showToast(message.message);
        }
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

  function resetJoinButton() {
    const button = document.querySelector('#join-form button[type="submit"]');
    if (button) {
      button.disabled = false;
      button.textContent = 'Entra in partita';
    }
  }

  function updateJoinHint() {
    const hint = document.getElementById('join-hint');
    if (!hint) return;
    hint.textContent = canJoin
      ? "In attesa che l'host avvii la partita"
      : "La partita è già iniziata: chiedi all'host di ricominciare";
  }

  function updateJoinError() {
    const element = document.getElementById('join-error');
    if (element) element.textContent = joinError;
  }

  function renderJoin() {
    if (document.getElementById('join-form')) {
      updateJoinHint();
      updateJoinError();
      return;
    }
    app.innerHTML = `
      <main class="join-screen">
        <div class="logo-big">🎉</div>
        <h1>QuizGame</h1>
        <p class="tagline">Capodanno edition</p>
        <form id="join-form" class="card join-form" autocomplete="off">
          <label for="nickname">Scegli il tuo nickname</label>
          <input id="nickname" name="nickname" type="text" maxlength="20" placeholder="Es. Giulia" value="${escapeHtml(myName || '')}" required>
          <button class="btn primary" type="submit">Entra in partita</button>
          <p class="error" id="join-error">${escapeHtml(joinError)}</p>
        </form>
        <p class="hint" id="join-hint"></p>
      </main>`;
    updateJoinHint();
  }

  function renderWaiting() {
    app.innerHTML = `
      <main class="waiting">
        <div class="spinner"></div>
        <p>Connessione alla partita…</p>
      </main>`;
  }

  function renderLobby() {
    const you = state.you || {};
    const players = state.players || [];
    const initial = (you.name || '?').trim().charAt(0).toUpperCase();
    return `
      <main class="play-stage lobby-play">
        <div class="avatar">${escapeHtml(initial)}</div>
        <h1>Ciao, ${escapeHtml(you.name)}!</h1>
        <p class="tagline">Sei in partita. Guarda lo schermo: si comincia!</p>
        <div class="card ready-card">
          <span class="ready-label">Giocatori pronti</span>
          <div class="chips">
            ${players.map((player) => `<span class="chip ${player.connected ? '' : 'offline'}">${escapeHtml(player.name)}</span>`).join('')}
          </div>
        </div>
        <p class="hint">Il tuo punteggio: <strong>${fmt(you.score ?? 0)}</strong></p>
      </main>`;
  }

  function renderQuestion() {
    const answered = state.yourAnswer !== null && state.yourAnswer !== undefined;
    const selected = answered ? state.yourAnswer : pendingAnswer;
    const locked = answered || pendingAnswer !== null;
    const answeredCount = state.answeredCount ?? 0;
    const connectedCount = state.connectedCount ?? 0;
    return `
      <main class="play-stage question-play">
        <header class="play-top">
          <span class="pill">${state.questionNumber} / ${state.totalQuestions}</span>
          <span class="pill cat">${escapeHtml(state.category)}</span>
          <span class="p-timer" id="p-timer">--</span>
        </header>
        <div class="p-timer-track"><span id="p-timer-fill"></span></div>
        <div class="p-buzzer-head">
          <p class="p-look">Guarda lo schermo e scegli la risposta!</p>
          <p class="p-progress">${answeredCount} / ${connectedCount || '?'} hanno risposto</p>
        </div>
        <div class="p-options">
          ${state.options
            .map((option, index) => {
              const isSelected = selected === index;
              return `
                <button type="button" class="p-opt opt-${index} ${isSelected ? 'chosen' : ''}" data-action="answer" data-index="${index}" ${locked ? 'disabled' : ''}>
                  <span class="opt-shape">${SHAPES[index]}</span>
                  <span class="p-opt-text">${escapeHtml(option)}</span>
                </button>`;
            })
            .join('')}
        </div>
        <p class="answer-note ${locked ? 'sent' : ''}">${locked ? 'Risposta inviata! In attesa degli altri…' : 'Tocca il pulsante con la risposta che ritieni giusta'}</p>
      </main>`;
  }

  function renderStandings(standings, myPlayerId) {
    return `
      <ol class="standings">
        ${(standings || [])
          .map(
            (player) => `
              <li class="${player.id === myPlayerId ? 'me' : ''}">
                <span class="rank">${player.rank}</span>
                <span class="s-name">${escapeHtml(player.name)}</span>
                <span class="s-score">${fmt(player.score)}</span>
              </li>`,
          )
          .join('')}
      </ol>`;
  }

  function renderReveal() {
    const correct = Boolean(state.correct);
    const noAnswer = state.yourAnswer === null || state.yourAnswer === undefined;
    const delta = state.delta || 0;
    const you = state.you || {};
    const title = correct ? 'Risposta corretta!' : noAnswer ? 'Tempo scaduto!' : 'Risposta sbagliata';
    const correctText = state.options[state.correctIndex];
    return `
      <main class="play-stage reveal-play ${correct ? 'good' : 'bad'}">
        <div class="result-icon">${correct ? '✅' : '❌'}</div>
        <h1 class="result-title">${title}</h1>
        <div class="delta ${delta > 0 ? 'plus' : ''}">${delta > 0 ? `+${fmt(delta)}` : '+0'}</div>
        ${correct ? '' : `<p class="correct-answer">La risposta giusta era<br><strong>${escapeHtml(correctText)}</strong></p>`}
        <div class="score-card card">
          <div>
            <span class="muted">Punti</span>
            <strong>${fmt(you.score ?? 0)}</strong>
          </div>
          <div>
            <span class="muted">Posizione</span>
            <strong>${you.rank ?? '-'}°</strong>
          </div>
        </div>
        ${renderStandings(state.standings, you.id)}
        <p class="wait">Guarda lo schermo per la prossima domanda…</p>
      </main>`;
  }

  function renderFinal() {
    const you = state.you || {};
    const standings = state.standings || [];
    const me = standings.find((player) => player.id === you.id);
    const rank = me ? me.rank : you.rank ?? '-';
    return `
      <main class="play-stage final-play">
        <div class="result-icon">${rank === 1 ? '🏆' : '🎉'}</div>
        <h1 class="result-title">${rank === 1 ? 'Hai vinto!' : `${rank}° posto`}</h1>
        <p class="final-score">${fmt(you.score ?? 0)} punti</p>
        ${renderStandings(standings, you.id)}
        <p class="hint">L'host può avviare una nuova partita</p>
      </main>`;
  }

  function render() {
    if (!state) {
      if (myName) renderWaiting();
      else renderJoin();
      return;
    }
    if (state.phase === 'lobby') app.innerHTML = renderLobby();
    else if (state.phase === 'question') app.innerHTML = renderQuestion();
    else if (state.phase === 'reveal') app.innerHTML = renderReveal();
    else app.innerHTML = renderFinal();
    updateTimer();
  }

  function updateTimer() {
    if (!state || state.phase !== 'question' || state.deadline == null) return;
    const remaining = Math.max(0, state.deadline - (Date.now() + offset));
    const ratio = Math.max(0, Math.min(1, remaining / state.timeLimitMs));
    const timer = document.getElementById('p-timer');
    const fill = document.getElementById('p-timer-fill');
    if (timer) {
      timer.textContent = String(Math.ceil(remaining / 1000));
      timer.classList.toggle('low', remaining <= 5000);
    }
    if (fill) fill.style.width = `${ratio * 100}%`;
  }

  app.addEventListener('submit', (event) => {
    if (event.target.id !== 'join-form') return;
    event.preventDefault();
    const input = document.getElementById('nickname');
    const name = input ? input.value.trim() : '';
    if (!name) {
      joinError = 'Inserisci un nickname.';
      updateJoinError();
      return;
    }
    myName = name;
    joinError = '';
    updateJoinError();
    const button = event.target.querySelector('button[type="submit"]');
    if (button) {
      button.disabled = true;
      button.textContent = 'Entro…';
    }
    sendJoin();
  });

  app.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action="answer"]');
    if (!button || button.disabled) return;
    if (pendingAnswer !== null) return;
    const index = Number(button.dataset.index);
    if (!Number.isInteger(index)) return;
    pendingAnswer = index;
    send({ type: 'answer', optionIndex: index });
    render();
  });

  setInterval(updateTimer, 100);
  render();
  connect();
})();
