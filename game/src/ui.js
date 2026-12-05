// The cartographer's instruments: fuel, hull and shield, the cargo
// manifest, credits and the mission clock, a minimap of the sector,
// the active contract, the discovery log, the station dock panel
// (market, upgrade shop, contract board), and the full sector chart
// with fuel tariffs and the contract's road home. Brass on ink, like
// the ship's own chart table.

import { COMMODITIES, WORLD_HEIGHT, WORLD_WIDTH } from './world.js';
import { CHART_TARGET } from './scan.js';
import { cargoUsed, shipSpeed } from './ship.js';
import { UPGRADE_LINES, upgradePrice } from './shop.js';
import { contractStatusLine, contractTarget } from './contracts.js';
import { haulHint } from './trade.js';
import { roverStatusLine } from './rover.js';

const INK = 'rgba(8,12,24,0.85)';
const BRASS = '#f3d98b';
const PARCHMENT = '#e8e4d8';
const DIM = '#9fb0cc';
const GOOD = '#9fd8a8';
const BAD = '#e05a4e';

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = INK;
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
  panel(ctx, 16, 16, 308, 158);
  ctx.textAlign = 'left';
  ctx.font = '700 14px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('FUEL', 30, 40);
  const fuelFrac = ship.fuel / ship.fuelCapacity;
  bar(ctx, 30, 48, 280, fuelFrac, fuelFrac < 0.22 ? BAD : fuelFrac < 0.45 ? '#e8a33d' : '#7fd4ff');
  ctx.font = '600 14px Georgia, serif';
  ctx.fillStyle = PARCHMENT;
  ctx.fillText(`${Math.ceil(ship.fuel)} / ${ship.fuelCapacity}`, 30, 80);
  ctx.fillStyle = DIM;
  ctx.fillText(`speed ${Math.round(shipSpeed(ship))}`, 196, 80);
  ctx.font = '700 14px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('HULL', 30, 104);
  bar(ctx, 84, 94, 150, ship.hull / ship.hullMax, ship.hull < 30 ? BAD : '#e8a33d');
  ctx.fillStyle = PARCHMENT;
  ctx.font = '600 13px Georgia, serif';
  ctx.fillText(`${Math.ceil(ship.hull)}`, 242, 105);
  ctx.font = '700 14px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('SHIELD', 30, 128);
  bar(ctx, 98, 118, 136, ship.shield / ship.shieldMax, '#7fd4ff');
  ctx.fillStyle = PARCHMENT;
  ctx.font = '600 13px Georgia, serif';
  ctx.fillText(`${Math.ceil(ship.shield)}`, 242, 129);
  ctx.font = '13px Georgia, serif';
  ctx.fillStyle = DIM;
  ctx.fillText(
    `Cargo ${cargoUsed(ship)}/${ship.cargoMax} · ice ${ship.cargo.ice} ore ${ship.cargo.ore} data ${ship.cargo.data} relic ${ship.cargo.artifact}`,
    30,
    156,
  );
}

