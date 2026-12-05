// Drawing the sector: a crowded dark — layered starfields with
// colour, nebula washes, giant planets hanging in the deep distance,
// dust on the wind, asteroid belts, haulers on their lanes, stations
// blinking their docking lights, pirate drones, and a ship you know
// by silhouette with thrust you can see. The camera follows the ship;
// the world is larger than one frame, and no frame is empty.

import { WORLD_HEIGHT, WORLD_WIDTH, seededRandom } from './world.js';
import { terrainHeight } from './rover.js';
import { contractTarget } from './contracts.js';

const VIEW_W = 1280;
const VIEW_H = 720;
const STAR_TINTS = ['#e8eeff', '#ffe9c4', '#cfe4ff', '#ffd2c2', '#d8ffd0', '#f2d8ff'];

function buildStarLayers(seed) {
  const rand = seededRandom(seed * 7 + 13);
  const layers = [];
  for (let layer = 0; layer < 4; layer++) {
    const stars = [];
    const count = 420 - layer * 70;
    for (let i = 0; i < count; i++) {
      stars.push({
        x: rand() * WORLD_WIDTH,
        y: rand() * WORLD_HEIGHT,
        r: 0.6 + rand() * (1.9 - layer * 0.3),
        tw: rand() * Math.PI * 2,
        tint: STAR_TINTS[Math.floor(rand() * STAR_TINTS.length)],
        cross: rand() < 0.06,
      });
    }
    layers.push({ stars, depth: 0.18 + layer * 0.22, alpha: 0.3 + layer * 0.2 });
  }
  return layers;
}

function buildNebulae(seed) {
  const rand = seededRandom(seed * 31 + 7);
  const tints = [
    'rgba(96,66,190,0.22)', 'rgba(34,130,170,0.2)', 'rgba(190,80,110,0.17)',
    'rgba(46,165,125,0.17)', 'rgba(200,140,60,0.14)', 'rgba(70,90,200,0.2)',
  ];
  const blobs = [];
  for (let i = 0; i < 16; i++) {
    blobs.push({
      x: rand() * WORLD_WIDTH,
      y: rand() * WORLD_HEIGHT,
      r: 340 + rand() * 640,
      tint: tints[i % tints.length],
      core: rand() < 0.5,
    });
  }
  return blobs;
}

function buildDeepPlanets(seed) {
  const rand = seededRandom(seed * 53 + 19);
  const tints = [
    ['#3a5a8c', '#16263f'], ['#7a4a6a', '#2c1a28'], ['#2e6b5e', '#12281f'],
    ['#8c6a34', '#33250e'], ['#4a3a7a', '#1a1230'],
  ];
  const planets = [];
  for (let i = 0; i < 6; i++) {
    const tint = tints[i % tints.length];
    planets.push({
      x: rand() * WORLD_WIDTH,
      y: rand() * WORLD_HEIGHT,
      r: 90 + rand() * 150,
      light: tint[0],
      dark: tint[1],
      ringed: rand() < 0.4,
      bandSeed: rand() * 100,
    });
  }
  return planets;
}

function buildDust(seed) {
  const rand = seededRandom(seed * 71 + 29);
  const motes = [];
  for (let i = 0; i < 130; i++) {
    motes.push({
      x: rand() * WORLD_WIDTH,
      y: rand() * WORLD_HEIGHT,
      r: 1 + rand() * 2.4,
      drift: 4 + rand() * 9,
    });
  }
  return motes;
}

