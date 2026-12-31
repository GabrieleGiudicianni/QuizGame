'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { QuestionGenerator, DEFAULT_QUESTION_COUNT } = require('../src/generator');
const { FAMILIES, toRoman, isPrime, isValidCandidate } = require('../src/generator-families');

function tempHistoryFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quizgame-history-'));
  return { dir, file: path.join(dir, 'nested', 'history.json') };
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function assertValidQuestion(question) {
  assert.equal(typeof question.category, 'string');
  assert.ok(question.category.trim().length > 0, 'category must not be empty');
  assert.equal(typeof question.text, 'string');
  assert.ok(question.text.trim().length > 0, 'text must not be empty');
  assert.ok(Array.isArray(question.options));
  assert.equal(question.options.length, 4);
  assert.equal(new Set(question.options).size, 4, `duplicate options in: ${question.text}`);
  assert.ok(question.options.every((option) => typeof option === 'string' && option.trim().length > 0));
  assert.ok(Number.isInteger(question.correct));
  assert.ok(question.correct >= 0 && question.correct < 4);
}

test('toRoman converts numbers correctly', () => {
  assert.equal(toRoman(1), 'I');
  assert.equal(toRoman(4), 'IV');
  assert.equal(toRoman(9), 'IX');
  assert.equal(toRoman(14), 'XIV');
  assert.equal(toRoman(40), 'XL');
  assert.equal(toRoman(49), 'XLIX');
  assert.equal(toRoman(90), 'XC');
  assert.equal(toRoman(99), 'XCIX');
  assert.equal(toRoman(2024), 'MMXXIV');
  assert.equal(toRoman(3999), 'MMMCMXCIX');
});

test('isPrime handles small and larger numbers', () => {
  for (const prime of [2, 3, 5, 7, 11, 97, 149]) assert.equal(isPrime(prime), true, `${prime}`);
  for (const composite of [0, 1, 4, 9, 15, 100, 150]) assert.equal(isPrime(composite), false, `${composite}`);
});

test('every question family generates valid, blocked-aware candidates', () => {
  const random = mulberry32(12345);
  for (const family of FAMILIES) {
    for (let round = 0; round < 40; round += 1) {
      const candidate = family.generate({ random, isBlocked: () => false });
      assert.ok(candidate, `${family.name} returned null`);
      assert.equal(isValidCandidate(candidate), true, `${family.name}: ${JSON.stringify(candidate)}`);
      assert.equal(typeof candidate.key, 'string');
      assert.ok(candidate.key.length > 0);
    }
  }
});

test('families respect the isBlocked callback', () => {
  const random = mulberry32(777);
  const blocked = new Set();
  for (const family of FAMILIES) {
    for (let round = 0; round < 15; round += 1) {
      const candidate = family.generate({ random, isBlocked: (key) => blocked.has(key) });
      assert.ok(candidate);
      assert.equal(blocked.has(candidate.key), false, `${family.name} ignored a blocked key`);
      blocked.add(candidate.key);
    }
  }
});

test('QuestionGenerator produces valid unique questions and covers all categories', () => {
  const generator = new QuestionGenerator({ random: mulberry32(2027) });
  const questions = generator.generate(20);
  assert.equal(questions.length, 20);
  questions.forEach(assertValidQuestion);
  const categories = new Set(questions.map((question) => question.category));
  const expectedCategories = [
    'Logica',
    'Geografia',
    'Cultura',
    'Geometria',
    'Storia',
    'Cinema',
    'Musica',
    'Sport',
    'Scienza',
    'Letteratura',
    'Attualità',
  ];
  for (const expected of expectedCategories) {
    assert.ok(categories.has(expected), `missing category ${expected}`);
  }
  for (const removed of ['Calcolo', 'Tempo', 'Parole', 'Misure']) {
    assert.equal(categories.has(removed), false, `removed category should not appear: ${removed}`);
  }
  assert.equal(new Set(questions.map((question) => question.text)).size, 20);
});

test('trivia datasets are internally consistent', () => {
  const data = require('../src/trivia-data');
  const unique = (items, label, keyFn = (item) => item) => {
    const seen = new Set();
    for (const item of items) {
      const value = keyFn(item);
      assert.equal(seen.has(value), false, `${label}: duplicate ${value}`);
      seen.add(value);
    }
  };
  unique(data.STORIA_EVENTI, 'storia eventi', (item) => item.id);
  unique(data.STORIA_PERSONAGGI, 'storia personaggi', (item) => item.id);
  unique(data.FILM, 'film', (item) => item.id);
  unique(data.CANZONI, 'canzoni', (item) => item.id);
  unique(data.MONDIALI_CALCIO, 'mondiali', (item) => item.year);
  unique(data.OLIMPIADI, 'olimpiadi', (item) => `${item.season}:${item.year}`);
  unique(data.SPORT_IMPRESE, 'sport imprese', (item) => item.id);
  unique(data.ELEMENTI, 'elementi', (item) => item.name);
  unique(data.ELEMENTI, 'simboli', (item) => item.symbol);
  unique(data.UNITA, 'unita', (item) => item.unit);
  unique(data.SCIENZIATI, 'scienziati', (item) => item.id);
  unique(data.OPERE, 'opere', (item) => item.id);
  unique(data.PERSONAGGI, 'personaggi', (item) => item.id);
  unique(data.VALUTE, 'valute', (item) => item.country);
  unique(data.ORGANIZZAZIONI, 'organizzazioni', (item) => item.id);

  const workTitles = new Set(data.OPERE.map((item) => item.title));
  for (const character of data.PERSONAGGI) {
    assert.ok(workTitles.has(character.work), `unknown work for ${character.character}`);
  }
  for (const [label, facts] of [
    ['sport', data.SPORT_FATTI],
    ['scienza', data.SCIENZA_FATTI],
    ['attualita', data.ATTUALITA_FATTI],
  ]) {
    unique(facts, label, (item) => item.id);
    for (const fact of facts) {
      assert.equal(fact.distractors.length, 3, `${label}/${fact.id} distractors`);
      assert.equal(new Set([fact.answer, ...fact.distractors]).size, 4, `${label}/${fact.id} options`);
    }
  }
});

