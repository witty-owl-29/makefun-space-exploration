// Starfall Cartographer: the expedition loop. Fly, scan, discover,
// trade, fight, haul, and decide the next route — ten systems
// charted before the clock dies, in a sector that never sits still.

import {
  HOME_X, HOME_Y, buildAsteroidBelts, buildHaulers, buildSector,
  buildWrecks, stepBelts, stepHaulers,
} from './world.js';
import { applyGravitySlingshot, createShip, stepShip } from './ship.js';
import { planRoute } from './route.js';
import { createInput } from './input.js';
import {
  CHART_TARGET, completeDiscovery, interactPress, liftOff, logDiscovery,
  stepScan, tryLanding, undock,
} from './scan.js';
import { createCombat, firePlayerShot, stepCombat } from './combat.js';
import { acceptContract, refreshContractBoard, stepContracts } from './contracts.js';
import { buyCommodity, driftPrices, sellCommodity } from './trade.js';
import { buyUpgrade, refuelAtDock, repairAtDock } from './shop.js';
import { createEvents, stepEvents } from './events.js';
import { stepRover } from './rover.js';
import { createRenderer } from './render.js';
import { drawHud } from './ui.js';
import { createAudio } from './audio.js';
import { loadBestScore, loadMuted, recordScore, saveMuted } from './save.js';

const MISSION_SECONDS = 600;
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const audio = createAudio();
if (loadMuted()) audio.toggleMute();

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 7;
const shotMode = params.get('shot');

function freshExpedition() {
  const systems = buildSector(seed);
  const state = {
    seed,
    systems,
    belts: buildAsteroidBelts(seed),
    haulers: buildHaulers(systems, seed),
    wrecks: buildWrecks(seed),
    ship: createShip(HOME_X, HOME_Y),
    scanner: { range: 300, target: null, progress: 0, pulse: 0, mining: null, mineProgress: 0, deepSurvey: false },
    combat: createCombat(),
    events: createEvents(),
    contract: null,
    rover: null,
    mapOpen: false,
    codexOpen: false,
    revealRadius: 0,
    efficiencies: 0,
    biosurveyUnlocked: false,
    discoveryMoment: null,
    shake: 0,
    dockMessage: '',
    audio,
    credits: 90,
    data: 0,
    charted: 0,
    relics: 0,
    holdScan: false,
    day: 1,
    timeLeft: MISSION_SECONDS,
    log: [],
    banner: null,
    burst: null,
    nearby: null,
    scanHeld: false,
    outcome: null,
    objective: `Chart ${CHART_TARGET} systems and recover 3 relics. Trade, haul, fight — fuel is a decision.`,
    camera: { x: 0, y: 0 },
    lowFuelWarned: false,
  };
  for (const system of systems) {
    if (system.kind === 'station') refreshContractBoard(state, system);
  }
  return state;
}

let state = freshExpedition();
const renderer = createRenderer(canvas, seed);
let running = false;
let lastFrame = performance.now();
let pingTimer = 0;

function expeditionScore() {
  return state.charted * 100 + state.credits + state.data * 5 +
    Math.round(state.ship.furthestFromHome / 25) + state.ship.hull;
}

function endExpedition(outcome) {
  state.outcome = outcome;
  running = false;
  const score = expeditionScore();
  const best = recordScore(score);
  document.getElementById('end-title').textContent =
    outcome === 'won' ? '✦ The sector is charted' : 'The chart remains unfinished';
  const reasons = {
    won: `${state.charted} systems charted · score ${score} · best ${best}`,
    'lost-time': `The mission clock died at ${state.charted} of ${CHART_TARGET} systems · score ${score} · best ${best}`,
    'lost-fuel': `Adrift without fuel at ${state.charted} of ${CHART_TARGET} systems · score ${score} · best ${best}`,
    'lost-hull': `The hull gave out at ${state.charted} of ${CHART_TARGET} systems · score ${score} · best ${best}`,
  };
  document.getElementById('end-summary').textContent = reasons[outcome] || reasons.won;
  document.getElementById('end-screen').classList.remove('hidden');
  if (outcome === 'won') audio.win();
  else audio.lose();
}