function drawMissionClock(ctx, state) {
  panel(ctx, 340, 16, 600, 96);
  ctx.textAlign = 'center';
  ctx.font = '700 21px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText(`CHARTED ${state.charted} / ${CHART_TARGET}`, 640, 48);
  ctx.font = '600 16px Georgia, serif';
  ctx.fillStyle = PARCHMENT;
  const clock = state.timeLeft > 0
    ? `Day ${state.day} · ${Math.floor(state.timeLeft / 60)}:${String(Math.floor(state.timeLeft % 60)).padStart(2, '0')} left`
    : 'Mission clock spent';
  ctx.fillText(`${clock}   ·   ${state.credits} credits   ·   ${state.data} survey data`, 640, 76);
  ctx.font = '14px Georgia, serif';
  ctx.fillStyle = DIM;
  ctx.fillText(state.objective, 640, 99);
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
  for (const system of state.systems) {
    const [sx, sy] = toMap(system.x, system.y);
    if (system.charted) {
      ctx.fillStyle = system.kind === 'station' ? GOOD : BRASS;
      ctx.beginPath();
      ctx.arc(sx, sy, 4, 0, Math.PI * 2);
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
  ctx.font = '700 15px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('DISCOVERY LOG', x + 16, y + 28);
  let ly = y + 56;
  for (const entry of state.log.slice(0, 5)) {
    ctx.font = '700 14px Georgia, serif';
    ctx.fillStyle = PARCHMENT;
    ctx.fillText(`Day ${entry.day} — ${entry.title}`, x + 16, ly);
    ctx.font = '12.5px Georgia, serif';
    ctx.fillStyle = DIM;
    const words = entry.detail.split(' ');
    let line = '';
    for (const word of words) {
      if ((line + ' ' + word).length > 52) {
        ctx.fillText(line, x + 16, ly + 17);
        ly += 17;
        line = word;
      } else {
        line = line ? line + ' ' + word : word;
      }
    }
    if (line) ctx.fillText(line, x + 16, ly + 17);
    ly += 42;
    if (ly > y + h - 30) break;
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
  if (!system.charted) text = `Hold E to scan ${system.name} (${Math.round(near.distance)} away)`;
  else if (system.kind === 'station') text = `E dock at ${system.name} — market, shop, contracts`;
  else if (system.kind === 'comet' && system.iceLeft > 0) text = `E harvest comet ice at ${system.name}`;
  else if (system.kind === 'planet') text = `L land on ${system.name} — deploy the rover`;
  else text = `${system.name} is charted — onward`;
  ctx.fillStyle = BRASS;
  ctx.fillText(text, 640, 692);
  if (state.scanner.progress > 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(490, 656, 300, 10);
    ctx.fillStyle = '#7fd4ff';
    ctx.fillRect(490, 656, 300 * state.scanner.progress, 10);
  }
  if (state.scanner.mineProgress > 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(490, 656, 300, 10);
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(490, 656, 300 * state.scanner.mineProgress, 10);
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
  panel(ctx, 320, 124, 640, 58 + shown.length * 21);
  ctx.textAlign = 'center';
  ctx.font = '700 24px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('✦ ' + state.banner.title, 640, 158);
  ctx.font = '14.5px Georgia, serif';
  ctx.fillStyle = PARCHMENT;
  shown.forEach((line, i) => ctx.fillText(line, 640, 184 + i * 21));
  ctx.globalAlpha = 1;
}

function drawDockPanel(ctx, state) {
  const station = state.ship.dockedAt;
  if (!station) return;
  const x = 190;
  const y = 96;
  const w = 900;
  const h = 540;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'left';
  ctx.font = '700 26px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText(`${station.name} dock`, x + 28, y + 44);
  ctx.font = '15px Georgia, serif';
  ctx.fillStyle = PARCHMENT;
  ctx.fillText(
    `${state.credits} credits · fuel ${Math.ceil(state.ship.fuel)}/${state.ship.fuelCapacity} · hull ${Math.ceil(state.ship.hull)}/${state.ship.hullMax} · cargo ${cargoUsed(state.ship)}/${state.ship.cargoMax}`,
    x + 28,
    y + 72,
  );
  ctx.font = '13.5px Georgia, serif';
  ctx.fillStyle = DIM;
  ctx.fillText(state.dockMessage || '', x + 28, y + 96);
  ctx.fillStyle = GOOD;
  ctx.fillText(haulHint(state, station), x + 28, y + 118);

  ctx.font = '700 17px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('MARKET — keys 1-4 buy · 5-8 sell', x + 28, y + 152);
  ctx.font = '15px Georgia, serif';
  COMMODITIES.forEach((commodity, i) => {
    const ly = y + 180 + i * 26;
    ctx.fillStyle = PARCHMENT;
    ctx.fillText(
      `[${i + 1}] ${commodity.name} — ${station.market.prices[commodity.id]} cr · in hold: ${state.ship.cargo[commodity.id]}`,
      x + 28,
      ly,
    );
    ctx.fillStyle = DIM;
    ctx.fillText(`[${i + 5}] sell`, x + 420, ly);
  });
  ctx.font = '15px Georgia, serif';
  ctx.fillStyle = PARCHMENT;
  ctx.fillText(`[F] Refuel — ${station.market.fuelPrice} cr per unit`, x + 28, y + 292);
  ctx.fillText(`[H] Repair hull — ${station.market.repairPrice} cr per point`, x + 28, y + 318);

  ctx.font = '700 17px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('UPGRADE SHOP', x + 520, y + 152);
  ctx.font = '15px Georgia, serif';
  UPGRADE_LINES.forEach((line, i) => {
    const level = state.ship.upgrades[line.id];
    const ly = y + 180 + i * 26;
    ctx.fillStyle = level >= 3 ? DIM : PARCHMENT;
    const price = level >= 3 ? 'MAX' : `${upgradePrice(line, level)} cr`;
    ctx.fillText(`[${line.key}] ${line.name} lv${level} — ${line.blurb} · ${price}`, x + 520, ly);
  });

  ctx.font = '700 17px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('CONTRACT BOARD — [C] accepts the first open contract', x + 28, y + 360);
  ctx.font = '15px Georgia, serif';
  if (state.contract) {
    ctx.fillStyle = GOOD;
    ctx.fillText(`Active: ${contractStatusLine(state)}`, x + 28, y + 388);
  }
  station.contractsOffered.slice(0, 3).forEach((offer, i) => {
    ctx.fillStyle = PARCHMENT;
    ctx.fillText(
      `${i + 1}. ${offer.title} · pays ${offer.reward} cr + ${offer.dataReward} data · ${offer.daysLeft} days`,
      x + 28,
      y + 416 + i * 26,
    );
  });
  if (station.contractsOffered.length === 0 && !state.contract) {
    ctx.fillStyle = DIM;
    ctx.fillText('The board is empty at this dock.', x + 28, y + 416);
  }
  ctx.font = '600 16px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('[L / Esc] Undock and fly', x + 28, y + h - 24);
}

function drawSectorMap(ctx, state) {
  if (!state.mapOpen) return;
  const x = 90;
  const y = 60;
  const w = 1100;
  const h = 600;
  ctx.fillStyle = 'rgba(5,8,18,0.96)';
  ctx.fillRect(0, 0, 1280, 720);
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'left';
  ctx.font = '700 24px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('SECTOR CHART — every price, every road', x + 26, y + 42);
  ctx.font = '14px Georgia, serif';
  ctx.fillStyle = DIM;
  ctx.fillText('M closes the chart · gold ring = contract target · dashed line = your road there', x + 26, y + 66);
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
  const KIND_GLYPH = { planet: '●', station: '⬢', ruin: '▲', comet: '☄', anomaly: '✦' };
  for (const system of state.systems) {
    const [sx, sy] = toMap(system.x, system.y);
    ctx.textAlign = 'center';
    if (system.charted) {
      ctx.fillStyle = system.kind === 'station' ? GOOD : BRASS;
      ctx.font = '17px Georgia, serif';
      ctx.fillText(KIND_GLYPH[system.kind], sx, sy + 6);
      ctx.font = '12px Georgia, serif';
      ctx.fillStyle = PARCHMENT;
      ctx.fillText(system.name, sx, sy - 12);
      if (system.kind === 'station') {
        ctx.fillStyle = GOOD;
        ctx.font = '11.5px Georgia, serif';
        ctx.fillText(
          `fuel ${system.market.fuelPrice} · ice ${system.market.prices.ice} ore ${system.market.prices.ore} relic ${system.market.prices.artifact}`,
          sx,
          sy + 22,
        );
      }
    } else {
      ctx.fillStyle = 'rgba(180,195,220,0.8)';
      ctx.font = '14px Georgia, serif';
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
  ctx.font = '13px Georgia, serif';
  ctx.fillStyle = DIM;
  ctx.textAlign = 'left';
  ctx.fillText('● planet (land + rover)   ⬢ station (market · shop · contracts)   ▲ ruin   ☄ comet   ✦ anomaly   ? unmapped signal', x + 26, y + h - 20);
}

export function drawHud(ctx, state, dt) {
  drawShipGauges(ctx, state);
  drawMissionClock(ctx, state);
  drawMinimap(ctx, state);
  drawContractPanel(ctx, state);
  drawDiscoveryLog(ctx, state);
  drawPrompt(ctx, state);
  drawBanner(ctx, state, dt);
  if (state.ship.fuel < state.ship.fuelCapacity * 0.2 && !state.ship.landedAt && !state.ship.dockedAt) {
    ctx.textAlign = 'left';
    ctx.font = '700 15px Georgia, serif';
    ctx.fillStyle = BAD;
    ctx.fillText('⚠ LOW FUEL — find a station or a comet', 30, 196);
  }
  if (state.ship.hull < 30 && !state.ship.landedAt) {
    ctx.textAlign = 'left';
    ctx.font = '700 15px Georgia, serif';
    ctx.fillStyle = BAD;
    ctx.fillText('⚠ HULL CRITICAL — dock for repairs', 30, 220);
  }
  if (state.events.stormLeft > 0) {
    ctx.textAlign = 'left';
    ctx.font = '700 15px Georgia, serif';
    ctx.fillStyle = '#ffb45a';
    ctx.fillText(`☀ SOLAR STORM — scanner halved (${Math.ceil(state.events.stormLeft)}s)`, 30, 244);
  }
  drawDockPanel(ctx, state);
  drawSectorMap(ctx, state);
}
