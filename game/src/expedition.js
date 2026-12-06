// The expedition itself: five crew berths filled by rescued
// survivors, twelve medals that mark what the chart cost, a relay
// network that grows the scanner, and nebula regions that trade
// reach for richer readings. Everything here is earned in flight —
// a rescue changes the next route, a linked relay redraws the
// chart, and a medal lands like a discovery, not a footnote.

import { regionAt, stepPods } from './world.js';
import { logDiscovery } from './scan.js';

export const RELAY_TARGET = 12;
export const POD_TARGET = 24;
export const CREW_TARGET = 5;
export const MEDAL_TARGET = 12;
const RELAY_LINK_SECONDS = 1.3;
const RELAY_LINK_RANGE = 300;
const RELAY_REVEAL_RADIUS = 950;
const POD_RESCUE_SECONDS = 1.1;
const POD_RESCUE_RANGE = 120;
export const NEBULA_SCAN_FACTOR = 0.6;
export const NEBULA_DATA_FACTOR = 2;

// The first five survivors take the five berths, in rescue order.
// Each berth is a standing order the ship keeps from then on.
export const CREW_ROLES = [
  {
    id: 'navigator',
    role: 'Navigator',
    name: 'Ines Vahl',
    detail: 'fuel use −8%',
    burnMul: 0.92,
  },
  {
    id: 'engineer',
    role: 'Engineer',
    name: 'Tomas Rye',
    detail: 'repairs −25%',
    repairMul: 0.75,
  },
  {
    id: 'scientist',
    role: 'Scientist',
    name: 'Dr. Amara Sen',
    detail: 'survey data +25%',
    dataMul: 1.25,
  },
  {
    id: 'medic',
    role: 'Medic',
    name: 'Jonas Pruitt',
    detail: 'hull mends 0.4/s',
    hullRegen: 0.4,
  },
  {
    id: 'quartermaster',
    role: 'Quartermaster',
    name: 'Sef Adeyemi',
    detail: 'sale prices +10%',
    sellMul: 1.1,
  },
];

export function crewHas(state, roleId) {
  return (state.crew || []).some((member) => member.id === roleId);
}

export function crewBurnMul(state) {
  return crewHas(state, 'navigator') ? 0.92 : 1;
}

export function crewRepairMul(state) {
  return crewHas(state, 'engineer') ? 0.75 : 1;
}

export function crewDataMul(state) {
  return crewHas(state, 'scientist') ? 1.25 : 1;
}

export function crewSellMul(state) {
  return crewHas(state, 'quartermaster') ? 1.1 : 1;
}

// Twelve medals: the expedition's honours board. Each names a
// thing worth doing on purpose, so the chart keeps offering a
// next goal after the last one lands.
export const MEDALS = [
  { id: 'first-chart', name: 'First Ink', detail: 'Chart your first system', test: (s) => s.charted >= 1 },
  { id: 'ten-charted', name: 'Sector Cartographer', detail: 'Chart 10 systems', test: (s) => s.charted >= 10 },
  { id: 'twenty-charted', name: 'Master of the Dark', detail: 'Chart 20 systems', test: (s) => s.charted >= 20 },
  { id: 'first-relic', name: 'Relic Keeper', detail: 'Recover a relic artifact', test: (s) => (s.relics || 0) >= 1 },
  { id: 'all-relics', name: 'The Fourfold Hoard', detail: 'Recover all 4 relics', test: (s) => (s.relics || 0) >= 4 },
  { id: 'warden-down', name: 'Warden Breaker', detail: 'Drive off the warded guardian', test: (s) => s.systems.some((sys) => sys.warded && sys.guardianDown) },
  { id: 'first-relay', name: 'Signal Lit', detail: 'Link your first relay', test: (s) => (s.relaysLinked || 0) >= 1 },
  { id: 'relay-network', name: 'The Relay Web', detail: 'Link all 12 relays', test: (s) => (s.relaysLinked || 0) >= 12 },
  { id: 'first-rescue', name: 'First Rescue', detail: 'Rescue an escape pod', test: (s) => (s.podsRescued || 0) >= 1 },
  { id: 'full-crew', name: 'Full Berths', detail: 'Crew all five berths', test: (s) => (s.crew || []).length >= 5 },
  { id: 'all-pods', name: 'No One Left Drifting', detail: 'Rescue all 24 pods', test: (s) => (s.podsRescued || 0) >= 24 },
  { id: 'deep-trader', name: 'Deep-Dark Trader', detail: 'Sell cargo at a deep-dark dock', test: (s) => s.deepTradeDone === true },
];

export function medalsEarned(state) {
  return MEDALS.filter((medal) => state.medals && state.medals[medal.id]).length;
}

