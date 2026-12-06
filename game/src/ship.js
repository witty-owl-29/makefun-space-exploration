// The charting ship: thrust, drift, and a fuel tank that turns every
// route into arithmetic. Velocity persists; braking costs fuel too.
// The hull takes the hits the shield cannot, the cargo hold decides
// what a trade run can carry, and every system can be upgraded at a
// station dock for credits earned out in the dark.

import { WORLD_HEIGHT, WORLD_WIDTH } from './world.js';

export const BASE_FUEL_CAPACITY = 100;
export const BASE_HULL = 100;
export const BASE_SHIELD = 40;
export const BASE_CARGO = 6;
const THRUST_POWER = 150;
const TURN_RATE = 2.6;
const DRAG = 0.12;
const BURN_PER_SECOND = 4.6;
const SLINGSHOT_RADIUS = 330;
const SLINGSHOT_CORE = 70;
const SLINGSHOT_PULL = 26;
const SLINGSHOT_BOOST = 34;
const SLINGSHOT_SPEED_CAP = 330;

export function createShip(homeX, homeY) {
  return {
    x: homeX,
    y: homeY,
    vx: 0,
    vy: 0,
    angle: 0,
    fuel: BASE_FUEL_CAPACITY,
    fuelCapacity: BASE_FUEL_CAPACITY,
    burnFactor: 1,
    thrustFactor: 1,
    hull: BASE_HULL,
    hullMax: BASE_HULL,
    shield: BASE_SHIELD,
    shieldMax: BASE_SHIELD,
    shieldRegen: 2.2,
    shieldFlash: 0,
    cargo: { ice: 0, ore: 0, data: 0, artifact: 0 },
    cargoMax: BASE_CARGO,
    weaponDamage: 1,
    fireCooldown: 0,
    upgrades: { engine: 0, scanner: 0, tank: 0, cargo: 0, shield: 0, weapon: 0 },
    thrusting: false,
    braking: false,
    thrustGlow: 0,
    slingshot: null,
    slingshotBoost: 0,
    trail: [],
    landedAt: null,
    dockedAt: null,
    furthestFromHome: 0,
    hurtCooldown: 0,
  };
}

export function cargoUsed(ship) {
  return ship.cargo.ice + ship.cargo.ore + ship.cargo.data + ship.cargo.artifact;
}

export function cargoSpace(ship) {
  return ship.cargoMax - cargoUsed(ship);
}

export function addCargo(ship, commodity, amount) {
  const room = cargoSpace(ship);
  const added = Math.min(room, amount);
  ship.cargo[commodity] += added;
  return added;
}

export function applyUpgrade(ship, upgrade) {
  if (upgrade === 'tank') {
    ship.fuelCapacity = Math.round(ship.fuelCapacity * 1.6);
    ship.fuel = ship.fuelCapacity;
    return 'Auxiliary Tank fitted — capacity +60%, tank filled';
  }
  if (upgrade === 'drive') {
    ship.burnFactor *= 0.7;
    return 'Efficient Drive tuned — fuel burn −30%';
  }
  return 'Long Scanner array fitted — scan range +45%';
}

export function damageShip(ship, amount) {
  if (ship.hurtCooldown > 0) return 0;
  ship.hurtCooldown = 0.35;
  let remaining = amount;
  if (ship.shield > 0) {
    const absorbed = Math.min(ship.shield, remaining);
    ship.shield -= absorbed;
    remaining -= absorbed;
    ship.shieldFlash = 0.5;
  }
  ship.hull = Math.max(0, ship.hull - remaining);
  return remaining;
}

export function repairShip(ship, amount) {
  ship.hull = Math.min(ship.hullMax, ship.hull + amount);
}

