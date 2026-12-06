// The cartographer's instruments: fuel, hull and shield, the cargo
// manifest, credits and the mission clock, a minimap of the sector,
// the active contract, the discovery log, the station dock panel
// (market, upgrade shop, contract board), and the full sector chart
// with fuel tariffs and the contract's road home. Brass on ink, like
// the ship's own chart table.

import { COMMODITIES, WORLD_HEIGHT, WORLD_WIDTH, richnessLabel } from './world.js';
import { CHART_TARGET, RELIC_TARGET } from './scan.js';
import { codexEntries, codexGains, surveyReadingsFor } from './codex.js';
import {
  chartedPercent, chartedRouteLinks, fuelRangeUnits, nearestFuelSource, planRoute,
} from './route.js';
import { cargoUsed, shipSpeed } from './ship.js';
import { UPGRADE_LINES, upgradePrice } from './shop.js';
import { contractStatusLine, contractTarget } from './contracts.js';
import { haulHint, surveyDataPerPoint, surveyDataValue } from './trade.js';
import { roverStatusLine } from './rover.js';
import {
  CREW_ROLES, MEDALS, expeditionCounters, medalsEarned,
} from './expedition.js';

const INK = 'rgba(8,12,24,0.93)';
const BRASS = '#f3d98b';
const PARCHMENT = '#e8e4d8';
const DIM = '#9fb0cc';
const GOOD = '#9fd8a8';
const BAD = '#e05a4e';

function panel(ctx, x, y, w, h, fill = INK) {
  ctx.fillStyle = fill;
  ctx.strokeStyle = 'rgba(243,217,139,0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
}

function bar(ctx, x, y, w, frac, color) {
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(x, y, w, 13);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), 13);
}

function drawShipGauges(ctx, state) {
  const ship = state.ship;
  panel(ctx, 16, 16, 308, 168);
  ctx.textAlign = 'left';
  ctx.font = '700 16px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('FUEL', 30, 42);
  const fuelFrac = ship.fuel / ship.fuelCapacity;
  bar(ctx, 30, 50, 280, fuelFrac, fuelFrac < 0.22 ? BAD : fuelFrac < 0.45 ? '#e8a33d' : '#7fd4ff');
  ctx.font = '700 16px Georgia, serif';
  ctx.fillStyle = PARCHMENT;
  ctx.fillText(`${Math.ceil(ship.fuel)} / ${ship.fuelCapacity}`, 30, 84);
  ctx.fillStyle = DIM;
  ctx.font = '600 14px Georgia, serif';
  ctx.fillText(`speed ${Math.round(shipSpeed(ship))}`, 206, 84);
  ctx.font = '700 16px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('HULL', 30, 110);
  bar(ctx, 92, 99, 148, ship.hull / ship.hullMax, ship.hull < 30 ? BAD : '#e8a33d');
  ctx.fillStyle = PARCHMENT;
  ctx.font = '700 15px Georgia, serif';
  ctx.fillText(`${Math.ceil(ship.hull)}`, 250, 111);
  ctx.font = '700 16px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('SHIELD', 30, 136);
  bar(ctx, 108, 125, 132, ship.shield / ship.shieldMax, '#7fd4ff');
  ctx.fillStyle = PARCHMENT;
  ctx.font = '700 15px Georgia, serif';
  ctx.fillText(`${Math.ceil(ship.shield)}`, 250, 137);
  ctx.font = '600 13.5px Georgia, serif';
  ctx.fillStyle = DIM;
  ctx.fillText(
    `Cargo ${cargoUsed(ship)}/${ship.cargoMax} · ice ${ship.cargo.ice} ore ${ship.cargo.ore} data ${ship.cargo.data} relic ${ship.cargo.artifact}`,
    30,
    164,
  );
}

function drawMissionClock(ctx, state) {
  panel(ctx, 340, 16, 600, 128);
  ctx.textAlign = 'center';
  ctx.font = '700 15px Georgia, serif';
  ctx.fillStyle = '#9fe8ff';
  ctx.fillText('✦ STARFALL CARTOGRAPHER ✦', 640, 38);
  ctx.font = '700 23px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText(`CHARTED ${state.charted} / ${CHART_TARGET}`, 640, 66);
  ctx.font = '600 16px Georgia, serif';
  ctx.fillStyle = PARCHMENT;
  const clock = state.timeLeft > 0
    ? `Day ${state.day} · ${Math.floor(state.timeLeft / 60)}:${String(Math.floor(state.timeLeft % 60)).padStart(2, '0')} left`
    : 'Mission clock spent';
  ctx.fillText(`${clock}   ·   ${state.credits} credits   ·   ${state.data} survey data`, 640, 90);
  ctx.font = '700 13.5px Georgia, serif';
  ctx.fillStyle = '#ffd98a';
  ctx.fillText(
    `GOAL: CHART ${CHART_TARGET} SYSTEMS • FIND ${RELIC_TARGET} RELICS  ·  relics ${state.relics || 0}/${RELIC_TARGET}`,
    640, 111,
  );
  // The expedition counters: the whole side-expedition in one
  // line — relay web, rescues, berths, honours.
  const counters = expeditionCounters(state);
  ctx.font = '700 13px Georgia, serif';
  ctx.fillStyle = '#9fe8ff';
  ctx.fillText(
    `RELAYS ${counters.relays}  ·  PODS RESCUED ${counters.pods}  ·  CREW ${counters.crew}  ·  🏅 MEDALS ${counters.medals}`,
    640, 132,
  );
}