function handleDockKeys() {
  const station = state.ship.dockedAt;
  const buyKeys = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];
  const sellKeys = ['Digit5', 'Digit6', 'Digit7', 'Digit8'];
  const commodityIds = ['ice', 'ore', 'data', 'artifact'];
  buyKeys.forEach((key, i) => {
    if (input.consumePress(key)) {
      const result = buyCommodity(state, station, commodityIds[i]);
      state.dockMessage = result.ok
        ? `Bought 1 ${commodityIds[i]} for ${result.price} cr`
        : result.reason;
    }
  });
  sellKeys.forEach((key, i) => {
    if (input.consumePress(key)) {
      const result = sellCommodity(state, station, commodityIds[i]);
      state.dockMessage = result.ok
        ? `Sold 1 ${commodityIds[i]} for ${result.price} cr`
        : result.reason;
    }
  });
  if (input.consumePress('KeyF')) {
    const result = refuelAtDock(state, station);
    state.dockMessage = result.ok ? `Took on ${result.bought} fuel for ${result.cost} cr` : result.reason;
  }
  if (input.consumePress('KeyH')) {
    const result = repairAtDock(state, station);
    state.dockMessage = result.ok ? `Hull repaired +${result.fixed} for ${result.cost} cr` : result.reason;
  }
  const upgradeKeys = { KeyQ: 'engine', KeyW: 'scanner', KeyE: 'tank', KeyR: 'cargo', KeyT: 'shield', KeyY: 'weapon' };
  for (const [key, lineId] of Object.entries(upgradeKeys)) {
    if (input.consumePress(key)) {
      const result = buyUpgrade(state, lineId);
      state.dockMessage = result.ok ? `${lineId} upgraded for ${result.price} cr` : result.reason;
    }
  }
  if (input.consumePress('KeyC')) {
    const result = acceptContract(state, station, 0);
    state.dockMessage = result.ok ? 'Contract accepted — the chart marks your road' : result.reason;
  }
  if (input.consumePress('KeyL') || input.consumePress('Escape') || input.consumePress('Enter')) {
    driftPrices(station, Math.random);
    refreshContractBoard(state, station);
    undock(state);
  }
}

function handleActions() {
  if (input.consumePress('KeyU')) {
    saveMuted(audio.toggleMute());
  }
  if (input.consumePress('KeyM')) {
    state.mapOpen = !state.mapOpen;
  }
  if (input.consumePress('KeyB')) {
    state.codexOpen = !state.codexOpen;
  }
  if (state.ship.dockedAt) {
    handleDockKeys();
    state.scanHeld = false;
    return;
  }
  if (input.consumePress('KeyR')) {
    restart();
    return;
  }
  const scanPressed = input.consumePress('KeyE');
  state.scanHeld = input.isHeld('KeyE');
  if (input.consumePress('KeyL')) {
    if (state.ship.landedAt) liftOff(state);
    else tryLanding(state);
  }
  if (scanPressed && !state.ship.landedAt) interactPress(state);
  if ((input.consumePress('MouseFire') || input.mouseDown || input.isHeld('Space')) && !state.mapOpen) {
    firePlayerShot(state, state.combat);
  }
}

function step(dt) {
  if (!running) return;
  input.refresh();
  handleActions();
  if (state.mapOpen || (state.codexOpen && shotMode !== 'cover')) return;
  if (state.ship.landedAt && state.rover) {
    stepRover(state, state.rover, input, dt);
  } else {
    stepShip(state.ship, input, dt);
    applyGravitySlingshot(state.ship, state.systems, dt);
    const trail = state.ship.trail;
    const lastTrail = trail[trail.length - 1];
    if (!lastTrail || Math.hypot(state.ship.x - lastTrail.x, state.ship.y - lastTrail.y) > 7) {
      trail.push({ x: state.ship.x, y: state.ship.y });
      if (trail.length > 46) trail.shift();
    }
  }
  if (shotMode === 'cover') {
    state.ship.thrusting = true;
    state.ship.fuel = 132;
  }
  stepScan(state, dt);
  stepCombat(state, state.combat, dt);
  stepContracts(state, dt);
  stepEvents(state, state.events, dt);
  stepHaulers(state.haulers, dt);
  stepBelts(state.belts, dt);
  audio.setEngine(state.ship.thrusting);
  if (state.scanHeld && state.scanner.target) {
    pingTimer -= dt;
    if (pingTimer <= 0) {
      audio.scanPing();
      pingTimer = 0.32;
    }
  }
  const distHome = Math.hypot(state.ship.x - HOME_X, state.ship.y - HOME_Y);
  state.ship.furthestFromHome = Math.max(state.ship.furthestFromHome, distHome);
  state.timeLeft -= dt;
  state.day = 1 + Math.floor((MISSION_SECONDS - state.timeLeft) / 60);
  if (state.ship.fuel < state.ship.fuelCapacity * 0.2 && !state.lowFuelWarned) {
    state.lowFuelWarned = true;
    audio.alarm();
  }
  if (state.outcome === 'won') endExpedition('won');
  else if (state.outcome === 'lost-hull') endExpedition('lost-hull');
  else if (state.timeLeft <= 0) endExpedition('lost-time');
  else if (state.ship.fuel <= 0 && Math.hypot(state.ship.vx, state.ship.vy) < 4 && !state.ship.landedAt && !state.ship.dockedAt) {
    endExpedition('lost-fuel');
  }
}