export function stepShip(ship, input, dt) {
  ship.shieldFlash = Math.max(0, ship.shieldFlash - dt);
  ship.hurtCooldown = Math.max(0, ship.hurtCooldown - dt);
  ship.fireCooldown = Math.max(0, ship.fireCooldown - dt);
  if (ship.shield < ship.shieldMax) {
    ship.shield = Math.min(ship.shieldMax, ship.shield + ship.shieldRegen * dt);
  }
  if (ship.landedAt || ship.dockedAt) {
    ship.thrusting = false;
    ship.braking = false;
    return;
  }
  if (input.aimAngle !== null) {
    let delta = input.aimAngle - ship.angle;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    const step = Math.max(-TURN_RATE * dt, Math.min(TURN_RATE * dt, delta * 6 * dt));
    ship.angle += step;
  } else {
    ship.angle += input.turn * TURN_RATE * dt;
  }
  const burn = BURN_PER_SECOND * ship.burnFactor * (ship.crewBurnMul || 1) * dt;
  ship.thrusting = input.thrust && ship.fuel > 0;
  ship.braking = input.brake && ship.fuel > 0;
  if (ship.thrusting) {
    ship.vx += Math.cos(ship.angle) * THRUST_POWER * ship.thrustFactor * dt;
    ship.vy += Math.sin(ship.angle) * THRUST_POWER * ship.thrustFactor * dt;
    ship.fuel = Math.max(0, ship.fuel - burn);
  }
  if (ship.braking) {
    const damp = Math.max(0, 1 - 2.4 * dt);
    ship.vx *= damp;
    ship.vy *= damp;
    ship.fuel = Math.max(0, ship.fuel - burn * 0.7);
  }
  // The engine glow follows the burn: it swells while thrusting
  // and dies down on the drift, so speed reads at a glance.
  const glowTarget = ship.thrusting ? 1 : ship.braking ? 0.45 : 0;
  ship.thrustGlow += (glowTarget - ship.thrustGlow) * Math.min(1, dt * 7);
  const drift = Math.max(0, 1 - DRAG * dt);
  ship.vx *= drift;
  ship.vy *= drift;
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  ship.x = Math.max(30, Math.min(WORLD_WIDTH - 30, ship.x));
  ship.y = Math.max(30, Math.min(WORLD_HEIGHT - 30, ship.y));
}

export function shipSpeed(ship) {
  return Math.hypot(ship.vx, ship.vy);
}

export function applyGravitySlingshot(ship, systems, dt) {
  ship.slingshot = null;
  if (ship.landedAt || ship.dockedAt) return;
  const speed = shipSpeed(ship);
  if (speed < 25) return;
  for (const system of systems) {
    const dx = system.x - ship.x;
    const dy = system.y - ship.y;
    const dist = Math.hypot(dx, dy);
    if (dist > SLINGSHOT_RADIUS || dist < SLINGSHOT_CORE) continue;
    const strength = 1 - (dist - SLINGSHOT_CORE) / (SLINGSHOT_RADIUS - SLINGSHOT_CORE);
    const pullX = (dx / dist) * SLINGSHOT_PULL * strength;
    const pullY = (dy / dist) * SLINGSHOT_PULL * strength;
    const tangentX = -dy / dist;
    const tangentY = dx / dist;
    const along = ship.vx * tangentX + ship.vy * tangentY;
    const boost = SLINGSHOT_BOOST * strength * Math.sign(along || 1);
    ship.vx += (pullX + tangentX * boost) * dt;
    ship.vy += (pullY + tangentY * boost) * dt;
    const newSpeed = shipSpeed(ship);
    if (newSpeed > SLINGSHOT_SPEED_CAP) {
      ship.vx *= SLINGSHOT_SPEED_CAP / newSpeed;
      ship.vy *= SLINGSHOT_SPEED_CAP / newSpeed;
    }
    ship.slingshot = system;
    ship.slingshotBoost = Math.round(10 + strength * 26);
    return;
  }
}

export function refuelShip(ship, amount) {
  ship.fuel = Math.min(ship.fuelCapacity, ship.fuel + amount);
}
