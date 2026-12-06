// The sector: a seeded star map of twenty-six systems worth
// reaching — eight of them singing anomalies — set inside four
// named nebula regions that bend the scanner and double the data.
// Twelve relay beacons wait to be linked into a network, twenty-
// four escape pods drift with survivors aboard, and the farthest
// anomaly is warded by a guardian that bars its relic. Each system
// is a place with a kind, a look, and a discovery payload; distance
// from the home beacon scales the reward, so the map itself argues
// for going further. Stations carry their own market prices and
// fuel tariffs, asteroid belts drift between the lanes, haulers ply
// their routes, and wrecks wait to be salvaged — the dark is busy.

export const WORLD_WIDTH = 5200;
export const WORLD_HEIGHT = 3600;
export const HOME_X = 460;
export const HOME_Y = 1800;

const NAME_PARTS = [
  'Vel', 'Kor', 'Tha', 'Mir', 'Ost', 'Rhu', 'Cal', 'Nym', 'Ser', 'Aul',
  'Bran', 'Isk', 'Oph', 'Tal', 'Umb', 'Yar', 'Zel', 'Hadr', 'Solm', 'Vey',
  'Qir', 'Dun', 'Ess', 'Lom',
];
const NAME_ENDS = ['ara', 'ion', 'ek', 'ora', 'is', 'une', 'ath', 'or', 'ia', 'esh', 'um', 'ar'];
const STAR_TINTS = ['#ffd9a0', '#fff3c4', '#ffb08a', '#cfe4ff', '#ffe9f2', '#d8ffd0'];
const PLANET_TINTS = [
  ['#7fb069', '#3e6b34'], ['#e0a458', '#9a5b24'], ['#6aa8d8', '#2d5a86'],
  ['#c97b84', '#7d3540'], ['#9b8cd8', '#54438c'], ['#d8cf6a', '#8c7f2d'],
  ['#5fc8b8', '#27695e'], ['#d86a4e', '#8c3320'], ['#88c0e8', '#3a6a9a'],
  ['#e8d88a', '#9a8a3a'],
];
// Twenty-six systems: eight planets to land on, four free ports,
// three relic ruins, three bright comets, and eight anomalies whose
// tuning stacks — the deep chart is anomaly country.
const SYSTEM_PLAN = [
  'planet', 'station', 'anomaly', 'planet', 'ruin', 'comet', 'planet',
  'anomaly', 'station', 'planet', 'ruin', 'anomaly', 'comet', 'planet',
  'anomaly', 'station', 'planet', 'ruin', 'anomaly', 'comet', 'planet',
  'anomaly', 'station', 'planet', 'anomaly', 'anomaly',
];
const DISCOVERY_TEXT = {
  planet: ['Surveyed a living coastline', 'Mapped a storm belt', 'Catalogued glass dunes'],
  station: ['Docked at a free port', 'Traded charts with tug crews', 'Logged a beacon relay'],
  ruin: ['Recovered a star-chart fragment', 'Read a dead language glyph', 'Found a vault of seed metal'],
  comet: ['Harvested comet ice', 'Sampled a bright coma', 'Rode the tail for a day'],
  anomaly: ['Recorded a singing void', 'Measured bent light', 'Heard a signal older than stars'],
};

export const COMMODITIES = [
  { id: 'ice', name: 'Comet ice', base: 8 },
  { id: 'ore', name: 'Belt ore', base: 14 },
  { id: 'data', name: 'Survey data', base: 22 },
  { id: 'artifact', name: 'Relic artifact', base: 46 },
];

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
  const giant = rand() < 0.35;
  return {
    radius: giant ? 62 + rand() * 34 : 30 + rand() * 30,
    light: tint[0],
    dark: tint[1],
    ringed: giant ? rand() < 0.75 : rand() < 0.22,
    bandSeed: rand() * 100,
    orbitRadius: 110 + rand() * 170,
    orbitAngle: rand() * Math.PI * 2,
  };
}

// Distance pays: far docks bid hard for survey data and relic
// artifacts hauled out of the deep dark, while comet ice is dear
// near home and cheap where comets crowd the lanes. The gradient
// is seeded, so the chart's richest road is the longest one.
function makeStationMarket(rand, reach) {
  const prices = {};
  const reachScale = {
    ice: 1.3 - reach * 0.55,
    ore: 0.9 + reach * 0.35,
    data: 0.75 + reach * 0.95,
    artifact: 0.7 + reach * 1.35,
  };
  for (const commodity of COMMODITIES) {
    const scaled = commodity.base * reachScale[commodity.id] * (0.7 + rand() * 0.7);
    prices[commodity.id] = Math.max(3, Math.round(scaled));
  }
  return {
    prices,
    fuelPrice: Math.round((0.7 + rand() * 0.9 + reach * 0.5) * 10) / 10,
    repairPrice: Math.round((0.5 + rand() * 0.6) * 10) / 10,
    reach,
  };
}

