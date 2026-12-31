'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  QuizGame,
  PHASES,
  DEFAULT_QUESTION_COUNT,
  MAX_QUESTION_COUNT,
} = require('../src/game');

const TEST_QUESTIONS = [
  { category: 'Test', text: 'Domanda 1?', options: ['A1', 'B1', 'C1', 'D1'], correct: 0 },
  { category: 'Test', text: 'Domanda 2?', options: ['A2', 'B2', 'C2', 'D2'], correct: 1 },
  { category: 'Test', text: 'Domanda 3?', options: ['A3', 'B3', 'C3', 'D3'], correct: 2 },
  { category: 'Test', text: 'Domanda 4?', options: ['A4', 'B4', 'C4', 'D4'], correct: 3 },
];

function makeQuestions(count) {
  return Array.from({ length: count }, (_, index) => TEST_QUESTIONS[index % TEST_QUESTIONS.length]);
}

function createGame(overrides = {}) {
  let clock = 0;
  let counter = 0;
  const generatedCounts = [];
  const generateQuestions =
    overrides.generateQuestions ??
    ((count) => {
      generatedCounts.push(count);
      return makeQuestions(count);
    });
  const game = new QuizGame({
    generateQuestions,
    now: () => clock,
    random: () => 0,
    idFactory: () => `p${(counter += 1)}`,
  });
  return {
    generatedCounts,
    game,
    setClock: (value) => {
      clock = value;
    },
    advance: (delta) => {
      clock += delta;
    },
  };
}

function joinPlayers(game, names) {
  return names.map((name) => game.addPlayer({ name }).playerId);
}

function correctTextFor(question) {
  return question.options[question.correct];
}

test('addPlayer validates names and creates unique ids', () => {
  const { game } = createGame();
  assert.equal(game.addPlayer({ name: '   ' }).ok, false);
  const first = game.addPlayer({ name: '  Anna  ' });
  assert.equal(first.ok, true);
  assert.equal(first.player.name, 'Anna');
  assert.equal(first.playerId, 'p1');

  const duplicate = game.addPlayer({ name: 'anna' });
  assert.equal(duplicate.ok, false);
  assert.match(duplicate.error, /nickname/i);

  const second = game.addPlayer({ name: 'Luca' });
  assert.equal(second.ok, true);
  assert.equal(second.playerId, 'p2');
});

test('addPlayer treats a known playerId as a reconnection and keeps the score', () => {
  const { game } = createGame();
  const ids = joinPlayers(game, ['Anna', 'Luca']);
  game.setConnected(ids[0], false);
  game.startGame({ count: 1, seconds: 20 });
  game.submitAnswer(ids[0], game.currentRound().correctIndex);
  game.finishQuestion();

  const scoreBefore = game.players.get(ids[0]).score;
  assert.ok(scoreBefore > 0);
  const reconnect = game.addPlayer({ playerId: ids[0], name: 'Qualsiasi' });
  assert.equal(reconnect.ok, true);
  assert.equal(reconnect.playerId, ids[0]);
  assert.equal(reconnect.player.name, 'Anna');
  assert.equal(reconnect.player.score, scoreBefore);
  assert.equal(reconnect.player.connected, true);
});

test('new players cannot join after the game started', () => {
  const { game } = createGame();
  joinPlayers(game, ['Anna']);
  game.startGame({ count: 1, seconds: 20 });
  const late = game.addPlayer({ name: 'Luca' });
  assert.equal(late.ok, false);
  assert.match(late.error, /già iniziata/i);
});

test('startGame needs a connected player and prepares shuffled rounds', () => {
  const { game } = createGame();
  assert.equal(game.startGame({}).ok, false);

  joinPlayers(game, ['Anna']);
  game.setConnected('p1', false);
  assert.equal(game.startGame({}).ok, false);

  game.setConnected('p1', true);
  const result = game.startGame({ count: 2, seconds: 15 });
  assert.equal(result.ok, true);
  assert.equal(game.phase, PHASES.QUESTION);
  assert.equal(game.rounds.length, 2);
  assert.equal(game.timeLimitMs, 15000);
  assert.equal(game.deadline, 15000);

  for (const round of game.rounds) {
    const original = TEST_QUESTIONS.find((question) => question.text === round.text);
    assert.ok(original);
    assert.equal(round.options.length, 4);
    assert.equal(round.options[round.correctIndex], correctTextFor(original));
    assert.deepEqual([...round.options].sort(), [...original.options].sort());
  }
});

