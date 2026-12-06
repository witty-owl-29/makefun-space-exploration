// The expedition codex: every charted system earns three lines of
// field notes and a class name, so a discovery reads like a place
// the crew actually visited. The same readings feed the surface
// survey panel — climate, water, and life signs the rover confirms
// on the ground. All of it is seeded from the system itself, so the
// codex never contradicts the chart.
//
// Discoveries also change the expedition itself. A derelict archive
// redraws the chart around it, a singing anomaly teaches the drive
// to sip fuel, and a world with life signs opens biosurvey work on
// every station board — each find is a new tool, not just a line in
// the log. The codex panel (B) lists what the crew has found and
// what each find does.

import { seededRandom } from './world.js';

const PLANET_CLASSES = [
  'Ringed Giant', 'Verdant World', 'Tide World', 'Ember World',
  'Glass Desert', 'Storm Giant', 'Frost World', 'Dusk World',
  'Coral World', 'Ash World',
];

const KIND_CLASSES = {
  station: 'Free Port',
  ruin: 'Relic Ruin',
  comet: 'Bright Comet',
  anomaly: 'Singing Anomaly',
};

const FACT_TEMPLATES = {
  planet: [
    'Rings hold {n} ice moonlets in slow parade',
    'Cloud deck glows amber at local dusk',
    'Storm eye {n}× wider than the home moon',
    'Shallow seas ring a single bright continent',
    'Night side sparkles with aurora rivers',
    'Glass dunes sing under the afternoon wind',
    'Two small moons chase each other overhead',
    'Polar caps breathe frost into thin air',
  ],
  station: [
    'Tug crews trade charts over bitter coffee',
    'Docking arms blink in {n} slow colours',
    'A beacon relay hums above the fuel farm',
    'Salvage brokers pay fair for belt ore',
    'Hydroponics bays smell of rain and basil',
  ],
  ruin: [
    'Glyphs repeat a star-chart older than writing',
    'A vault of seed metal sleeps under dust',
    'Stone rings align with the winter solstice',
    'The dead language names {n} lost harbours',
    'Relic shards hum when the scanner passes',
  ],
  comet: [
    'Coma streams {n} thousand km behind the nucleus',
    'Ice veins glitter blue in the core sample',
    'The tail bends toward the nearest giant',
    'Dust grains carry salts from a dead ocean',
  ],
  anomaly: [
    'Light bends {n} degrees around the core',
    'A signal repeats every {n} heartbeats',
    'Compass needles lean toward the dark',
    'Starlight arrives a breath too late here',
  ],
};

const CLIMATES = ['Temperate', 'Arid', 'Stormy', 'Frozen', 'Humid', 'Thin-air'];
const LIFE_SIGNS = ['Microbial mats', 'Algae blooms', 'None detected', 'Spore drift', 'Faint biosignatures'];

function codexRandom(system) {
  return seededRandom(system.id * 977 + system.name.length * 131 + 17);
}

export function planetClassFor(system) {
  if (system.kind !== 'planet') return KIND_CLASSES[system.kind] || 'Unmapped';
  const rand = codexRandom(system);
  if (system.planets[0].ringed) return 'Ringed Giant';
  return PLANET_CLASSES[Math.floor(rand() * PLANET_CLASSES.length)];
}

export function codexFactsFor(system) {
  const rand = codexRandom(system);
  const pool = FACT_TEMPLATES[system.kind] || FACT_TEMPLATES.planet;
  const picked = [];
  const used = new Set();
  while (picked.length < 3 && used.size < pool.length) {
    const index = Math.floor(rand() * pool.length);
    if (used.has(index)) continue;
    used.add(index);
    const number = 2 + Math.floor(rand() * 40) * 7;
    picked.push(pool[index].replace('{n}', String(number)));
  }
  return picked;
}

