// The charting ship: thrust, drift, and a fuel tank that turns every
// route into arithmetic. Velocity persists; braking costs fuel too.

import { WORLD_HEIGHT, WORLD_WIDTH } from './world.js';

export const BASE_FUEL_CAPACITY = 100;
const THRUST_POWER = 150;
const TURN_RATE = 2.6;
const DRAG = 0.12;
const BURN_PER_SECOND = 4.6;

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
    thrusting: false,
    braking: false,
    landedAt: null,
    furthestFromHome: 0,
  };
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

export function stepShip(ship, input, dt) {
  if (ship.landedAt) {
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
  const burn = BURN_PER_SECOND * ship.burnFactor * dt;
  ship.thrusting = input.thrust && ship.fuel > 0;
  ship.braking = input.brake && ship.fuel > 0;
  if (ship.thrusting) {
    ship.vx += Math.cos(ship.angle) * THRUST_POWER * dt;
    ship.vy += Math.sin(ship.angle) * THRUST_POWER * dt;
    ship.fuel = Math.max(0, ship.fuel - burn);
  }
  if (ship.braking) {
    const damp = Math.max(0, 1 - 2.4 * dt);
    ship.vx *= damp;
    ship.vy *= damp;
    ship.fuel = Math.max(0, ship.fuel - burn * 0.7);
  }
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

export function refuelShip(ship, amount) {
  ship.fuel = Math.min(ship.fuelCapacity, ship.fuel + amount);
}
