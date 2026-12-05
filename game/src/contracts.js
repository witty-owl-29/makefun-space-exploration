// Contracts: the station boards post work that redraws the route —
// haul cargo to a named dock, answer a stranded hauler's call, or
// survey one specific unmapped system. Each pays credits and survey
// data on completion and expires with the mission clock, so taking
// one is a promise the next leg of the flight has to keep.

import { COMMODITIES, seededRandom, stationsOf } from './world.js';

const CONTRACT_KINDS = ['deliver', 'rescue', 'survey'];

export function refreshContractBoard(state, station) {
  const rand = seededRandom(state.seed * 101 + station.id * 7 + state.day);
  const others = stationsOf(state.systems).filter((s) => s.id !== station.id);
  const uncharted = state.systems.filter((s) => !s.charted);
  // Charting a living world opens biosurvey work: the boards pay
  // well for a deep survey (or a rover landing) on a biosphere.
  const living = state.biosurveyUnlocked
    ? state.systems.filter((s) => s.charted && s.living && !s.deepSurveyed)
    : [];
  const offers = [];
  for (let i = 0; i < 3; i++) {
    if (living.length > 0 && i === 0) {
      const target = living[Math.floor(rand() * living.length)];
      offers.push({
        kind: 'biosurvey',
        fromId: station.id,
        targetId: target.id,
        reward: 90 + Math.floor(rand() * 60),
        dataReward: 6,
        daysLeft: 4,
        title: `Biosurvey the living world ${target.name} — deep survey or land the rover`,
      });
      continue;
    }
    const kind = CONTRACT_KINDS[Math.floor(rand() * CONTRACT_KINDS.length)];
    if (kind === 'deliver' && others.length > 0) {
      const target = others[Math.floor(rand() * others.length)];
      const commodity = COMMODITIES[Math.floor(rand() * COMMODITIES.length)];
      const amount = 2 + Math.floor(rand() * 3);
      offers.push({
        kind,
        fromId: station.id,
        targetId: target.id,
        commodity: commodity.id,
        amount,
        reward: 50 + amount * 16 + Math.floor(rand() * 30),
        dataReward: 2 + Math.floor(rand() * 3),
        daysLeft: 3 + Math.floor(rand() * 3),
        title: `Haul ${amount}× ${commodity.name} to ${target.name}`,
      });
    } else if (kind === 'survey' && uncharted.length > 0) {
      const target = uncharted[Math.floor(rand() * uncharted.length)];
      offers.push({
        kind,
        fromId: station.id,
        targetId: target.id,
        reward: 60 + Math.floor(rand() * 50),
        dataReward: 4 + Math.floor(rand() * 3),
        daysLeft: 4,
        title: `Survey the unmapped signal near ${target.name}`,
      });
    } else {
      offers.push({
        kind: 'rescue',
        fromId: station.id,
        x: 700 + rand() * 3800,
        y: 500 + rand() * 2600,
        reward: 70 + Math.floor(rand() * 60),
        dataReward: 3,
        daysLeft: 3,
        title: 'Answer a stranded hauler’s distress call',
      });
    }
  }
  station.contractsOffered = offers;
  return offers;
}

export function acceptContract(state, station, index) {
  if (state.contract) return { ok: false, reason: 'A contract is already active' };
  const offer = station.contractsOffered[index];
  if (!offer) return { ok: false, reason: 'No such contract on the board' };
  state.contract = { ...offer, acceptedDay: state.day };
  station.contractsOffered.splice(index, 1);
  state.audio.contract();
  state.log.unshift({
    title: 'Contract accepted',
    detail: `${offer.title} · pays ${offer.reward} cr`,
    day: state.day,
  });
  state.log = state.log.slice(0, 7);
  return { ok: true };
}

export function contractTarget(state) {
  const contract = state.contract;
  if (!contract) return null;
  if (contract.kind === 'rescue') return { x: contract.x, y: contract.y, label: 'Distress call' };
  const system = state.systems.find((s) => s.id === contract.targetId);
  return system ? { x: system.x, y: system.y, label: system.name } : null;
}

function completeContract(state) {
  const contract = state.contract;
  state.credits += contract.reward;
  state.data += contract.dataReward;
  state.log.unshift({
    title: 'Contract complete',
    detail: `${contract.title} · +${contract.reward} cr · +${contract.dataReward} data`,
    day: state.day,
  });
  state.log = state.log.slice(0, 7);
  state.banner = {
    title: '✦ Contract complete',
    detail: `+${contract.reward} cr · +${contract.dataReward} data`,
    ttl: 2.6,
  };
  state.audio.contract();
  state.contract = null;
}

export function stepContracts(state, dt) {
  const contract = state.contract;
  if (!contract) return;
  contract.daysLeft -= dt / 60;
  if (contract.daysLeft <= 0) {
    state.log.unshift({
      title: 'Contract expired',
      detail: `${contract.title} — the board pays nothing for late work`,
      day: state.day,
    });
    state.log = state.log.slice(0, 7);
    state.contract = null;
    return;
  }
  const ship = state.ship;
  if (contract.kind === 'deliver') {
    if (ship.dockedAt && ship.dockedAt.id === contract.targetId &&
        ship.cargo[contract.commodity] >= contract.amount) {
      ship.cargo[contract.commodity] -= contract.amount;
      completeContract(state);
    }
  } else if (contract.kind === 'survey') {
    const target = state.systems.find((s) => s.id === contract.targetId);
    if (target && target.charted) completeContract(state);
  } else if (contract.kind === 'biosurvey') {
    const target = state.systems.find((s) => s.id === contract.targetId);
    if (target && (target.deepSurveyed || target.landed)) completeContract(state);
  } else if (contract.kind === 'rescue') {
    if (Math.hypot(ship.x - contract.x, ship.y - contract.y) < 120 && state.scanHeld) {
      contract.rescueProgress = (contract.rescueProgress || 0) + dt;
      if (contract.rescueProgress > 1.2) completeContract(state);
    }
  }
}

export function contractStatusLine(state) {
  const contract = state.contract;
  if (!contract) return 'No active contract — dock at a station for work.';
  const days = Math.max(0, contract.daysLeft).toFixed(1);
  if (contract.kind === 'deliver') {
    const have = Math.min(state.ship.cargo[contract.commodity], contract.amount);
    return `${contract.title} · carrying ${have}/${contract.amount} · ${days} days left`;
  }
  return `${contract.title} · ${days} days left`;
}