export function createRenderer(canvas, seed) {
  const ctx = canvas.getContext('2d');
  const starLayers = buildStarLayers(seed);
  const nebulae = buildNebulae(seed);
  const deepPlanets = buildDeepPlanets(seed);
  const dust = buildDust(seed);
  const particles = [];
  const ambientComets = [];
  let time = 0;
  let cometTimer = 4;

  function cameraFor(ship) {
    return {
      x: Math.max(0, Math.min(WORLD_WIDTH - VIEW_W, ship.x - VIEW_W / 2)),
      y: Math.max(0, Math.min(WORLD_HEIGHT - VIEW_H, ship.y - VIEW_H / 2)),
    };
  }

  function drawBackdrop(cam) {
    const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    grad.addColorStop(0, '#0a1024');
    grad.addColorStop(0.6, '#070b18');
    grad.addColorStop(1, '#0d0a1e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    for (const blob of nebulae) {
      const x = blob.x - cam.x * 0.5;
      const y = blob.y - cam.y * 0.5;
      if (x < -blob.r || y < -blob.r || x > VIEW_W + blob.r || y > VIEW_H + blob.r) continue;
      const wash = ctx.createRadialGradient(x, y, 0, x, y, blob.r);
      wash.addColorStop(0, blob.tint);
      wash.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = wash;
      ctx.fillRect(x - blob.r, y - blob.r, blob.r * 2, blob.r * 2);
      if (blob.core) {
        const core = ctx.createRadialGradient(x, y, 0, x, y, blob.r * 0.3);
        core.addColorStop(0, 'rgba(255,240,210,0.1)');
        core.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = core;
        ctx.fillRect(x - blob.r * 0.3, y - blob.r * 0.3, blob.r * 0.6, blob.r * 0.6);
      }
    }
    for (const planet of deepPlanets) {
      const x = planet.x - cam.x * 0.32;
      const y = planet.y - cam.y * 0.32;
      if (x < -planet.r * 2 || y < -planet.r * 2 || x > VIEW_W + planet.r * 2 || y > VIEW_H + planet.r * 2) continue;
      const body = ctx.createRadialGradient(x - planet.r * 0.4, y - planet.r * 0.4, planet.r * 0.1, x, y, planet.r);
      body.addColorStop(0, planet.light);
      body.addColorStop(1, planet.dark);
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(x, y, planet.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, planet.r, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      for (let i = 0; i < 4; i++) {
        const bandY = y - planet.r + ((planet.bandSeed + i * 53) % (planet.r * 2));
        ctx.fillRect(x - planet.r, bandY, planet.r * 2, planet.r * 0.14);
      }
      ctx.restore();
      if (planet.ringed) {
        ctx.strokeStyle = 'rgba(220,205,170,0.4)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(x, y + planet.r * 0.1, planet.r * 1.6, planet.r * 0.4, -0.2, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    for (const layer of starLayers) {
      for (const star of layer.stars) {
        const x = star.x - cam.x * layer.depth;
        const y = star.y - cam.y * layer.depth;
        if (x < -6 || y < -6 || x > VIEW_W + 6 || y > VIEW_H + 6) continue;
        const tw = 0.7 + 0.3 * Math.sin(time * 2 + star.tw);
        ctx.globalAlpha = layer.alpha * tw;
        ctx.fillStyle = star.tint;
        ctx.beginPath();
        ctx.arc(x, y, star.r, 0, Math.PI * 2);
        ctx.fill();
        if (star.cross) {
          ctx.strokeStyle = star.tint;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x - star.r * 4, y);
          ctx.lineTo(x + star.r * 4, y);
          ctx.moveTo(x, y - star.r * 4);
          ctx.lineTo(x, y + star.r * 4);
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(200,215,240,0.35)';
    for (const mote of dust) {
      const x = ((mote.x + time * mote.drift) % WORLD_WIDTH) - cam.x * 0.85;
      const y = mote.y - cam.y * 0.85;
      if (x < -4 || y < -4 || x > VIEW_W + 4 || y > VIEW_H + 4) continue;
      ctx.beginPath();
      ctx.arc(x, y, mote.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function stepAmbientComets(dt) {
    cometTimer -= dt;
    if (cometTimer <= 0) {
      cometTimer = 6 + Math.random() * 9;
      ambientComets.push({
        x: Math.random() * VIEW_W,
        y: -30,
        vx: (Math.random() - 0.5) * 160,
        vy: 260 + Math.random() * 180,
        ttl: 3.4,
      });
    }
    for (let i = ambientComets.length - 1; i >= 0; i--) {
      const comet = ambientComets[i];
      comet.ttl -= dt;
      comet.x += comet.vx * dt;
      comet.y += comet.vy * dt;
      if (comet.ttl <= 0 || comet.y > VIEW_H + 60) {
        ambientComets.splice(i, 1);
        continue;
      }
      const tailLen = 90;
      const tail = ctx.createLinearGradient(comet.x, comet.y, comet.x - comet.vx * 0.3, comet.y - tailLen);
      tail.addColorStop(0, 'rgba(190,240,255,0.8)');
      tail.addColorStop(1, 'rgba(190,240,255,0)');
      ctx.strokeStyle = tail;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(comet.x, comet.y);
      ctx.lineTo(comet.x - comet.vx * 0.3, comet.y - tailLen);
      ctx.stroke();
      ctx.fillStyle = '#eafcff';
      ctx.beginPath();
      ctx.arc(comet.x, comet.y, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPlanet(x, y, planet) {
    const r = planet.radius;
    const grad = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.15, x, y, r);
    grad.addColorStop(0, planet.light);
    grad.addColorStop(1, planet.dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    for (let i = 0; i < 3; i++) {
      const bandY = y - r + ((planet.bandSeed + i * 37) % (r * 2));
      ctx.fillRect(x - r, bandY, r * 2, r * 0.16);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.arc(x - r * 0.3, y - r * 0.25, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    const shadow = ctx.createLinearGradient(x, y, x + r, y + r * 0.4);
    shadow.addColorStop(0.55, 'rgba(0,0,0,0)');
    shadow.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = shadow;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.restore();
    if (planet.ringed) {
      ctx.strokeStyle = 'rgba(232,220,190,0.75)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(x, y + r * 0.12, r * 1.55, r * 0.42, -0.22, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawStation(x, y, system) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = 'rgba(127,212,255,0.35)';
    ctx.setLineDash([8, 7]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 74, time * 0.4, time * 0.4 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.rotate(time * 0.15);
    ctx.strokeStyle = '#d9c48a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#8fa0bd';
    ctx.fillRect(-4, -44, 8, 88);
    ctx.fillRect(-44, -4, 88, 8);
    ctx.fillStyle = '#f3d98b';
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 4; i++) {
      const blink = Math.sin(time * 4 + i * 1.7) > 0.2;
      ctx.fillStyle = blink ? '#ff6b5e' : 'rgba(255,107,94,0.25)';
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 42, Math.sin(a) * 42, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    if (system.charted && system.market) {
      ctx.font = '12px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(159,216,168,0.9)';
      ctx.fillText(`fuel ${system.market.fuelPrice} cr · dock: market + shop`, x, y + 96);
    }
  }

  function drawRuin(x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#6b5a44';
    ctx.beginPath();
    ctx.moveTo(-34, 22);
    ctx.lineTo(-14, -26);
    ctx.lineTo(6, -8);
    ctx.lineTo(20, -30);
    ctx.lineTo(34, 22);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f3d98b';
    ctx.fillRect(-3, -12, 6, 10);
    ctx.strokeStyle = 'rgba(243,217,139,0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 40 + Math.sin(time * 2) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawAnomaly(x, y) {
    const pulse = 1 + 0.12 * Math.sin(time * 3);
    const grad = ctx.createRadialGradient(x, y, 2, x, y, 44 * pulse);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.35, 'rgba(150,110,255,0.55)');
    grad.addColorStop(1, 'rgba(80,40,160,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, 44 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(190,160,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 26 * pulse, time, time + Math.PI * 1.3);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 34 * pulse, -time * 1.4, -time * 1.4 + Math.PI);
    ctx.stroke();
  }

  function drawCometSystem(x, y) {
    ctx.save();
    ctx.translate(x, y);
    const tail = ctx.createLinearGradient(0, 0, -110, 34);
    tail.addColorStop(0, 'rgba(190,240,255,0.85)');
    tail.addColorStop(1, 'rgba(190,240,255,0)');
    ctx.fillStyle = tail;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(-115, 40);
    ctx.lineTo(-95, 8);
    ctx.lineTo(0, 7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#eafcff';
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(127,212,255,0.5)';
    ctx.beginPath();
    ctx.arc(-4, -3, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawSystem(system, cam, showName) {
    const x = system.x - cam.x;
    const y = system.y - cam.y;
    if (x < -300 || y < -300 || x > VIEW_W + 300 || y > VIEW_H + 300) return;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, system.starRadius * 3.4);
    glow.addColorStop(0, system.starTint);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, system.starRadius * 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = system.starTint;
    ctx.beginPath();
    ctx.arc(x, y, system.starRadius, 0, Math.PI * 2);
    ctx.fill();
    if (system.kind === 'station') drawStation(x, y, system);
    else if (system.kind === 'ruin') drawRuin(x, y);
    else if (system.kind === 'anomaly') drawAnomaly(x, y);
    else if (system.kind === 'comet') drawCometSystem(x, y);
    else {
      system.planets.forEach((planet, i) => {
        const angle = planet.orbitAngle + time * (0.05 + i * 0.02);
        const px = x + Math.cos(angle) * planet.orbitRadius;
        const py = y + Math.sin(angle) * planet.orbitRadius * 0.62;
        ctx.strokeStyle = 'rgba(160,175,205,0.18)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(x, y, planet.orbitRadius, planet.orbitRadius * 0.62, 0, 0, Math.PI * 2);
        ctx.stroke();
        drawPlanet(px, py, planet);
      });
    }
    ctx.font = '600 15px Georgia, serif';
    ctx.textAlign = 'center';
    if (system.charted) {
      ctx.fillStyle = '#f3d98b';
      ctx.fillText(system.name, x, y - system.starRadius - 26);
      ctx.fillStyle = '#9fd8a8';
      ctx.font = '12px Georgia, serif';
      ctx.fillText('✓ charted', x, y + system.starRadius + 34);
    } else if (showName) {
      ctx.fillStyle = '#cfd6e4';
      ctx.fillText(system.name + ' ?', x, y - system.starRadius - 26);
    } else {
      ctx.fillStyle = 'rgba(190,200,220,0.85)';
      ctx.fillText('unmapped signal', x, y - system.starRadius - 26);
    }
  }

  function drawRock(rock, cam, mining) {
    const x = rock.x - cam.x;
    const y = rock.y - cam.y;
    if (x < -60 || y < -60 || x > VIEW_W + 60 || y > VIEW_H + 60) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rock.spin);
    ctx.fillStyle = rock.oreLeft > 0 ? '#7a6a55' : '#4a4238';
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const rr = rock.r * (0.75 + ((rock.shapeSeed + i * 29) % 40) / 100);
      const px = Math.cos(a) * rr;
      const py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.arc(-rock.r * 0.3, -rock.r * 0.3, rock.r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    if (rock.oreLeft > 0) {
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath();
      ctx.arc(rock.r * 0.25, rock.r * 0.1, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-rock.r * 0.1, rock.r * 0.35, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    if (mining) {
      ctx.strokeStyle = 'rgba(255,217,138,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, rock.r + 8, -Math.PI / 2, -Math.PI / 2 + mining * Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawHaulers(state, cam) {
    for (const hauler of state.haulers) {
      const x = hauler.x - cam.x;
      const y = hauler.y - cam.y;
      if (x < -80 || y < -80 || x > VIEW_W + 80 || y > VIEW_H + 80) continue;
      ctx.strokeStyle = 'rgba(160,190,230,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      hauler.trail.forEach((point, i) => {
        const px = point.x - cam.x;
        const py = point.y - cam.y;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(hauler.angle);
      ctx.fillStyle = hauler.tint;
      ctx.beginPath();
      ctx.moveTo(18, 0);
      ctx.lineTo(-10, -6);
      ctx.lineTo(-16, 0);
      ctx.lineTo(-10, 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e8e4d8';
      ctx.fillRect(-4, -3, 8, 6);
      if (Math.sin(time * 5 + hauler.t * 40) > 0) {
        ctx.fillStyle = '#9fd8a8';
        ctx.beginPath();
        ctx.arc(-14, 0, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawWrecks(state, cam) {
    for (const wreck of state.wrecks) {
      const x = wreck.x - cam.x;
      const y = wreck.y - cam.y;
      if (x < -90 || y < -90 || x > VIEW_W + 90 || y > VIEW_H + 90) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(wreck.angle + Math.sin(time * 0.4) * 0.05);
      ctx.fillStyle = wreck.salvaged ? '#3d3a36' : '#5d5648';
      ctx.beginPath();
      ctx.moveTo(30, 0);
      ctx.lineTo(6, -9);
      ctx.lineTo(-22, -13);
      ctx.lineTo(-30, 4);
      ctx.lineTo(-8, 11);
      ctx.lineTo(14, 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#2c2c30';
      ctx.fillRect(-16, -4, 14, 7);
      if (!wreck.salvaged && Math.sin(time * 3) > 0.3) {
        ctx.fillStyle = '#ffd98a';
        ctx.beginPath();
        ctx.arc(18, -4, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      if (!wreck.salvaged) {
        ctx.font = '12px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,217,138,0.9)';
        ctx.fillText(`${wreck.name} · salvage`, x, y - 26);
      }
    }
  }

  function drawCombat(state, cam) {
    const combat = state.combat;
    for (const drone of combat.drones) {
      const x = drone.x - cam.x;
      const y = drone.y - cam.y;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(state.ship.y - drone.y, state.ship.x - drone.x));
      ctx.fillStyle = '#8c3a34';
      ctx.beginPath();
      ctx.moveTo(18, 0);
      ctx.lineTo(-8, -13);
      ctx.lineTo(-16, 0);
      ctx.lineTo(-8, 13);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ff6b5e';
      ctx.beginPath();
      ctx.arc(4, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = 'rgba(255,107,94,0.9)';
      for (let i = 0; i < drone.hp; i++) ctx.fillRect(x - 12 + i * 8, y - 24, 6, 3);
    }
    for (const bullet of combat.bullets) {
      ctx.strokeStyle = bullet.friendly ? '#ffe9a8' : '#ff8a7a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(bullet.x - cam.x, bullet.y - cam.y);
      ctx.lineTo(bullet.x - bullet.vx * 0.03 - cam.x, bullet.y - bullet.vy * 0.03 - cam.y);
      ctx.stroke();
    }
    for (const boom of combat.explosions) {
      const x = boom.x - cam.x;
      const y = boom.y - cam.y;
      const maxR = boom.big ? 54 : 26;
      const r = Math.max(0, maxR * (1 - boom.ttl / (boom.big ? 0.8 : 0.45)));
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r + 6);
      grad.addColorStop(0, 'rgba(255,240,200,0.95)');
      grad.addColorStop(0.5, 'rgba(255,150,60,0.7)');
      grad.addColorStop(1, 'rgba(255,80,40,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r + 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawDistress(state, cam) {
    const distress = state.events.distress;
    if (!distress) return;
    const x = distress.x - cam.x;
    const y = distress.y - cam.y;
    if (x < -60 || y < -60 || x > VIEW_W + 60 || y > VIEW_H + 60) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(0.5);
    ctx.fillStyle = '#a89a7a';
    ctx.fillRect(-22, -7, 44, 14);
    ctx.fillStyle = '#6b5a44';
    ctx.fillRect(10, -12, 10, 24);
    ctx.restore();
    const pulse = 0.5 + 0.5 * Math.sin(time * 5);
    ctx.strokeStyle = `rgba(255,180,90,${0.4 + pulse * 0.5})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 34 + pulse * 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = '12px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb45a';
    ctx.fillText('SOS · hold E to rescue', x, y - 40);
  }

  function drawTargetArrow(state, cam) {
    const target = contractTarget(state);
    if (!target) return;
    const x = target.x - cam.x;
    const y = target.y - cam.y;
    if (x > 40 && x < VIEW_W - 40 && y > 40 && y < VIEW_H - 40) {
      ctx.strokeStyle = 'rgba(255,217,138,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 52 + Math.sin(time * 3) * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = '700 12px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd98a';
      ctx.fillText('CONTRACT', x, y - 62);
      return;
    }
    const cx = Math.max(50, Math.min(VIEW_W - 50, x));
    const cy = Math.max(130, Math.min(VIEW_H - 70, y));
    const angle = Math.atan2(y - VIEW_H / 2, x - VIEW_W / 2);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(-8, -9);
    ctx.lineTo(-8, 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.font = '11px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd98a';
    ctx.fillText(target.label, cx, cy - 16);
  }

  function emitThrust(ship) {
    if (!ship.thrusting) return;
    const back = ship.angle + Math.PI;
    for (let i = 0; i < 3; i++) {
      particles.push({
        x: ship.x + Math.cos(back) * 20,
        y: ship.y + Math.sin(back) * 20,
        vx: Math.cos(back) * (90 + Math.random() * 70) + ship.vx * 0.3,
        vy: Math.sin(back) * (90 + Math.random() * 70) + ship.vy * 0.3,
        ttl: 0.45 + Math.random() * 0.3,
        r: 3 + Math.random() * 4,
      });
    }
  }

  function drawParticles(cam, dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.ttl -= dt;
      if (p.ttl <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.globalAlpha = Math.min(1, p.ttl * 2);
      ctx.fillStyle = p.ttl > 0.3 ? '#ffb35c' : '#7fd4ff';
      ctx.beginPath();
      ctx.arc(p.x - cam.x, p.y - cam.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawShip(ship, cam) {
    const x = ship.x - cam.x;
    const y = ship.y - cam.y;
    if (ship.shieldFlash > 0) {
      ctx.strokeStyle = `rgba(127,212,255,${ship.shieldFlash})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, 40, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ship.angle);
    if (ship.thrusting) {
      const flame = 26 + Math.random() * 14;
      const grad = ctx.createLinearGradient(-16, 0, -16 - flame, 0);
      grad.addColorStop(0, 'rgba(255,200,110,0.95)');
      grad.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-16, -6);
      ctx.lineTo(-16 - flame, 0);
      ctx.lineTo(-16, 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#e8e4d8';
    ctx.beginPath();
    ctx.moveTo(26, 0);
    ctx.lineTo(-6, -7);
    ctx.lineTo(-18, -16);
    ctx.lineTo(-13, -4);
    ctx.lineTo(-16, 0);
    ctx.lineTo(-13, 4);
    ctx.lineTo(-18, 16);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#b0413e';
    ctx.beginPath();
    ctx.moveTo(-6, -7);
    ctx.lineTo(-18, -16);
    ctx.lineTo(-13, -4);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-6, 7);
    ctx.lineTo(-18, 16);
    ctx.lineTo(-13, 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#7fd4ff';
    ctx.beginPath();
    ctx.ellipse(10, 0, 7, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,16,10,0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(26, 0);
    ctx.lineTo(-6, -7);
    ctx.lineTo(-18, -16);
    ctx.lineTo(-13, -4);
    ctx.lineTo(-16, 0);
    ctx.lineTo(-13, 4);
    ctx.lineTo(-18, 16);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  function drawScanRing(state, cam) {
    const { ship, scanner } = state;
    const x = ship.x - cam.x;
    const y = ship.y - cam.y;
    const range = state.events.stormLeft > 0 ? scanner.range * 0.5 : scanner.range;
    ctx.strokeStyle = state.events.stormLeft > 0 ? 'rgba(255,180,90,0.4)' : 'rgba(127,212,255,0.35)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.arc(x, y, range, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const pulseR = 30 + scanner.pulse * (range - 30);
    ctx.strokeStyle = `rgba(127,212,255,${0.5 * (1 - scanner.pulse)})`;
    ctx.beginPath();
    ctx.arc(x, y, pulseR, 0, Math.PI * 2);
    ctx.stroke();
    if (scanner.target && scanner.progress > 0) {
      const tx = scanner.target.x - cam.x;
      const ty = scanner.target.y - cam.y;
      ctx.strokeStyle = 'rgba(243,217,139,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(tx, ty, 46, -Math.PI / 2, -Math.PI / 2 + scanner.progress * Math.PI * 2);
      ctx.stroke();
    }
    if (scanner.mining) {
      ctx.strokeStyle = 'rgba(255,217,138,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(scanner.mining.x - cam.x, scanner.mining.y - cam.y);
      ctx.stroke();
    }
  }

  function drawBurst(state, cam, dt) {
    if (!state.burst) return;
    state.burst.ttl -= dt;
    if (state.burst.ttl <= 0) {
      state.burst = null;
      return;
    }
    const x = state.burst.x - cam.x;
    const y = state.burst.y - cam.y;
    const r = Math.max(0, (0.9 - state.burst.ttl) * 160);
    ctx.strokeStyle = `rgba(243,217,139,${state.burst.ttl})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawStormOverlay(state) {
    if (state.events.stormLeft <= 0) return;
    ctx.fillStyle = 'rgba(255,170,70,0.06)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.strokeStyle = 'rgba(255,200,110,0.25)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 26; i++) {
      const x = ((i * 173 + time * 220) % (VIEW_W + 80)) - 40;
      const y = (i * 97) % VIEW_H;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 26, y + 7);
      ctx.stroke();
    }
  }

  function drawSurface(state) {
    const system = state.ship.landedAt;
    const rover = state.rover;
    const planet = system.planets[0];
    const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    sky.addColorStop(0, '#0a1024');
    sky.addColorStop(0.55, '#27355c');
    sky.addColorStop(1, planet.dark);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 110; i++) {
      const sx = (i * 173 + 41) % VIEW_W;
      const sy = (i * 97 + 23) % 320;
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.fillStyle = system.starTint;
    ctx.beginPath();
    ctx.arc(1050, 120, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = planet.light;
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    ctx.arc(180, 150, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = planet.dark;
    ctx.beginPath();
    ctx.moveTo(0, VIEW_H);
    for (let x = 0; x <= VIEW_W; x += 16) {
      ctx.lineTo(x, terrainHeight(system, x) + 60);
    }
    ctx.lineTo(VIEW_W, VIEW_H);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = planet.light;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.moveTo(0, VIEW_H);
    for (let x = 0; x <= VIEW_W; x += 16) {
      ctx.lineTo(x, terrainHeight(system, x) + 66);
    }
    ctx.lineTo(VIEW_W, VIEW_H);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    if (rover) {
      for (const crater of rover.craters) {
        const y = terrainHeight(system, crater.x) + 62;
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath();
        ctx.ellipse(crater.x, y, crater.r, crater.r * 0.32, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.15)';
        ctx.beginPath();
        ctx.ellipse(crater.x, y, crater.r, crater.r * 0.32, 0, Math.PI, Math.PI * 2);
        ctx.stroke();
      }
      for (const rock of rover.rocks) {
        const y = terrainHeight(system, rock.x) + 60;
        ctx.fillStyle = '#5d5648';
        ctx.beginPath();
        ctx.moveTo(rock.x - rock.r, y);
        ctx.lineTo(rock.x - rock.r * 0.3, y - rock.r * 1.1);
        ctx.lineTo(rock.x + rock.r * 0.7, y - rock.r * 0.6);
        ctx.lineTo(rock.x + rock.r, y);
        ctx.closePath();
        ctx.fill();
      }
      for (const crystal of rover.crystals) {
        if (crystal.taken) continue;
        const y = terrainHeight(system, crystal.x) + 60;
        const glow = 0.6 + 0.4 * Math.sin(time * 4 + crystal.x);
        ctx.fillStyle = `rgba(255,217,138,${glow})`;
        ctx.beginPath();
        ctx.moveTo(crystal.x, y - 36);
        ctx.lineTo(crystal.x + 12, y);
        ctx.lineTo(crystal.x - 12, y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath();
        ctx.moveTo(crystal.x, y - 36);
        ctx.lineTo(crystal.x + 5, y - 10);
        ctx.lineTo(crystal.x - 5, y - 10);
        ctx.closePath();
        ctx.fill();
      }
      for (const puff of rover.dust) {
        ctx.globalAlpha = puff.ttl;
        ctx.fillStyle = '#c9b896';
        ctx.beginPath();
        ctx.arc(puff.x, puff.y + 58, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    const landerY = terrainHeight(system, 640) + 60;
    ctx.save();
    ctx.translate(640, landerY);
    ctx.fillStyle = '#e8e4d8';
    ctx.beginPath();
    ctx.moveTo(0, -64);
    ctx.lineTo(20, 0);
    ctx.lineTo(-20, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#b0413e';
    ctx.fillRect(-20, -10, 40, 10);
    ctx.fillStyle = '#7fd4ff';
    ctx.beginPath();
    ctx.arc(0, -38, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8fa0bd';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(-26, 10);
    ctx.moveTo(14, 0);
    ctx.lineTo(26, 10);
    ctx.stroke();
    ctx.restore();
    if (rover) {
      const ry = terrainHeight(system, rover.x) + 60;
      ctx.save();
      ctx.translate(rover.x, ry);
      ctx.scale(rover.facing, 1);
      ctx.fillStyle = '#d9c48a';
      ctx.fillRect(-24, -22, 48, 16);
      ctx.fillStyle = '#8fa0bd';
      ctx.fillRect(-8, -34, 20, 12);
      ctx.fillStyle = '#7fd4ff';
      ctx.fillRect(2, -31, 7, 6);
      ctx.strokeStyle = '#e8e4d8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-2, -34);
      ctx.lineTo(-2, -46);
      ctx.stroke();
      if (Math.sin(time * 5) > 0) {
        ctx.fillStyle = '#ff6b5e';
        ctx.beginPath();
        ctx.arc(-2, -48, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const wx of [-16, 0, 16]) {
        ctx.save();
        ctx.translate(wx, -4);
        ctx.rotate(rover.wheelSpin + wx);
        ctx.fillStyle = '#2c2c30';
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#9fb0cc';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-8, 0);
        ctx.lineTo(8, 0);
        ctx.moveTo(0, -8);
        ctx.lineTo(0, 8);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }
    ctx.font = '700 34px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f3d98b';
    ctx.fillText(`Surface of ${system.name}`, VIEW_W / 2, 168);
    ctx.font = '19px Georgia, serif';
    ctx.fillStyle = '#e8e4d8';
    ctx.fillText(rover ? 'Drive the rover to the glowing crystals' : 'Surface survey', VIEW_W / 2, 202);
  }

  return {
    draw(state, dt) {
      time += dt;
      if (state.ship.landedAt) {
        drawSurface(state);
        return;
      }
      const cam = cameraFor(state.ship);
      state.camera = cam;
      drawBackdrop(cam);
      stepAmbientComets(dt);
      for (const system of state.systems) {
        const inScanRange = Math.hypot(system.x - state.ship.x, system.y - state.ship.y) < state.scanner.range;
        drawSystem(system, cam, inScanRange || system.charted);
      }
      for (const belt of state.belts) {
        for (const rock of belt.rocks) {
          const mining = state.scanner.mining === rock ? state.scanner.mineProgress : 0;
          drawRock(rock, cam, mining);
        }
      }
      drawWrecks(state, cam);
      drawDistress(state, cam);
      drawHaulers(state, cam);
      drawScanRing(state, cam);
      drawCombat(state, cam);
      emitThrust(state.ship);
      drawParticles(cam, dt);
      drawShip(state.ship, cam);
      drawBurst(state, cam, dt);
      drawTargetArrow(state, cam);
      drawStormOverlay(state);
    },
  };
}
