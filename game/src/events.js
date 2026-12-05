// Sector events: the dark interrupts. A distress call begs a rescue
// run, a fresh wreck drifts in for salvage, and a solar storm blinds
// the scanner for a while. Each one asks the pilot to redraw the
// route they had planned a minute ago.

import { WORLD_HEIGHT, WORLD_WIDTH } from './world.js';
import { addCargo } from './ship.js';

export function createEvents() {
  return { timer: 55, stormLeft: 0, distress: null };
}

export function stepEvents(state, events, dt) {
  if (events.stormLeft > 0) events.stormLeft -= dt;
  if (events.distress) {
    const ship = state.ship;
    const near = Math.hypot(ship.x - events.distress.x, ship.y - events.distress.y) < 130;
    if (near && state.scanHeld) {
      events.distress.progress += dt;
      if (events.distress.progress > 1.4) {
        const reward = events.distress.reward;
        state.credits += reward;
        state.data += 3;
        state.log.unshift({
          title: 'Distress call answered',
          detail: `Crew towed to safety · +${reward} cr · +3 data`,
          day: state.day,
        });
        state.log = state.log.slice(0, 7);
        state.banner = { title: '✦ Rescue complete', detail: `+${reward} cr · +3 data`, ttl: 2.6 };
        state.audio.contract();
        events.distress = null;
      }
    }
  }
  events.timer -= dt;
  if (events.timer > 0) return;
  events.timer = 65 + Math.random() * 40;
  const roll = Math.random();
  if (roll < 0.4 && !events.distress) {
    events.distress = {
      x: 500 + Math.random() * (WORLD_WIDTH - 1000),
      y: 400 + Math.random() * (WORLD_HEIGHT - 800),
      reward: 80 + Math.floor(Math.random() * 70),
      progress: 0,
    };
    state.banner = {
      title: '📡 Distress call received',
      detail: 'A hauler is stranded — marked on the sector chart',
      ttl: 3,
    };
    state.audio.alarm();
  } else if (roll < 0.7) {
    events.stormLeft = 20;
    state.banner = {
      title: '☀ Solar storm',
      detail: 'Scanner range halved for 20 seconds',
      ttl: 3,
    };
    state.audio.alarm();
  } else {
    state.wrecks.push({
      x: 600 + Math.random() * (WORLD_WIDTH - 1200),
      y: 400 + Math.random() * (WORLD_HEIGHT - 800),
      angle: Math.random() * Math.PI * 2,
      salvaged: false,
      name: 'Fresh wreck',
    });
    state.banner = {
      title: 'Wreck drifting in',
      detail: 'Salvage marked on the sector chart',
      ttl: 3,
    };
    state.audio.scanPing();
  }
}

export function trySalvageWreck(state) {
  const ship = state.ship;
  for (const wreck of state.wrecks) {
    if (wreck.salvaged) continue;
    if (Math.hypot(ship.x - wreck.x, ship.y - wreck.y) < 150) {
      wreck.salvaged = true;
      const credits = 30 + Math.floor(Math.random() * 40);
      state.credits += credits;
      const relic = addCargo(ship, 'artifact', 1);
      if (relic) state.relics = (state.relics || 0) + 1;
      const ore = addCargo(ship, 'ore', 1);
      state.log.unshift({
        title: `${wreck.name} salvaged`,
        detail: `+${credits} cr${relic ? ' · +1 relic artifact' : ''}${ore ? ' · +1 belt ore' : ''}`,
        day: state.day,
      });
      state.log = state.log.slice(0, 7);
      state.audio.harvest();
      return true;
    }
  }
  return false;
}