export function richnessLabel(reach) {
  if (reach > 0.72) return 'deep-dark prices';
  if (reach > 0.42) return 'frontier prices';
  return 'home-lane prices';
}

export function buildSector(seed) {
  const rand = seededRandom(seed);
  const usedNames = new Set();
  const systems = [];
  let guard = 0;
  while (systems.length < SYSTEM_PLAN.length && guard++ < 6000) {
    const x = 350 + rand() * (WORLD_WIDTH - 700);
    const y = 300 + rand() * (WORLD_HEIGHT - 600);
    const farFromHome = Math.hypot(x - HOME_X, y - HOME_Y) > 520;
    const spaced = systems.every((s) => Math.hypot(s.x - x, s.y - y) > 455);
    if (!farFromHome || !spaced) continue;
    const kind = SYSTEM_PLAN[systems.length];
    const distance = Math.hypot(x - HOME_X, y - HOME_Y);
    const reach = Math.min(1, distance / 4200);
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
      deepSurveyed: false,
      landed: false,
      samplesLeft: kind === 'planet' ? 3 : 0,
      iceLeft: kind === 'comet' ? 2 : 0,
      reward: Math.round(30 + reach * 110),
      dataValue: Math.round(2 + reach * 8),
      reach,
      revealed: false,
      living: false,
      fuelSource: false,
      discovery: DISCOVERY_TEXT[kind][Math.floor(rand() * DISCOVERY_TEXT[kind].length)],
      upgrade: null,
      market: kind === 'station' ? makeStationMarket(rand, reach) : null,
      contractsOffered: [],
    });
  }
  const upgrades = ['tank', 'scanner', 'drive'];
  const upgradeHosts = systems.filter((s) => s.kind === 'ruin' || s.kind === 'anomaly');
  upgradeHosts.forEach((host, i) => {
    host.upgrade = upgrades[i % upgrades.length];
  });
  // The farthest anomaly is warded: a guardian construct bars its
  // relic until driven off, so the richest signal in the sector is
  // also the one that fights back.
  const anomalies = systems.filter((s) => s.kind === 'anomaly');
  if (anomalies.length > 0) {
    const warded = anomalies.reduce((far, s) => (s.reach > far.reach ? s : far), anomalies[0]);
    warded.warded = true;
    warded.guardianDown = false;
  }
  return systems;
}

// Four named nebula regions. Inside one the scanner is dampened
// but every reading is worth double — the chart's richest water
// is also its murkiest, and the route in is a decision.
const REGION_PLAN = [
  { name: 'Vesper Shallows', x: 1500, y: 900, r: 780, tint: 'rgba(110,160,255,0.16)', edge: 'rgba(140,190,255,0.55)' },
  { name: 'Cinder Reach', x: 3900, y: 800, r: 860, tint: 'rgba(255,150,90,0.15)', edge: 'rgba(255,180,120,0.55)' },
  { name: 'The Quiet Expanse', x: 2700, y: 2700, r: 920, tint: 'rgba(150,220,190,0.14)', edge: 'rgba(170,240,210,0.5)' },
  { name: 'Gloaming Deep', x: 4500, y: 2900, r: 800, tint: 'rgba(190,140,255,0.16)', edge: 'rgba(210,170,255,0.55)' },
];

export function buildRegions() {
  return REGION_PLAN.map((region) => ({ ...region }));
}

export function regionAt(regions, x, y) {
  for (const region of regions) {
    if (Math.hypot(x - region.x, y - region.y) <= region.r) return region;
  }
  return null;
}

// Twelve relay beacons: dead chart-relays from the last survey.
// Hold the array on one and it joins the network — revealing the
// signals around it and stretching the scanner a little further.
export function buildRelays(seed) {
  const rand = seededRandom(seed * 31 + 7);
  const relays = [];
  let guard = 0;
  while (relays.length < 12 && guard++ < 4000) {
    const x = 420 + rand() * (WORLD_WIDTH - 840);
    const y = 360 + rand() * (WORLD_HEIGHT - 720);
    if (Math.hypot(x - HOME_X, y - HOME_Y) < 620) continue;
    if (!relays.every((r) => Math.hypot(r.x - x, r.y - y) > 640)) continue;
    relays.push({
      id: relays.length,
      x,
      y,
      linked: false,
      linkProgress: 0,
      pulse: rand() * Math.PI * 2,
      name: 'Relay ' + String.fromCharCode(65 + relays.length),
    });
  }
  return relays;
}

// Twenty-four escape pods from a lost convoy, drifting with
// survivors aboard. Close in and the tractor takes them — the
// first five survivors crew the ship and earn their berths.
const POD_NAMES = [
  'SS Meridian', 'Kestrel', 'Long Haul', 'Pale Runner', 'Tug Annika',
  'Bright Cargo', 'Old Surveyor', 'Night Ferry', 'Cinder Line', 'Veyra Dawn',
  'Slow Comet', 'Harbour Light',
];

