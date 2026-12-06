// Scanning and discovery: hold position near a system, let the array
// answer, and the find lands in the log — credits, survey data, cargo
// worth hauling, and sometimes an upgrade that redraws the route
// home. The same key mines belt ore, salvages wrecks, and docks at
// stations, where the market, the contract board, and the upgrade
// shop wait. A solar storm halves the array's reach; a nebula region
// dampens it to three-fifths but doubles every reading; each linked
// relay stretches it six percent further. The warded anomaly
// refuses the scan outright until its guardian is driven off.

import { nearestSystem, regionAt } from './world.js';
import { addCargo, applyUpgrade } from './ship.js';
import { mineNearestRock } from './combat.js';
import { trySalvageWreck } from './events.js';
import { createRoverRun, roverAtLander } from './rover.js';
import { applyDiscoveryEffect, codexFactsFor, planetClassFor } from './codex.js';
import { NEBULA_DATA_FACTOR, NEBULA_SCAN_FACTOR, crewDataMul } from './expedition.js';

export const BASE_SCAN_RANGE = 300;
export const SCAN_SECONDS = 1.15;
export const CHART_TARGET = 10;
export const RELIC_TARGET = 4;
const DEEP_SURVEY_SECONDS = 1.6;
const ICE_FUEL = 34;
const MINE_SECONDS = 1.4;

export function createScanner() {
  return { range: BASE_SCAN_RANGE, target: null, progress: 0, pulse: 0, mining: null, mineProgress: 0 };
}

export function widenScanner(scanner, factor = 1.45) {
  scanner.range = Math.round(scanner.range * factor);
}

export function relayScanFactor(state) {
  return 1 + (state.relaysLinked || 0) * 0.06;
}

export function effectiveScanRange(state) {
  let range = state.scanner.range * relayScanFactor(state);
  if (state.currentRegion) range *= NEBULA_SCAN_FACTOR;
  if (state.events && state.events.stormLeft > 0) range *= 0.5;
  return Math.round(range);
}

export function isWardedBlocked(system) {
  return Boolean(system && system.warded && !system.guardianDown);
}

export function stepScan(state, dt) {
  const { ship, systems, scanner } = state;
  scanner.pulse = (scanner.pulse + dt * 0.9) % 1;
  const range = effectiveScanRange(state);
  const near = nearestSystem(systems, ship.x, ship.y, range);
  state.nearby = near;
  scanner.deepSurvey = false;
  if (state.holdScan && near &&
      (!near.system.charted ||
        (near.system.kind === 'planet' && !near.system.deepSurveyed))) {
    scanner.target = near.system;
    scanner.progress = 0.68;
    scanner.deepSurvey = near.system.charted;
    return;
  }
  if (ship.landedAt || ship.dockedAt) {
    scanner.target = null;
    scanner.progress = 0;
    return;
  }
  if (state.scanHeld) {
    const rock = mineNearestRock(state);
    if (rock && (!near || near.system.charted)) {
      scanner.mining = rock;
      scanner.mineProgress += dt / MINE_SECONDS;
      if (scanner.mineProgress >= 1) {
        scanner.mineProgress = 0;
        rock.oreLeft -= 1;
        const added = addCargo(ship, 'ore', 1);
        logDiscovery(state, 'Belt ore mined', added ? '+1 belt ore in the hold' : 'Hold full — ore left drifting');
        state.audio.harvest();
      }
      return;
    }
  }
  scanner.mining = null;
  scanner.mineProgress = Math.max(0, scanner.mineProgress - dt);
  if (near && near.system.charted && near.system.kind === 'planet' &&
      !near.system.deepSurveyed && state.scanHeld) {
    scanner.target = near.system;
    scanner.deepSurvey = true;
    scanner.progress += dt / DEEP_SURVEY_SECONDS;
    if (scanner.progress >= 1) {
      completeDeepSurvey(state, near.system);
      scanner.progress = 0;
      scanner.target = null;
      scanner.deepSurvey = false;
    }
    return;
  }
  if (!near || near.system.charted) {
    scanner.target = null;
    scanner.progress = 0;
    return;
  }
  if (isWardedBlocked(near.system)) {
    // The ward eats the array's answer: the scan shows its target
    // but never lands until the guardian is driven off.
    scanner.target = near.system;
    scanner.warded = true;
    scanner.progress = Math.min(scanner.progress, 0.12);
    return;
  }
  scanner.warded = false;
  if (state.scanHeld) {
    scanner.target = near.system;
    scanner.progress += dt / SCAN_SECONDS;
    if (scanner.progress >= 1) {
      completeDiscovery(state, near.system);
      scanner.progress = 0;
      scanner.target = null;
    }
  } else {
    scanner.progress = Math.max(0, scanner.progress - dt * 0.6);
    if (scanner.progress === 0) scanner.target = null;
  }
}

export function logDiscovery(state, title, detail) {
  state.log.unshift({ title, detail, day: state.day });
  state.log = state.log.slice(0, 7);
  state.banner = { title, detail, ttl: 2.6 };
}

