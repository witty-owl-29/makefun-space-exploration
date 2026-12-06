// The station dock: fuel, repairs, and six upgrade lines bought with
// credits the expedition earned. Each level redraws what the next leg
// can attempt — a bigger tank reaches the far anomalies, a wider
// scanner charts from safer range, a stronger shield lets the ship
// work the pirate lanes instead of fleeing them.

import { repairShip } from './ship.js';
import { widenScanner } from './scan.js';
import { crewRepairMul } from './expedition.js';

export const UPGRADE_LINES = [
  { id: 'engine', key: 'Q', name: 'Engine', blurb: 'thrust +25%', base: 70 },
  { id: 'scanner', key: 'W', name: 'Scanner', blurb: 'scan range +30%', base: 60 },
  { id: 'tank', key: 'E', name: 'Fuel tank', blurb: 'capacity +40%', base: 65 },
  { id: 'cargo', key: 'R', name: 'Cargo hold', blurb: '+4 hold space', base: 55 },
  { id: 'shield', key: 'T', name: 'Shield', blurb: '+25 shield, faster regen', base: 75 },
  { id: 'weapon', key: 'Y', name: 'Cannon', blurb: 'shot damage +1', base: 80 },
];

export function upgradePrice(line, level) {
  return Math.round(line.base * (1 + level * 0.9));
}

export function buyUpgrade(state, lineId) {
  const line = UPGRADE_LINES.find((l) => l.id === lineId);
  const ship = state.ship;
  const level = ship.upgrades[lineId];
  if (level >= 3) return { ok: false, reason: `${line.name} is already at maximum` };
  const price = upgradePrice(line, level);
  if (state.credits < price) return { ok: false, reason: `${line.name} costs ${price} cr` };
  state.credits -= price;
  ship.upgrades[lineId] += 1;
  if (lineId === 'engine') ship.thrustFactor *= 1.25;
  if (lineId === 'scanner') widenScanner(state.scanner, 1.3);
  if (lineId === 'tank') {
    ship.fuelCapacity = Math.round(ship.fuelCapacity * 1.4);
    ship.fuel = ship.fuelCapacity;
  }
  if (lineId === 'cargo') ship.cargoMax += 4;
  if (lineId === 'shield') {
    ship.shieldMax += 25;
    ship.shield = ship.shieldMax;
    ship.shieldRegen += 1.2;
  }
  if (lineId === 'weapon') ship.weaponDamage += 1;
  state.audio.upgrade();
  state.log.unshift({
    title: `${line.name} upgraded`,
    detail: `Level ${ship.upgrades[lineId]} fitted · ${line.blurb} · −${price} cr`,
    day: state.day,
  });
  state.log = state.log.slice(0, 7);
  return { ok: true, price };
}

export function refuelAtDock(state, station) {
  const ship = state.ship;
  const wanted = ship.fuelCapacity - ship.fuel;
  if (wanted <= 0.5) return { ok: false, reason: 'Tank is already full' };
  const price = station.market.fuelPrice;
  const affordable = Math.floor(state.credits / price);
  const bought = Math.min(wanted, affordable);
  if (bought <= 0.5) return { ok: false, reason: 'Not enough credits for fuel' };
  const cost = Math.round(bought * price);
  state.credits -= cost;
  ship.fuel += bought;
  state.audio.dock();
  return { ok: true, bought: Math.round(bought), cost };
}

export function repairAtDock(state, station) {
  const ship = state.ship;
  const missing = ship.hullMax - ship.hull;
  if (missing <= 0.5) return { ok: false, reason: 'Hull is already sound' };
  const price = station.market.repairPrice * crewRepairMul(state);
  const affordable = Math.floor(state.credits / price);
  const fixed = Math.min(missing, affordable);
  if (fixed <= 0.5) return { ok: false, reason: 'Not enough credits for repairs' };
  const cost = Math.round(fixed * price);
  state.credits -= cost;
  repairShip(ship, fixed);
  state.audio.upgrade();
  return { ok: true, fixed: Math.round(fixed), cost };
}