test('QuestionGenerator default count is 20 and long batches are valid', () => {
  const generator = new QuestionGenerator({ random: mulberry32(1) });
  const questions = generator.generate(undefined);
  assert.equal(questions.length, DEFAULT_QUESTION_COUNT);
  questions.forEach(assertValidQuestion);
});

test('consecutive games do not repeat the same question until the recent pool fills', () => {
  const generator = new QuestionGenerator({ random: mulberry32(99) });
  const batches = [generator.generate(20), generator.generate(20), generator.generate(20)];
  const signatures = new Set();
  for (const batch of batches) {
    batch.forEach(assertValidQuestion);
    for (const question of batch) {
      const signature = `${question.text}|${[...question.options].sort().join('|')}`;
      assert.equal(signatures.has(signature), false, `repeated question: ${question.text}`);
      signatures.add(signature);
    }
  }
});

test('same seed produces the same sequence of questions', () => {
  const first = new QuestionGenerator({ random: mulberry32(42) }).generate(15);
  const second = new QuestionGenerator({ random: mulberry32(42) }).generate(15);
  assert.deepEqual(first, second);
});

test('a very long session keeps generating valid questions without duplicates inside a batch', () => {
  const generator = new QuestionGenerator({ random: mulberry32(5) });
  for (let game = 0; game < 8; game += 1) {
    const questions = generator.generate(25);
    assert.equal(questions.length, 25);
    questions.forEach(assertValidQuestion);
    const texts = new Set(questions.map((question) => question.text));
    assert.equal(texts.size, 25, `duplicate text inside batch ${game}`);
  }
});

test('history persists across restarts so later games never reuse earlier questions', () => {
  const { dir, file } = tempHistoryFile();
  try {
    const signatures = new Set();
    const collect = (questions) => {
      for (const question of questions) {
        const signature = `${question.text}|${[...question.options].sort().join('|')}`;
        assert.equal(signatures.has(signature), false, `repeated question after restart: ${question.text}`);
        signatures.add(signature);
      }
    };

    for (let game = 0; game < 5; game += 1) {
      // A brand new instance simulates a server restart before every game.
      const generator = new QuestionGenerator({ random: mulberry32(1000 + game), historyFile: file });
      const questions = generator.generate(20);
      assert.equal(questions.length, 20);
      questions.forEach(assertValidQuestion);
      collect(questions);
    }
    assert.equal(fs.existsSync(file), true, 'history file should be created');
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(saved.seenKeys.length, 100);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a missing or corrupted history file does not break generation', () => {
  const { dir, file } = tempHistoryFile();
  try {
    const missing = new QuestionGenerator({ random: mulberry32(7), historyFile: file });
    assert.equal(missing.generate(5).length, 5);

    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{not valid json', 'utf8');
    const corrupted = new QuestionGenerator({ random: mulberry32(7), historyFile: file });
    const questions = corrupted.generate(5);
    assert.equal(questions.length, 5);
    questions.forEach(assertValidQuestion);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('when fresh questions run out the generator falls back without duplicates inside a game', () => {
  const pool = ['Alfa', 'Beta', 'Gamma', 'Delta', 'Epsilon'];
  const tinyFamily = {
    name: 'tiny',
    generate({ random, isBlocked }) {
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const index = Math.floor(random() * pool.length);
        const key = `tiny:${index}`;
        if (isBlocked(key)) continue;
        const word = pool[index];
        return {
          key,
          category: 'Test',
          text: `Domanda ${word}?`,
          correct: word,
          distractors: ['Uno', 'Due', 'Tre'],
        };
      }
      return null;
    },
  };

  const generator = new QuestionGenerator({
    random: mulberry32(3),
    families: [tinyFamily],
    historyFile: null,
  });

  const first = generator.generate(3);
  assert.equal(first.length, 3);
  assert.equal(new Set(first.map((question) => question.text)).size, 3);

  // Only 2 fresh questions remain, the third one has to reuse an earlier one (but not twice in this game).
  const second = generator.generate(3);
  assert.equal(second.length, 3);
  const secondTexts = second.map((question) => question.text);
  assert.equal(new Set(secondTexts).size, 3);
  const firstTexts = new Set(first.map((question) => question.text));
  const fresh = secondTexts.filter((text) => !firstTexts.has(text));
  assert.equal(fresh.length, 2);
});