export function completeDiscovery(state, system) {
  system.charted = true;
  system.chartedDay = state.day;
  state.charted += 1;
  state.credits += system.reward;
  // Nebula readings are worth double and a scientist aboard reads
  // a quarter more from every signal — where you chart pays.
  const inNebula = state.regions ? regionAt(state.regions, system.x, system.y) : null;
  const dataGain = Math.round(
    system.dataValue * (inNebula ? NEBULA_DATA_FACTOR : 1) * crewDataMul(state),
  );
  state.data += dataGain;
  const chips = [`+${system.reward} cr`, `+${dataGain} data`];
  if (inNebula) chips.push('nebula ×2');
  let detail = `${system.discovery} · +${system.reward} cr · +${dataGain} data${inNebula ? ` (${inNebula.name} bonus)` : ''}`;
  const effect = applyDiscoveryEffect(state, system);
  if (effect) {
    detail += ` · ${effect.name}`;
    chips.push(effect.name);
  }
  if (system.kind === 'anomaly' && addCargo(state.ship, 'data', 1) > 0) {
    detail += ' · +1 survey data pack';
    chips.push('+1 data pack');
  }
  if (system.kind === 'ruin' && addCargo(state.ship, 'artifact', 1) > 0) {
    detail += ' · +1 relic artifact';
    state.relics = (state.relics || 0) + 1;
    chips.push(`Relic ${state.relics}/${RELIC_TARGET}`);
  }
  if (system.upgrade) {
    const fitted = applyUpgrade(state.ship, system.upgrade);
    detail += ' · ' + fitted;
    chips.push(fitted.split(' — ')[0] + ' fitted');
    if (system.upgrade === 'scanner') widenScanner(state.scanner);
  }
  logDiscovery(state, `${system.name} charted`, detail);
  state.banner = {
    title: `${system.name} charted`,
    detail,
    ttl: 5,
    card: {
      systemName: system.name,
      className: planetClassFor(system),
      facts: codexFactsFor(system),
      chips,
      planet: system.planets[0],
      effect,
    },
  };
  // The discovery moment: a full-width flash the eye cannot miss,
  // so a find lands like an event, not a footnote.
  state.discoveryMoment = {
    title: '✦ DISCOVERY ✦',
    detail: effect ? `${system.name} — ${effect.name}` : `${system.name} charted`,
    ttl: 1.6,
  };
  state.audio.discovery();
  state.burst = { x: system.x, y: system.y, ttl: 1.1 };
  if (state.charted >= CHART_TARGET) state.outcome = 'won';
}

export function completeDeepSurvey(state, system) {
  system.deepSurveyed = true;
  // A living world pays double: the biosurvey crews want every
  // reading a charted biosphere can give.
  const dataGain = system.living ? 4 : 2;
  state.data += dataGain;
  state.credits += 12;
  logDiscovery(
    state,
    `${system.name} deep survey`,
    `Subsurface scan complete · +12 cr · +${dataGain} data${system.living ? ' (biosphere bonus)' : ''} · ${system.samplesLeft} sample sites marked`,
  );
  state.audio.discovery();
  state.burst = { x: system.x, y: system.y, ttl: 0.9 };
}

export function tryDock(state) {
  const near = state.nearby;
  if (!near || near.system.kind !== 'station' || near.distance > 200) return false;
  state.ship.dockedAt = near.system;
  state.ship.vx = 0;
  state.ship.vy = 0;
  state.dockMessage = `Docked at ${near.system.name}. Trade, repair, upgrade, take contracts.`;
  state.audio.dock();
  return true;
}

export function undock(state) {
  if (!state.ship.dockedAt) return;
  const station = state.ship.dockedAt;
  state.ship.dockedAt = null;
  state.ship.x = station.x + 150;
  state.ship.y = station.y - 110;
  state.ship.vx = 30;
  state.ship.vy = -20;
  logDiscovery(state, 'Undocked', `Leaving ${station.name} — the chart grows`);
  state.audio.liftoff();
}

export function tryCometHarvest(state) {
  const near = state.nearby;
  if (!near || near.system.kind !== 'comet' || near.distance > 170) return false;
  if (near.system.iceLeft <= 0) return false;
  near.system.iceLeft -= 1;
  state.ship.fuel = Math.min(state.ship.fuelCapacity, state.ship.fuel + ICE_FUEL);
  const iced = addCargo(state.ship, 'ice', 1);
  logDiscovery(state, `${near.system.name} harvested`, `Comet ice refined · +${ICE_FUEL} fuel${iced ? ' · +1 comet ice' : ''}`);
  state.audio.harvest();
  return true;
}

export function tryLanding(state) {
  const near = state.nearby;
  if (!near || near.system.kind !== 'planet' || near.distance > 210) return false;
  state.ship.landedAt = near.system;
  state.ship.vx = 0;
  state.ship.vy = 0;
  near.system.landed = true;
  state.rover = createRoverRun(near.system);
  logDiscovery(state, `Landed on ${near.system.name}`, 'Rover deployed — gather the sample crystals');
  state.audio.land();
  return true;
}

export function liftOff(state) {
  const system = state.ship.landedAt;
  if (!system) return false;
  if (state.rover && !roverAtLander(state.rover)) {
    state.banner = { title: 'Rover away from lander', detail: 'Roll back to the lander to lift off', ttl: 2 };
    return false;
  }
  state.ship.landedAt = null;
  state.rover = null;
  state.ship.x = system.x + 120;
  state.ship.y = system.y - 90;
  state.ship.vx = 40;
  state.ship.vy = -30;
  logDiscovery(state, 'Liftoff', `Leaving ${system.name} — the chart grows`);
  state.audio.liftoff();
  return true;
}

export function interactPress(state) {
  if (state.ship.landedAt || state.ship.dockedAt) return false;
  if (tryDock(state)) return true;
  if (trySalvageWreck(state)) return true;
  if (tryCometHarvest(state)) return true;
  return false;
}