function awardMedals(state) {
  if (!state.medals) state.medals = {};
  for (const medal of MEDALS) {
    if (state.medals[medal.id]) continue;
    if (!medal.test(state)) continue;
    state.medals[medal.id] = state.day;
    logDiscovery(state, `🏅 Medal — ${medal.name}`, `${medal.detail} · day ${state.day} · medals ${medalsEarned(state)}/${MEDAL_TARGET}`);
    state.audio.discovery();
  }
}

// Hold the array on a dead relay and it wakes: the signals around
// it name themselves, and the network stretches the scanner.
function stepRelays(state, dt) {
  const ship = state.ship;
  for (const relay of state.relays) {
    relay.pulse += dt * 2.2;
    if (relay.linked) continue;
    const d = Math.hypot(relay.x - ship.x, relay.y - ship.y);
    const inReach = d <= RELAY_LINK_RANGE && !ship.landedAt && !ship.dockedAt;
    if (inReach && state.scanHeld) {
      relay.linkProgress += dt / RELAY_LINK_SECONDS;
      if (relay.linkProgress >= 1) linkRelay(state, relay);
    } else {
      relay.linkProgress = Math.max(0, relay.linkProgress - dt * 0.7);
    }
  }
}

export function linkRelay(state, relay) {
  if (relay.linked) return false;
  relay.linked = true;
  relay.linkProgress = 1;
  state.relaysLinked = (state.relaysLinked || 0) + 1;
  let revealed = 0;
  for (const system of state.systems) {
    if (system.charted || system.revealed) continue;
    if (Math.hypot(system.x - relay.x, system.y - relay.y) <= RELAY_REVEAL_RADIUS) {
      system.revealed = true;
      revealed += 1;
    }
  }
  state.data += 8;
  logDiscovery(
    state,
    `${relay.name} linked`,
    `Relay network ${state.relaysLinked}/${RELAY_TARGET} · +8 data · ${revealed} signal${revealed === 1 ? '' : 's'} named · scanner +6%`,
  );
  state.audio.discovery();
  state.burst = { x: relay.x, y: relay.y, ttl: 0.9 };
  return true;
}

// The tractor takes a pod on approach — no key, no ceremony, just
// fly the rescue line and hold it while the beam works.
function stepPodRescues(state, dt) {
  const ship = state.ship;
  for (const pod of state.pods) {
    if (pod.rescued) continue;
    const d = Math.hypot(pod.x - ship.x, pod.y - ship.y);
    if (d <= POD_RESCUE_RANGE && !ship.landedAt && !ship.dockedAt) {
      pod.rescueProgress += dt / POD_RESCUE_SECONDS;
      if (pod.rescueProgress >= 1) rescuePod(state, pod);
    } else {
      pod.rescueProgress = Math.max(0, pod.rescueProgress - dt * 0.8);
    }
  }
}

export function rescuePod(state, pod) {
  if (pod.rescued) return false;
  pod.rescued = true;
  pod.rescueProgress = 1;
  state.podsRescued = (state.podsRescued || 0) + 1;
  const reward = 15 + ((pod.id * 7) % 26);
  state.credits += reward;
  let detail = `Survivor aboard from the ${pod.ship} · +${reward} cr · pods ${state.podsRescued}/${POD_TARGET}`;
  if (state.crew.length < CREW_TARGET) {
    const member = CREW_ROLES[state.crew.length];
    state.crew.push(member);
    detail += ` · ${member.name} takes the ${member.role} berth — ${member.detail}`;
  }
  logDiscovery(state, 'Pod rescued', detail);
  state.audio.harvest();
  state.burst = { x: pod.x, y: pod.y, ttl: 0.7 };
  return true;
}

// One call a frame: regions, relays, pods, the medic's quiet
// work, and the honours board keeping score of it all.
export function stepExpedition(state, dt) {
  state.currentRegion = regionAt(state.regions, state.ship.x, state.ship.y);
  state.ship.crewBurnMul = crewBurnMul(state);
  stepPods(state.pods, dt);
  stepRelays(state, dt);
  stepPodRescues(state, dt);
  if (crewHas(state, 'medic') && state.ship.hull < 60 && !state.ship.dockedAt) {
    state.ship.hull = Math.min(60, state.ship.hull + 0.4 * dt);
  }
  awardMedals(state);
}

export function expeditionCounters(state) {
  return {
    relays: `${state.relaysLinked || 0}/${RELAY_TARGET}`,
    pods: `${state.podsRescued || 0}/${POD_TARGET}`,
    crew: `${(state.crew || []).length}/${CREW_TARGET}`,
    medals: `${medalsEarned(state)}/${MEDAL_TARGET}`,
  };
}
