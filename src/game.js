'use strict';

const { randomUUID } = require('node:crypto');

const PHASES = Object.freeze({
  LOBBY: 'lobby',
  QUESTION: 'question',
  REVEAL: 'reveal',
  FINAL: 'final',
});

const BASE_POINTS = 500;
const SPEED_POINTS = 500;
const MIN_TIME_LIMIT_MS = 5_000;
const MAX_TIME_LIMIT_MS = 120_000;
const DEFAULT_TIME_LIMIT_MS = 20_000;
const DEFAULT_QUESTION_COUNT = 20;
const MAX_QUESTION_COUNT = 100;
const MAX_NAME_LENGTH = 20;

function shuffle(items, random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function normalizeName(value) {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, MAX_NAME_LENGTH);
}

function compareStandings(a, b) {
  if (b.score !== a.score) return b.score - a.score;
  return a.name.localeCompare(b.name, 'it', { sensitivity: 'base' });
}

function validateQuestion(question, index) {
  const valid =
    question &&
    typeof question.text === 'string' &&
    question.text.trim().length > 0 &&
    Array.isArray(question.options) &&
    question.options.length === 4 &&
    question.options.every((option) => typeof option === 'string' && option.trim().length > 0) &&
    Number.isInteger(question.correct) &&
    question.correct >= 0 &&
    question.correct < question.options.length;
  if (!valid) {
    throw new Error(`Invalid question at index ${index}`);
  }
}

class QuizGame {
  constructor({ generateQuestions, now = () => Date.now(), random = Math.random, idFactory = randomUUID }) {
    if (typeof generateQuestions !== 'function') {
      throw new Error('A question generator function is required');
    }
    this.generateQuestions = generateQuestions;
    this.now = now;
    this.random = random;
    this.idFactory = idFactory;
    this.players = new Map();
    this.phase = PHASES.LOBBY;
    this.rounds = [];
    this.currentIndex = -1;
    this.timeLimitMs = DEFAULT_TIME_LIMIT_MS;
    this.startedAt = null;
    this.deadline = null;
    this.revealCounts = null;
  }

  addPlayer({ playerId, name } = {}) {
    const existing = typeof playerId === 'string' ? this.players.get(playerId) : undefined;
    if (existing) {
      existing.connected = true;
      return { ok: true, playerId: existing.id, player: existing, reconnected: true };
    }

    const cleanName = normalizeName(name);
    if (!cleanName) {
      return { ok: false, error: 'Inserisci un nickname.' };
    }
    if (this.phase !== PHASES.LOBBY) {
      return { ok: false, error: 'La partita è già iniziata.' };
    }
    const lower = cleanName.toLocaleLowerCase('it');
    const taken = [...this.players.values()].some(
      (player) => player.name.toLocaleLowerCase('it') === lower,
    );
    if (taken) {
      return { ok: false, error: 'Questo nickname è già in uso.' };
    }

    const id = this.idFactory();
    const player = {
      id,
      name: cleanName,
      score: 0,
      connected: true,
      answerIndex: null,
      answeredAt: null,
      delta: 0,
    };
    this.players.set(id, player);
    return { ok: true, playerId: id, player, reconnected: false };
  }

  setConnected(playerId, connected) {
    const player = this.players.get(playerId);
    if (!player) return false;
    player.connected = Boolean(connected);
    return true;
  }