function drawMinimap(ctx, state) {
  const x = 956;
  const y = 16;
  const w = 308;
  const h = 196;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'left';
  ctx.font = '700 14px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('SECTOR CHART · M full chart', x + 14, y + 24);
  const mapX = x + 12;
  const mapY = y + 34;
  const mapW = w - 24;
  const mapH = h - 48;
  ctx.fillStyle = 'rgba(20,30,55,0.9)';
  ctx.fillRect(mapX, mapY, mapW, mapH);
  const toMap = (wx, wy) => [mapX + (wx / WORLD_WIDTH) * mapW, mapY + (wy / WORLD_HEIGHT) * mapH];
  for (const belt of state.belts) {
    const [bx, by] = toMap(belt.x, belt.y);
    ctx.fillStyle = 'rgba(200,180,140,0.5)';
    ctx.beginPath();
    ctx.arc(bx, by, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(243,217,139,0.4)';
  ctx.lineWidth = 1.2;
  for (const link of chartedRouteLinks(state)) {
    const [x1, y1] = toMap(link.from.x, link.from.y);
    const [x2, y2] = toMap(link.to.x, link.to.y);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  // The minimap carries the same fuel-range ring as the full
  // chart, so the safe road home is visible mid-flight.
  const [ringX, ringY] = toMap(state.ship.x, state.ship.y);
  ctx.strokeStyle = 'rgba(127,212,255,0.55)';
  ctx.setLineDash([5, 4]);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(ringX, ringY, (fuelRangeUnits(state.ship) / WORLD_WIDTH) * mapW, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  for (const system of state.systems) {
    const [sx, sy] = toMap(system.x, system.y);
    if (system.charted) {
      ctx.fillStyle = system.kind === 'station' ? GOOD : BRASS;
      ctx.beginPath();
      ctx.arc(sx, sy, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (system.revealed) {
      ctx.fillStyle = 'rgba(159,232,255,0.95)';
      ctx.beginPath();
      ctx.arc(sx, sy, 3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(180,195,220,0.75)';
      ctx.font = '10px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('?', sx, sy + 3);
    }
  }
  for (const wreck of state.wrecks) {
    if (wreck.salvaged) continue;
    const [wx, wy] = toMap(wreck.x, wreck.y);
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(wx - 2.5, wy - 2.5, 5, 5);
  }
  for (const region of state.regions) {
    const [rx, ry] = toMap(region.x, region.y);
    ctx.strokeStyle = region.edge;
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(rx, ry, (region.r / WORLD_WIDTH) * mapW, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const relay of state.relays) {
    const [rx, ry] = toMap(relay.x, relay.y);
    ctx.fillStyle = relay.linked ? '#7fd4ff' : 'rgba(150,168,200,0.7)';
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-2.4, -2.4, 4.8, 4.8);
    ctx.restore();
  }
  for (const pod of state.pods) {
    if (pod.rescued) continue;
    const [px, py] = toMap(pod.x, pod.y);
    ctx.fillStyle = 'rgba(255,180,90,0.85)';
    ctx.beginPath();
    ctx.arc(px, py, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  if (state.events.distress) {
    const [dx, dy] = toMap(state.events.distress.x, state.events.distress.y);
    ctx.fillStyle = '#ffb45a';
    ctx.font = '700 10px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('SOS', dx, dy + 3);
  }
  const target = contractTarget(state);
  if (target) {
    const [tx, ty] = toMap(target.x, target.y);
    ctx.strokeStyle = '#ffd98a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(tx, ty, 8, 0, Math.PI * 2);
    ctx.stroke();
  }
  const [shipX, shipY] = toMap(state.ship.x, state.ship.y);
  ctx.fillStyle = '#ff6b5e';
  ctx.beginPath();
  ctx.arc(shipX, shipY, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,107,94,0.6)';
  ctx.beginPath();
  ctx.arc(shipX, shipY, 8, 0, Math.PI * 2);
  ctx.stroke();
}

function drawContractPanel(ctx, state) {
  const x = 884;
  const y = 224;
  const w = 380;
  const h = 74;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'left';
  ctx.font = '700 14px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('ACTIVE CONTRACT', x + 16, y + 26);
  ctx.font = '13px Georgia, serif';
  ctx.fillStyle = PARCHMENT;
  const line = contractStatusLine(state);
  const words = line.split(' ');
  let text = '';
  let ly = y + 48;
  for (const word of words) {
    if ((text + ' ' + word).length > 54) {
      ctx.fillText(text, x + 16, ly);
      ly += 17;
      text = word;
    } else {
      text = text ? text + ' ' + word : word;
    }
  }
  if (text) ctx.fillText(text, x + 16, ly);
}

function drawDiscoveryLog(ctx, state) {
  const x = 884;
  const y = 310;
  const w = 380;
  const h = 268;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'left';
  ctx.font = '700 16px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('DISCOVERY LOG', x + 16, y + 30);
  let ly = y + 60;
  for (const entry of state.log.slice(0, 4)) {
    ctx.font = '700 15.5px Georgia, serif';
    ctx.fillStyle = PARCHMENT;
    ctx.fillText(`Day ${entry.day} — ${entry.title}`, x + 16, ly);
    ctx.font = '13.5px Georgia, serif';
    ctx.fillStyle = DIM;
    const words = entry.detail.split(' ');
    let line = '';
    let detailLines = 0;
    for (const word of words) {
      if ((line + ' ' + word).length > 50 && detailLines < 2) {
        ctx.fillText(line, x + 16, ly + 19);
        ly += 19;
        detailLines += 1;
        line = word;
      } else {
        line = line ? line + ' ' + word : word;
      }
    }
    if (line) ctx.fillText(line, x + 16, ly + 19);
    ly += 48;
    if (ly > y + h - 34) break;
  }
  if (state.log.length === 0) {
    ctx.font = '13px Georgia, serif';
    ctx.fillStyle = DIM;
    ctx.fillText('Nothing charted yet. Fly to a signal and hold E to scan.', x + 16, ly);
  }
}

function drawPrompt(ctx, state) {
  ctx.textAlign = 'center';
  ctx.font = '600 17px Georgia, serif';
  if (state.ship.landedAt && state.rover) {
    ctx.fillStyle = BRASS;
    ctx.fillText(roverStatusLine(state.rover), 640, 692);
    return;
  }
  if (state.ship.dockedAt) return;
  const near = state.nearby;
  if (state.combat.drones.length > 0) {
    ctx.fillStyle = '#ff8a7a';
    ctx.fillText('⚠ Pirate drone — click or Space to fire, or burn away', 640, 692);
    return;
  }
  if (!near) {
    ctx.fillStyle = 'rgba(207,214,228,0.85)';
    ctx.fillText('Follow a ? on the chart — hold E in range to scan · mine gold-flecked rocks · M opens the full chart', 640, 692);
    return;
  }
  const system = near.system;
  let text = '';
  if (system.warded && !system.guardianDown) text = `⚠ ${system.name} is WARDED — drive off the guardian to scan`;
  else if (!system.charted) text = `Hold E to scan ${system.name} (${Math.round(near.distance)} away)`;
  else if (system.kind === 'station') text = `E dock at ${system.name} — market, shop, contracts`;
  else if (system.kind === 'comet' && system.iceLeft > 0) text = `E harvest comet ice at ${system.name}`;
  else if (system.kind === 'planet' && !system.deepSurveyed) text = `L land on ${system.name} · hold E for a deep survey (+2 data)`;
  else if (system.kind === 'planet') text = `L land on ${system.name} — deploy the rover`;
  else text = `${system.name} is charted — onward`;
  ctx.fillStyle = BRASS;
  ctx.fillText(text, 640, 692);
  // The scan bar rides under the mission clock, clear of the
  // world below it.
  if (state.scanner.progress > 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(490, 152, 300, 10);
    ctx.fillStyle = '#7fd4ff';
    ctx.fillRect(490, 152, 300 * state.scanner.progress, 10);
  }
  if (state.scanner.mineProgress > 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(490, 152, 300, 10);
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(490, 152, 300 * state.scanner.mineProgress, 10);
  }
}

function drawDiscoveryCard(ctx, state) {
  const card = state.banner.card;
  const x = 16;
  const y = 198;
  const w = 452;
  const h = card.effect ? 338 : 262;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'left';
  ctx.font = '700 19px Georgia, serif';
  ctx.fillStyle = '#9fe8ff';
  ctx.fillText('✦ DISCOVERY ✦', x + 18, y + 32);
  ctx.textAlign = 'right';
  ctx.fillStyle = DIM;
  ctx.fillText(`DAY ${state.day}`, x + w - 18, y + 30);
  const planet = card.planet;
  const px = x + 62;
  const py = y + 92;
  const grad = ctx.createRadialGradient(px - 14, py - 14, 6, px, py, 40);
  grad.addColorStop(0, planet.light);
  grad.addColorStop(1, planet.dark);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(px, py, 38, 0, Math.PI * 2);
  ctx.fill();
  if (planet.ringed) {
    ctx.strokeStyle = 'rgba(240,228,198,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(px, py + 4, 47, 13, -0.22, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.textAlign = 'left';
  ctx.font = '700 27px Georgia, serif';
  ctx.fillStyle = PARCHMENT;
  ctx.fillText(card.systemName, x + 132, y + 84);
  ctx.font = '700 14px Georgia, serif';
  ctx.fillStyle = '#9fe8ff';
  ctx.fillText(card.className.toUpperCase(), x + 132, y + 106);
  ctx.font = '13px Georgia, serif';
  ctx.fillStyle = DIM;
  ctx.fillText('SCAN COMPLETE · LOGGED TO CHART', x + 132, y + 126);
  ctx.font = '14.5px Georgia, serif';
  ctx.fillStyle = PARCHMENT;
  card.facts.forEach((fact, i) => {
    ctx.fillStyle = '#9fe8ff';
    ctx.fillText('◆', x + 18, y + 160 + i * 24);
    ctx.fillStyle = PARCHMENT;
    ctx.fillText(fact, x + 38, y + 160 + i * 24);
  });
  if (card.effect) {
    // What the find changes, in the crew's own terms — the reason
    // the next route is not the route planned a minute ago.
    const ey = y + 244;
    ctx.fillStyle = 'rgba(159,216,168,0.14)';
    ctx.strokeStyle = 'rgba(159,216,168,0.6)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(x + 14, ey - 22, w - 28, 68, 8);
    ctx.fill();
    ctx.stroke();
    ctx.font = '700 15px Georgia, serif';
    ctx.fillStyle = GOOD;
    ctx.fillText(`⚙ ${card.effect.name}`, x + 26, ey);
    ctx.font = '12.5px Georgia, serif';
    ctx.fillStyle = PARCHMENT;
    const words = card.effect.detail.split(' ');
    let line = '';
    let ly = ey + 19;
    for (const word of words) {
      if ((line + ' ' + word).length > 62) {
        ctx.fillText(line, x + 26, ly);
        ly += 16;
        line = word;
      } else {
        line = line ? line + ' ' + word : word;
      }
    }
    if (line && ly < ey + 52) ctx.fillText(line, x + 26, ly);
  }
  let chipX = x + 18;
  const chipY = y + h - 44;
  ctx.font = '700 13.5px Georgia, serif';
  for (const chip of card.chips.slice(0, 3)) {
    const chipW = ctx.measureText(chip).width + 20;
    if (chipX + chipW > x + w - 14) break;
    ctx.fillStyle = 'rgba(243,217,139,0.16)';
    ctx.strokeStyle = 'rgba(243,217,139,0.65)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(chipX, chipY, chipW, 26, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffd98a';
    ctx.fillText(chip, chipX + 10, chipY + 18);
    chipX += chipW + 10;
  }
}

function drawBanner(ctx, state, dt) {
  if (!state.banner) return;
  state.banner.ttl -= dt;
  if (state.banner.ttl <= 0) {
    state.banner = null;
    return;
  }
  const alpha = Math.min(1, state.banner.ttl);
  ctx.globalAlpha = alpha;
  if (state.banner.card) {
    drawDiscoveryCard(ctx, state);
    ctx.globalAlpha = 1;
    return;
  }
  const detailLines = [];
  let current = '';
  for (const part of state.banner.detail.split(' · ')) {
    const candidate = current ? `${current} · ${part}` : part;
    if (candidate.length > 62 && current) {
      detailLines.push(current);
      current = part;
    } else {
      current = candidate;
    }
  }
  if (current) detailLines.push(current);
  const shown = detailLines.slice(0, 2);
  panel(ctx, 340, 154, 600, 54 + shown.length * 21);
  ctx.textAlign = 'center';
  ctx.font = '700 23px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('✦ ' + state.banner.title, 640, 186);
  ctx.font = '14.5px Georgia, serif';
  ctx.fillStyle = PARCHMENT;
  shown.forEach((line, i) => ctx.fillText(line, 640, 211 + i * 21));
  ctx.globalAlpha = 1;
}

// The discovery moment: a gold flash across the top of the frame
// the instant a scan completes, so the find lands before the card
// is even read.
function drawDiscoveryMoment(ctx, state, dt) {
  if (!state.discoveryMoment) return;
  state.discoveryMoment.ttl -= dt;
  if (state.discoveryMoment.ttl <= 0) {
    state.discoveryMoment = null;
    return;
  }
  const ttl = state.discoveryMoment.ttl;
  const alpha = Math.min(1, ttl * 1.6);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(243,217,139,0.10)';
  ctx.fillRect(0, 0, 1280, 720);
  ctx.textAlign = 'center';
  ctx.font = '700 44px Georgia, serif';
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText(state.discoveryMoment.title, 640, 168);
  ctx.font = '700 19px Georgia, serif';
  ctx.fillStyle = PARCHMENT;
  ctx.fillText(state.discoveryMoment.detail, 640, 198);
  ctx.globalAlpha = 1;
}

// The codex panel (B): every find so far and what it changed,
// plus the expedition-wide gains the crew now flies with.
function drawCodexPanel(ctx, state) {
  if (!state.codexOpen) return;
  const entries = codexEntries(state);
  const gains = codexGains(state);
  // The codex takes the discovery log's berth while open: the
  // log lists what happened, the codex lists what it changed —
  // discoveries, the five crew berths, and the honours board.
  const x = 884;
  const y = 302;
  const w = 380;
  const h = 398;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'left';
  ctx.font = '700 16px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('✦ EXPEDITION CODEX', x + 16, y + 28);
  ctx.textAlign = 'right';
  ctx.font = '600 12px Georgia, serif';
  ctx.fillStyle = DIM;
  ctx.fillText('B closes', x + w - 16, y + 28);
  ctx.textAlign = 'left';
  let ly = y + 52;
  if (entries.length === 0) {
    ctx.font = '13px Georgia, serif';
    ctx.fillStyle = DIM;
    ctx.fillText('No discoveries yet — scan a signal to open the codex.', x + 16, ly);
    ly += 24;
  }
  for (const entry of entries.slice(0, 2)) {
    ctx.font = '700 13px Georgia, serif';
    ctx.fillStyle = PARCHMENT;
    ctx.fillText(`${entry.systemName} · ${entry.className}`, x + 16, ly);
    const nameWidth = ctx.measureText(`${entry.systemName} · ${entry.className}`).width;
    ctx.font = '12px Georgia, serif';
    ctx.fillStyle = GOOD;
    ctx.fillText(`⚙ ${entry.effectName}`, x + 16 + nameWidth + 12, ly);
    ly += 20;
  }
  if (entries.length > 2) {
    ctx.font = '12px Georgia, serif';
    ctx.fillStyle = DIM;
    ctx.fillText(`…and ${entries.length - 2} earlier finds in the log`, x + 16, ly);
    ly += 17;
  }
  for (const gain of gains.slice(0, 3)) {
    ctx.font = '700 12.5px Georgia, serif';
    ctx.fillStyle = '#9fe8ff';
    ctx.fillText(`✦ ${gain}`, x + 16, ly);
    ly += 17;
  }
  // The five berths: who flies with you, and what each berth does.
  ly += 6;
  ctx.font = '700 14px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText(`CREW BERTHS ${(state.crew || []).length}/5 — rescue pods to crew the ship`, x + 16, ly);
  ly += 20;
  CREW_ROLES.forEach((role, i) => {
    const aboard = (state.crew || [])[i];
    ctx.font = aboard ? '700 12.5px Georgia, serif' : '12.5px Georgia, serif';
    ctx.fillStyle = aboard ? PARCHMENT : DIM;
    ctx.fillText(
      aboard ? `${role.name} · ${role.role} — ${role.detail}` : `${role.role} berth empty — rescue a pod`,
      x + 16, ly,
    );
    ly += 16;
  });
  // The honours board: twelve medals, earned in gold.
  ly += 6;
  ctx.font = '700 14px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText(`🏅 MEDALS ${medalsEarned(state)}/12`, x + 16, ly);
  ly += 20;
  MEDALS.forEach((medal, i) => {
    const earned = state.medals && state.medals[medal.id];
    const colX = x + 16 + (i % 2) * 186;
    const rowY = ly + Math.floor(i / 2) * 16;
    ctx.font = earned ? '700 12px Georgia, serif' : '12px Georgia, serif';
    ctx.fillStyle = earned ? '#ffd98a' : DIM;
    ctx.fillText(`${earned ? '🏅' : '·'} ${medal.name}`, colX, rowY);
  });
}

// The dock vignette: the station ring and the ship made fast,
// drawn in the panel header so the dock reads as a place the
// ship is physically inside, not a menu floating in space.
function drawDockVignette(ctx, cx, cy, state) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = 'rgba(127,212,255,0.3)';
  ctx.setLineDash([7, 6]);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 58, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = '#d9c48a';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#8fa0bd';
  ctx.fillRect(-4, -50, 8, 100);
  ctx.fillRect(-50, -4, 100, 8);
  ctx.fillStyle = '#f3d98b';
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.fillStyle = i % 2 === 0 ? '#ff6b5e' : '#9fd8a8';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 47, Math.sin(a) * 47, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // The ship, docked at the ring's lower arm.
  ctx.save();
  ctx.translate(0, 52);
  ctx.scale(1.15, 1.15);
  ctx.fillStyle = '#e8e4d8';
  ctx.beginPath();
  ctx.moveTo(0, -20);
  ctx.lineTo(7, 8);
  ctx.lineTo(16, 16);
  ctx.lineTo(4, 12);
  ctx.lineTo(0, 15);
  ctx.lineTo(-4, 12);
  ctx.lineTo(-16, 16);
  ctx.lineTo(-7, 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#b0413e';
  ctx.fillRect(-7, 6, 14, 5);
  ctx.fillStyle = '#7fd4ff';
  ctx.beginPath();
  ctx.ellipse(0, -8, 3.4, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.font = '700 12px Georgia, serif';
  ctx.fillStyle = DIM;
  ctx.fillText(`Day ${state.day} · charted ${state.charted}/${CHART_TARGET} · relics ${state.relics || 0}/${RELIC_TARGET}`, cx, cy + 92);
  ctx.textAlign = 'left';
}

// The dock: where the expedition cashes in. The survey archive
// sells whole, the tanks and hull refill at posted prices, six
// upgrade lines wait with their levels showing, and the contract
// board posts the next road. Every figure on this panel is a
// decision the next leg of the flight will feel.
function drawDockPanel(ctx, state) {
  const station = state.ship.dockedAt;
  if (!station) return;
  const ship = state.ship;
  const x = 120;
  const y = 188;
  const w = 1040;
  const h = 504;
  panel(ctx, x, y, w, h, 'rgba(8,12,24,0.97)');
  ctx.textAlign = 'left';
  ctx.font = '700 30px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText(`⚓ DOCKED · ${station.name}`, x + 30, y + 44);
  ctx.font = '700 16px Georgia, serif';
  ctx.fillStyle = PARCHMENT;
  ctx.fillText(
    `${state.credits} credits · fuel ${Math.ceil(ship.fuel)}/${ship.fuelCapacity} · hull ${Math.ceil(ship.hull)}/${ship.hullMax} · cargo ${cargoUsed(ship)}/${ship.cargoMax} · ${state.data} survey data`,
    x + 30,
    y + 70,
  );
  ctx.font = '700 14.5px Georgia, serif';
  ctx.fillStyle = GOOD;
  ctx.fillText(state.dockMessage || haulHint(state, station), x + 30, y + 94);
  drawDockVignette(ctx, x + w - 110, y + 62, state);

  // The archive sale: the whole survey, priced, one keystroke.
  const dataValue = surveyDataValue(state, station);
  ctx.fillStyle = 'rgba(159,216,168,0.13)';
  ctx.strokeStyle = 'rgba(159,216,168,0.65)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(x + 28, y + 106, 560, 42, 8);
  ctx.fill();
  ctx.stroke();
  ctx.font = '700 17px Georgia, serif';
  ctx.fillStyle = '#bff0c8';
  ctx.fillText(
    `[9] SELL SURVEY DATA — ${state.data} data → +${dataValue} cr`,
    x + 44,
    y + 133,
  );
  ctx.font = '600 12.5px Georgia, serif';
  ctx.fillStyle = DIM;
  ctx.fillText(`${surveyDataPerPoint(station)} cr per reading · ${richnessLabel(station.market.reach || 0)}`, x + 44, y + 166);

  ctx.font = '700 17px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('MARKET — 1–4 buy · 5–8 sell', x + 28, y + 194);
  ctx.font = '15.5px Georgia, serif';
  COMMODITIES.forEach((commodity, i) => {
    const ly = y + 220 + i * 25;
    ctx.fillStyle = PARCHMENT;
    ctx.fillText(
      `[${i + 1}] ${commodity.name} — ${station.market.prices[commodity.id]} cr · in hold: ${ship.cargo[commodity.id]}`,
      x + 28,
      ly,
    );
    ctx.fillStyle = DIM;
    ctx.fillText(`[${i + 5}] sell`, x + 452, ly);
  });

  const fuelMissing = Math.max(0, Math.round(ship.fuelCapacity - ship.fuel));
  const fuelCost = Math.round(fuelMissing * station.market.fuelPrice);
  const hullMissing = Math.max(0, Math.round(ship.hullMax - ship.hull));
  const hullCost = Math.round(hullMissing * station.market.repairPrice);
  ctx.font = '700 16px Georgia, serif';
  ctx.fillStyle = PARCHMENT;
  ctx.fillText(`[F] Refuel +${fuelMissing} fuel · ${fuelCost} cr`, x + 28, y + 332);
  ctx.fillText(`[H] Repair +${hullMissing} hull · ${hullCost} cr`, x + 28, y + 358);
  ctx.font = '600 13px Georgia, serif';
  ctx.fillStyle = DIM;
  ctx.fillText(`tariffs: fuel ${station.market.fuelPrice} cr/unit · repair ${station.market.repairPrice} cr/point`, x + 28, y + 380);

  ctx.font = '700 17px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('UPGRADE SHOP — Q–Y fit', x + 620, y + 194);
  ctx.font = '15px Georgia, serif';
  UPGRADE_LINES.forEach((line, i) => {
    const level = ship.upgrades[line.id];
    const ly = y + 220 + i * 25;
    const pips = '●'.repeat(level) + '○'.repeat(3 - level);
    ctx.fillStyle = level >= 3 ? DIM : PARCHMENT;
    const price = level >= 3 ? 'MAX' : `${upgradePrice(line, level)} cr`;
    ctx.fillText(`[${line.key}] ${line.name} ${pips} — ${line.blurb} · ${price}`, x + 620, ly);
  });
  ctx.font = '600 13px Georgia, serif';
  ctx.fillStyle = DIM;
  ctx.fillText(haulHint(state, station), x + 620, y + 380);

  ctx.font = '700 17px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('CONTRACT BOARD — [C] accepts the first open contract', x + 28, y + 410);
  ctx.font = '15px Georgia, serif';
  let contractY = y + 436;
  if (state.contract) {
    ctx.fillStyle = GOOD;
    ctx.fillText(`▸ Active: ${contractStatusLine(state)}`, x + 28, contractY);
    contractY += 26;
  }
  station.contractsOffered.slice(0, 2).forEach((offer) => {
    ctx.fillStyle = PARCHMENT;
    ctx.fillText(
      `· ${offer.title} · pays ${offer.reward} cr + ${offer.dataReward} data · ${offer.daysLeft} days`,
      x + 28,
      contractY,
    );
    contractY += 26;
  });
  if (station.contractsOffered.length === 0 && !state.contract) {
    ctx.fillStyle = DIM;
    ctx.fillText('The board is empty at this dock.', x + 28, contractY);
  }
  ctx.font = '700 16px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('[L / Esc] Undock and fly', x + w - 280, y + h - 22);
}

function drawSectorMap(ctx, state) {
  if (!state.mapOpen) return;
  const x = 90;
  const y = 60;
  const w = 1100;
  const h = 600;
  ctx.fillStyle = '#050812';
  ctx.fillRect(0, 0, 1280, 720);
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'left';
  ctx.font = '700 24px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('SECTOR CHART — every price, every road', x + 26, y + 42);
  ctx.textAlign = 'right';
  ctx.font = '700 20px Georgia, serif';
  ctx.fillStyle = '#9fe8ff';
  ctx.fillText(`CHARTED ${chartedPercent(state)}% · ${state.charted}/${state.systems.length} systems`, x + w - 26, y + 42);
  ctx.textAlign = 'left';
  ctx.font = '14px Georgia, serif';
  ctx.fillStyle = DIM;
  ctx.fillText('M closes the chart · gold ring = contract target · cyan road = planned route', x + 26, y + 66);
  const mapX = x + 26;
  const mapY = y + 84;
  const mapW = w - 52;
  const mapH = h - 130;
  ctx.fillStyle = 'rgba(16,24,46,0.95)';
  ctx.fillRect(mapX, mapY, mapW, mapH);
  ctx.strokeStyle = 'rgba(140,160,200,0.14)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx <= 8; gx++) {
    ctx.beginPath();
    ctx.moveTo(mapX + (gx * mapW) / 8, mapY);
    ctx.lineTo(mapX + (gx * mapW) / 8, mapY + mapH);
    ctx.stroke();
  }
  for (let gy = 0; gy <= 6; gy++) {
    ctx.beginPath();
    ctx.moveTo(mapX, mapY + (gy * mapH) / 6);
    ctx.lineTo(mapX + mapW, mapY + (gy * mapH) / 6);
    ctx.stroke();
  }
  const toMap = (wx, wy) => [mapX + (wx / WORLD_WIDTH) * mapW, mapY + (wy / WORLD_HEIGHT) * mapH];
  // The four nebula regions underlie the chart: tinted water the
  // route must price in — murkier scans, richer readings.
  for (const region of state.regions) {
    const [rx, ry] = toMap(region.x, region.y);
    const rr = (region.r / WORLD_WIDTH) * mapW;
    ctx.fillStyle = region.tint;
    ctx.beginPath();
    ctx.arc(rx, ry, rr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = region.edge;
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(rx, ry, rr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '700 12.5px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(230,240,255,0.9)';
    ctx.fillText(region.name.toUpperCase(), rx, ry - rr * 0.62);
    ctx.font = '11px Georgia, serif';
    ctx.fillStyle = DIM;
    ctx.fillText('nebula · data ×2', rx, ry - rr * 0.62 + 15);
  }
  // The fuel-range ring: everything inside the cyan circle is
  // reachable on the fuel aboard; beyond it, the chart is a
  // promise the tanks cannot keep yet.
  const rangeUnits = fuelRangeUnits(state.ship);
  const [ringX, ringY] = toMap(state.ship.x, state.ship.y);
  const ringR = (rangeUnits / WORLD_WIDTH) * mapW;
  ctx.fillStyle = 'rgba(127,212,255,0.07)';
  ctx.beginPath();
  ctx.arc(ringX, ringY, ringR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(127,212,255,0.75)';
  ctx.setLineDash([10, 6]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ringX, ringY, ringR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = '700 12px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9fe8ff';
  ctx.fillText(`FUEL RANGE · ${rangeUnits} units`, ringX, Math.max(mapY + 16, ringY - ringR - 8));
  const [homeX, homeY] = toMap(460, 1800);
  ctx.fillStyle = '#7fd4ff';
  ctx.beginPath();
  ctx.arc(homeX, homeY, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '12px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('HOME BEACON', homeX, homeY - 12);
  for (const belt of state.belts) {
    const [bx, by] = toMap(belt.x, belt.y);
    ctx.fillStyle = 'rgba(200,180,140,0.55)';
    ctx.beginPath();
    ctx.arc(bx, by, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = DIM;
    ctx.font = '11px Georgia, serif';
    ctx.fillText('asteroid belt · ore', bx, by + 24);
  }
  ctx.strokeStyle = 'rgba(243,217,139,0.45)';
  ctx.lineWidth = 1.6;
  for (const link of chartedRouteLinks(state)) {
    const [x1, y1] = toMap(link.from.x, link.from.y);
    const [x2, y2] = toMap(link.to.x, link.to.y);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  const plan = planRoute(state);
  if (plan) {
    ctx.strokeStyle = 'rgba(127,212,255,0.9)';
    ctx.setLineDash([8, 5]);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    plan.stops.forEach((stop, i) => {
      const [px, py] = toMap(stop.x, stop.y);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const KIND_GLYPH = { planet: '●', station: '⬢', ruin: '▲', comet: '☄', anomaly: '✦' };
  for (const system of state.systems) {
    const [sx, sy] = toMap(system.x, system.y);
    ctx.textAlign = 'center';
    if (system.charted) {
      const glow = ctx.createRadialGradient(sx, sy, 1, sx, sy, 17);
      glow.addColorStop(0, 'rgba(255,233,168,0.55)');
      glow.addColorStop(1, 'rgba(255,233,168,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sx, sy, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = system.kind === 'station' ? GOOD : BRASS;
      ctx.font = '20px Georgia, serif';
      ctx.fillText(KIND_GLYPH[system.kind], sx, sy + 7);
      ctx.font = '700 14px Georgia, serif';
      ctx.fillStyle = PARCHMENT;
      ctx.fillText(system.name, sx, sy - 14);
      if (system.kind === 'station') {
        ctx.fillStyle = GOOD;
        ctx.font = '12px Georgia, serif';
        ctx.fillText(
          `fuel ${system.market.fuelPrice} · ice ${system.market.prices.ice} ore ${system.market.prices.ore} relic ${system.market.prices.artifact}`,
          sx,
          sy + 24,
        );
      }
    } else if (system.revealed) {
      // A derelict archive named this signal: its kind and bounty
      // show before the crew ever flies there.
      ctx.fillStyle = 'rgba(159,232,255,0.9)';
      ctx.font = '17px Georgia, serif';
      ctx.fillText(KIND_GLYPH[system.kind], sx, sy + 6);
      ctx.font = '700 11.5px Georgia, serif';
      ctx.fillStyle = PARCHMENT;
      ctx.fillText(`${system.name} · ${system.reward} cr`, sx, sy - 12);
    } else {
      const beyondRange = Math.hypot(system.x - state.ship.x, system.y - state.ship.y) > rangeUnits;
      ctx.fillStyle = beyondRange ? 'rgba(224,120,100,0.75)' : 'rgba(190,205,230,0.85)';
      ctx.font = '700 15px Georgia, serif';
      ctx.fillText('?', sx, sy + 5);
    }
  }
  for (const wreck of state.wrecks) {
    if (wreck.salvaged) continue;
    const [wx, wy] = toMap(wreck.x, wreck.y);
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(wx - 4, wy - 4, 8, 8);
    ctx.font = '11px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('salvage', wx, wy - 10);
  }
  // The relay web: linked beacons joined, dead ones waiting.
  const linkedRelays = state.relays.filter((relay) => relay.linked);
  ctx.strokeStyle = 'rgba(127,212,255,0.4)';
  ctx.lineWidth = 1.3;
  for (let i = 0; i < linkedRelays.length; i++) {
    for (let j = i + 1; j < linkedRelays.length; j++) {
      const a = linkedRelays[i];
      const b = linkedRelays[j];
      if (Math.hypot(a.x - b.x, a.y - b.y) > 1700) continue;
      const [ax, ay] = toMap(a.x, a.y);
      const [bx, by] = toMap(b.x, b.y);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
  }
  for (const relay of state.relays) {
    const [rx, ry] = toMap(relay.x, relay.y);
    ctx.fillStyle = relay.linked ? '#7fd4ff' : 'rgba(150,168,200,0.75)';
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-4.4, -4.4, 8.8, 8.8);
    ctx.restore();
    if (relay.linked) {
      ctx.font = '10.5px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#9fe8ff';
      ctx.fillText(relay.name, rx, ry - 10);
    }
  }
  for (const pod of state.pods) {
    if (pod.rescued) continue;
    const [px, py] = toMap(pod.x, pod.y);
    ctx.fillStyle = 'rgba(255,180,90,0.9)';
    ctx.beginPath();
    ctx.arc(px, py, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const wardedSystem = state.systems.find((s) => s.warded && !s.guardianDown);
  if (wardedSystem) {
    const [wx, wy] = toMap(wardedSystem.x, wardedSystem.y);
    ctx.strokeStyle = 'rgba(255,110,90,0.85)';
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(wx, wy, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '700 11.5px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff9a8a';
    ctx.fillText('WARDED', wx, wy + 30);
  }
  if (state.events.distress) {
    const [dx, dy] = toMap(state.events.distress.x, state.events.distress.y);
    ctx.fillStyle = '#ffb45a';
    ctx.font = '700 13px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('SOS', dx, dy + 4);
  }
  const [shipX, shipY] = toMap(state.ship.x, state.ship.y);
  const target = contractTarget(state);
  if (target) {
    const [tx, ty] = toMap(target.x, target.y);
    ctx.strokeStyle = 'rgba(255,217,138,0.85)';
    ctx.setLineDash([7, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(shipX, shipY);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(tx, ty, 15, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#ff6b5e';
  ctx.beginPath();
  ctx.arc(shipX, shipY, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,107,94,0.7)';
  ctx.beginPath();
  ctx.arc(shipX, shipY, 11, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = '12px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = PARCHMENT;
  ctx.fillText('YOU', shipX, shipY - 16);
  if (plan) {
    const px = x + w - 318;
    const py = y + h - 180;
    panel(ctx, px, py, 304, 156);
    ctx.textAlign = 'left';
    ctx.font = '700 15px Georgia, serif';
    ctx.fillStyle = '#9fe8ff';
    ctx.fillText('ROUTE PLAN', px + 16, py + 28);
    ctx.font = '600 14.5px Georgia, serif';
    ctx.fillStyle = PARCHMENT;
    ctx.fillText(`Next signal: ${plan.target.name}`, px + 16, py + 54);
    ctx.fillText(
      `${plan.jumps} jump${plan.jumps > 1 ? 's' : ''} · ${plan.fuelStops} fuel stop${plan.fuelStops === 1 ? '' : 's'}`,
      px + 16, py + 78,
    );
    ctx.fillStyle = state.ship.fuel >= plan.fuelNeeded ? GOOD : BAD;
    ctx.fillText(
      `Fuel needed ${plan.fuelNeeded} · aboard ${Math.ceil(state.ship.fuel)}`,
      px + 16, py + 102,
    );
    if (plan.strandedRisk) {
      ctx.font = '700 14px Georgia, serif';
      ctx.fillStyle = BAD;
      ctx.fillText(
        plan.impossible ? '⚠ STRANDED RISK — leg beyond range' : '⚠ STRANDED RISK — thin margin',
        px + 16, py + 126,
      );
      const source = nearestFuelSource(state);
      ctx.font = '12.5px Georgia, serif';
      ctx.fillStyle = '#ffb45a';
      ctx.fillText(
        source ? `Refuel first: ${source.system.name} (${source.fuel} fuel away)` : 'No charted fuel source yet',
        px + 16, py + 146,
      );
    } else {
      ctx.fillStyle = DIM;
      ctx.font = '13.5px Georgia, serif';
      ctx.fillText(`Longest leg ${plan.longestLeg} · range ${plan.rangeUnits}`, px + 16, py + 126);
      ctx.fillText(`≈ ${plan.days.toFixed(1)} days at cruise`, px + 16, py + 146);
    }
  }
  ctx.font = '13px Georgia, serif';
  ctx.fillStyle = DIM;
  ctx.textAlign = 'left';
  ctx.fillText('● planet (land + rover)   ⬢ station   ▲ ruin   ☄ comet   ✦ anomaly   ◆ relay (hold E to link)   · pod (rescue)   ? unmapped signal', x + 26, y + h - 20);
}

function drawSurveyPanel(ctx, state) {
  const system = state.ship.landedAt;
  if (!system || !state.rover) return;
  const readings = surveyReadingsFor(system);
  const x = 16;
  const y = 198;
  const w = 336;
  const h = 244;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'left';
  ctx.font = '700 15px Georgia, serif';
  ctx.fillStyle = '#9fe8ff';
  ctx.fillText(`SURFACE SURVEY — ${system.name.toUpperCase()}`, x + 16, y + 30);
  ctx.font = '14.5px Georgia, serif';
  ctx.fillStyle = PARCHMENT;
  ctx.fillText(`Climate: ${readings.climate}`, x + 16, y + 58);
  ctx.fillText(`Surface water: ${readings.waterPercent}%`, x + 16, y + 82);
  ctx.fillText(`Life signs: ${readings.life}`, x + 16, y + 106);
  ctx.fillText(`Gravity: ${readings.gravity} g`, x + 16, y + 130);
  const total = state.rover.crystals.length;
  const pips = '●'.repeat(state.rover.gathered) + '○'.repeat(Math.max(0, total - state.rover.gathered));
  ctx.fillStyle = '#ffd98a';
  ctx.font = '700 14.5px Georgia, serif';
  ctx.fillText(
    `Samples sealed: ${state.rover.gathered}/${total} ${pips}`,
    x + 16, y + 158,
  );
  ctx.font = '14px Georgia, serif';
  ctx.fillStyle = state.rover.relic && state.rover.relic.taken ? GOOD : '#ffe9a8';
  ctx.fillText(
    state.rover.relic && state.rover.relic.taken
      ? '✦ Surface artifact: sealed in the hold'
      : '✦ Surface artifact: beacon east — drive to it',
    x + 16, y + 184,
  );
  ctx.fillStyle = '#ffb45a';
  ctx.fillText('⚠ Vent fields drag at the wheels', x + 16, y + 208);
  ctx.fillStyle = DIM;
  ctx.font = '13px Georgia, serif';
  ctx.fillText('Crystals pay credits + survey data', x + 16, y + 230);
}

// The survey's final page: what the chart cost and what it
// holds — systems, relics, relays, rescues, crew, and the
// twelve medals, gold where earned. The score is the same
// arithmetic the expedition flies by.
function victoryScore(state) {
  return state.charted * 100 + state.credits + state.data * 5 +
    Math.round(state.ship.furthestFromHome / 25) + Math.ceil(state.ship.hull) +
    (state.relics || 0) * 150 + (state.relaysLinked || 0) * 40 +
    (state.podsRescued || 0) * 30 + medalsEarned(state) * 50;
}

function drawVictoryPanel(ctx, state) {
  if (state.outcome !== 'won') return;
  ctx.fillStyle = 'rgba(5,8,18,0.4)';
  ctx.fillRect(0, 0, 1280, 720);
  const x = 300;
  const y = 148;
  const w = 800;
  const h = 504;
  const cx = x + w / 2;
  panel(ctx, x, y, w, h, 'rgba(8,12,24,0.96)');
  ctx.textAlign = 'center';
  ctx.font = '700 40px Georgia, serif';
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText('✦ SURVEY COMPLETE ✦', cx, y + 56);
  ctx.font = '600 17px Georgia, serif';
  ctx.fillStyle = PARCHMENT;
  ctx.fillText('The sector is charted — the dark has names now.', cx, y + 84);
  ctx.textAlign = 'left';
  const stats = [
    [`Systems charted`, `${state.charted} / ${state.systems.length} · goal ${CHART_TARGET} ✓`],
    [`Relics recovered`, `${state.relics || 0} / ${RELIC_TARGET} ✓`],
    [`Relays linked`, `${state.relaysLinked || 0} / 12`],
    [`Pods rescued`, `${state.podsRescued || 0} / 24`],
    [`Crew aboard`, `${(state.crew || []).length} / 5`],
    [`Mission days`, `${state.day}`],
    [`Credits · survey data`, `${state.credits} cr · ${state.data} data`],
    [`Farthest from home`, `${Math.round(state.ship.furthestFromHome)} units`],
  ];
  let ly = y + 124;
  ctx.font = '700 16px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('THE CHART', x + 36, ly);
  ly += 26;
  for (const [label, value] of stats) {
    ctx.font = '15px Georgia, serif';
    ctx.fillStyle = DIM;
    ctx.fillText(label, x + 36, ly);
    ctx.font = '700 15.5px Georgia, serif';
    ctx.fillStyle = PARCHMENT;
    ctx.fillText(value, x + 216, ly);
    ly += 25;
  }
  ly += 6;
  ctx.font = '700 16px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('CREW OF THE SURVEY', x + 36, ly);
  ly += 24;
  for (const member of state.crew || []) {
    ctx.font = '14px Georgia, serif';
    ctx.fillStyle = PARCHMENT;
    ctx.fillText(`· ${member.name} — ${member.role}`, x + 36, ly);
    ly += 20;
  }
  const mx = x + 430;
  ctx.font = '700 16px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText(`🏅 MEDALS ${medalsEarned(state)}/12`, mx, y + 124);
  MEDALS.forEach((medal, i) => {
    const earned = state.medals && state.medals[medal.id];
    const colX = mx + (i % 2) * 188;
    const rowY = y + 150 + Math.floor(i / 2) * 31;
    ctx.font = earned ? '700 13.5px Georgia, serif' : '13.5px Georgia, serif';
    ctx.fillStyle = earned ? '#ffd98a' : DIM;
    ctx.fillText(`${earned ? '🏅' : '·'} ${medal.name}`, colX, rowY);
    ctx.font = '11px Georgia, serif';
    ctx.fillStyle = earned ? DIM : 'rgba(159,176,204,0.6)';
    ctx.fillText(medal.detail, colX + 20, rowY + 14);
  });
  ctx.textAlign = 'center';
  ctx.font = '700 19px Georgia, serif';
  ctx.fillStyle = DIM;
  ctx.fillText('FINAL SCORE', cx, y + h - 108);
  ctx.font = '700 48px Georgia, serif';
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText(`${victoryScore(state)}`, cx, y + h - 62);
  ctx.font = '600 14px Georgia, serif';
  ctx.fillStyle = PARCHMENT;
  ctx.fillText('R — chart a new sector', cx, y + h - 30);
  ctx.textAlign = 'left';
}

export function drawHud(ctx, state, dt) {
  drawShipGauges(ctx, state);
  drawMissionClock(ctx, state);
  const docked = Boolean(state.ship.dockedAt);
  const won = state.outcome === 'won';
  const landed = Boolean(state.ship.landedAt);
  if (!docked && !won) {
    drawMinimap(ctx, state);
    // On the surface the survey panel holds the left berth and
    // the land itself holds the right: contract and log wait
    // for orbit.
    if (!landed) {
      drawContractPanel(ctx, state);
      if (!state.codexOpen) drawDiscoveryLog(ctx, state);
    }
  }
  drawSurveyPanel(ctx, state);
  if (!won) drawPrompt(ctx, state);
  drawDiscoveryMoment(ctx, state, dt);
  drawBanner(ctx, state, dt);
  if (!docked && !won) drawCodexPanel(ctx, state);
  // The warning stack flies with the ship, not just the chart:
  // when the planned road outruns the tanks, the HUD says so.
  // The stack yields the left berth to a discovery card and
  // moves below it, so warnings never write over the card.
  if (!won) {
    let warnY = state.banner && state.banner.card ? 552 : 196;
    const warn = (text, color) => {
      ctx.textAlign = 'left';
      ctx.font = '700 15px Georgia, serif';
      ctx.fillStyle = color;
      ctx.fillText(text, 30, warnY);
      warnY += 24;
    };
    if (!state.ship.dockedAt && !state.ship.landedAt && !state.mapOpen) {
      const plan = planRoute(state);
      if (plan && plan.strandedRisk) {
        warn('⚠ STRANDED RISK on the planned route — refuel before the long leg (M)', BAD);
      }
    }
    if (state.ship.fuel < state.ship.fuelCapacity * 0.2 && !state.ship.landedAt && !state.ship.dockedAt) {
      warn('⚠ LOW FUEL — find a station or a comet', BAD);
    }
    if (state.ship.hull < 30 && !state.ship.landedAt) {
      warn('⚠ HULL CRITICAL — dock for repairs', BAD);
    }
    if (state.events.stormLeft > 0) {
      warn(`☀ SOLAR STORM — scanner halved (${Math.ceil(state.events.stormLeft)}s)`, '#ffb45a');
    }
    if (state.currentRegion && !state.ship.landedAt && !state.ship.dockedAt && !state.mapOpen) {
      warn(`◌ ${state.currentRegion.name} — nebula: scanner dampened, survey data ×2`, '#cfe8ff');
    }
    if (state.combat.guardian && !state.mapOpen) {
      warn('⚠ THE WARDEN — break its rings to open the warded relic', '#ff9a8a');
    }
  }
  drawDockPanel(ctx, state);
  drawSectorMap(ctx, state);
  drawVictoryPanel(ctx, state);
}