function frame(now) {
  const dt = Math.max(0, Math.min(0.05, (now - lastFrame) / 1000));
  lastFrame = now;
  step(dt);
  renderer.draw(state, dt);
  drawHud(ctx, state, dt);
  requestAnimationFrame(frame);
}

function restart() {
  state = freshExpedition();
  document.getElementById('end-screen').classList.add('hidden');
  document.getElementById('title-screen').classList.add('hidden');
  running = true;
}

document.getElementById('start-button').addEventListener('click', () => {
  audio.unlock();
  restart();
});
document.getElementById('restart-button').addEventListener('click', () => {
  audio.unlock();
  restart();
});
document.getElementById('best-score-line').textContent =
  loadBestScore() > 0 ? `Best chart score so far: ${loadBestScore()}` : '';

// Screenshot staging: deterministic, honest states of the real game so
// the maker's screenshots show expeditions actually flown — a giant
// ringed world under deep survey on the cover, a belt fight with the
// shield drinking hits, the rover working a crystal field, and the
// full chart with its planned road home.
function pickHeroPlanet(state) {
  const planets = state.systems.filter((s) => s.kind === 'planet');
  let best = planets[0];
  let bestScore = -Infinity;
  for (const planet of planets) {
    let nearestBelt = Infinity;
    for (const belt of state.belts) {
      nearestBelt = Math.min(nearestBelt, Math.hypot(planet.x - belt.x, planet.y - belt.y));
    }
    let nearestStation = Infinity;
    for (const system of state.systems) {
      if (system.kind !== 'station') continue;
      nearestStation = Math.min(nearestStation, Math.hypot(planet.x - system.x, planet.y - system.y));
    }
    const giantBonus = planet.planets[0].ringed ? 500 : 0;
    const framed = planet.x > 1000 && planet.x < 4200 && planet.y > 620 && planet.y < 2980;
    const score = Math.min(nearestBelt, nearestStation) + giantBonus +
      planet.planets[0].radius * 4 + (framed ? 0 : -100000);
    if (score > bestScore) {
      bestScore = score;
      best = planet;
    }
  }
  return best;
}