test('question count defaults to 20 and is capped at the maximum', () => {
  const { game, generatedCounts } = createGame();
  joinPlayers(game, ['Anna']);

  assert.equal(game.startGame({}).ok, true);
  assert.equal(game.rounds.length, DEFAULT_QUESTION_COUNT);
  assert.equal(generatedCounts.at(-1), DEFAULT_QUESTION_COUNT);

  game.reset();
  assert.equal(game.startGame({ count: 500 }).ok, true);
  assert.equal(game.rounds.length, MAX_QUESTION_COUNT);
  assert.equal(generatedCounts.at(-1), MAX_QUESTION_COUNT);
});

test('supports 5-question games and a 60-second timer', () => {
  const { game } = createGame();
  joinPlayers(game, ['Anna']);

  const result = game.startGame({ count: 5, seconds: 60 });
  assert.equal(result.ok, true);
  assert.equal(game.rounds.length, 5);
  assert.equal(game.timeLimitMs, 60000);
  const host = game.hostState();
  assert.equal(host.totalQuestions, 5);
  assert.equal(host.deadline - host.startedAt, 60000);
  assert.equal(host.timeLimitMs, 60000);
});

test('question progress counts are exposed to host and players', () => {
  const { game } = createGame();
  const [anna, luca] = joinPlayers(game, ['Anna', 'Luca']);
  game.startGame({ count: 1, seconds: 20 });

  assert.equal(game.playerState(anna).answeredCount, 0);
  assert.equal(game.playerState(anna).connectedCount, 2);
  game.submitAnswer(anna, 0);
  assert.equal(game.playerState(anna).answeredCount, 1);
  assert.equal(game.playerState(luca).answeredCount, 1);
  assert.equal(game.hostState().answeredCount, 1);

  game.setConnected(luca, false);
  assert.equal(game.playerState(anna).connectedCount, 1);
  assert.equal(game.playerState(anna).answeredCount, 1);
});

test('startGame reports an error if the generator fails or returns invalid questions', () => {
  const failing = createGame({
    generateQuestions: () => {
      throw new Error('boom');
    },
  });
  joinPlayers(failing.game, ['Anna']);
  const failed = failing.game.startGame({ count: 1 });
  assert.equal(failed.ok, false);
  assert.match(failed.error, /generare/i);
  assert.equal(failing.game.phase, PHASES.LOBBY);

  const invalid = createGame({
    generateQuestions: () => [{ category: 'X', text: 'Bad', options: ['a', 'b'], correct: 0 }],
  });
  joinPlayers(invalid.game, ['Anna']);
  const bad = invalid.game.startGame({ count: 1 });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /generare/i);
  assert.equal(invalid.game.phase, PHASES.LOBBY);
});

test('question snapshots do not leak the correct answer', () => {
  const { game } = createGame();
  const [anna] = joinPlayers(game, ['Anna', 'Luca']);
  game.startGame({ count: 1, seconds: 20 });
  const round = game.currentRound();

  const host = game.hostState();
  assert.equal(host.phase, PHASES.QUESTION);
  assert.equal(host.correctIndex, undefined);
  assert.equal(host.counts, undefined);
  assert.equal(host.options.length, 4);
  assert.equal(host.answeredCount, 0);
  assert.equal(host.connectedCount, 2);
  assert.equal(typeof host.deadline, 'number');

  const player = game.playerState(anna);
  assert.equal(player.phase, PHASES.QUESTION);
  assert.equal(player.correctIndex, undefined);
  assert.equal(player.counts, undefined);
  assert.equal(player.yourAnswer, null);
  assert.equal(player.hasAnswered, false);
  assert.equal(player.standings, undefined);
  assert.equal(player.you.name, 'Anna');

  assert.equal(game.playerState('unknown'), null);
  assert.equal(
    game.playerState(anna).options[round.correctIndex],
    round.options[round.correctIndex],
  );
});

