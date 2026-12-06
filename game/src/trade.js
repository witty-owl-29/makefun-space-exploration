// Trade: four commodities, a different price at every station dock,
// and a cargo hold too small to carry everything. Comet ice is cheap
// where comets are common and dear where they are not; a relic hauled
// across the sector pays for the fuel twice over. Prices drift a
// little with every dock, so yesterday's route is not today's.

import { COMMODITIES } from './world.js';
import { addCargo, cargoSpace } from './ship.js';
import { crewSellMul } from './expedition.js';

export function commodityById(id) {
  return COMMODITIES.find((c) => c.id === id);
}

export function stationPrice(station, commodityId) {
  return station.market.prices[commodityId];
}

export function bestSellStation(systems, commodityId, excludeId) {
  let best = null;
  for (const system of systems) {
    if (system.kind !== 'station' || system.id === excludeId) continue;
    if (!best || system.market.prices[commodityId] > best.market.prices[commodityId]) {
      best = system;
    }
  }
  return best;
}

export function buyCommodity(state, station, commodityId) {
  const price = stationPrice(station, commodityId);
  if (cargoSpace(state.ship) <= 0) {
    return { ok: false, reason: 'Cargo hold is full' };
  }
  if (state.credits < price) {
    return { ok: false, reason: `Need ${price} cr for one ${commodityById(commodityId).name}` };
  }
  state.credits -= price;
  addCargo(state.ship, commodityId, 1);
  state.audio.trade();
  return { ok: true, price };
}

export function sellCommodity(state, station, commodityId) {
  if (state.ship.cargo[commodityId] <= 0) {
    return { ok: false, reason: `No ${commodityById(commodityId).name} in the hold` };
  }
  // A quartermaster aboard haggles every sale a tenth higher,
  // and a sale at a deep-dark dock is the trader's medal.
  const price = Math.round(stationPrice(station, commodityId) * crewSellMul(state));
  state.ship.cargo[commodityId] -= 1;
  state.credits += price;
  if (station.market && station.market.reach > 0.72) state.deepTradeDone = true;
  state.audio.trade();
  return { ok: true, price };
}

// Survey data is the expedition's real cargo: every reading the
// array gathered sells at a dock, priced off the local survey-data
// tariff, and far docks bid hardest for readings from the deep
// dark. Selling the whole archive in one keystroke is the moment
// a long route turns back into credits.
export function surveyDataPerPoint(station) {
  return Math.max(1, Math.round(station.market.prices.data / 4));
}

export function surveyDataValue(state, station) {
  return Math.round(state.data * surveyDataPerPoint(station) * crewSellMul(state));
}

export function sellSurveyData(state, station) {
  if (!station) return { ok: false, reason: 'Not docked' };
  if (state.data <= 0) return { ok: false, reason: 'No survey data to sell' };
  const sold = state.data;
  const total = surveyDataValue(state, station);
  state.data = 0;
  state.credits += total;
  if (station.market && station.market.reach > 0.72) state.deepTradeDone = true;
  state.log.unshift({
    title: 'Survey data sold',
    detail: `${sold} readings archived at ${station.name} · +${total} cr`,
    day: state.day,
  });
  state.log = state.log.slice(0, 7);
  state.audio.trade();
  return { ok: true, sold, total, per: surveyDataPerPoint(station) };
}

export function driftPrices(station, rand) {
  for (const commodity of COMMODITIES) {
    const swing = 0.85 + rand() * 0.35;
    const next = Math.round(station.market.prices[commodity.id] * swing);
    station.market.prices[commodity.id] = Math.max(3, Math.min(commodity.base * 3, next));
  }
}

export function cargoValueAt(ship, station) {
  let total = 0;
  for (const commodity of COMMODITIES) {
    total += ship.cargo[commodity.id] * station.market.prices[commodity.id];
  }
  return total;
}

export function haulHint(state, station) {
  let best = null;
  for (const commodity of COMMODITIES) {
    const elsewhere = bestSellStation(state.systems, commodity.id, station.id);
    if (!elsewhere) continue;
    const margin = elsewhere.market.prices[commodity.id] - station.market.prices[commodity.id];
    if (margin > 0 && (!best || margin > best.margin)) {
      best = { commodity, elsewhere, margin };
    }
  }
  if (!best) return 'No profitable haul from this dock today.';
  return `Buy ${best.commodity.name} here, sell at ${best.elsewhere.name} (+${best.margin} cr each).`;
}
