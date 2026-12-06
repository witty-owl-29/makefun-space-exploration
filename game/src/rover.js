// The surface rover: landing is not the end of the journey. The rover
// rolls out of the lander, climbs the regolith, and gathers sample
// crystals the ship could never reach — rocks slow it, craters stop
// it cold, and every crystal sealed is credits and survey data. Roll
// back to the lander and press L to lift off.

import { addCargo } from './ship.js';

const SURFACE_WIDTH = 1280;
const ROVER_SPEED = 210;

export function terrainHeight(system, x) {
  const seed = system.planets[0].bandSeed;
  return 520 + Math.sin(x * 0.008 + seed) * 34 + Math.sin(x * 0.021 + seed * 2) * 14;
}

export function createRoverRun(system) {
  const seed = system.planets[0].bandSeed;
  const crystals = [];
  const rocks = [];
  const craters = [];
  for (let i = 0; i < system.samplesLeft; i++) {
    crystals.push({ x: 230 + i * 250 + ((seed * (i + 3)) % 60), taken: false });
  }
  for (let i = 0; i < 5; i++) {
    rocks.push({ x: 180 + ((seed * (i + 7) * 61) % 950), r: 14 + ((seed * (i + 2)) % 12) });
  }
  for (let i = 0; i < 3; i++) {
    craters.push({ x: 240 + ((seed * (i + 11) * 83) % 850), r: 34 + ((seed * (i + 5)) % 20) });
  }
  // Every landing site hides one surface artifact on a broken
  // pedestal, east of the lander: the rover's prize beyond the
  // sample crystals. Two vent fields breathe between the sites —
  // hot ground that drags at the wheels, so the road east is a
  // decision, not a straight line.
  const relic = { x: 1005 + (seed % 70), taken: false };
  const vents = [
    { x: 545 + (seed % 40), r: 54 },
    { x: 862 + (seed % 30), r: 46 },
  ];
  return {
    system,
    x: 640,
    vx: 0,
    facing: 1,
    crystals,
    rocks,
    craters,
    relic,
    vents,
    gathered: 0,
    wheelSpin: 0,
    dust: [],
  };
}

export function stepRover(state, rover, input, dt) {
  const drive = input.turn;
  if (drive !== 0) rover.facing = drive;
  // Ground hazards lower the rover's target speed instead of
  // multiplying its velocity every frame: craters are deep
  // bowls of loose regolith, vent fields are superheated
  // ground, rocks are rough going. Every crystal and the
  // surface artifact stay reachable — slowly.
  let speedFactor = 1;
  for (const crater of rover.craters) {
    if (Math.abs(rover.x - crater.x) < crater.r * 0.55) speedFactor *= 0.35;
  }
  for (const rock of rover.rocks) {
    if (Math.abs(rover.x - rock.x) < rock.r + 16) speedFactor *= 0.6;
  }
  let inVent = false;
  for (const vent of rover.vents || []) {
    if (Math.abs(rover.x - vent.x) < vent.r) inVent = true;
  }
  if (inVent) {
    speedFactor *= 0.5;
    if (Math.random() < 0.6) {
      rover.dust.push({
        x: rover.x + (Math.random() - 0.5) * 30,
        y: terrainHeight(rover.system, rover.x) + 2,
        ttl: 0.4,
        vent: true,
      });
    }
  }
  const target = drive * ROVER_SPEED * speedFactor;
  rover.vx += (target - rover.vx) * Math.min(1, 5 * dt);
  rover.x += rover.vx * dt;
  rover.x = Math.max(40, Math.min(SURFACE_WIDTH - 40, rover.x));
  rover.wheelSpin += rover.vx * dt * 0.06;
  if (Math.abs(rover.vx) > 30 && Math.random() < 0.5) {
    rover.dust.push({
      x: rover.x - rover.facing * 20,
      y: terrainHeight(rover.system, rover.x) + 6,
      ttl: 0.5,
    });
  }
  for (let i = rover.dust.length - 1; i >= 0; i--) {
    rover.dust[i].ttl -= dt;
    if (rover.dust[i].ttl <= 0) rover.dust.splice(i, 1);
  }
  for (const crystal of rover.crystals) {
    if (!crystal.taken && Math.abs(rover.x - crystal.x) < 30) {
      crystal.taken = true;
      rover.gathered += 1;
      rover.system.samplesLeft -= 1;
      const value = 16 + rover.system.dataValue * 2;
      state.credits += value;
      state.data += 1;
      const ore = addCargo(state.ship, 'ore', 1);
      state.log.unshift({
        title: `${rover.system.name} sample sealed`,
        detail: `+${value} cr · +1 data${ore ? ' · +1 belt ore in hold' : ''}`,
        day: state.day,
      });
      state.log = state.log.slice(0, 7);
      // The seal lands as a moment on the surface, not just a
      // line in the log: the crew sees the count climb.
      const total = rover.crystals.length;
      state.banner = {
        title: `Sample sealed ${rover.gathered}/${total}`,
        detail: `+${value} cr · +1 survey data${rover.relic && !rover.relic.taken ? ' · artifact beacon east' : ''}`,
        ttl: 2.2,
      };
      state.audio.harvest();
    }
  }
  // The surface artifact: drive onto the pedestal and the relic
  // is sealed into the hold — the surface's answer to the ruins.
  if (rover.relic && !rover.relic.taken && Math.abs(rover.x - rover.relic.x) < 36) {
    rover.relic.taken = true;
    const stowed = addCargo(state.ship, 'artifact', 1) > 0;
    state.credits += 40;
    state.log.unshift({
      title: 'Surface artifact recovered',
      detail: stowed
        ? 'Relic artifact sealed in the hold · +40 cr finder’s fee'
        : 'Hold full — artifact marked for a return trip · +40 cr',
      day: state.day,
    });
    state.log = state.log.slice(0, 7);
    state.banner = {
      title: '✦ ARTIFACT FOUND ✦',
      detail: stowed ? 'Relic artifact sealed in the hold — bank it at a dock' : 'Hold full — the artifact waits on its pedestal',
      ttl: 3,
    };
    state.audio.discovery();
  }
}

export function roverSurveyTarget(rover) {
  let best = null;
  let bestDistance = Infinity;
  for (const crystal of rover.crystals) {
    if (crystal.taken) continue;
    const d = Math.abs(rover.x - crystal.x);
    if (d < bestDistance) {
      best = crystal;
      bestDistance = d;
    }
  }
  if (!best) return null;
  const progress = Math.max(0.08, Math.min(0.97, 1 - bestDistance / 420));
  return { crystal: best, distance: bestDistance, progress };
}

export function roverAtLander(rover) {
  return Math.abs(rover.x - 640) < 70;
}

export function roverStatusLine(rover) {
  const left = rover.crystals.filter((c) => !c.taken).length;
  const relicLeft = rover.relic && !rover.relic.taken;
  if (left === 0 && !relicLeft) return 'Samples sealed, artifact aboard · roll to the lander, L lifts off';
  if (left === 0) return 'All sample crystals gathered · artifact beacon east · L at the lander lifts off';
  return `A/D drive the rover · ${left} sample crystal${left > 1 ? 's' : ''} · mind the vent fields · L at the lander lifts off`;
}
