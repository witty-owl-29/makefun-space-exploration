// Drawing the sector: parallax starfield, nebula washes, systems that
// read as places, a ship you know by silhouette, thrust you can see.
// The camera follows the ship; the world is larger than one frame.

import { WORLD_HEIGHT, WORLD_WIDTH, seededRandom } from './world.js';

const VIEW_W = 1280;
const VIEW_H = 720;

function buildStarLayers(seed) {
  const rand = seededRandom(seed * 7 + 13);
  const layers = [];
  for (let layer = 0; layer < 3; layer++) {
    const stars = [];
    const count = 260 - layer * 60;
    for (let i = 0; i < count; i++) {
      stars.push({
        x: rand() * WORLD_WIDTH,
        y: rand() * WORLD_HEIGHT,
        r: 0.7 + rand() * (1.6 - layer * 0.35),
        tw: rand() * Math.PI * 2,
      });
    }
    layers.push({ stars, depth: 0.25 + layer * 0.3, alpha: 0.35 + layer * 0.25 });
  }
  return layers;
}

function buildNebulae(seed) {
  const rand = seededRandom(seed * 31 + 7);
  const tints = ['rgba(84,60,160,0.16)', 'rgba(30,110,140,0.14)', 'rgba(160,70,90,0.12)', 'rgba(40,140,110,0.12)'];
  const blobs = [];
  for (let i = 0; i < 9; i++) {
    blobs.push({
      x: rand() * WORLD_WIDTH,
      y: rand() * WORLD_HEIGHT,
      r: 380 + rand() * 620,
      tint: tints[i % tints.length],
    });
  }
  return blobs;
}

export function createRenderer(canvas, seed) {
  const ctx = canvas.getContext('2d');
  const starLayers = buildStarLayers(seed);
  const nebulae = buildNebulae(seed);
  const particles = [];
  let time = 0;

  function cameraFor(ship) {
    return {
      x: Math.max(0, Math.min(WORLD_WIDTH - VIEW_W, ship.x - VIEW_W / 2)),
      y: Math.max(0, Math.min(WORLD_HEIGHT - VIEW_H, ship.y - VIEW_H / 2)),
    };
  }

  function drawBackdrop(cam) {
    ctx.fillStyle = '#070b18';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    for (const blob of nebulae) {
      const x = blob.x - cam.x * 0.55;
      const y = blob.y - cam.y * 0.55;
      if (x < -blob.r || y < -blob.r || x > VIEW_W + blob.r || y > VIEW_H + blob.r) continue;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, blob.r);
      grad.addColorStop(0, blob.tint);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x - blob.r, y - blob.r, blob.r * 2, blob.r * 2);
    }
    for (const layer of starLayers) {
      ctx.fillStyle = `rgba(230,238,255,${layer.alpha})`;
      for (const star of layer.stars) {
        const x = star.x - cam.x * layer.depth;
        const y = star.y - cam.y * layer.depth;
        if (x < -4 || y < -4 || x > VIEW_W + 4 || y > VIEW_H + 4) continue;
        const tw = 0.75 + 0.25 * Math.sin(time * 2 + star.tw);
        ctx.globalAlpha = tw;
        ctx.beginPath();
        ctx.arc(x, y, star.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawPlanet(x, y, planet, angle) {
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
    void angle;
  }

  function drawStation(x, y) {
    ctx.save();
    ctx.translate(x, y);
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
    ctx.restore();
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
  }

  function drawComet(x, y) {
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
    ctx.restore();
  }

  function drawSystem(system, cam, showName) {
    const x = system.x - cam.x;
    const y = system.y - cam.y;
    if (x < -260 || y < -260 || x > VIEW_W + 260 || y > VIEW_H + 260) return;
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
    if (system.kind === 'station') drawStation(x, y);
    else if (system.kind === 'ruin') drawRuin(x, y);
    else if (system.kind === 'anomaly') drawAnomaly(x, y);
    else if (system.kind === 'comet') drawComet(x, y);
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
        drawPlanet(px, py, planet, angle);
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

  function emitThrust(ship, dt) {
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
    void dt;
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
    ctx.strokeStyle = 'rgba(127,212,255,0.35)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.arc(x, y, scanner.range, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const pulseR = 30 + scanner.pulse * (scanner.range - 30);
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
    const r = (0.9 - state.burst.ttl) * 160;
    ctx.strokeStyle = `rgba(243,217,139,${state.burst.ttl})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawSurface(state) {
    const system = state.ship.landedAt;
    const planet = system.planets[0];
    const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    sky.addColorStop(0, '#0a1024');
    sky.addColorStop(0.55, '#27355c');
    sky.addColorStop(1, planet.dark);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 70; i++) {
      const sx = (i * 173 + 41) % VIEW_W;
      const sy = (i * 97 + 23) % 300;
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.fillStyle = system.starTint;
    ctx.beginPath();
    ctx.arc(1050, 120, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = planet.dark;
    ctx.beginPath();
    ctx.moveTo(0, 520);
    for (let x = 0; x <= VIEW_W; x += 80) {
      ctx.lineTo(x, 500 + Math.sin(x * 0.01 + planet.bandSeed) * 26);
    }
    ctx.lineTo(VIEW_W, VIEW_H);
    ctx.lineTo(0, VIEW_H);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = planet.light;
    for (let i = 0; i < system.samplesLeft; i++) {
      const x = 320 + i * 300;
      const y = 545 + Math.sin(x * 0.01 + planet.bandSeed) * 20;
      ctx.beginPath();
      ctx.moveTo(x, y - 34);
      ctx.lineTo(x + 14, y);
      ctx.lineTo(x - 14, y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.save();
    ctx.translate(640, 520);
    ctx.fillStyle = '#e8e4d8';
    ctx.beginPath();
    ctx.moveTo(0, -52);
    ctx.lineTo(16, 0);
    ctx.lineTo(-16, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#b0413e';
    ctx.fillRect(-16, -8, 32, 8);
    ctx.fillStyle = '#7fd4ff';
    ctx.beginPath();
    ctx.arc(0, -30, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.font = '700 34px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f3d98b';
    ctx.fillText(`Surface of ${system.name}`, VIEW_W / 2, 168);
    ctx.font = '19px Georgia, serif';
    ctx.fillStyle = '#e8e4d8';
    ctx.fillText(
      system.samplesLeft > 0
        ? `E harvest a sample (${system.samplesLeft} sites left) · L lift off`
        : 'All sample sites harvested · L lift off',
      VIEW_W / 2,
      202,
    );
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
      const near = state.nearby;
      for (const system of state.systems) {
        const inScanRange = Math.hypot(system.x - state.ship.x, system.y - state.ship.y) < state.scanner.range;
        drawSystem(system, cam, inScanRange || system.charted);
      }
      drawScanRing(state, cam);
      emitThrust(state.ship, dt);
      drawParticles(cam, dt);
      drawShip(state.ship, cam);
      drawBurst(state, cam, dt);
      void near;
    },
  };
}