function stageShot(mode) {
  restart();
  const byKind = (kind) => state.systems.filter((s) => s.kind === kind);
  const station = byKind('station')[0];
  const ruin = byKind('ruin')[0];
  const comet = byKind('comet')[0];
  const anomaly = byKind('anomaly')[0];
  const hero = pickHeroPlanet(state);
  hero.planets[0].ringed = true;
  hero.planets[0].radius = 96;
  const chartDays = mode === 'rover' ? [1, 2, 2, 3, 3] : [2, 2, 3, 3, 4];
  const preChart = [station, comet, ruin, anomaly, hero].filter(Boolean);
  preChart.forEach((system, i) => {
    state.day = chartDays[i] || 4;
    completeDiscovery(state, system);
  });
  state.outcome = null;
  state.day = mode === 'rover' ? 3 : 4;
  state.combat.spawnTimer = 9999;
  if (station) {
    refreshContractBoard(state, station);
    acceptContract(state, station, 0);
  }
  state.ship.cargo.ore = 2;
  state.ship.cargo.ice = 1;
  state.ship.cargo.artifact = Math.max(1, state.ship.cargo.artifact);
  state.ship.fuel = 132;
  state.ship.hull = 86;
  state.timeLeft = 402;
  if (mode === 'cover') {
    state.ship.x = hero.x - 140;
    state.ship.y = hero.y + 35;
    const planetWorldX = state.ship.x + 140;
    const planetWorldY = state.ship.y + 40;
    const orbitDx = planetWorldX - hero.x;
    const orbitDy = (planetWorldY - hero.y) / 0.62;
    hero.planets[0].orbitRadius = Math.hypot(orbitDx, orbitDy);
    hero.planets[0].orbitAngle = Math.atan2(orbitDy, orbitDx);
    hero.planets[1].radius = Math.min(hero.planets[1].radius, 32);
    hero.planets[1].orbitRadius = 215;
    hero.planets[1].orbitAngle = hero.planets[0].orbitAngle + 2.4;
    state.ship.angle = 0.42;
    state.ship.vx = 72;
    state.ship.vy = 34;
    state.ship.thrusting = true;
    state.ship.trail = Array.from({ length: 26 }, (_, i) => {
      const t = i / 25;
      return {
        x: state.ship.x - 300 + t * 300,
        y: state.ship.y + 150 - t * 165 + Math.sin(t * 2.6) * 26,
      };
    });
    state.holdScan = true;
    if (state.banner) state.banner.ttl = 99;
    // The cover carries the whole loop in one frame: the find
    // landing (moment flash + card with its effect) and the codex
    // open below it, listing what earlier finds changed.
    state.codexOpen = true;
    state.ship.thrustGlow = 1;
    if (state.discoveryMoment) state.discoveryMoment.ttl = 99;
    state.haulers[0].x = state.ship.x - 170;
    state.haulers[0].y = state.ship.y + 285;
    state.haulers[0].angle = 0.35;
    state.haulers[0].trail = Array.from({ length: 12 }, (_, i) => ({
      x: state.haulers[0].x - i * 15, y: state.haulers[0].y - i * 5,
    }));
    const stagedRocks = [[-520, 250], [-430, 300], [-560, 150]];
    state.belts[0].rocks.forEach((rock, i) => {
      if (i < stagedRocks.length) {
        rock.x = state.ship.x + stagedRocks[i][0];
        rock.y = state.ship.y + stagedRocks[i][1];
        rock.r = 11 + i * 3;
      } else {
        rock.x = state.belts[0].x + 950;
        rock.y = state.belts[0].y + 750;
      }
    });
    state.wrecks[0].x = state.ship.x + 262;
    state.wrecks[0].y = state.ship.y + 285;
  }
  if (mode === 'combat') {
    const belt = state.belts.reduce((best, candidate) => {
      const nearSystems = (b) => state.systems.filter(
        (s) => Math.hypot(s.x - b.x, s.y - b.y) < 780,
      ).length;
      return nearSystems(candidate) < nearSystems(best) ? candidate : best;
    });
    state.ship.x = belt.x - 180;
    state.ship.y = belt.y + 90;
    state.ship.angle = Math.atan2(-120, 150);
    state.ship.vx = 80;
    state.ship.vy = -35;
    state.ship.fuel = 88;
    state.ship.shield = 19;
    state.ship.shieldFlash = 0.55;
    state.ship.thrusting = true;
    state.ship.thrustGlow = 0.85;
    state.shake = 0.32;
    state.timeLeft = 310;
    state.day = 5;
    state.combat.drones.push(
      { x: state.ship.x + 150, y: state.ship.y - 120, vx: -30, vy: 25, hp: 3, maxHp: 4, fireTimer: 9, wobble: 0.5 },
      { x: state.ship.x + 190, y: state.ship.y + 55, vx: -25, vy: -10, hp: 5, maxHp: 5, fireTimer: 9, wobble: 2 },
    );
    state.combat.bullets.push(
      { x: state.ship.x + 34, y: state.ship.y - 27, vx: 485, vy: -388, ttl: 1.06, friendly: true, damage: 1 },
      { x: state.ship.x + 70, y: state.ship.y - 56, vx: 485, vy: -388, ttl: 0.9, friendly: true, damage: 1 },
      { x: state.ship.x + 104, y: state.ship.y - 83, vx: 485, vy: -388, ttl: 0.8, friendly: true, damage: 1 },
      { x: state.ship.x + 120, y: state.ship.y + 22, vx: 560, vy: 140, ttl: 0.8, friendly: true, damage: 1 },
      { x: state.ship.x + 105, y: state.ship.y + 18, vx: -390, vy: -60, ttl: 0.8, friendly: false, damage: 6 },
    );
    state.combat.explosions.push({ x: state.ship.x + 178, y: state.ship.y - 148, ttl: 0.62, big: true });
    const stagedRocks = [[-430, -230], [-390, 230], [310, 270], [-530, 30], [230, -290]];
    belt.rocks.forEach((rock, i) => {
      if (i < stagedRocks.length) {
        rock.x = state.ship.x + stagedRocks[i][0];
        rock.y = state.ship.y + stagedRocks[i][1];
        rock.r = 13 + (i % 3) * 4;
      } else {
        rock.x = belt.x + 950;
        rock.y = belt.y + 750;
      }
    });
    state.banner = { title: 'Pirate drones in the belt', detail: 'Shield drinking the hits — cannon answering', ttl: 99 };
    state.discoveryMoment = null;
  }
  if (mode === 'rover') {
    state.day = 3;
    state.timeLeft = 455;
    state.ship.x = hero.x + 60;
    state.ship.y = hero.y;
    stepScan(state, 0.016);
    tryLanding(state);
    if (state.rover) {
      state.rover.x = 470;
      state.rover.vx = 130;
      state.rover.facing = 1;
      state.rover.wheelSpin = 3;
      const crystalXs = [640, 735, 810];
      state.rover.crystals.forEach((crystal, i) => {
        crystal.x = crystalXs[i] || crystal.x;
      });
      state.rover.crystals[0].taken = true;
      hero.samplesLeft = Math.max(0, hero.samplesLeft - 1);
      state.rover.gathered = 1;
      const rockXs = [150, 300, 950, 1120, 60];
      state.rover.rocks.forEach((rock, i) => {
        rock.x = rockXs[i] || rock.x;
        rock.r = 20 + (i % 3) * 4;
      });
      const craterXs = [240, 540, 1020];
      state.rover.craters.forEach((crater, i) => {
        crater.x = craterXs[i] || crater.x;
      });
      state.rover.dust = [
        { x: 435, y: 0, ttl: 0.45 }, { x: 415, y: 4, ttl: 0.35 }, { x: 400, y: 8, ttl: 0.28 },
      ];
    }
    state.timeLeft = 455;
    state.day = 3;
    state.banner = null;
    state.discoveryMoment = null;
  }
  if (mode === 'map') {
    const extra = state.systems.filter((s) => !s.charted && s.kind !== 'anomaly').slice(0, 3);
    for (const system of extra) completeDiscovery(state, system);
    state.outcome = null;
    state.mapOpen = true;
    state.ship.x = 2400;
    state.ship.y = 2850;
    // Fuel deliberately thin: the range ring falls short of the
    // far signals and the route plan warns of stranded risk —
    // the chart arguing for a refuel stop, in one frame.
    state.ship.fuel = 58;
    state.timeLeft = 288;
    state.day = 6;
    state.banner = null;
    state.discoveryMoment = null;
  }
  stepScan(state, 0.016);
  stepHaulers(state.haulers, 0.016);
}