  startGame({ count = 0, seconds } = {}) {
    if (this.phase !== PHASES.LOBBY) {
      return { ok: false, error: 'La partita è già in corso.' };
    }
    const hasConnected = [...this.players.values()].some((player) => player.connected);
    if (!hasConnected) {
      return { ok: false, error: 'Serve almeno un giocatore per iniziare.' };
    }

    if (Number.isFinite(seconds)) {
      this.timeLimitMs = Math.min(
        MAX_TIME_LIMIT_MS,
        Math.max(MIN_TIME_LIMIT_MS, Math.round(seconds * 1000)),
      );
    } else {
      this.timeLimitMs = DEFAULT_TIME_LIMIT_MS;
    }

    const requested = Number.isInteger(count) && count > 0
      ? Math.min(count, MAX_QUESTION_COUNT)
      : DEFAULT_QUESTION_COUNT;
    let selected;
    try {
      const generated = this.generateQuestions(requested);
      if (!Array.isArray(generated) || generated.length === 0) {
        return { ok: false, error: 'Nessuna domanda disponibile.' };
      }
      generated.forEach(validateQuestion);
      selected = shuffle(generated, this.random).slice(0, requested);
    } catch (error) {
      return { ok: false, error: 'Impossibile generare le domande.' };
    }

    this.rounds = selected.map((question) => {
      const shuffledOptions = shuffle(
        question.options.map((text, index) => ({ text, correct: index === question.correct })),
        this.random,
      );
      return {
        category: typeof question.category === 'string' && question.category ? question.category : 'Generale',
        text: question.text,
        options: shuffledOptions.map((option) => option.text),
        correctIndex: shuffledOptions.findIndex((option) => option.correct),
      };
    });

    this.revealCounts = null;
    for (const player of this.players.values()) {
      player.score = 0;
      player.delta = 0;
      player.answerIndex = null;
      player.answeredAt = null;
    }
    this.currentIndex = -1;
    this.beginNextRound();
    return { ok: true, phase: this.phase };
  }

  beginNextRound() {
    this.currentIndex += 1;
    this.revealCounts = null;
    for (const player of this.players.values()) {
      player.answerIndex = null;
      player.answeredAt = null;
      player.delta = 0;
    }
    this.startedAt = this.now();
    this.deadline = this.startedAt + this.timeLimitMs;
    this.phase = PHASES.QUESTION;
  }

  currentRound() {
    return this.rounds[this.currentIndex] ?? null;
  }

  remainingMs() {
    if (this.deadline == null) return 0;
    return Math.max(0, this.deadline - this.now());
  }

  submitAnswer(playerId, optionIndex) {
    if (this.phase !== PHASES.QUESTION) {
      return { ok: false, error: 'Nessuna domanda attiva.' };
    }
    const player = this.players.get(playerId);
    const round = this.currentRound();
    if (!player || !round) {
      return { ok: false, error: 'Giocatore non trovato.' };
    }
    if (
      !Number.isInteger(optionIndex) ||
      optionIndex < 0 ||
      optionIndex >= round.options.length
    ) {
      return { ok: false, error: 'Risposta non valida.' };
    }
    if (player.answerIndex !== null) {
      return { ok: false, error: 'Hai già risposto.' };
    }
    const answeredAt = this.now();
    if (answeredAt > this.deadline) {
      return { ok: false, error: 'Tempo scaduto.' };
    }
    player.answerIndex = optionIndex;
    player.answeredAt = answeredAt;
    return { ok: true };
  }

  allConnectedAnswered() {
    const connected = [...this.players.values()].filter((player) => player.connected);
    return connected.length > 0 && connected.every((player) => player.answerIndex !== null);
  }

  finishQuestion() {
    if (this.phase !== PHASES.QUESTION) return false;
    const round = this.currentRound();
    if (!round) return false;

    const counts = round.options.map(() => 0);
    for (const player of this.players.values()) {
      player.delta = 0;
      if (player.answerIndex === null) continue;
      counts[player.answerIndex] += 1;
      if (player.answerIndex === round.correctIndex) {
        const remaining = Math.max(0, this.deadline - (player.answeredAt ?? this.deadline));
        player.delta =
          BASE_POINTS + Math.round((SPEED_POINTS * remaining) / this.timeLimitMs);
        player.score += player.delta;
      }
    }
    this.revealCounts = counts;
    this.phase = PHASES.REVEAL;
    return true;
  }

  next() {
    if (this.phase !== PHASES.REVEAL) {
      return { ok: false, error: 'Azione non valida ora.' };
    }
    if (this.currentIndex + 1 < this.rounds.length) {
      this.beginNextRound();
      return { ok: true, phase: this.phase };
    }
    this.phase = PHASES.FINAL;
    this.startedAt = null;
    this.deadline = null;
    return { ok: true, phase: this.phase };
  }

  reset() {
    this.phase = PHASES.LOBBY;
    this.rounds = [];
    this.currentIndex = -1;
    this.startedAt = null;
    this.deadline = null;
    this.revealCounts = null;
    for (const [id, player] of this.players) {
      if (!player.connected) {
        this.players.delete(id);
        continue;
      }
      player.score = 0;
      player.delta = 0;
      player.answerIndex = null;
      player.answeredAt = null;
    }
    return { ok: true, phase: this.phase };
  }

