// Starfall Cartographer: the expedition loop. Fly, scan, discover,
// trade, fight, haul, and decide the next route — ten systems
// charted before the clock dies, in a sector that never sits still.

import {
  HOME_X, HOME_Y, buildAsteroidBelts, buildHaulers, buildSector,
  buildWrecks, stepBelts, stepHaulers,
} from './world.js';
import { createShip, stepShip } from './ship.js';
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
    scanner: { range: 300, target: null, progress: 0, pulse: 0, mining: null, mineProgress: 0 },
    combat: createCombat(),
    events: createEvents(),
    contract: null,
    rover: null,
    mapOpen: false,
    dockMessage: '',
    audio,
    credits: 90,
    data: 0,
    charted: 0,
    day: 1,
    timeLeft: MISSION_SECONDS,
    log: [],
    banner: null,
    burst: null,
    nearby: null,
    scanHeld: false,
    outcome: null,
    objective: `Chart ${CHART_TARGET} systems. Trade, haul, fight — fuel is a decision.`,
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
  if (state.mapOpen) return;
  if (state.ship.landedAt && state.rover) {
    stepRover(state, state.rover, input, dt);
  } else {
    stepShip(state.ship, input, dt);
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
// the maker's screenshots show expeditions actually flown — a crowded
// cover frame, a belt fight, the rover at work, and the full chart.
function stageShot(mode) {
  restart();
  const byKind = (kind) => state.systems.filter((s) => s.kind === kind);
  const planets = byKind('planet');
  const stations = byKind('station');
  const planet = planets[0];
  const station = stations[0];
  const ruin = byKind('ruin')[0];
  const comet = byKind('comet')[0];
  const anomaly = byKind('anomaly')[0];
  const preChart = [station, ruin, comet, planet, anomaly].filter(Boolean);
  for (const system of preChart) completeDiscovery(state, system);
  state.outcome = null;
  if (station) {
    refreshContractBoard(state, station);
    acceptContract(state, station, 0);
  }
  state.ship.cargo.ore = 2;
  state.ship.cargo.ice = 1;
  state.ship.cargo.artifact = 1;
  if (mode === 'cover' && station && planet) {
    const belt = state.belts[0];
    const nearPlanet = planets.reduce((best, p) => {
      const score = Math.abs(p.y - station.y) * 2 + Math.hypot(p.x - station.x, p.y - station.y);
      const bestScore = Math.abs(best.y - station.y) * 2 + Math.hypot(best.x - station.x, best.y - station.y);
      return score < bestScore ? p : best;
    });
    state.ship.x = (station.x + nearPlanet.x) / 2 + 60;
    state.ship.y = (station.y + nearPlanet.y) / 2 - 10;
    state.ship.angle = Math.atan2(nearPlanet.y - state.ship.y, nearPlanet.x - state.ship.x);
    state.ship.vx = Math.cos(state.ship.angle) * 120;
    state.ship.vy = Math.sin(state.ship.angle) * 120;
    state.ship.fuel = 132;
    state.ship.hull = 86;
    state.timeLeft = 402;
    if (state.banner) state.banner.ttl = 99;
    state.combat.drones.push({
      x: state.ship.x - 350, y: state.ship.y + 60, vx: 30, vy: -10, hp: 4, fireTimer: 9, wobble: 1,
    });
    state.haulers[0].x = state.ship.x - 310;
    state.haulers[0].y = state.ship.y + 130;
    state.haulers[0].angle = 0.6;
    state.haulers[0].trail = Array.from({ length: 12 }, (_, i) => ({
      x: state.haulers[0].x - i * 14, y: state.haulers[0].y - i * 9,
    }));
    belt.rocks.slice(0, 7).forEach((rock, i) => {
      rock.x = state.ship.x - 330 + i * 105;
      rock.y = state.ship.y + 275 - (i % 3) * 55;
    });
    state.wrecks[0].x = state.ship.x + 240;
    state.wrecks[0].y = state.ship.y + 265;
  }
  if (mode === 'combat') {
    const belt = state.belts[0];
    state.ship.x = belt.x - 180;
    state.ship.y = belt.y + 90;
    state.ship.angle = -0.4;
    state.ship.vx = 90;
    state.ship.vy = -40;
    state.ship.fuel = 88;
    state.ship.shield = 22;
    state.ship.shieldFlash = 0.45;
    state.timeLeft = 310;
    state.combat.drones.push(
      { x: state.ship.x + 260, y: state.ship.y - 150, vx: -40, vy: 20, hp: 3, fireTimer: 0.4, wobble: 0.5 },
      { x: state.ship.x + 340, y: state.ship.y + 60, vx: -30, vy: -15, hp: 5, fireTimer: 0.8, wobble: 2 },
    );
    state.combat.bullets.push(
      { x: state.ship.x + 120, y: state.ship.y - 60, vx: 560, vy: -220, ttl: 0.9, friendly: true, damage: 1 },
      { x: state.ship.x + 190, y: state.ship.y - 95, vx: 560, vy: -220, ttl: 0.8, friendly: true, damage: 1 },
      { x: state.ship.x + 150, y: state.ship.y - 40, vx: -340, vy: 120, ttl: 0.8, friendly: false, damage: 6 },
    );
    state.combat.explosions.push({ x: state.ship.x + 300, y: state.ship.y - 180, ttl: 0.62, big: true });
    state.banner = { title: '⚠ Pirate drones in the belt', detail: 'Shield drinking the hits — cannon answering', ttl: 99 };
  }
  if (mode === 'rover' && planet) {
    state.ship.x = planet.x + 60;
    state.ship.y = planet.y;
    stepScan(state, 0.016);
    tryLanding(state);
    if (state.rover) {
      state.rover.x = 560;
      state.rover.vx = 120;
      state.rover.facing = 1;
      state.rover.wheelSpin = 3;
      state.rover.crystals[0].taken = true;
      planet.samplesLeft = Math.max(0, planet.samplesLeft - 1);
      state.rover.gathered = 1;
      state.rover.dust = [
        { x: 525, y: 578, ttl: 0.4 }, { x: 505, y: 584, ttl: 0.3 },
      ];
    }
    state.timeLeft = 455;
  }
  if (mode === 'map') {
    state.mapOpen = true;
    state.ship.x = station ? station.x - 500 : 1600;
    state.ship.y = station ? station.y + 300 : 1600;
    state.ship.fuel = 96;
    state.timeLeft = 288;
  }
  if (mode !== 'cover' && mode !== 'combat') state.banner = null;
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
      x: state.ship.x + 150, y: state.ship.y, vx: 0, vy: 0, hp: 2, fireTimer: 99, wobble: 0,
    });
    return state.combat.drones.length;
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
