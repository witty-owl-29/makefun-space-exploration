// Starfall Cartographer: the expedition loop. Fly, scan, discover,
// decide the next route — ten systems charted before the clock dies.

import { HOME_X, HOME_Y, buildSector } from './world.js';
import { createShip, stepShip } from './ship.js';
import { createInput } from './input.js';
import {
  CHART_TARGET, completeDiscovery, createScanner, harvestSample, liftOff,
  stepScan, tryCometHarvest, tryLanding, tryStationRefuel,
} from './scan.js';
import { createRenderer } from './render.js';
import { drawHud } from './ui.js';
import { createAudio } from './audio.js';
import { loadBestScore, loadMuted, recordScore, saveMuted } from './save.js';

const MISSION_SECONDS = 480;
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
  return {
    systems,
    ship: createShip(HOME_X, HOME_Y),
    scanner: createScanner(),
    audio,
    credits: 60,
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
    objective: `Chart ${CHART_TARGET} systems. Stations sell fuel; comets give it free.`,
    camera: { x: 0, y: 0 },
    lowFuelWarned: false,
  };
}

let state = freshExpedition();
const renderer = createRenderer(canvas, seed);
let running = false;
let lastFrame = performance.now();
let pingTimer = 0;

function expeditionScore() {
  return state.charted * 100 + state.credits + state.data * 5 +
    Math.round(state.ship.furthestFromHome / 25);
}

function endExpedition(outcome) {
  state.outcome = outcome;
  running = false;
  const score = expeditionScore();
  const best = recordScore(score);
  document.getElementById('end-title').textContent =
    outcome === 'won' ? '✦ The sector is charted' : 'The chart remains unfinished';
  document.getElementById('end-summary').textContent =
    outcome === 'won'
      ? `${state.charted} systems charted · score ${score} · best ${best}`
      : `${state.charted} of ${CHART_TARGET} systems charted · score ${score} · best ${best}`;
  document.getElementById('end-screen').classList.remove('hidden');
  if (outcome === 'won') audio.win();
  else audio.lose();
}

function handleActions() {
  if (input.consumePress('KeyM')) {
    saveMuted(audio.toggleMute());
  }
  if (input.consumePress('KeyR')) {
    restart();
    return;
  }
  const scanPressed = input.consumePress('KeyE') || input.consumePress('MouseScan');
  state.scanHeld = input.isHeld('KeyE') || scanPressed;
  if (input.consumePress('KeyL')) {
    if (state.ship.landedAt) liftOff(state);
    else tryLanding(state);
  }
  if (scanPressed) {
    if (state.ship.landedAt) harvestSample(state);
    else if (!tryStationRefuel(state)) tryCometHarvest(state);
  }
}

function step(dt) {
  if (!running) return;
  input.refresh();
  handleActions();
  stepShip(state.ship, input, dt);
  if (shotMode === 'cover') {
    state.ship.thrusting = true;
    state.ship.fuel = 96;
  }
  stepScan(state, dt);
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
  else if (state.timeLeft <= 0) endExpedition('lost-time');
  else if (state.ship.fuel <= 0 && Math.hypot(state.ship.vx, state.ship.vy) < 4 && !state.ship.landedAt) {
    endExpedition('lost-fuel');
  }
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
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
// the maker's screenshots show expeditions actually flown.
function stageShot(mode) {
  restart();
  const byKind = (kind) => state.systems.find((s) => s.kind === kind);
  const planet = byKind('planet');
  const ruin = byKind('ruin');
  const station = byKind('station');
  const anomaly = byKind('anomaly');
  const comet = byKind('comet');
  const preChart = [station, ruin, comet, planet].filter(Boolean);
  for (const system of preChart) completeDiscovery(state, system);
  state.outcome = null;
  if (mode === 'cover' && planet) {
    state.ship.x = planet.x - 330;
    state.ship.y = planet.y + 150;
    state.ship.angle = Math.atan2(planet.y - state.ship.y, planet.x - state.ship.x);
    state.ship.vx = Math.cos(state.ship.angle) * 110;
    state.ship.vy = Math.sin(state.ship.angle) * 110;
    state.ship.fuel = 96;
    state.timeLeft = 342;
    if (state.banner) state.banner.ttl = 99;
  }
  if (mode === 'scan' && anomaly) {
    state.ship.x = anomaly.x - 170;
    state.ship.y = anomaly.y + 70;
    state.ship.angle = Math.atan2(anomaly.y - state.ship.y, anomaly.x - state.ship.x);
    state.holdScan = true;
    state.scanHeld = true;
  }
  if (mode === 'surface' && planet) {
    state.ship.x = planet.x + 60;
    state.ship.y = planet.y;
    stepScan(state, 0.016);
    tryLanding(state);
    harvestSample(state);
  }
  if (mode === 'map' && station) {
    state.ship.x = station.x - 190;
    state.ship.y = station.y + 130;
    state.ship.angle = Math.atan2(station.y - state.ship.y, station.x - state.ship.x);
    state.ship.fuel = 38;
    state.timeLeft = 205;
  }
  if (mode !== 'cover') state.banner = null;
  stepScan(state, 0.016);
}

if (shotMode) stageShot(shotMode);
requestAnimationFrame(frame);

// Playtest hooks: the maker's automated checks read live state here.
window.__game = {
  state: () => state,
  start: () => restart(),
  score: () => expeditionScore(),
  running: () => running,
};