// What each kind of find does to the expedition. The effect lands
// the moment the scan completes, so the next route is planned with
// new tools in hand.
export const DISCOVERY_EFFECTS = {
  ruin: {
    id: 'derelict-archive',
    name: 'Derelict archive decoded',
    detail: 'Ancient star-charts reveal every signal within 1,300 of this ruin — kind and reward now show on the chart.',
  },
  anomaly: {
    id: 'drive-tuning',
    name: 'Drive tuned by the anomaly',
    detail: 'The singing void retunes the drive: fuel burn −15% from here on. Anomalies stack.',
  },
  planet: {
    id: 'life-signs',
    name: 'Life signs catalogued',
    detail: 'Living worlds open biosurvey contracts at every dock, and deep surveys here pay double data.',
  },
  comet: {
    id: 'ice-source',
    name: 'Comet ice charted',
    detail: 'A refuel source in the dark: harvest ice here whenever the tanks run low.',
  },
  station: {
    id: 'free-port',
    name: 'Free port charted',
    detail: 'Market, fuel, repairs, upgrades and contract work now wait at this dock.',
  },
};

export const REVEAL_RADIUS = 1300;
const ANOMALY_BURN_STEP = 0.85;
const MIN_BURN_FACTOR = 0.45;

export function effectForDiscovery(system) {
  if (system.kind === 'planet') {
    const readings = surveyReadingsFor(system);
    if (readings.life === 'None detected') {
      return {
        id: 'barren-survey',
        name: 'Barren world surveyed',
        detail: 'No life here — but the landing sites are marked for sample crystals.',
      };
    }
    return DISCOVERY_EFFECTS.planet;
  }
  return DISCOVERY_EFFECTS[system.kind] || null;
}

// Applies the find to the live expedition and returns the effect
// (or null). Called once, at the moment the scan completes.
export function applyDiscoveryEffect(state, system) {
  const effect = effectForDiscovery(system);
  if (!effect) return null;
  if (effect.id === 'derelict-archive') {
    state.revealRadius = Math.max(state.revealRadius || 0, REVEAL_RADIUS);
    for (const other of state.systems) {
      if (other.charted) continue;
      const d = Math.hypot(other.x - system.x, other.y - system.y);
      if (d <= REVEAL_RADIUS) other.revealed = true;
    }
  } else if (effect.id === 'drive-tuning') {
    state.ship.burnFactor = Math.max(MIN_BURN_FACTOR, state.ship.burnFactor * ANOMALY_BURN_STEP);
    state.efficiencies = (state.efficiencies || 0) + 1;
  } else if (effect.id === 'life-signs') {
    state.biosurveyUnlocked = true;
    system.living = true;
  } else if (effect.id === 'ice-source') {
    system.fuelSource = true;
  }
  return effect;
}

// The codex panel's rows: every charted system with the effect it
// granted, newest find first, plus the expedition-wide gains.
export function codexEntries(state) {
  const entries = [];
  for (const system of state.systems) {
    if (!system.charted) continue;
    const effect = effectForDiscovery(system);
    entries.push({
      systemName: system.name,
      className: planetClassFor(system),
      effectName: effect ? effect.name : 'Charted',
      effectDetail: effect ? effect.detail : '',
      day: system.chartedDay || state.day,
    });
  }
  entries.sort((a, b) => b.day - a.day);
  return entries;
}

export function codexGains(state) {
  const gains = [];
  if (state.revealRadius) gains.push(`Chart reveal radius ${state.revealRadius}`);
  if (state.efficiencies) {
    gains.push(`Drive efficiency ×${state.efficiencies} (burn ${Math.round(state.ship.burnFactor * 100)}%)`);
  }
  if (state.biosurveyUnlocked) gains.push('Biosurvey contracts unlocked');
  if (state.relaysLinked) {
    gains.push(`Relay web ${state.relaysLinked}/12 (scanner +${state.relaysLinked * 6}%)`);
  }
  return gains;
}

export function surveyReadingsFor(system) {
  const rand = codexRandom(system);
  const water = Math.round(8 + rand() * 84);
  return {
    climate: CLIMATES[Math.floor(rand() * CLIMATES.length)],
    waterPercent: system.kind === 'planet' ? water : 0,
    life: system.kind === 'planet'
      ? LIFE_SIGNS[Math.floor(rand() * LIFE_SIGNS.length)]
      : 'None detected',
    gravity: (0.6 + rand() * 0.9).toFixed(2),
    samplesLeft: system.samplesLeft,
  };
}
