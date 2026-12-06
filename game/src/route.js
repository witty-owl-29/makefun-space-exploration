// Route planning: the chart argues for going further, and the
// planner prices the argument. It picks the nearest unmapped
// signal, threads the road through charted systems where fuel and
// repairs wait, and quotes the leg in fuel and days so the next
// burn is a decision the pilot can defend.

import { HOME_X, HOME_Y } from './world.js';

const FUEL_PER_UNIT = 0.042;
const UNITS_PER_DAY = 5200;

function distanceBetween(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// How far the fuel aboard can actually carry the ship, in chart
// units. The drive's burn factor counts: an anomaly-tuned drive
// stretches every tank, and the chart ring grows with it.
export function fuelRangeUnits(ship) {
  return Math.round(ship.fuel / (FUEL_PER_UNIT * ship.burnFactor * (ship.crewBurnMul || 1)));
}

export function fuelForLeg(ship, distance) {
  return Math.ceil(distance * FUEL_PER_UNIT * ship.burnFactor * (ship.crewBurnMul || 1));
}

// A leg is a stranded risk when it would leave less than a fifth
// of the tank for braking, detours and pirates — the chart warns
// before the burn, not after.
export function legRisk(ship, distance) {
  const needed = fuelForLeg(ship, distance);
  return {
    needed,
    stranded: needed > ship.fuel * 0.8,
    impossible: needed > ship.fuel,
  };
}

export function nearestFuelSource(state) {
  let best = null;
  let bestDistance = Infinity;
  for (const system of state.systems) {
    if (!system.charted) continue;
    if (system.kind !== 'station' && !system.fuelSource) continue;
    const d = distanceBetween(state.ship, system);
    if (d < bestDistance) {
      best = system;
      bestDistance = d;
    }
  }
  return best ? { system: best, distance: Math.round(bestDistance), fuel: fuelForLeg(state.ship, bestDistance) } : null;
}

export function chartedPercent(state) {
  return Math.round((state.charted / state.systems.length) * 100);
}

export function nearestUnchartedSystem(state) {
  let best = null;
  let bestDistance = Infinity;
  for (const system of state.systems) {
    if (system.charted) continue;
    const d = distanceBetween(state.ship, system);
    if (d < bestDistance) {
      best = system;
      bestDistance = d;
    }
  }
  return best;
}

export function planRoute(state) {
  const target = nearestUnchartedSystem(state);
  if (!target) return null;
  const stops = [{ x: state.ship.x, y: state.ship.y, name: 'You' }];
  const charted = state.systems.filter((s) => s.charted && s.id !== target.id);
  let cursor = stops[0];
  let guard = 0;
  while (guard++ < 4) {
    const remaining = distanceBetween(cursor, target);
    let hop = null;
    let hopDistance = Infinity;
    for (const system of charted) {
      if (stops.some((stop) => stop.id === system.id)) continue;
      const via = distanceBetween(cursor, system) + distanceBetween(system, target);
      if (via < remaining * 1.25 && distanceBetween(cursor, system) < hopDistance) {
        hop = system;
        hopDistance = distanceBetween(cursor, system);
      }
    }
    if (!hop) break;
    stops.push({ x: hop.x, y: hop.y, name: hop.name, id: hop.id, kind: hop.kind });
    cursor = hop;
  }
  stops.push({ x: target.x, y: target.y, name: target.name, id: target.id, kind: target.kind });
  let totalDistance = 0;
  for (let i = 1; i < stops.length; i++) {
    totalDistance += distanceBetween(stops[i - 1], stops[i]);
  }
  const fuelNeeded = fuelForLeg(state.ship, totalDistance);
  // The longest single leg decides whether the road strands the
  // ship between fuel stops, so the plan carries its risk openly.
  let longestLeg = 0;
  for (let i = 1; i < stops.length; i++) {
    longestLeg = Math.max(longestLeg, distanceBetween(stops[i - 1], stops[i]));
  }
  const risk = legRisk(state.ship, longestLeg);
  return {
    target,
    stops,
    jumps: stops.length - 1,
    totalDistance: Math.round(totalDistance),
    fuelNeeded,
    longestLeg: Math.round(longestLeg),
    strandedRisk: risk.stranded,
    impossible: risk.impossible,
    rangeUnits: fuelRangeUnits(state.ship),
    days: Math.max(0.4, totalDistance / UNITS_PER_DAY),
    fuelStops: stops.filter((stop) => stop.kind === 'station').length,
  };
}

export function chartedRouteLinks(state) {
  const links = [];
  const anchors = [{ x: HOME_X, y: HOME_Y, name: 'Home' }];
  const charted = state.systems
    .filter((s) => s.charted)
    .sort((a, b) => distanceBetween(a, anchors[0]) - distanceBetween(b, anchors[0]));
  for (const system of charted) {
    let nearest = anchors[0];
    let nearestDistance = distanceBetween(system, nearest);
    for (const anchor of anchors) {
      const d = distanceBetween(system, anchor);
      if (d < nearestDistance) {
        nearest = anchor;
        nearestDistance = d;
      }
    }
    links.push({ from: nearest, to: system });
    anchors.push(system);
  }
  return links;
}