test('submitAnswer enforces one valid answer within the deadline', () => {
  const { game, setClock } = createGame();
  const [anna, luca, giulia] = joinPlayers(game, ['Anna', 'Luca', 'Giulia']);
  assert.equal(game.submitAnswer(anna, 0).ok, false);

  game.startGame({ count: 1, seconds: 20 });
  assert.equal(game.submitAnswer('nobody', 0).ok, false);
  assert.equal(game.submitAnswer(anna, -1).ok, false);
  assert.equal(game.submitAnswer(anna, 4).ok, false);
  assert.equal(game.submitAnswer(anna, 1.5).ok, false);
  assert.equal(game.submitAnswer(anna, 2).ok, true);
  assert.equal(game.submitAnswer(anna, 2).ok, false);

  setClock(20000);
  assert.equal(game.submitAnswer(luca, 1).ok, true);
  setClock(20001);
  assert.equal(game.submitAnswer(giulia, 1).ok, false);
});

test('scoring gives 500 base points plus a speed bonus', () => {
  const { game, setClock } = createGame();
  const [anna, luca, giulia] = joinPlayers(game, ['Anna', 'Luca', 'Giulia']);
  game.startGame({ count: 1, seconds: 20 });
  const round = game.currentRound();
  const correct = round.correctIndex;
  const wrong = (correct + 1) % round.options.length;

  game.submitAnswer(anna, correct);
  setClock(10000);
  game.submitAnswer(luca, correct);
  setClock(15000);
  game.submitAnswer(giulia, wrong);

  assert.equal(game.finishQuestion(), true);
  assert.equal(game.phase, PHASES.REVEAL);
  assert.equal(game.finishQuestion(), false);

  const players = game.players;
  assert.equal(players.get(anna).score, 1000);
  assert.equal(players.get(luca).score, 750);
  assert.equal(players.get(giulia).score, 0);

  const host = game.hostState();
  assert.equal(host.correctIndex, correct);
  assert.equal(host.counts[correct], 2);
  assert.equal(host.counts[wrong], 1);
  assert.equal(host.standings[0].name, 'Anna');
  assert.equal(host.standings[0].delta, 1000);
  assert.equal(host.standings[1].name, 'Luca');
  assert.equal(host.standings[2].name, 'Giulia');
});

test('a correct answer at the buzzer gets only the base points', () => {
  const { game, setClock } = createGame();
  const [anna] = joinPlayers(game, ['Anna']);
  game.startGame({ count: 1, seconds: 20 });
  const correct = game.currentRound().correctIndex;
  setClock(20000);
  game.submitAnswer(anna, correct);
  game.finishQuestion();
  assert.equal(game.players.get(anna).score, 500);
});

test('reveal and final snapshots include standings, player reveal includes own result', () => {
  const { game } = createGame();
  const [anna, luca] = joinPlayers(game, ['Anna', 'Luca']);
  game.startGame({ count: 2, seconds: 20 });
  const round = game.currentRound();
  const wrong = (round.correctIndex + 1) % round.options.length;
  game.submitAnswer(anna, round.correctIndex);
  game.submitAnswer(luca, wrong);
  game.finishQuestion();

  const lucaReveal = game.playerState(luca);
  assert.equal(lucaReveal.phase, PHASES.REVEAL);
  assert.equal(lucaReveal.correct, false);
  assert.equal(lucaReveal.delta, 0);
  assert.equal(lucaReveal.yourAnswer, wrong);
  assert.equal(lucaReveal.correctIndex, round.correctIndex);
  assert.equal(lucaReveal.you.rank, 2);
  assert.equal(lucaReveal.standings.length, 2);

  const annaReveal = game.playerState(anna);
  assert.equal(annaReveal.correct, true);
  assert.equal(annaReveal.delta, 1000);
  assert.equal(annaReveal.you.rank, 1);

  assert.equal(game.next().phase, PHASES.QUESTION);
  assert.equal(game.phase, PHASES.QUESTION);

  game.finishQuestion();
  const final = game.next();
  assert.equal(final.ok, true);
  assert.equal(final.phase, PHASES.FINAL);
  assert.equal(game.next().ok, false);

  const hostFinal = game.hostState();
  assert.equal(hostFinal.phase, PHASES.FINAL);
  assert.deepEqual(
    hostFinal.standings.map((player) => [player.rank, player.name]),
    [
      [1, 'Anna'],
      [2, 'Luca'],
    ],
  );

  const playerFinal = game.playerState(luca);
  assert.equal(playerFinal.phase, PHASES.FINAL);
  assert.equal(playerFinal.you.rank, 2);
  assert.equal(playerFinal.standings[0].name, 'Anna');
});

