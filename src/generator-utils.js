'use strict';

function randInt(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

function pick(random, items) {
  return items[Math.floor(random() * items.length)];
}

function shuffle(items, random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function sampleDistractors(random, pool, correct, count = 3) {
  const seen = new Set([correct]);
  const result = [];
  let guard = 0;
  while (result.length < count && guard < count * 40) {
    guard += 1;
    const value = pick(random, pool);
    if (seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  for (const value of pool) {
    if (result.length >= count) break;
    if (seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result;
}

function numericPool(random, correct, { spread = 12, min = 0 } = {}) {
  const seen = new Set([correct]);
  const result = [];
  let guard = 0;
  const range = Math.max(1, spread);
  while (result.length < 3 && guard < 300) {
    guard += 1;
    const delta = randInt(random, 1, range);
    const value = random() < 0.5 ? correct - delta : correct + delta;
    if (value < min || seen.has(value)) continue;
    seen.add(value);
    result.push(String(value));
  }
  return result;
}

function makeNumeric(random, { key, category, text, correct, preferred = [], spread = 12, min = 0 }) {
  const correctText = String(correct);
  const distractors = [];
  const add = (value) => {
    const textValue = String(value);
    if (distractors.length >= 3) return;
    if (textValue === correctText || distractors.includes(textValue)) return;
    distractors.push(textValue);
  };
  for (const value of preferred) add(value);
  for (const value of numericPool(random, Number(correct), { spread, min })) add(value);
  let delta = 1;
  while (distractors.length < 3) {
    add(Number(correct) + delta);
    add(Number(correct) - delta);
    delta += 1;
  }
  return { key, category, text, correct: correctText, distractors };
}

function formatYear(year) {
  return year < 0 ? `${-year} a.C.` : String(year);
}

function yearDistractors(random, year, spread = 6) {
  const seen = new Set([year]);
  const result = [];
  const add = (candidate) => {
    if (result.length >= 3) return;
    if (candidate === 0 || seen.has(candidate)) return;
    if (year < 0 && candidate >= 0) return;
    if (year > 0 && candidate <= 0) return;
    seen.add(candidate);
    result.push(formatYear(candidate));
  };
  let guard = 0;
  while (result.length < 3 && guard < 200) {
    guard += 1;
    const delta = randInt(random, 1, spread);
    const candidate = random() < 0.5 ? year - delta : year + delta;
    add(candidate);
  }
  let delta = spread + 1;
  while (result.length < 3) {
    add(year + delta);
    add(year - delta);
    delta += 1;
  }
  return result;
}

function makeYear(random, { key, category, text, year, spread = 6 }) {
  return {
    key,
    category,
    text,
    correct: formatYear(year),
    distractors: yearDistractors(random, year, spread),
  };
}

function isValidCandidate(candidate) {
  if (!candidate || typeof candidate.key !== 'string' || !candidate.key) return false;
  if (typeof candidate.category !== 'string' || !candidate.category) return false;
  if (typeof candidate.text !== 'string' || !candidate.text) return false;
  if (typeof candidate.correct !== 'string' || !candidate.correct) return false;
  if (!Array.isArray(candidate.distractors) || candidate.distractors.length !== 3) return false;
  const options = [candidate.correct, ...candidate.distractors];
  return options.every((option) => typeof option === 'string' && option.trim().length > 0) && new Set(options).size === 4;
}

function tryBuild(isBlocked, builder) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const candidate = builder();
    if (isValidCandidate(candidate) && !isBlocked(candidate.key)) return candidate;
  }
  return null;
}

module.exports = {
  randInt,
  pick,
  shuffle,
  sampleDistractors,
  numericPool,
  makeNumeric,
  formatYear,
  yearDistractors,
  makeYear,
  isValidCandidate,
  tryBuild,
};
