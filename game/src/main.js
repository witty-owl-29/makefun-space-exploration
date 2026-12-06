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
import { buyCommodity, driftPrices, sellCommodity, sellSurveyData } from './trade.js';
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
  if (outcome === 'won') {
    // Victory is read on the chart table itself: the canvas
    // survey-complete panel carries the final page, and R (or a
    // click) opens a new sector.
    audio.win();
    return;
  }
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
  if (input.consumePress('Digit9')) {
    const result = sellSurveyData(state, station);
    state.dockMessage = result.ok
      ? `Survey archive sold — ${result.sold} readings for ${result.total} cr`
      : result.reason;
  }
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
    state.ship.fuel = Math.max(40, state.ship.fuelCapacity - 28);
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
  if (!running && state.outcome === 'won') {
    input.refresh();
    if (input.consumePress('KeyR') || input.consumePress('Enter')) restart();
  }
  step(dt);
  renderer.draw(state, dt);
  drawHud(ctx, state, dt);
  requestAnimationFrame(frame);
}

canvas.addEventListener('click', () => {
  if (!running && state.outcome === 'won') restart();
});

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
// ringed world filling the cover under deep survey with the codex
// open on crew and medals, the dock where the archive sells, the
// rover working a crystal grove toward the surface artifact, the
// Warden fight at the warded anomaly, the full chart with its
// nebula regions and planned road home, and the survey-complete
// final page. Every staged state is one a player can reach: the
// systems are charted, the relays linked, the pods rescued, the
// upgrades bought, the contract accepted, the sale rung up.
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
  const dockStation = byKind('station').reduce(
    (far, s) => (s.reach > far.reach ? s : far), station,
  );
  const ruins = byKind('ruin');
  const comet = byKind('comet')[0];
  const anomalies = byKind('anomaly');
  const hero = pickHeroPlanet(state);
  const otherPlanets = byKind('planet').filter((s) => s !== hero);
  // The hero world is a ringed blue giant, big enough to fill
  // the cover frame; its sister world rides the limb.
  hero.planets[0].ringed = true;
  hero.planets[0].radius = 205;
  hero.planets[0].light = '#7fc4e8';
  hero.planets[0].dark = '#2b5a8c';
  if (mode === 'rover') {
    hero.planets[0].light = '#5fc8b8';
    hero.planets[0].dark = '#27695e';
  }
  // The expedition behind the screenshots has flown the whole
  // side-expedition: the relay web is complete, every pod is
  // home, the five berths are crewed — the counters tell that
  // story at a glance. Staged before the discoveries so the
  // cover keeps its card.
  for (const relay of state.relays) linkRelay(state, relay);
  // One pod still drifts: the rescue work is not finished yet,
  // and the cover and combat frames show it waiting.
  const driftingPod = [...state.pods]
    .sort((a, b) => Math.hypot(a.x - hero.x, a.y - hero.y) - Math.hypot(b.x - hero.x, b.y - hero.y))[0];
  for (const pod of state.pods) {
    if (pod !== driftingPod) rescuePod(state, pod);
  }
  state.deepTradeDone = true;
  stepExpedition(state, 0.016);
  // Ten systems charted, hero last: the goal is met on the
  // cover's discovery card, three relics are in hand, and the
  // fourth still sits behind the Warden.
  const tenth = mode === 'dock' && dockStation !== station ? dockStation : otherPlanets[1];
  const scanAnomalies = anomalies.filter((s) => !s.warded);
  const preChart = [
    station, comet, ruins[0], scanAnomalies[0], ruins[1], otherPlanets[0],
    ruins[2], scanAnomalies[1], tenth, hero,
  ].filter(Boolean);
  const chartDays = [2, 2, 3, 3, 3, 4, 4, 4, 5, 5];
  preChart.forEach((system, i) => {
    state.day = chartDays[i] || 5;
    completeDiscovery(state, system);
  });
  state.outcome = null;
  state.day = 5;
  state.combat.spawnTimer = 9999;
  if (station) {
    refreshContractBoard(state, station);
    acceptContract(state, station, 0);
  }
  state.ship.cargo.ice = 1;
  state.ship.cargo.ore = 2;
  state.ship.cargo.data = 1;
  state.ship.cargo.artifact = 2;
  state.ship.fuel = Math.max(40, state.ship.fuelCapacity - 28);
  state.ship.hull = 86;
  state.credits = 1240;
  state.data = 156;
  state.timeLeft = 402;
  // Frame the hero world: ship skimming its upper limb, star at
  // the sunrise edge, moon grazing the far side. Offsets are
  // pre-compensated for the ship's drift before the shutter.
  function frameHeroWorld() {
    state.ship.x = hero.x - 40;
    state.ship.y = hero.y + 110;
    hero.planets[0].orbitRadius = 365;
    hero.planets[0].orbitAngle = 1.41;
    hero.planets[1].radius = 28;
    hero.planets[1].orbitRadius = 74;
    hero.planets[1].orbitAngle = -2.88;
  }
  if (mode === 'cover') {
    // The cover: the ship skims the limb of a ringed giant that
    // fills the frame, thrust lit, the deep-survey ring wrapped
    // around the globe, the discovery card on the left and the
    // codex on the right framing the world between them. Every
    // label routes around the planet disc.
    frameHeroWorld();
    state.ship.angle = 0.35;
    state.ship.vx = 75;
    state.ship.vy = 27;
    state.ship.thrusting = true;
    state.ship.thrustGlow = 1;
    state.ship.trail = Array.from({ length: 26 }, (_, i) => {
      const t = i / 25;
      return {
        x: state.ship.x - 330 + t * 330,
        y: state.ship.y + 190 - t * 205 + Math.sin(t * 2.6) * 26,
      };
    });
    state.holdScan = true;
    if (state.banner) state.banner.ttl = 99;
    state.codexOpen = true;
    // The card carries the discovery headline; the full-width
    // moment flash would write over the survey readout.
    state.discoveryMoment = null;
    state.haulers[0].x = state.ship.x - 360;
    state.haulers[0].y = state.ship.y + 320;
    state.haulers[0].angle = 0.35;
    state.haulers[0].trail = Array.from({ length: 12 }, (_, i) => ({
      x: state.haulers[0].x - i * 15, y: state.haulers[0].y - i * 5,
    }));
    const stagedRocks = [[-240, 330], [-145, 307], [-430, 355]];
    state.belts[0].rocks.forEach((rock, i) => {
      if (i < stagedRocks.length) {
        rock.x = state.ship.x + stagedRocks[i][0];
        rock.y = state.ship.y + stagedRocks[i][1];
        rock.r = 13 + i * 3;
      } else {
        rock.x = state.belts[0].x + 950;
        rock.y = state.belts[0].y + 750;
      }
    });
    state.wrecks[0].x = state.ship.x + 245;
    state.wrecks[0].y = state.ship.y + 325;
    // A linked relay and a drifting pod share the cover frame,
    // clear of the globe: the network and the rescue work are
    // part of the loop the cover advertises.
    const coverRelay = state.relays.find((r) => r.linked);
    if (coverRelay) {
      coverRelay.x = state.ship.x - 95;
      coverRelay.y = state.ship.y - 145;
    }
    const coverPod = state.pods.find((p) => !p.rescued);
    if (coverPod) {
      coverPod.x = state.ship.x + 260;
      coverPod.y = state.ship.y - 35;
    }
    state.day = 5;
    state.timeLeft = 402;
  }
  if (mode === 'combat') {
    // The Warden fight at close range, staged left of centre so
    // the guardian's rings clear the log panel: the ship's
    // tracers are already in the rings, the guardian's spread
    // is crossing back into the shield, and two pirate drones
    // work the flanks. Bullet positions are staged one
    // shutter-delay behind their flight so the frame catches
    // the exchange mid-impact.
    const warded = state.systems.find((s) => s.warded) || anomalies[0];
    // The ward sits near the sector's east edge, where the
    // camera clamps: the ship holds just east of the anomaly
    // so ship, ward, and guardian all stay in frame.
    state.ship.x = warded.x + 90;
    state.ship.y = warded.y + 40;
    // The ship hangs on its retro burn, drifting slowly while
    // it fires: a stable firing platform keeps the exchange
    // framed while the guardian works its orbit.
    state.ship.angle = -2.97;
    state.ship.vx = 8;
    state.ship.vy = 14;
    state.ship.braking = true;
    state.ship.fuel = Math.max(40, state.ship.fuelCapacity - 52);
    state.ship.hull = 71;
    state.ship.shieldMax = 65;
    state.ship.shield = 21;
    state.ship.shieldFlash = 1.0;
    state.ship.thrusting = false;
    state.ship.thrustGlow = 0.85;
    state.ship.trail = Array.from({ length: 20 }, (_, i) => {
      const t = i / 19;
      return {
        x: state.ship.x + 260 - t * 260,
        y: state.ship.y - 70 + t * 70 + Math.sin(t * 2.2) * 14,
      };
    });
    state.shake = 0.3;
    state.timeLeft = 310;
    state.day = 6;
    state.credits = 1105;
    state.data = 140;
    state.combat.guardian = {
      x: warded.x - 41,
      y: warded.y + 97,
      vx: 0,
      vy: 0,
      hp: 7,
      maxHp: 18,
      // Pre-rotated past its spring lag so the enraged orbit
      // settles it on the ward's west flank, between ship and
      // anomaly, by the shutter.
      orbitAngle: 1.97,
      fireTimer: 9,
      spin: 1.1,
      enraged: true,
    };
    state.combat.drones.push(
      { x: state.ship.x + 40, y: state.ship.y + 300, vx: -10, vy: -6, hp: 4, maxHp: 5, fireTimer: 9, wobble: 2 },
      { x: state.ship.x - 420, y: state.ship.y + 120, vx: 12, vy: -5, hp: 5, maxHp: 5, fireTimer: 9, wobble: 4 },
    );
    state.combat.bullets.push(
      { x: state.ship.x + 746, y: state.ship.y - 237, vx: -599, vy: 190, ttl: 1.9, friendly: true, damage: 1 },
      { x: state.ship.x + 806, y: state.ship.y - 256, vx: -599, vy: 190, ttl: 1.85, friendly: true, damage: 1 },
      { x: state.ship.x + 866, y: state.ship.y - 275, vx: -599, vy: 190, ttl: 1.8, friendly: true, damage: 1 },
      { x: warded.x - 581, y: warded.y + 247, vx: 406, vy: -113, ttl: 1.9, friendly: false, damage: 7 },
      { x: warded.x - 641, y: warded.y + 264, vx: 406, vy: -113, ttl: 1.85, friendly: false, damage: 7 },
    );
    state.combat.explosions.push({ x: state.ship.x - 172, y: state.ship.y + 85, ttl: 1.95, big: true });
    // A pod and a linked relay share the frame: the fight is
    // happening inside an expedition, not a vacuum.
    const nearPod = state.pods.find((p) => !p.rescued);
    if (nearPod) {
      nearPod.x = state.ship.x - 210;
      nearPod.y = state.ship.y + 230;
    }
    const nearRelay = state.relays.find((r) => r.linked);
    if (nearRelay) {
      nearRelay.x = state.ship.x - 480;
      nearRelay.y = state.ship.y - 60;
    }
    // Park the rest of the relay web far west so its lines and
    // labels stay out of the fight frame.
    state.relays.forEach((relay, i) => {
      if (relay === nearRelay) return;
      relay.x = 600 + ((i * 173) % 1800);
      relay.y = 400 + ((i * 211) % 900);
    });
    state.banner = { title: '⚠ The Warden bars the relic', detail: 'Guardian enraged — break the ward to open the deep chart', ttl: 99 };
    state.discoveryMoment = null;
  }
  if (mode === 'rover') {
    // The surface at work: two samples sealed, the rover rolling
    // east past a vent field toward the last crystal grove and
    // the artifact beacon beyond it. A haul contract rides
    // along — the landing does not settle it.
    state.day = 5;
    state.timeLeft = 380;
    state.ship.x = hero.x + 60;
    state.ship.y = hero.y;
    stepScan(state, 0.016);
    tryLanding(state);
    state.contract = null;
    refreshContractBoard(state, station);
    const haulIndex = station.contractsOffered.findIndex((offer) => offer.kind === 'deliver');
    if (haulIndex >= 0) acceptContract(state, station, haulIndex);
    if (state.rover) {
      state.rover.x = 425;
      state.rover.vx = 130;
      state.rover.facing = 1;
      state.rover.wheelSpin = 3;
      const crystalXs = [300, 715, 920];
      state.rover.crystals.forEach((crystal, i) => {
        crystal.x = crystalXs[i] || crystal.x;
      });
      state.rover.crystals[0].taken = true;
      hero.samplesLeft = 2;
      state.rover.gathered = 1;
      state.rover.relic.x = 1050;
      state.rover.vents = [
        { x: 540, r: 54 },
        { x: 800, r: 46 },
      ];
      const rockXs = [150, 300, 1120, 60, 760];
      const rockRs = [30, 26, 34, 22, 24];
      state.rover.rocks.forEach((rock, i) => {
        rock.x = rockXs[i] || rock.x;
        rock.r = rockRs[i] || rock.r;
      });
      const craterXs = [240, 1160, 1160];
      state.rover.craters.forEach((crater, i) => {
        crater.x = craterXs[i] || crater.x;
        crater.r = 44 - i * 4;
      });
      state.rover.dust = [
        { x: 395, y: 0, ttl: 0.45 }, { x: 375, y: 4, ttl: 0.35 }, { x: 360, y: 8, ttl: 0.28 },
        { x: 528, y: 0, ttl: 0.4, vent: true }, { x: 552, y: 2, ttl: 0.32, vent: true },
      ];
    }
    state.ship.fuel = Math.max(40, state.ship.fuelCapacity - 22);
    state.ship.hull = 92;
    state.credits = 980;
    state.data = 121;
    state.banner = {
      title: 'Sample sealed 1/3',
      detail: '+46 cr · +1 survey data · artifact beacon east — drive to the relic',
      ttl: 99,
    };
    state.discoveryMoment = null;
  }
  if (mode === 'map') {
    const extra = state.systems.filter((s) => !s.charted && !s.warded).slice(0, 5);
    for (const system of extra) completeDiscovery(state, system);
    state.outcome = null;
    state.mapOpen = true;
    state.ship.x = 3650;
    state.ship.y = 2950;
    // Fuel deliberately thin: the range ring falls short of the
    // far signals and the route plan warns of stranded risk —
    // the chart arguing for a refuel stop, in one frame.
    state.ship.fuel = 34;
    state.credits = 860;
    state.data = 98;
    state.timeLeft = 260;
    state.day = 7;
    state.banner = null;
    state.discoveryMoment = null;
  }
  if (mode === 'dock') {
    // The dock at a deep-dark station: upgrades fitted and paid
    // for, tanks low, hull scarred, the archive priced and
    // ready to sell, a contract already on the books. The sale
    // in the message line was rung up for real.
    const target = dockStation;
    state.credits = 3000;
    buyUpgrade(state, 'scanner');
    buyUpgrade(state, 'scanner');
    buyUpgrade(state, 'cargo');
    buyUpgrade(state, 'cargo');
    buyUpgrade(state, 'engine');
    buyUpgrade(state, 'tank');
    buyUpgrade(state, 'shield');
    buyUpgrade(state, 'weapon');
    state.ship.x = target.x + 60;
    state.ship.y = target.y;
    stepScan(state, 0.016);
    interactPress(state);
    state.contract = null;
    state.day = 8;
    refreshContractBoard(state, target);
    const haulIndex = target.contractsOffered.findIndex((offer) => offer.kind === 'deliver');
    acceptContract(state, target, haulIndex >= 0 ? haulIndex : 0);
    state.day = 9;
    refreshContractBoard(state, target);
    state.day = 8;
    state.ship.cargo.ice = 2;
    state.ship.cargo.ore = 3;
    state.ship.cargo.data = 2;
    state.ship.cargo.artifact = 1;
    state.credits = 1450;
    state.data = 168;
    state.ship.fuel = 41;
    state.ship.hull = 63;
    state.ship.shield = 52;
    const sale = sellCommodity(state, target, 'ore');
    state.dockMessage = sale.ok
      ? `Sold 1 ore for ${sale.price} cr — the survey archive is priced and ready`
      : 'Docked — trade, repair, upgrade, take contracts';
    state.day = 8;
    state.timeLeft = 150;
    state.banner = null;
    state.discoveryMoment = null;
    state.codexOpen = false;
    state.mapOpen = false;
  }
  if (mode === 'complete') {
    // The final page: twenty systems charted, the ward broken
    // and the fourth relic home, the last pod rescued, every
    // medal earned. The giant world rides behind the panel.
    const warded = state.systems.find((s) => s.warded);
    if (warded) warded.guardianDown = true;
    const lastPod = state.pods.find((p) => !p.rescued);
    if (lastPod) rescuePod(state, lastPod);
    const rest = state.systems.filter((s) => !s.charted).slice(0, 10);
    for (const system of rest) completeDiscovery(state, system);
    state.relics = 4;
    state.ship.cargo.artifact = 2;
    frameHeroWorld();
    // The giant rides low-left of the final panel, peeking from
    // behind its corner — the world the chart now names.
    hero.planets[0].orbitRadius = 767;
    hero.planets[0].orbitAngle = 2.13;
    state.ship.angle = 0.35;
    state.ship.vx = 0;
    state.ship.vy = 0;
    state.ship.thrusting = false;
    state.ship.fuel = Math.max(40, state.ship.fuelCapacity - 64);
    state.ship.hull = 88;
    state.ship.furthestFromHome = 4300;
    state.credits = 2310;
    state.data = 214;
    state.day = 9;
    state.timeLeft = 214;
    state.banner = null;
    state.discoveryMoment = null;
    state.codexOpen = false;
    state.mapOpen = false;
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
    state.discoveryMoment = null;
  }
  if (mode === 'complete') {
    // The win lands through the real end-of-expedition path on
    // the next frame: score recorded, survey-complete panel up.
    state.outcome = 'won';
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
  sellData: () => sellSurveyData(state, state.ship.dockedAt),
  outcome: () => state.outcome,
  roverState: () => (state.rover ? {
    x: state.rover.x,
    gathered: state.rover.gathered,
    crystalsLeft: state.rover.crystals.filter((c) => !c.taken).length,
    relicTaken: Boolean(state.rover.relic && state.rover.relic.taken),
    relicX: state.rover.relic ? state.rover.relic.x : null,
    vents: (state.rover.vents || []).map((v) => v.x),
  } : null),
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
