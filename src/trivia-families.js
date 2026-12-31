'use strict';

const D = require('./trivia-data');
const {
  randInt,
  pick,
  sampleDistractors,
  makeYear,
  makeNumeric,
  formatYear,
  tryBuild,
} = require('./generator-utils');

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function fromFact(category, prefix, fact) {
  return {
    key: `${prefix}:${fact.id}`,
    category,
    text: fact.question,
    correct: fact.answer,
    distractors: [...fact.distractors],
  };
}

function countBy(items, keyFn) {
  const counts = new Map();
  for (const item of items) {
    const key = keyFn(item);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

// ---------- Storia ----------

const STORIA_EVENT_YEARS = countBy(D.STORIA_EVENTI, (item) => item.year);
const STORIA_UNIQUE_EVENTS = D.STORIA_EVENTI.filter((item) => STORIA_EVENT_YEARS.get(item.year) === 1);
const STORIA_PEOPLE = [...new Set(D.STORIA_PERSONAGGI.map((item) => item.person))];

const storiaFamily = {
  name: 'storia',
  generate(ctx) {
    return tryBuild(ctx.isBlocked, () => {
      const { random } = ctx;
      const mode = randInt(random, 0, 2);
      if (mode === 0) {
        const item = pick(random, D.STORIA_EVENTI);
        const participle = item.gender === 'f' ? 'avvenuta' : 'avvenuto';
        return makeYear(random, {
          key: `storia:anno:${item.id}`,
          category: 'Storia',
          text: `In che anno è ${participle} ${item.event}?`,
          year: item.year,
          spread: 6,
        });
      }
      if (mode === 1) {
        const item = pick(random, STORIA_UNIQUE_EVENTS);
        const pool = D.STORIA_EVENTI.filter((entry) => entry.year !== item.year).map((entry) => capitalize(entry.event));
        const correct = capitalize(item.event);
        return {
          key: `storia:evento:${item.id}`,
          category: 'Storia',
          text: `Quale evento è avvenuto nel ${formatYear(item.year)}?`,
          correct,
          distractors: sampleDistractors(random, pool, correct),
        };
      }
      const item = pick(random, D.STORIA_PERSONAGGI);
      return {
        key: `storia:personaggio:${item.id}`,
        category: 'Storia',
        text: `Chi ${item.clue}`,
        correct: item.person,
        distractors: sampleDistractors(random, STORIA_PEOPLE, item.person),
      };
    });
  },
};

// ---------- Cinema ----------

const DIRECTORS = [...new Set(D.FILM.map((item) => item.director))];
const ACTORS = [...new Set(D.FILM.filter((item) => item.actor).map((item) => item.actor))];
const FILMS_WITH_ACTOR = D.FILM.filter((item) => item.actor);

const cinemaFamily = {
  name: 'cinema',
  generate(ctx) {
    return tryBuild(ctx.isBlocked, () => {
      const { random } = ctx;
      const mode = randInt(random, 0, 3);
      if (mode === 0) {
        const film = pick(random, D.FILM);
        return {
          key: `cinema:regia:${film.id}`,
          category: 'Cinema',
          text: `Chi ha diretto il film "${film.title}"?`,
          correct: film.director,
          distractors: sampleDistractors(random, DIRECTORS, film.director),
        };
      }
      if (mode === 1) {
        const film = pick(random, D.FILM);
        return makeYear(random, {
          key: `cinema:anno:${film.id}`,
          category: 'Cinema',
          text: `In che anno è uscito il film "${film.title}"?`,
          year: film.year,
          spread: 6,
        });
      }
      if (mode === 2) {
        const film = pick(random, FILMS_WITH_ACTOR);
        return {
          key: `cinema:attore:${film.id}`,
          category: 'Cinema',
          text: `Quale attore è tra i protagonisti del film "${film.title}"?`,
          correct: film.actor,
          distractors: sampleDistractors(random, ACTORS, film.actor),
        };
      }
      const director = pick(random, DIRECTORS);
      const film = pick(random, D.FILM.filter((item) => item.director === director));
      const otherTitles = D.FILM.filter((item) => item.director !== director).map((item) => item.title);
      return {
        key: `cinema:film-di:${director}`,
        category: 'Cinema',
        text: `Quale di questi film è stato diretto da ${director}?`,
        correct: film.title,
        distractors: sampleDistractors(random, otherTitles, film.title),
      };
    });
  },
};

// ---------- Musica ----------

const ARTISTS = [...new Set(D.CANZONI.map((item) => item.artist))];

const musicaFamily = {
  name: 'musica',
  generate(ctx) {
    return tryBuild(ctx.isBlocked, () => {
      const { random } = ctx;
      const mode = randInt(random, 0, 2);
      if (mode === 0) {
        const song = pick(random, D.CANZONI);
        return {
          key: `musica:artista:${song.id}`,
          category: 'Musica',
          text: `Quale artista o gruppo canta "${song.title}"?`,
          correct: song.artist,
          distractors: sampleDistractors(random, ARTISTS, song.artist),
        };
      }
      if (mode === 1) {
        const song = pick(random, D.CANZONI);
        return makeYear(random, {
          key: `musica:anno:${song.id}`,
          category: 'Musica',
          text: `In che anno è uscita la canzone "${song.title}"?`,
          year: song.year,
          spread: 5,
        });
      }
      const artist = pick(random, ARTISTS);
      const song = pick(random, D.CANZONI.filter((item) => item.artist === artist));
      const otherTitles = D.CANZONI.filter((item) => item.artist !== artist).map((item) => item.title);
      return {
        key: `musica:canzone-di:${artist}`,
        category: 'Musica',
        text: `Quale di queste canzoni è di ${artist}?`,
        correct: song.title,
        distractors: sampleDistractors(random, otherTitles, song.title),
      };
    });
  },
};

// ---------- Sport ----------

const WORLD_CUP_WINNERS = [...new Set(D.MONDIALI_CALCIO.map((item) => item.winner))];
const OLYMPIC_CITIES = [...new Set(D.OLIMPIADI.map((item) => item.city))];
const OLYMPIC_EDITION_COUNTS = countBy(D.OLIMPIADI, (item) => `${item.season}|${item.city}`);
const UNIQUE_OLYMPIC_EDITIONS = D.OLIMPIADI.filter(
  (item) => OLYMPIC_EDITION_COUNTS.get(`${item.season}|${item.city}`) === 1,
);
const SPORT_PEOPLE = [...new Set(D.SPORT_IMPRESE.map((item) => item.person))];

const sportFamily = {
  name: 'sport',
  generate(ctx) {
    return tryBuild(ctx.isBlocked, () => {
      const { random } = ctx;
      const mode = randInt(random, 0, 4);
      if (mode === 0) {
        const item = pick(random, D.MONDIALI_CALCIO);
        return {
          key: `sport:mondiale:${item.year}`,
          category: 'Sport',
          text: `Chi ha vinto il Campionato mondiale di calcio del ${item.year}?`,
          correct: item.winner,
          distractors: sampleDistractors(random, WORLD_CUP_WINNERS, item.winner),
        };
      }
      if (mode === 1) {
        const item = pick(random, D.OLIMPIADI);
        return {
          key: `sport:olimpiadi:${item.season}:${item.year}`,
          category: 'Sport',
          text: `In quale città si sono svolte le Olimpiadi ${item.season} del ${item.year}?`,
          correct: item.city,
          distractors: sampleDistractors(random, OLYMPIC_CITIES, item.city),
        };
      }
      if (mode === 2) {
        const item = pick(random, UNIQUE_OLYMPIC_EDITIONS);
        return makeYear(random, {
          key: `sport:olimpiadi-anno:${item.season}:${item.city}`,
          category: 'Sport',
          text: `In che anno si sono svolte le Olimpiadi ${item.season} di ${item.city}?`,
          year: item.year,
          spread: 6,
        });
      }
      if (mode === 3) {
        const item = pick(random, D.SPORT_IMPRESE);
        return {
          key: `sport:impresa:${item.id}`,
          category: 'Sport',
          text: `Chi ${item.clue}`,
          correct: item.person,
          distractors: sampleDistractors(random, SPORT_PEOPLE, item.person),
        };
      }
      return fromFact('Sport', 'sport:fatto', pick(random, D.SPORT_FATTI));
    });
  },
};

// ---------- Scienza ----------

const ELEMENT_NAMES = D.ELEMENTI.map((item) => item.name);
const ELEMENT_SYMBOLS = D.ELEMENTI.map((item) => item.symbol);
const ORDINALS = ['primo', 'secondo', 'terzo', 'quarto', 'quinto', 'sesto', 'settimo', 'ottavo'];
const POSITIONS = ORDINALS.map((_, index) => `${index + 1}°`);
const UNITS = D.UNITA.map((item) => item.unit);
const QUANTITIES = D.UNITA.map((item) => item.quantity);
const SCIENTISTS = [...new Set(D.SCIENZIATI.map((item) => item.person))];

const scienzaFamily = {
  name: 'scienza',
  generate(ctx) {
    return tryBuild(ctx.isBlocked, () => {
      const { random } = ctx;
      const mode = randInt(random, 0, 10);
      if (mode === 0) {
        const element = pick(random, D.ELEMENTI);
        return {
          key: `scienza:simbolo:${element.name}`,
          category: 'Scienza',
          text: `Qual è il simbolo chimico dell'elemento ${element.name}?`,
          correct: element.symbol,
          distractors: sampleDistractors(random, ELEMENT_SYMBOLS, element.symbol),
        };
      }
      if (mode === 1) {
        const element = pick(random, D.ELEMENTI);
        return {
          key: `scienza:elemento:${element.symbol}`,
          category: 'Scienza',
          text: `A quale elemento corrisponde il simbolo chimico "${element.symbol}"?`,
          correct: element.name,
          distractors: sampleDistractors(random, ELEMENT_NAMES, element.name),
        };
      }
      if (mode === 2) {
        const element = pick(random, D.ELEMENTI);
        return makeNumeric(random, {
          key: `scienza:numero-atomico:${element.name}`,
          category: 'Scienza',
          text: `Qual è il numero atomico dell'elemento ${element.name}?`,
          correct: element.atomic,
          preferred: [element.atomic + 1, element.atomic - 1],
          spread: Math.max(3, Math.round(element.atomic * 0.15)),
          min: 1,
        });
      }
      if (mode === 3) {
        const index = randInt(random, 0, D.PIANETI.length - 1);
        return {
          key: `scienza:pianeta-ordine:${index + 1}`,
          category: 'Scienza',
          text: `Qual è il ${ORDINALS[index]} pianeta del Sistema Solare a partire dal Sole?`,
          correct: D.PIANETI[index],
          distractors: sampleDistractors(random, D.PIANETI, D.PIANETI[index]),
        };
      }
      if (mode === 4) {
        const index = randInt(random, 0, D.PIANETI.length - 1);
        return {
          key: `scienza:pianeta-posizione:${D.PIANETI[index]}`,
          category: 'Scienza',
          text: `In quale posizione dal Sole si trova il pianeta ${D.PIANETI[index]}?`,
          correct: POSITIONS[index],
          distractors: sampleDistractors(random, POSITIONS, POSITIONS[index]),
        };
      }
      if (mode === 5) {
        const index = randInt(random, 0, D.PIANETI_GRANDEZZA.length - 1);
        return {
          key: `scienza:pianeta-grandezza:${index + 1}`,
          category: 'Scienza',
          text: `Qual è il ${ORDINALS[index]} pianeta del Sistema Solare per grandezza?`,
          correct: D.PIANETI_GRANDEZZA[index],
          distractors: sampleDistractors(random, D.PIANETI, D.PIANETI_GRANDEZZA[index]),
        };
      }
      if (mode === 6) {
        const index = randInt(random, 0, D.PIANETI_GRANDEZZA.length - 1);
        return {
          key: `scienza:pianeta-grandezza-posizione:${D.PIANETI_GRANDEZZA[index]}`,
          category: 'Scienza',
          text: `In quale posizione per grandezza si trova il pianeta ${D.PIANETI_GRANDEZZA[index]}?`,
          correct: POSITIONS[index],
          distractors: sampleDistractors(random, POSITIONS, POSITIONS[index]),
        };
      }
      if (mode === 7) {
        const item = pick(random, D.UNITA);
        return {
          key: `scienza:unita:${item.unit}`,
          category: 'Scienza',
          text: `Qual è l'unità di misura ${item.ofPhrase}?`,
          correct: item.unit,
          distractors: sampleDistractors(random, UNITS, item.unit),
        };
      }
      if (mode === 8) {
        const item = pick(random, D.UNITA);
        return {
          key: `scienza:unita-inversa:${item.unit}`,
          category: 'Scienza',
          text: `Quale grandezza fisica si misura in ${item.unit}?`,
          correct: item.quantity,
          distractors: sampleDistractors(random, QUANTITIES, item.quantity),
        };
      }
      if (mode === 9) {
        const item = pick(random, D.SCIENZIATI);
        return {
          key: `scienza:scienziato:${item.id}`,
          category: 'Scienza',
          text: `Chi ${item.clue}`,
          correct: item.person,
          distractors: sampleDistractors(random, SCIENTISTS, item.person),
        };
      }
      return fromFact('Scienza', 'scienza:fatto', pick(random, D.SCIENZA_FATTI));
    });
  },
};

// ---------- Letteratura ----------

const AUTHORS = [...new Set(D.OPERE.map((item) => item.author))];
const WORK_TITLES = D.OPERE.map((item) => item.title);
const WORKS_WITH_YEAR = D.OPERE.filter((item) => Number.isInteger(item.year));

const letteraturaFamily = {
  name: 'letteratura',
  generate(ctx) {
    return tryBuild(ctx.isBlocked, () => {
      const { random } = ctx;
      const mode = randInt(random, 0, 3);
      if (mode === 0) {
        const work = pick(random, D.OPERE);
        return {
          key: `letteratura:autore:${work.id}`,
          category: 'Letteratura',
          text: `Chi ha scritto "${work.title}"?`,
          correct: work.author,
          distractors: sampleDistractors(random, AUTHORS, work.author),
        };
      }
      if (mode === 1) {
        const author = pick(random, AUTHORS);
        const work = pick(random, D.OPERE.filter((item) => item.author === author));
        const otherTitles = D.OPERE.filter((item) => item.author !== author).map((item) => item.title);
        return {
          key: `letteratura:opera-di:${author}`,
          category: 'Letteratura',
          text: `Quale di queste opere è stata scritta da ${author}?`,
          correct: work.title,
          distractors: sampleDistractors(random, otherTitles, work.title),
        };
      }
      if (mode === 2) {
        const work = pick(random, WORKS_WITH_YEAR);
        return makeYear(random, {
          key: `letteratura:anno:${work.id}`,
          category: 'Letteratura',
          text: `In che anno è stato pubblicato "${work.title}"?`,
          year: work.year,
          spread: 7,
        });
      }
      const item = pick(random, D.PERSONAGGI);
      return {
        key: `letteratura:personaggio:${item.id}`,
        category: 'Letteratura',
        text: `In quale opera compare il personaggio di ${item.character}?`,
        correct: item.work,
        distractors: sampleDistractors(random, WORK_TITLES, item.work),
      };
    });
  },
};

// ---------- Attualità ----------

const CURRENCIES = [...new Set(D.VALUTE.map((item) => item.currency))];
const CURRENCY_COUNTS = countBy(D.VALUTE, (item) => item.currency);
const UNIQUE_CURRENCY_ENTRIES = D.VALUTE.filter((item) => CURRENCY_COUNTS.get(item.currency) === 1);
const VALUTA_COUNTRIES = D.VALUTE.map((item) => item.country);
const ORG_CITIES = [...new Set(D.ORGANIZZAZIONI.map((item) => item.city))];
const ORG_CITY_COUNTS = countBy(D.ORGANIZZAZIONI, (item) => item.city);
const UNIQUE_CITY_ORGS = D.ORGANIZZAZIONI.filter((item) => ORG_CITY_COUNTS.get(item.city) === 1);
const ORG_NAMES = D.ORGANIZZAZIONI.map((item) => item.org);

const attualitaFamily = {
  name: 'attualita',
  generate(ctx) {
    return tryBuild(ctx.isBlocked, () => {
      const { random } = ctx;
      const mode = randInt(random, 0, 4);
      if (mode === 0) {
        const item = pick(random, D.VALUTE);
        return {
          key: `attualita:valuta:${item.country}`,
          category: 'Attualità',
          text: `Qual è la valuta ufficiale ${item.where}?`,
          correct: item.currency,
          distractors: sampleDistractors(random, CURRENCIES, item.currency),
        };
      }
      if (mode === 1) {
        const item = pick(random, UNIQUE_CURRENCY_ENTRIES);
        return {
          key: `attualita:paese-valuta:${item.currency}`,
          category: 'Attualità',
          text: `Di quale Paese è la valuta ${item.currency}?`,
          correct: item.country,
          distractors: sampleDistractors(random, VALUTA_COUNTRIES, item.country),
        };
      }
      if (mode === 2) {
        const item = pick(random, D.ORGANIZZAZIONI);
        return {
          key: `attualita:sede:${item.id}`,
          category: 'Attualità',
          text: `In quale città ha sede ${item.org}?`,
          correct: item.city,
          distractors: sampleDistractors(random, ORG_CITIES, item.city),
        };
      }
      if (mode === 3) {
        const item = pick(random, UNIQUE_CITY_ORGS);
        return {
          key: `attualita:sede-inversa:${item.id}`,
          category: 'Attualità',
          text: `Quale organizzazione ha sede a ${item.city}?`,
          correct: item.org,
          distractors: sampleDistractors(random, ORG_NAMES, item.org),
        };
      }
      return fromFact('Attualità', 'attualita:fatto', pick(random, D.ATTUALITA_FATTI));
    });
  },
};

const TRIVIA_FAMILIES = [
  storiaFamily,
  cinemaFamily,
  musicaFamily,
  sportFamily,
  scienzaFamily,
  letteraturaFamily,
  attualitaFamily,
];

module.exports = {
  TRIVIA_FAMILIES,
  capitalize,
  fromFact,
};