  standings({ includeDelta = false } = {}) {
    return [...this.players.values()]
      .sort(compareStandings)
      .map((player, index) => ({
        rank: index + 1,
        id: player.id,
        name: player.name,
        score: player.score,
        ...(includeDelta
          ? { delta: player.delta, answerIndex: player.answerIndex }
          : {}),
      }));
  }

  roundInfo() {
    const round = this.currentRound();
    if (!round) return null;
    return {
      questionNumber: this.currentIndex + 1,
      totalQuestions: this.rounds.length,
      category: round.category,
      text: round.text,
      options: round.options,
      timeLimitMs: this.timeLimitMs,
      startedAt: this.startedAt,
      deadline: this.deadline,
    };
  }

  hostState() {
    const base = { phase: this.phase, serverNow: this.now() };
    const sortedPlayers = [...this.players.values()].sort(compareStandings);

    if (this.phase === PHASES.LOBBY) {
      return {
        ...base,
        players: sortedPlayers.map((player) => ({
          id: player.id,
          name: player.name,
          score: player.score,
          connected: player.connected,
        })),
      };
    }

    if (this.phase === PHASES.QUESTION) {
      return {
        ...base,
        ...this.roundInfo(),
        players: sortedPlayers.map((player) => ({
          id: player.id,
          name: player.name,
          score: player.score,
          connected: player.connected,
          hasAnswered: player.answerIndex !== null,
        })),
        answeredCount: sortedPlayers.filter(
          (player) => player.connected && player.answerIndex !== null,
        ).length,
        connectedCount: sortedPlayers.filter((player) => player.connected).length,
      };
    }

    if (this.phase === PHASES.REVEAL) {
      const round = this.currentRound();
      return {
        ...base,
        ...this.roundInfo(),
        correctIndex: round.correctIndex,
        counts: [...this.revealCounts],
        standings: this.standings({ includeDelta: true }),
      };
    }

    return {
      ...base,
      totalQuestions: this.rounds.length,
      standings: this.standings(),
    };
  }

  playerState(playerId) {
    const player = this.players.get(playerId);
    if (!player) return null;
    const sorted = [...this.players.values()].sort(compareStandings);
    const rank = sorted.findIndex((entry) => entry.id === player.id) + 1;
    const base = {
      phase: this.phase,
      serverNow: this.now(),
      you: {
        id: player.id,
        name: player.name,
        score: player.score,
        rank,
        connected: player.connected,
      },
    };

    if (this.phase === PHASES.LOBBY) {
      return {
        ...base,
        players: sorted.map((entry) => ({ name: entry.name, connected: entry.connected })),
      };
    }

    if (this.phase === PHASES.QUESTION) {
      return {
        ...base,
        ...this.roundInfo(),
        yourAnswer: player.answerIndex,
        hasAnswered: player.answerIndex !== null,
        answeredCount: sorted.filter(
          (entry) => entry.connected && entry.answerIndex !== null,
        ).length,
        connectedCount: sorted.filter((entry) => entry.connected).length,
      };
    }

    if (this.phase === PHASES.REVEAL) {
      const round = this.currentRound();
      return {
        ...base,
        ...this.roundInfo(),
        correctIndex: round.correctIndex,
        yourAnswer: player.answerIndex,
        correct: player.answerIndex === round.correctIndex,
        delta: player.delta,
        standings: sorted.map((entry, index) => ({
          rank: index + 1,
          id: entry.id,
          name: entry.name,
          score: entry.score,
          delta: entry.delta,
        })),
      };
    }

    return {
      ...base,
      standings: sorted.map((entry, index) => ({
        rank: index + 1,
        id: entry.id,
        name: entry.name,
        score: entry.score,
      })),
    };
  }
}

module.exports = {
  QuizGame,
  PHASES,
  BASE_POINTS,
  SPEED_POINTS,
  DEFAULT_TIME_LIMIT_MS,
  MIN_TIME_LIMIT_MS,
  MAX_TIME_LIMIT_MS,
  DEFAULT_QUESTION_COUNT,
  MAX_QUESTION_COUNT,
  shuffle,
  normalizeName,
};