export function buildPods(seed) {
  const rand = seededRandom(seed * 53 + 19);
  const pods = [];
  for (let i = 0; i < 24; i++) {
    pods.push({
      id: i,
      x: 500 + rand() * (WORLD_WIDTH - 1000),
      y: 420 + rand() * (WORLD_HEIGHT - 840),
      vx: (rand() - 0.5) * 6,
      vy: (rand() - 0.5) * 6,
      angle: rand() * Math.PI * 2,
      rescued: false,
      rescueProgress: 0,
      blink: rand() * Math.PI * 2,
      ship: POD_NAMES[i % POD_NAMES.length],
    });
  }
  return pods;
}

export function stepPods(pods, dt) {
  for (const pod of pods) {
    if (pod.rescued) continue;
    pod.x += pod.vx * dt;
    pod.y += pod.vy * dt;
    pod.angle += dt * 0.25;
    pod.blink += dt * 3;
    if (pod.x < 120 || pod.x > WORLD_WIDTH - 120) pod.vx *= -1;
    if (pod.y < 120 || pod.y > WORLD_HEIGHT - 120) pod.vy *= -1;
  }
}

export function buildAsteroidBelts(seed) {
  const rand = seededRandom(seed * 17 + 5);
  const belts = [];
  const anchors = [
    { x: 1750, y: 1050 }, { x: 3150, y: 2450 }, { x: 4050, y: 950 },
  ];
  for (const anchor of anchors) {
    const rocks = [];
    for (let i = 0; i < 26; i++) {
      const angle = rand() * Math.PI * 2;
      const radius = 60 + rand() * 330;
      rocks.push({
        x: anchor.x + Math.cos(angle) * radius,
        y: anchor.y + Math.sin(angle) * radius * 0.7,
        r: 12 + rand() * 22,
        spin: rand() * Math.PI * 2,
        spinRate: (rand() - 0.5) * 0.7,
        driftX: (rand() - 0.5) * 7,
        driftY: (rand() - 0.5) * 7,
        oreLeft: 2 + Math.floor(rand() * 2),
        shapeSeed: rand() * 100,
      });
    }
    belts.push({ x: anchor.x, y: anchor.y, rocks });
  }
  return belts;
}

export function buildHaulers(systems, seed) {
  const rand = seededRandom(seed * 41 + 3);
  const stations = systems.filter((s) => s.kind === 'station');
  const haulers = [];
  if (stations.length < 2) return haulers;
  for (let i = 0; i < 5; i++) {
    const from = stations[i % stations.length];
    const to = stations[(i + 1) % stations.length];
    haulers.push({
      from,
      to,
      t: rand(),
      speed: 0.012 + rand() * 0.012,
      x: from.x,
      y: from.y,
      angle: 0,
      tint: ['#c9a86a', '#8fa0bd', '#b07a6a', '#7fae8a', '#a88fc9'][i % 5],
      trail: [],
    });
  }
  return haulers;
}

export function buildWrecks(seed) {
  const rand = seededRandom(seed * 23 + 11);
  const wrecks = [];
  for (let i = 0; i < 3; i++) {
    wrecks.push({
      x: 900 + rand() * (WORLD_WIDTH - 1800),
      y: 500 + rand() * (WORLD_HEIGHT - 1000),
      angle: rand() * Math.PI * 2,
      salvaged: false,
      name: ['Meridian Hulk', 'Old Cartographer', 'Silent Barge'][i],
    });
  }
  return wrecks;
}

export function stepHaulers(haulers, dt) {
  for (const hauler of haulers) {
    hauler.t += hauler.speed * dt;
    if (hauler.t >= 1) {
      hauler.t = 0;
      const swap = hauler.from;
      hauler.from = hauler.to;
      hauler.to = swap;
    }
    const x = hauler.from.x + (hauler.to.x - hauler.from.x) * hauler.t;
    const y = hauler.from.y + (hauler.to.y - hauler.from.y) * hauler.t;
    hauler.angle = Math.atan2(y - hauler.y, x - hauler.x);
    hauler.x = x;
    hauler.y = y;
    hauler.trail.unshift({ x, y });
    hauler.trail = hauler.trail.slice(0, 14);
  }
}

export function stepBelts(belts, dt) {
  for (const belt of belts) {
    for (const rock of belt.rocks) {
      rock.x += rock.driftX * dt;
      rock.y += rock.driftY * dt;
      rock.spin += rock.spinRate * dt;
      const dx = rock.x - belt.x;
      const dy = rock.y - belt.y;
      const d = Math.hypot(dx, dy);
      if (d > 420) {
        rock.driftX -= (dx / d) * 3 * dt;
        rock.driftY -= (dy / d) * 3 * dt;
      }
    }
  }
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

export function stationsOf(systems) {
  return systems.filter((s) => s.kind === 'station');
}
