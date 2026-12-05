// Scanning and discovery: hold position near a system, let the array
// answer, and the find lands in the log — credits, survey data, and
// sometimes an upgrade that redraws the route home.

import { nearestSystem } from './world.js';
import { applyUpgrade, refuelShip } from './ship.js';

export const BASE_SCAN_RANGE = 300;
export const SCAN_SECONDS = 1.15;
export const CHART_TARGET = 10;
const STATION_FUEL_PRICE = 1.1;
const ICE_FUEL = 34;

export function createScanner() {
  return { range: BASE_SCAN_RANGE, target: null, progress: 0, pulse: 0 };
}

export function widenScanner(scanner) {
  scanner.range = Math.round(scanner.range * 1.45);
}

export function stepScan(state, dt) {
  const { ship, systems, scanner } = state;
  scanner.pulse = (scanner.pulse + dt * 0.9) % 1;
  const near = nearestSystem(systems, ship.x, ship.y, scanner.range);
  state.nearby = near;
  if (state.holdScan && near && !near.system.charted) {
    scanner.target = near.system;
    scanner.progress = 0.62;
    return;
  }
  if (!near || near.system.charted || ship.landedAt) {
    scanner.target = null;
    scanner.progress = 0;
    return;
  }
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

function logDiscovery(state, title, detail) {
  state.log.unshift({ title, detail, day: state.day });
  state.log = state.log.slice(0, 7);
  state.banner = { title, detail, ttl: 2.6 };
}

export function completeDiscovery(state, system) {
  system.charted = true;
  state.charted += 1;
  state.credits += system.reward;
  state.data += system.dataValue;
  let detail = `${system.discovery} · +${system.reward} cr · +${system.dataValue} data`;
  if (system.upgrade) {
    detail += ' · ' + applyUpgrade(state.ship, system.upgrade);
    if (system.upgrade === 'scanner') widenScanner(state.scanner);
  }
  logDiscovery(state, `${system.name} charted`, detail);
  state.audio.discovery();
  state.burst = { x: system.x, y: system.y, ttl: 0.9 };
  if (state.charted >= CHART_TARGET) state.outcome = 'won';
}

export function tryStationRefuel(state) {
  const near = state.nearby;
  if (!near || near.system.kind !== 'station' || near.distance > 190) return false;
  const wanted = state.ship.fuelCapacity - state.ship.fuel;
  const affordable = Math.floor(state.credits / STATION_FUEL_PRICE);
  const bought = Math.min(wanted, affordable);
  if (bought <= 0.5) {
    logDiscovery(state, 'Docking refused', 'Not enough credits for fuel');
    return false;
  }
  state.credits -= Math.round(bought * STATION_FUEL_PRICE);
  refuelShip(state.ship, bought);
  logDiscovery(state, `${near.system.name} docked`, `Took on ${Math.round(bought)} fuel`);
  state.audio.dock();
  return true;
}

export function tryCometHarvest(state) {
  const near = state.nearby;
  if (!near || near.system.kind !== 'comet' || near.distance > 170) return false;
  if (near.system.iceLeft <= 0) return false;
  near.system.iceLeft -= 1;
  refuelShip(state.ship, ICE_FUEL);
  logDiscovery(state, `${near.system.name} harvested`, `Comet ice refined · +${ICE_FUEL} fuel`);
  state.audio.harvest();
  return true;
}

export function tryLanding(state) {
  const near = state.nearby;
  if (!near || near.system.kind !== 'planet' || near.distance > 200) return false;
  state.ship.landedAt = near.system;
  state.ship.vx = 0;
  state.ship.vy = 0;
  near.system.landed = true;
  logDiscovery(state, `Landed on ${near.system.name}`, 'Surface survey open — harvest samples, then lift off');
  state.audio.land();
  return true;
}

export function harvestSample(state) {
  const system = state.ship.landedAt;
  if (!system || system.samplesLeft <= 0) return false;
  system.samplesLeft -= 1;
  const value = 14 + system.dataValue * 2;
  state.credits += value;
  state.data += 1;
  logDiscovery(state, `${system.name} sample sealed`, `+${value} cr · +1 data · ${system.samplesLeft} sites left`);
  state.audio.harvest();
  return true;
}

export function liftOff(state) {
  const system = state.ship.landedAt;
  if (!system) return;
  state.ship.landedAt = null;
  state.ship.x = system.x + 120;
  state.ship.y = system.y - 90;
  state.ship.vx = 40;
  state.ship.vy = -30;
  logDiscovery(state, 'Liftoff', `Leaving ${system.name} — the chart grows`);
  state.audio.liftoff();
}
