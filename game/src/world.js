// The sector: a seeded star map of fourteen systems worth reaching.
// Each system is a place with a kind, a look, and a discovery payload;
// distance from the home beacon scales the reward, so the map itself
// argues for going further.

export const WORLD_WIDTH = 4400;
export const WORLD_HEIGHT = 3100;
export const HOME_X = 420;
export const HOME_Y = 1550;

const NAME_PARTS = [
  'Vel', 'Kor', 'Tha', 'Mir', 'Ost', 'Rhu', 'Cal', 'Nym', 'Ser', 'Aul',
  'Bran', 'Isk', 'Oph', 'Tal', 'Umb', 'Yar', 'Zel', 'Hadr', 'Solm', 'Vey',
];
const NAME_ENDS = ['ara', 'ion', 'ek', 'ora', 'is', 'une', 'ath', 'or', 'ia', 'esh'];
const STAR_TINTS = ['#ffd9a0', '#fff3c4', '#ffb08a', '#cfe4ff', '#ffe9f2', '#d8ffd0'];
const PLANET_TINTS = [
  ['#7fb069', '#3e6b34'], ['#e0a458', '#9a5b24'], ['#6aa8d8', '#2d5a86'],
  ['#c97b84', '#7d3540'], ['#9b8cd8', '#54438c'], ['#d8cf6a', '#8c7f2d'],
  ['#5fc8b8', '#27695e'], ['#d86a4e', '#8c3320'],
];
const SYSTEM_PLAN = [
  'planet', 'station', 'planet', 'ruin', 'comet', 'planet', 'anomaly',
  'station', 'planet', 'ruin', 'comet', 'planet', 'anomaly', 'planet',
];
const DISCOVERY_TEXT = {
  planet: ['Surveyed a living coastline', 'Mapped a storm belt', 'Catalogued glass dunes'],
  station: ['Docked at a free port', 'Traded charts with tug crews', 'Logged a beacon relay'],
  ruin: ['Recovered a star-chart fragment', 'Read a dead language glyph', 'Found a vault of seed metal'],
  comet: ['Harvested comet ice', 'Sampled a bright coma', 'Rode the tail for a day'],
  anomaly: ['Recorded a singing void', 'Measured bent light', 'Heard a signal older than stars'],
};

export function seededRandom(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function systemName(rand, used) {
  for (let tries = 0; tries < 40; tries++) {
    const name = NAME_PARTS[Math.floor(rand() * NAME_PARTS.length)] +
      NAME_ENDS[Math.floor(rand() * NAME_ENDS.length)];
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  return 'Far-' + Math.floor(rand() * 900 + 100);
}

function makePlanetVisual(rand) {
  const tint = PLANET_TINTS[Math.floor(rand() * PLANET_TINTS.length)];
  return {
    radius: 26 + rand() * 30,
    light: tint[0],
    dark: tint[1],
    ringed: rand() < 0.3,
    bandSeed: rand() * 100,
    orbitRadius: 90 + rand() * 150,
    orbitAngle: rand() * Math.PI * 2,
  };
}

export function buildSector(seed) {
  const rand = seededRandom(seed);
  const usedNames = new Set();
  const systems = [];
  let guard = 0;
  while (systems.length < SYSTEM_PLAN.length && guard++ < 4000) {
    const x = 350 + rand() * (WORLD_WIDTH - 700);
    const y = 300 + rand() * (WORLD_HEIGHT - 600);
    const farFromHome = Math.hypot(x - HOME_X, y - HOME_Y) > 520;
    const spaced = systems.every((s) => Math.hypot(s.x - x, s.y - y) > 560);
    if (!farFromHome || !spaced) continue;
    const kind = SYSTEM_PLAN[systems.length];
    const distance = Math.hypot(x - HOME_X, y - HOME_Y);
    const reach = Math.min(1, distance / 3600);
    systems.push({
      id: systems.length,
      name: systemName(rand, usedNames),
      kind,
      x,
      y,
      starTint: STAR_TINTS[Math.floor(rand() * STAR_TINTS.length)],
      starRadius: 15 + rand() * 13,
      planets: [makePlanetVisual(rand), makePlanetVisual(rand)],
      charted: false,
      landed: false,
      samplesLeft: kind === 'planet' ? 3 : 0,
      iceLeft: kind === 'comet' ? 2 : 0,
      reward: Math.round(30 + reach * 90),
      dataValue: Math.round(2 + reach * 7),
      discovery: DISCOVERY_TEXT[kind][Math.floor(rand() * DISCOVERY_TEXT[kind].length)],
      upgrade: null,
    });
  }
  const upgrades = ['tank', 'scanner', 'drive'];
  const upgradeHosts = systems.filter((s) => s.kind === 'ruin' || s.kind === 'anomaly');
  upgradeHosts.forEach((host, i) => {
    host.upgrade = upgrades[i % upgrades.length];
  });
  return systems;
}

export function nearestSystem(systems, x, y, maxDistance) {
  let best = null;
  let bestDistance = maxDistance;
  for (const system of systems) {
    const d = Math.hypot(system.x - x, system.y - y);
    if (d < bestDistance) {
      best = system;
      bestDistance = d;
    }
  }
  return best ? { system: best, distance: bestDistance } : null;
}
