'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { FAMILIES, isValidCandidate, shuffle } = require('./generator-families');

const DEFAULT_QUESTION_COUNT = 20;
const RECENT_TEXT_LIMIT = 60;

function finalizeQuestion(candidate, random) {
  const options = shuffle([candidate.correct, ...candidate.distractors], random);
  return {
    category: candidate.category,
    text: candidate.text,
    options,
    correct: options.indexOf(candidate.correct),
  };
}

class QuestionGenerator {
  constructor({
    random = Math.random,
    families = FAMILIES,
    historyFile = null,
    recentTextLimit = RECENT_TEXT_LIMIT,
  } = {}) {
    if (typeof random !== 'function') throw new Error('random must be a function');
    if (!Array.isArray(families) || families.length === 0) {
      throw new Error('At least one question family is required');
    }
    this.random = random;
    this.families = families;
    this.historyFile = historyFile;
    this.recentTextLimit = Math.max(0, recentTextLimit);
    this.seenKeys = new Set();
    this.recentTexts = [];
    this.recentTextSet = new Set();
    if (this.historyFile) this.loadHistory();
  }

  loadHistory() {
    try {
      if (!fs.existsSync(this.historyFile)) return;
      const parsed = JSON.parse(fs.readFileSync(this.historyFile, 'utf8'));
      if (parsed && Array.isArray(parsed.seenKeys)) {
        for (const key of parsed.seenKeys) {
          if (typeof key === 'string' && key) this.seenKeys.add(key);
        }
      }
      if (parsed && Array.isArray(parsed.recentTexts)) {
        for (const text of parsed.recentTexts) {
          if (typeof text !== 'string' || this.recentTextSet.has(text)) continue;
          this.recentTexts.push(text);
          this.recentTextSet.add(text);
        }
        while (this.recentTexts.length > this.recentTextLimit) {
          this.recentTextSet.delete(this.recentTexts.shift());
        }
      }
    } catch (error) {
      console.warn(`Unable to read history file ${this.historyFile}: ${error.message}`);
      this.seenKeys = new Set();
      this.recentTexts = [];
      this.recentTextSet = new Set();
    }
  }

  saveHistory() {
    if (!this.historyFile) return;
    try {
      const payload = JSON.stringify({
        seenKeys: [...this.seenKeys],
        recentTexts: this.recentTexts,
      });
      fs.mkdirSync(path.dirname(this.historyFile), { recursive: true });
      fs.writeFileSync(this.historyFile, payload, 'utf8');
    } catch (error) {
      console.warn(`Unable to write history file ${this.historyFile}: ${error.message}`);
    }
  }

  generate(count = DEFAULT_QUESTION_COUNT) {
    const requested = Number(count);
    const total = Number.isFinite(requested) && requested > 0 ? Math.max(1, Math.floor(requested)) : DEFAULT_QUESTION_COUNT;
    const result = [];
    const batchKeys = new Set();
    const batchTexts = new Set();
    let attempts = 0;
    let queue = [];
    let relaxHistory = false;

    const tryFill = (maxAttempts) => {
      while (result.length < total && attempts < maxAttempts) {
        attempts += 1;
        if (queue.length === 0) queue = shuffle(this.families, this.random);
        const family = queue.shift();
        const candidate = family.generate({
          random: this.random,
          isBlocked: (key) => batchKeys.has(key) || (!relaxHistory && this.seenKeys.has(key)),
        });
        if (!candidate || !isValidCandidate(candidate)) continue;
        if (batchKeys.has(candidate.key) || batchTexts.has(candidate.text)) continue;
        if (!relaxHistory && this.recentTextSet.has(candidate.text)) continue;
        batchKeys.add(candidate.key);
        batchTexts.add(candidate.text);
        result.push(candidate);
      }
    };

    tryFill(total * 80 + 300);
    if (result.length < total) {
      // All fresh combinations are exhausted: reuse old ones, still without duplicates within this game.
      relaxHistory = true;
      queue = [];
      attempts = 0;
      tryFill(total * 80 + 300);
    }
    if (result.length < total) {
      throw new Error(`Unable to generate ${total} questions`);
    }

    for (const candidate of result) {
      this.seenKeys.add(candidate.key);
      if (this.recentTextLimit > 0) {
        this.recentTexts.push(candidate.text);
        this.recentTextSet.add(candidate.text);
        while (this.recentTexts.length > this.recentTextLimit) {
          this.recentTextSet.delete(this.recentTexts.shift());
        }
      }
    }
    this.saveHistory();
    return result.map((candidate) => finalizeQuestion(candidate, this.random));
  }
}

module.exports = {
  QuestionGenerator,
  DEFAULT_QUESTION_COUNT,
  RECENT_TEXT_LIMIT,
  finalizeQuestion,
};
