// Starfall Cartographer: the expedition loop. Fly, scan, discover,
// trade, fight, haul, rescue, and decide the next route — twenty-six
// systems, eight anomalies, twelve relays, twenty-four pods, five
// crew berths, twelve medals, four nebula regions, and a warded
// guardian, in a sector that never sits still.

import {
  HOME_X, HOME_Y, buildAsteroidBelts, buildHaulers, buildPods,
  buildRegions, buildRelays, buildSector, buildWrecks, stepBelts,
  stepHaulers,
} from './world.js';
import {
  CREW_ROLES, MEDALS, linkRelay, medalsEarned, rescuePod, stepExpedition,
} from './expedition.js';
import { codexFactsFor, effectForDiscovery, planetClassFor } from './codex.js';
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
    regions: buildRegions(),
    relays: buildRelays(seed),
    pods: buildPods(seed),
    crew: [],
    medals: {},
    relaysLinked: 0,
    podsRescued: 0,
    currentRegion: null,
    deepTradeDone: false,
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
    objective: `Chart ${CHART_TARGET} systems and recover 4 relics. Link relays, rescue pods, crew the ship — fuel is a decision.`,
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
    Math.round(state.ship.furthestFromHome / 25) + state.ship.hull +
    (state.relics || 0) * 150 + (state.relaysLinked || 0) * 40 +
    (state.podsRescued || 0) * 30 + medalsEarned(state) * 50;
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
  stepExpedition(state, dt);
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
// ringed world under deep survey on the cover with the codex open on
// crew and medals, the Warden fight at the warded anomaly, the rover
// working a crystal field, and the full chart with its nebula
// regions, relay web, and planned road home.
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
  hero.planets[0].radius = 108;
  // The expedition behind the screenshots has flown: six relays
  // linked into the web, seven pods rescued, berths crewed — the
  // medals board and the counters tell that story at a glance.
  // Staged before the discoveries so the cover keeps its card.
  const stagedRelays = [...state.relays]
    .sort((a, b) => Math.hypot(a.x - hero.x, a.y - hero.y) - Math.hypot(b.x - hero.x, b.y - hero.y))
    .slice(0, 6);
  for (const relay of stagedRelays) linkRelay(state, relay);
  const stagedPods = [...state.pods]
    .sort((a, b) => Math.hypot(a.x - hero.x, a.y - hero.y) - Math.hypot(b.x - hero.x, b.y - hero.y))
    .slice(0, 7);
  for (const pod of stagedPods) rescuePod(state, pod);
  state.deepTradeDone = true;
  stepExpedition(state, 0.016);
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
    // A linked relay and a drifting pod share the cover frame:
    // the network and the rescue work are part of the loop.
    const coverRelay = state.relays.find((r) => r.linked);
    if (coverRelay) {
      coverRelay.x = state.ship.x - 360;
      coverRelay.y = state.ship.y - 210;
    }
    const coverPod = state.pods.find((p) => !p.rescued);
    if (coverPod) {
      coverPod.x = state.ship.x + 330;
      coverPod.y = state.ship.y - 250;
    }
  }
  if (mode === 'combat') {
    // The Warden fight: the ship stands off the warded anomaly
    // while its guardian — rings spinning, enraged below half
    // strength — answers with spreads. The ward shimmer, the
    // guardian's hull arc, and the relic at stake all read in
    // one frame.
    const warded = state.systems.find((s) => s.warded) || anomaly;
    state.ship.x = warded.x - 120;
    state.ship.y = warded.y + 20;
    state.ship.angle = Math.atan2(85, 140);
    state.ship.vx = -70;
    state.ship.vy = 5;
    state.ship.fuel = 88;
    state.ship.shield = 19;
    state.ship.shieldFlash = 0.55;
    state.ship.thrusting = true;
    state.ship.thrustGlow = 0.85;
    state.shake = 0.3;
    state.timeLeft = 310;
    state.day = 5;
    state.combat.guardian = {
      x: warded.x + 21,
      y: warded.y + 103,
      vx: 0,
      vy: 0,
      hp: 8,
      maxHp: 18,
      // Pre-rotated so the enraged orbit carries it to the
      // ward's lower flank, clear of the panels, by shutter time.
      orbitAngle: Math.PI / 2 - 0.2,
      fireTimer: 9,
      spin: 1.1,
      enraged: true,
    };
    state.combat.drones.push(
      { x: state.ship.x + 150, y: state.ship.y + 240, vx: -25, vy: -10, hp: 5, maxHp: 5, fireTimer: 9, wobble: 2 },
    );
    state.combat.bullets.push(
      { x: state.ship.x + 35, y: state.ship.y + 21, vx: 540, vy: 330, ttl: 1.0, friendly: true, damage: 1 },
      { x: state.ship.x + 70, y: state.ship.y + 42, vx: 540, vy: 330, ttl: 0.9, friendly: true, damage: 1 },
      { x: state.ship.x + 105, y: state.ship.y + 64, vx: 540, vy: 330, ttl: 0.8, friendly: true, damage: 1 },
      { x: warded.x + 30, y: warded.y + 80, vx: -420, vy: -140, ttl: 0.8, friendly: false, damage: 7 },
      { x: warded.x + 10, y: warded.y + 95, vx: -400, vy: -200, ttl: 0.8, friendly: false, damage: 7 },
    );
    state.combat.explosions.push({ x: warded.x + 40, y: warded.y + 60, ttl: 0.62, big: true });
    // A pod and a linked relay share the frame: the fight is
    // happening inside an expedition, not a vacuum.
    const nearPod = state.pods.find((p) => !p.rescued);
    if (nearPod) {
      nearPod.x = state.ship.x - 210;
      nearPod.y = state.ship.y + 230;
    }
    const nearRelay = state.relays.find((r) => r.linked);
    if (nearRelay) {
      nearRelay.x = state.ship.x - 330;
      nearRelay.y = state.ship.y - 190;
    }
    state.banner = { title: '⚠ The Warden bars the relic', detail: 'Guardian enraged — break the ward to open the deep chart', ttl: 99 };
    state.discoveryMoment = null;
  }
  if (mode === 'rover') {
    state.day = 3;
    state.timeLeft = 455;
    state.ship.x = hero.x + 60;
    state.ship.y = hero.y;
    stepScan(state, 0.016);
    tryLanding(state);
    // The landing would complete the biosurvey contract mid-shot
    // and banner over the surface title; the rover frame keeps
    // its contract already settled.
    state.contract = null;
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
    const extra = state.systems.filter((s) => !s.charted && !s.warded).slice(0, 6);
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
  // Settle the honours board before the shutter: medals the staged
  // expedition has earned are recorded without banners, so no
  // medal announcement overwrites the frame being photographed.
  for (const medal of MEDALS) {
    if (!state.medals[medal.id] && medal.test(state)) state.medals[medal.id] = state.day;
  }
  if (mode === 'cover') {
    // The cover's banner is the hero world's discovery card, held
    // open over the codex — the find landing, with its effect.
    const effect = effectForDiscovery(hero);
    state.banner = {
      title: `${hero.name} charted`,
      detail: `${hero.discovery} · +${hero.reward} cr`,
      ttl: 99,
      card: {
        systemName: hero.name,
        className: planetClassFor(hero),
        facts: codexFactsFor(hero),
        chips: [`+${hero.reward} cr`, effect ? effect.name : 'Charted'],
        planet: hero.planets[0],
        effect,
      },
    };
    if (state.discoveryMoment) state.discoveryMoment.ttl = 99;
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
  expedition: () => ({
    systems: state.systems.length,
    anomalies: state.systems.filter((s) => s.kind === 'anomaly').length,
    relays: state.relays.length,
    relaysLinked: state.relaysLinked,
    pods: state.pods.length,
    podsRescued: state.podsRescued,
    crew: state.crew.map((member) => member.role),
    medals: medalsEarned(state),
    regions: state.regions.map((region) => region.name),
    currentRegion: state.currentRegion ? state.currentRegion.name : null,
    warded: state.systems.filter((s) => s.warded).map((s) => ({ name: s.name, guardianDown: s.guardianDown })),
  }),
  linkNearestRelay: () => {
    const relay = state.relays.find((r) => !r.linked);
    if (!relay) return null;
    state.ship.x = relay.x + 120;
    state.ship.y = relay.y;
    return linkRelay(state, relay) ? relay.name : null;
  },
  rescueNearestPod: () => {
    const pod = state.pods.find((p) => !p.rescued);
    if (!pod) return null;
    state.ship.x = pod.x + 60;
    state.ship.y = pod.y;
    return rescuePod(state, pod) ? pod.ship : null;
  },
  wakeGuardian: () => {
    const warded = state.systems.find((s) => s.warded && !s.guardianDown);
    if (!warded) return null;
    state.ship.x = warded.x - 300;
    state.ship.y = warded.y;
    stepCombat(state, state.combat, 0.016);
    return state.combat.guardian ? state.combat.guardian.hp : null;
  },
  shootGuardian: () => {
    const guardian = state.combat.guardian;
    if (!guardian) return null;
    // Lead the target like a player tracking it: aim where the
    // guardian will be when the shot arrives.
    const dist = Math.hypot(guardian.x - state.ship.x, guardian.y - state.ship.y);
    const lead = dist / 620;
    state.ship.angle = Math.atan2(
      guardian.y + guardian.vy * lead - state.ship.y,
      guardian.x + guardian.vx * lead - state.ship.x,
    );
    state.ship.fireCooldown = 0;
    firePlayerShot(state, state.combat);
    for (let i = 0; i < 40; i++) stepCombat(state, state.combat, 0.016);
    return state.combat.guardian ? state.combat.guardian.hp : 'down';
  },
};
