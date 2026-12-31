'use strict';

const DATA = require('./generator-data');
const {
  randInt,
  pick,
  shuffle,
  sampleDistractors,
  makeNumeric,
  isValidCandidate,
  tryBuild,
} = require('./generator-utils');
const { TRIVIA_FAMILIES } = require('./trivia-families');

// ---------- Domain helpers ----------

const ROMAN_TABLE = [
  [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
  [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
];

function toRoman(number) {
  let remaining = number;
  let result = '';
  for (const [value, symbol] of ROMAN_TABLE) {
    while (remaining >= value) {
      result += symbol;
      remaining -= value;
    }
  }
  return result;
}

function isPrime(value) {
  if (!Number.isInteger(value) || value < 2) return false;
  for (let divisor = 2; divisor * divisor <= value; divisor += 1) {
    if (value % divisor === 0) return false;
  }
  return true;
}

const ROMAN_POOL = Array.from({ length: 120 }, (_, index) => toRoman(index + 1));
const PRIMES = [];
const COMPOSITES = [];
for (let value = 2; value <= 150; value += 1) {
  if (isPrime(value)) PRIMES.push(String(value));
  else if (value >= 4) COMPOSITES.push(String(value));
}

// ---------- Families ----------

const successioniFamily = {
  name: 'successioni',
  generate(ctx) {
    return tryBuild(ctx.isBlocked, () => {
      const { random } = ctx;
      const variant = randInt(random, 0, 3);
      const series = (start, step, count = 4) => Array.from({ length: count }, (_, index) => start + index * step);
      if (variant === 0) {
        const step = randInt(random, 2, 12) * (random() < 0.25 ? -1 : 1);
        const start = step > 0 ? randInt(random, 2, 25) : randInt(random, 50, 90);
        const next = start + 4 * step;
        return makeNumeric(random, { key: `seq:add:${start}:${step}`, category: 'Logica', text: `Quale numero completa la serie: ${series(start, step).join(', ')}, ?`, correct: next, preferred: [next + step, next - step, next + 1], spread: Math.abs(step) + 3, min: 1 });
      }
      if (variant === 1) {
        const ratio = pick(random, [2, 3]);
        const start = randInt(random, 1, 4);
        const terms = [0, 1, 2, 3].map((index) => start * ratio ** index);
        const next = start * ratio ** 4;
        return makeNumeric(random, { key: `seq:geo:${start}:${ratio}`, category: 'Logica', text: `Quale numero completa la serie: ${terms.join(', ')}, ?`, correct: next, preferred: [next + ratio, next - ratio, next * 2], spread: Math.max(4, Math.round(next * 0.3)), min: 1 });
      }
      if (variant === 2) {
        const start = randInt(random, 1, 15);
        const terms = [start, start + 2, start + 5, start + 9];
        const next = start + 14;
        return makeNumeric(random, { key: `seq:grow:${start}`, category: 'Logica', text: `Quale numero completa la serie: ${terms.join(', ')}, ?`, correct: next, preferred: [next + 5, next + 4, next - 1], spread: 8, min: 1 });
      }
      const n = randInt(random, 1, 7);
      const terms = [0, 1, 2, 3].map((offset) => (n + offset) ** 2);
      const next = (n + 4) ** 2;
      return makeNumeric(random, { key: `seq:sq:${n}`, category: 'Logica', text: `Quale numero completa la serie: ${terms.join(', ')}, ?`, correct: next, preferred: [next + 2 * n + 1, next - (2 * n + 1), next + 2], spread: 2 * n + 6, min: 1 });
    });
  },
};

const equazioniFamily = {
  name: 'equazioni',
  generate(ctx) {
    return tryBuild(ctx.isBlocked, () => {
      const { random } = ctx;
      const variant = randInt(random, 0, 3);
      if (variant === 0) {
        const x = randInt(random, 2, 30);
        const a = randInt(random, 2, 20);
        return makeNumeric(random, { key: `eq:add:${x}:${a}`, category: 'Logica', text: `Se x + ${a} = ${x + a}, quanto vale x?`, correct: x, spread: Math.max(4, Math.round(x * 0.4)), min: 1 });
      }
      if (variant === 1) {
        const a = randInt(random, 2, 9);
        const x = randInt(random, 2, 12);
        return makeNumeric(random, { key: `eq:mul:${a}:${x}`, category: 'Logica', text: `Se ${a} × x = ${a * x}, quanto vale x?`, correct: x, spread: Math.max(4, Math.round(x * 0.4)), min: 1 });
      }
      if (variant === 2) {
        const x = randInt(random, 2, 25);
        return makeNumeric(random, { key: `eq:double:${x}`, category: 'Logica', text: `Il doppio di un numero è ${2 * x}. Qual è il numero?`, correct: x, spread: Math.max(4, Math.round(x * 0.4)), min: 1 });
      }
      const a = randInt(random, 2, 9);
      const q = randInt(random, 2, 12);
      return makeNumeric(random, { key: `eq:div:${a}:${q}`, category: 'Logica', text: `Se x : ${a} = ${q}, quanto vale x?`, correct: a * q, preferred: [a + q, a * q + a, a * q - a], spread: Math.max(4, Math.round(a * q * 0.3)), min: 1 });
    });
  },
};

const geografiaFamily = {
  name: 'geografia',
  generate(ctx) {
    return tryBuild(ctx.isBlocked, () => {
      const { random } = ctx;
      const mode = randInt(random, 0, 3);
      const countryPool = DATA.COUNTRY_CAPITALS.map(([country]) => country);
      const capitalPool = DATA.COUNTRY_CAPITALS.map(([, capital]) => capital);
      const regionPool = DATA.REGION_CAPITALS.map(([region]) => region);
      const regionalCapitalPool = DATA.REGION_CAPITALS.map(([, capital]) => capital);
      if (mode === 0) {
        const [country, capital] = pick(random, DATA.COUNTRY_CAPITALS);
        return { key: `geo:capital:${country}`, category: 'Geografia', text: `Qual è la capitale di ${country}?`, correct: capital, distractors: sampleDistractors(random, capitalPool, capital) };
      }
      if (mode === 1) {
        const [country, capital] = pick(random, DATA.COUNTRY_CAPITALS);
        return { key: `geo:country:${country}`, category: 'Geografia', text: `Di quale Paese è la capitale ${capital}?`, correct: country, distractors: sampleDistractors(random, countryPool, country) };
      }
      if (mode === 2) {
        const [region, capital] = pick(random, DATA.REGION_CAPITALS);
        return { key: `geo:region-capital:${region}`, category: 'Geografia', text: `Qual è il capoluogo della regione ${region}?`, correct: capital, distractors: sampleDistractors(random, regionalCapitalPool, capital) };
      }
      const [region, capital] = pick(random, DATA.REGION_CAPITALS);
      return { key: `geo:capital-region:${capital}`, category: 'Geografia', text: `In quale regione si trova la città di ${capital}?`, correct: region, distractors: sampleDistractors(random, regionPool, region) };
    });
  },
};

const romaniFamily = {
  name: 'romani',
  generate(ctx) {
    return tryBuild(ctx.isBlocked, () => {
      const { random } = ctx;
      const number = randInt(random, 4, 99);
      if (random() < 0.5) {
        const correct = toRoman(number);
        return { key: `roman:to:${number}`, category: 'Cultura', text: `Come si scrive ${number} in numeri romani?`, correct, distractors: sampleDistractors(random, ROMAN_POOL, correct) };
      }
      return makeNumeric(random, { key: `roman:from:${number}`, category: 'Cultura', text: `A quale numero corrisponde ${toRoman(number)}?`, correct: number, preferred: [number + 1, number - 1, number + 10], spread: 8, min: 1 });
    });
  },
};

const numeriFamily = {
  name: 'numeri',
  generate(ctx) {
    return tryBuild(ctx.isBlocked, () => {
      const { random } = ctx;
      const variant = randInt(random, 0, 2);
      if (variant === 0) {
        const correct = pick(random, PRIMES);
        const distractors = sampleDistractors(random, COMPOSITES, correct);
        return { key: `numbers:prime:${[correct, ...distractors].sort().join(',')}`, category: 'Logica', text: 'Quale di questi numeri è primo?', correct, distractors };
      }
      if (variant === 1) {
        const correct = pick(random, COMPOSITES);
        const distractors = sampleDistractors(random, PRIMES, correct);
        return { key: `numbers:not-prime:${[correct, ...distractors].sort().join(',')}`, category: 'Logica', text: 'Quale di questi numeri NON è primo?', correct, distractors };
      }
      const divisor = pick(random, [3, 4, 6, 7, 8, 9, 11]);
      const multiplier = randInt(random, 3, Math.floor(140 / divisor));
      const correct = String(divisor * multiplier);
      const pool = [];
      for (let value = 10; value <= 150; value += 1) {
        if (value % divisor !== 0) pool.push(String(value));
      }
      const distractors = sampleDistractors(random, pool, correct);
      return { key: `numbers:multiple:${divisor}:${[correct, ...distractors].sort().join(',')}`, category: 'Logica', text: `Quale di questi numeri è divisibile per ${divisor}?`, correct, distractors };
    });
  },
};

const geometriaFamily = {
  name: 'geometria',
  generate(ctx) {
    return tryBuild(ctx.isBlocked, () => {
      const { random } = ctx;
      const variant = randInt(random, 0, 3);
      if (variant === 0) {
        const first = randInt(random, 3, 20);
        const second = randInt(random, 3, 20);
        if (first === second) return null;
        const base = Math.min(first, second);
        const height = Math.max(first, second);
        return makeNumeric(random, { key: `geo:rect:${base}:${height}`, category: 'Geometria', text: `Qual è l'area di un rettangolo con base ${base} cm e altezza ${height} cm? (in cm²)`, correct: base * height, preferred: [2 * (base + height), base + height, base * height + base, base * height - height], spread: 18, min: 1 });
      }
      if (variant === 1) {
        const side = randInt(random, 3, 20);
        if (side === 4) return null;
        return makeNumeric(random, { key: `geo:square:${side}`, category: 'Geometria', text: `Qual è il perimetro di un quadrato con il lato di ${side} cm? (in cm)`, correct: 4 * side, preferred: [side * side, 2 * side, side + 4, 3 * side], spread: 8, min: 1 });
      }
      if (variant === 2) {
        const base = randInt(random, 2, 10) * 2;
        const height = randInt(random, 3, 20);
        const correct = (base * height) / 2;
        return makeNumeric(random, { key: `geo:tri:${base}:${height}`, category: 'Geometria', text: `Qual è l'area di un triangolo con base ${base} cm e altezza ${height} cm? (in cm²)`, correct, preferred: [base * height, base + height, 2 * (base + height), correct + base], spread: 15, min: 1 });
      }
      const firstAngle = randInt(random, 30, 80);
      const secondAngle = randInt(random, 30, 80);
      const angleA = Math.min(firstAngle, secondAngle);
      const angleB = Math.max(firstAngle, secondAngle);
      const third = 180 - angleA - angleB;
      if (third < 20 || third === angleA || third === angleB) return null;
      return makeNumeric(random, { key: `geo:angles:${angleA}:${angleB}`, category: 'Geometria', text: `In un triangolo due angoli misurano ${angleA}° e ${angleB}°. Quanto misura il terzo angolo, in gradi?`, correct: third, preferred: [180 - angleA, 180 - angleB, angleA + angleB, third + 10, third - 10], spread: 12, min: 1 });
    });
  },
};

const FAMILIES = [
  successioniFamily,
  equazioniFamily,
  geografiaFamily,
  romaniFamily,
  numeriFamily,
  geometriaFamily,
  ...TRIVIA_FAMILIES,
];

module.exports = {
  FAMILIES,
  toRoman,
  isPrime,
  isValidCandidate,
  shuffle,
  randInt,
  pick,
  sampleDistractors,
};