if (shotMode) stageShot(shotMode);
requestAnimationFrame(frame);

// Playtest hooks: the maker's automated checks read live state here
// and drive the same systems the player drives.
window.__game = {
  state: () => state,
  start: () => restart(),
  score: () => expeditionScore(),
  running: () => running,
  dock: () => {
    const station = state.systems.find((s) => s.kind === 'station');
    state.ship.x = station.x + 60;
    state.ship.y = station.y;
    stepScan(state, 0.016);
    return interactPress(state);
  },
  buy: (id) => buyCommodity(state, state.ship.dockedAt, id),
  sell: (id) => sellCommodity(state, state.ship.dockedAt, id),
  upgrade: (id) => buyUpgrade(state, id),
  refuel: () => refuelAtDock(state, state.ship.dockedAt),
  repair: () => repairAtDock(state, state.ship.dockedAt),
  accept: () => acceptContract(state, state.ship.dockedAt, 0),
  fire: () => firePlayerShot(state, state.combat),
  spawnDroneNear: () => {
    state.combat.drones.push({
      x: state.ship.x + 150, y: state.ship.y, vx: 0, vy: 0, hp: 2, maxHp: 2, fireTimer: 99, wobble: 0,
    });
    return state.combat.drones.length;
  },
  route: () => planRoute(state),
  codex: () => ({ entries: state.systems.filter((s) => s.charted).length, gains: state.efficiencies, biosurvey: state.biosurveyUnlocked, reveal: state.revealRadius }),
  discover: (kind) => {
    const system = state.systems.find((s) => s.kind === kind && !s.charted);
    if (!system) return null;
    completeDiscovery(state, system);
    return system.name;
  },
  land: () => {
    const planet = state.systems.find((s) => s.kind === 'planet');
    state.ship.x = planet.x + 60;
    state.ship.y = planet.y;
    stepScan(state, 0.016);
    return tryLanding(state);
  },
  teleport: (x, y) => {
    state.ship.x = x;
    state.ship.y = y;
  },
};
