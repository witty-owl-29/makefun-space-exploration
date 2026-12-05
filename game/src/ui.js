// The cartographer's instruments: fuel, credits, data, the mission clock,
// a minimap of the sector, the discovery log, and the banner that makes a
// find land. Brass on ink, like the ship's own chart table.

import { WORLD_HEIGHT, WORLD_WIDTH } from './world.js';
import { CHART_TARGET } from './scan.js';
import { shipSpeed } from './ship.js';

const INK = 'rgba(8,12,24,0.82)';
const BRASS = '#f3d98b';
const PARCHMENT = '#e8e4d8';
const DIM = '#9fb0cc';

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = INK;
  ctx.strokeStyle = 'rgba(243,217,139,0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
}

function drawFuelGauge(ctx, state) {
  const ship = state.ship;
  panel(ctx, 16, 16, 300, 96);
  ctx.textAlign = 'left';
  ctx.font = '700 15px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('FUEL', 30, 42);
  const frac = ship.fuel / ship.fuelCapacity;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(30, 52, 272, 16);
  ctx.fillStyle = frac < 0.22 ? '#e05a4e' : frac < 0.45 ? '#e8a33d' : '#7fd4ff';
  ctx.fillRect(30, 52, 272 * frac, 16);
  ctx.font = '600 15px Georgia, serif';
  ctx.fillStyle = PARCHMENT;
  ctx.fillText(`${Math.ceil(ship.fuel)} / ${ship.fuelCapacity}`, 30, 92);
  ctx.fillStyle = DIM;
  ctx.fillText(`speed ${Math.round(shipSpeed(ship))}`, 190, 92);
}

function drawMissionClock(ctx, state) {
  panel(ctx, 332, 16, 616, 96);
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
  const x = 964;
  const y = 16;
  const w = 300;
  const h = 216;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'left';
  ctx.font = '700 14px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('SECTOR CHART', x + 14, y + 24);
  const mapX = x + 12;
  const mapY = y + 34;
  const mapW = w - 24;
  const mapH = h - 48;
  ctx.fillStyle = 'rgba(20,30,55,0.9)';
  ctx.fillRect(mapX, mapY, mapW, mapH);
  for (const system of state.systems) {
    const sx = mapX + (system.x / WORLD_WIDTH) * mapW;
    const sy = mapY + (system.y / WORLD_HEIGHT) * mapH;
    if (system.charted) {
      ctx.fillStyle = BRASS;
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
  const shipX = mapX + (state.ship.x / WORLD_WIDTH) * mapW;
  const shipY = mapY + (state.ship.y / WORLD_HEIGHT) * mapH;
  ctx.fillStyle = '#ff6b5e';
  ctx.beginPath();
  ctx.arc(shipX, shipY, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,107,94,0.6)';
  ctx.beginPath();
  ctx.arc(shipX, shipY, 8, 0, Math.PI * 2);
  ctx.stroke();
}

function drawDiscoveryLog(ctx, state) {
  const x = 884;
  const y = 248;
  const w = 380;
  const h = 330;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'left';
  ctx.font = '700 15px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('DISCOVERY LOG', x + 16, y + 28);
  let ly = y + 56;
  for (const entry of state.log.slice(0, 6)) {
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
  if (state.ship.landedAt) return;
  const near = state.nearby;
  ctx.textAlign = 'center';
  ctx.font = '600 17px Georgia, serif';
  if (!near) {
    ctx.fillStyle = 'rgba(207,214,228,0.85)';
    ctx.fillText('Follow a ? on the sector chart — hold E inside scan range to chart it', 640, 692);
    return;
  }
  const system = near.system;
  let text = '';
  if (!system.charted) text = `Hold E to scan ${system.name} (${Math.round(near.distance)} away)`;
  else if (system.kind === 'station') text = `E dock at ${system.name} — refuel for credits`;
  else if (system.kind === 'comet' && system.iceLeft > 0) text = `E harvest comet ice at ${system.name}`;
  else if (system.kind === 'planet') text = `L land on ${system.name}`;
  else text = `${system.name} is charted — onward`;
  ctx.fillStyle = BRASS;
  ctx.fillText(text, 640, 692);
  if (state.scanner.progress > 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(490, 656, 300, 10);
    ctx.fillStyle = '#7fd4ff';
    ctx.fillRect(490, 656, 300 * state.scanner.progress, 10);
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
  panel(ctx, 340, 128, 600, 84);
  ctx.textAlign = 'center';
  ctx.font = '700 24px Georgia, serif';
  ctx.fillStyle = BRASS;
  ctx.fillText('✦ ' + state.banner.title, 640, 164);
  ctx.font = '15px Georgia, serif';
  ctx.fillStyle = PARCHMENT;
  ctx.fillText(state.banner.detail, 640, 192);
  ctx.globalAlpha = 1;
}

export function drawHud(ctx, state, dt) {
  drawFuelGauge(ctx, state);
  drawMissionClock(ctx, state);
  drawMinimap(ctx, state);
  drawDiscoveryLog(ctx, state);
  drawPrompt(ctx, state);
  drawBanner(ctx, state, dt);
  if (state.ship.fuel < state.ship.fuelCapacity * 0.2 && !state.ship.landedAt) {
    ctx.textAlign = 'left';
    ctx.font = '700 15px Georgia, serif';
    ctx.fillStyle = '#e05a4e';
    ctx.fillText('⚠ LOW FUEL — find a station or a comet', 30, 140);
  }
}