test('allConnectedAnswered ignores disconnected players', () => {
  const { game } = createGame();
  const [anna, luca] = joinPlayers(game, ['Anna', 'Luca']);
  game.startGame({ count: 1, seconds: 20 });
  const correct = game.currentRound().correctIndex;

  assert.equal(game.allConnectedAnswered(), false);
  game.submitAnswer(anna, correct);
  assert.equal(game.allConnectedAnswered(), false);

  game.setConnected(luca, false);
  assert.equal(game.allConnectedAnswered(), true);

  game.setConnected(luca, true);
  assert.equal(game.allConnectedAnswered(), false);
  game.submitAnswer(luca, correct);
  assert.equal(game.allConnectedAnswered(), true);
});

test('unanswered players score zero and are counted in nobody option', () => {
  const { game } = createGame();
  const [anna, luca] = joinPlayers(game, ['Anna', 'Luca']);
  game.startGame({ count: 1, seconds: 20 });
  const correct = game.currentRound().correctIndex;
  game.submitAnswer(anna, correct);
  game.finishQuestion();
  assert.equal(game.players.get(luca).score, 0);
  assert.equal(game.players.get(luca).answerIndex, null);
  const host = game.hostState();
  assert.equal(host.standings.find((player) => player.name === 'Luca').answerIndex, null);
  assert.equal(game.playerState(luca).correct, false);
});

test('tie-break is alphabetical when scores are equal', () => {
  const { game } = createGame();
  joinPlayers(game, ['Zoe', 'Bea', 'Marco']);
  game.startGame({ count: 1, seconds: 20 });
  game.finishQuestion();
  assert.deepEqual(
    game.hostState().standings.map((player) => player.name),
    ['Bea', 'Marco', 'Zoe'],
  );
});

test('reset returns to lobby, clears scores and drops disconnected players', () => {
  const { game } = createGame();
  const [anna, luca] = joinPlayers(game, ['Anna', 'Luca']);
  game.startGame({ count: 1, seconds: 20 });
  game.submitAnswer(anna, game.currentRound().correctIndex);
  game.finishQuestion();
  game.next();

  game.setConnected(luca, false);
  const reset = game.reset();
  assert.equal(reset.ok, true);
  assert.equal(game.phase, PHASES.LOBBY);
  assert.equal(game.rounds.length, 0);
  assert.equal(game.players.has(luca), false);
  assert.equal(game.players.get(anna).score, 0);
  assert.equal(game.players.get(anna).delta, 0);
  assert.equal(game.players.get(anna).answerIndex, null);
  assert.equal(game.hostState().phase, PHASES.LOBBY);
});

test('starting a second game reuses players and reshuffles', () => {
  const { game } = createGame();
  const [anna] = joinPlayers(game, ['Anna']);
  game.startGame({ count: 1, seconds: 20 });
  game.submitAnswer(anna, game.currentRound().correctIndex);
  game.finishQuestion();
  game.next();
  game.reset();
  const second = game.startGame({ count: 2, seconds: 30 });
  assert.equal(second.ok, true);
  assert.equal(game.players.get(anna).score, 0);
  assert.equal(game.rounds.length, 2);
  assert.equal(game.timeLimitMs, 30000);
  assert.equal(game.hostState().phase, PHASES.QUESTION);
  assert.equal(game.playerState(anna).phase, PHASES.QUESTION);
});

test('constructor requires a question generator function', () => {
  assert.throws(() => new QuizGame({}), /generator/i);
  assert.throws(() => new QuizGame({ generateQuestions: [] }), /generator/i);
});
