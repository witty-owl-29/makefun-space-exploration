// Drawing the sector: a crowded dark — layered starfields with
// colour, nebula washes, giant planets hanging in the deep distance,
// dust on the wind, asteroid belts, haulers on their lanes, stations
// blinking their docking lights, pirate drones, and a ship you know
// by silhouette with thrust you can see. The camera follows the ship;
// the world is larger than one frame, and no frame is empty.

import { WORLD_HEIGHT, WORLD_WIDTH, seededRandom } from './world.js';
import { roverSurveyTarget, terrainHeight } from './rover.js';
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
    'rgba(124,84,230,0.36)', 'rgba(40,170,210,0.34)', 'rgba(230,100,140,0.28)',
    'rgba(60,200,150,0.28)', 'rgba(240,170,80,0.24)', 'rgba(90,120,240,0.34)',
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
  const anchorGlows = [
    [1400, 1100], [2500, 1700], [3600, 1200],
    [1100, 2500], [2900, 2700], [4300, 2200],
  ];
  anchorGlows.forEach(([x, y], i) => {
    blobs.push({ x, y, r: 720, tint: tints[i % tints.length], core: true });
  });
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
    grad.addColorStop(0, '#14204a');
    grad.addColorStop(0.55, '#0d1638');
    grad.addColorStop(1, '#1a1238');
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

  // A planet is a place, not a disc: wavy latitude bands with a
  // bright equatorial belt, a storm eye with spiral arms, polar
  // caps, speckled terrain, a hard terminator where the light
  // gives out, and a three-strand ring that shadows the globe
  // and is shadowed by it. All of it is seeded, so a world looks
  // the same every time the ship returns.
  function drawPlanet(x, y, planet) {
    const r = planet.radius;
    const halo = ctx.createRadialGradient(x, y, r * 0.7, x, y, r * 1.9);
    halo.addColorStop(0, 'rgba(150,210,255,0.20)');
    halo.addColorStop(1, 'rgba(150,210,255,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.9, 0, Math.PI * 2);
    ctx.fill();
    const ringStrands = [
      { rx: 1.42, w: 0.045, a: 0.5 },
      { rx: 1.62, w: 0.075, a: 0.85 },
      { rx: 1.86, w: 0.035, a: 0.45 },
    ];
    if (planet.ringed) {
      for (const strand of ringStrands) {
        ctx.strokeStyle = `rgba(232,220,190,${strand.a * 0.7})`;
        ctx.lineWidth = Math.max(2, r * strand.w);
        ctx.beginPath();
        ctx.ellipse(x, y + r * 0.12, r * strand.rx, r * strand.rx * 0.27, -0.22, Math.PI, Math.PI * 2);
        ctx.stroke();
      }
    }
    const grad = ctx.createRadialGradient(x - r * 0.42, y - r * 0.42, r * 0.12, x, y, r * 1.05);
    grad.addColorStop(0, planet.light);
    grad.addColorStop(0.62, planet.light);
    grad.addColorStop(1, planet.dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.clip();
    // Wavy latitude bands: each belt's edge undulates with the
    // seeded weather, so the surface reads as moving air.
    const bandCount = 11;
    for (let i = 0; i < bandCount; i++) {
      const bandTop = y - r + ((planet.bandSeed * 7 + i * (r * 2 / bandCount)) % (r * 2));
      const bandH = (r * 2 / bandCount) * (0.55 + ((i * 37) % 10) / 14);
      const wave = 3 + ((i * 13) % 5);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.15)';
      ctx.beginPath();
      ctx.moveTo(x - r, bandTop);
      for (let px = -r; px <= r; px += r / 6) {
        ctx.lineTo(x + px, bandTop + Math.sin(px * 0.02 + planet.bandSeed + i * 1.7) * wave);
      }
      ctx.lineTo(x + r, bandTop + bandH);
      ctx.lineTo(x - r, bandTop + bandH);
      ctx.closePath();
      ctx.fill();
    }
    // One vivid equatorial belt in the planet's own dark tint.
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = planet.dark;
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.06, r, r * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    // Speckled terrain: seeded craters and highlands.
    let speck = Math.floor(planet.bandSeed * 977) % 2147483647;
    const speckRand = () => {
      speck = (speck * 48271) % 2147483647;
      return speck / 2147483647;
    };
    for (let i = 0; i < 26; i++) {
      const sx = x + (speckRand() * 2 - 1) * r * 0.92;
      const sy = y + (speckRand() * 2 - 1) * r * 0.92;
      if (Math.hypot(sx - x, sy - y) > r * 0.94) continue;
      const sr = 2 + speckRand() * r * 0.05;
      ctx.fillStyle = speckRand() < 0.5 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    // The storm eye: a bright core with spiral arms turning.
    const eyeX = x + r * 0.3;
    const eyeY = y + r * 0.32;
    ctx.fillStyle = 'rgba(255,120,90,0.4)';
    ctx.beginPath();
    ctx.ellipse(eyeX, eyeY, r * 0.26, r * 0.14, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,190,150,0.75)';
    ctx.lineWidth = Math.max(1.6, r * 0.012);
    for (let arm = 0; arm < 3; arm++) {
      ctx.beginPath();
      ctx.ellipse(eyeX, eyeY, r * (0.1 + arm * 0.07), r * (0.055 + arm * 0.038), -0.2 + arm * 0.5, arm * 1.1, arm * 1.1 + Math.PI * 1.25);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,240,215,0.9)';
    ctx.beginPath();
    ctx.ellipse(eyeX, eyeY, r * 0.07, r * 0.04, -0.2, 0, Math.PI * 2);
    ctx.fill();
    // Polar caps.
    ctx.fillStyle = 'rgba(245,250,255,0.4)';
    ctx.beginPath();
    ctx.ellipse(x, y - r * 0.94, r * 0.42, r * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.96, r * 0.36, r * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    // Ring shadow: a dark band where the ring crosses the globe.
    if (planet.ringed) {
      ctx.save();
      ctx.translate(x, y + r * 0.12);
      ctx.rotate(-0.22);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(-r, -r * 0.05, r * 2, r * 0.1);
      ctx.restore();
    }
    // Terminator: the light gives out hard toward the lower
    // right, with a bright limb where the sun still holds.
    const shadow = ctx.createLinearGradient(x - r * 0.35, y - r * 0.35, x + r * 0.85, y + r * 0.85);
    shadow.addColorStop(0.42, 'rgba(0,0,0,0)');
    shadow.addColorStop(0.72, 'rgba(0,0,0,0.38)');
    shadow.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = shadow;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.arc(x - r * 0.34, y - r * 0.3, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Atmosphere rim on the lit side.
    ctx.strokeStyle = 'rgba(170,225,255,0.55)';
    ctx.lineWidth = Math.max(1.6, r * 0.014);
    ctx.beginPath();
    ctx.arc(x, y, r - 1, Math.PI * 0.72, Math.PI * 1.62);
    ctx.stroke();
    if (planet.ringed) {
      for (const strand of ringStrands) {
        ctx.strokeStyle = `rgba(240,228,198,${strand.a})`;
        ctx.lineWidth = Math.max(2, r * strand.w);
        ctx.beginPath();
        ctx.ellipse(x, y + r * 0.12, r * strand.rx, r * strand.rx * 0.27, -0.22, 0, Math.PI);
        ctx.stroke();
      }
      // The globe's shadow falls across the ring's dark side.
      ctx.strokeStyle = 'rgba(10,10,20,0.35)';
      ctx.lineWidth = Math.max(3, r * 0.09);
      ctx.beginPath();
      ctx.ellipse(x, y + r * 0.12, r * 1.62, r * 1.62 * 0.27, -0.22, Math.PI * 0.08, Math.PI * 0.42);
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
      const spot = labelSpot(x, y + 60, 30);
      if (spot) {
        drawLabelPill(
          `fuel ${system.market.fuelPrice} cr · dock: market + shop`,
          spot[0], spot[1], '#9fd8a8', '600 13px Georgia, serif',
        );
      }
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

  const HUD_RECTS = [
    [0, 0, 336, 190], [332, 0, 948, 150], [948, 0, 1280, 224],
    [876, 216, 1280, 308], [876, 302, 1280, 706], [0, 190, 474, 544],
    [332, 148, 948, 256],
  ];

  // Planet discs on screen this frame: a label never sits on a
  // world. Rebuilt every frame before systems draw, so names,
  // region tags, and ship pills all route around the globes.
  // The Warden's rings count as a disc too, and at a dock every
  // scene label stands down — the dock panel owns the frame.
  let avoidDiscs = [];
  let suppressLabels = false;

  function planetScreenPos(system, cam, index) {
    const planet = system.planets[index];
    const angle = planet.orbitAngle + time * (0.05 + index * 0.02);
    return [
      system.x - cam.x + Math.cos(angle) * planet.orbitRadius,
      system.y - cam.y + Math.sin(angle) * planet.orbitRadius * 0.62,
    ];
  }

  function refreshAvoidDiscs(state, cam) {
    avoidDiscs = [];
    suppressLabels = Boolean(state.ship.dockedAt);
    for (const system of state.systems) {
      if (system.kind !== 'planet') continue;
      system.planets.forEach((planet, i) => {
        const [px, py] = planetScreenPos(system, cam, i);
        if (px < -planet.radius * 2 || py < -planet.radius * 2 ||
            px > VIEW_W + planet.radius * 2 || py > VIEW_H + planet.radius * 2) return;
        avoidDiscs.push({ x: px, y: py, r: planet.radius });
      });
    }
    if (state.combat.guardian) {
      avoidDiscs.push({
        x: state.combat.guardian.x - cam.x,
        y: state.combat.guardian.y - cam.y,
        r: 84,
      });
    }
  }

  function labelSpot(x, y, bodyRadius) {
    const spots = [
      [x, y - bodyRadius - 24],
      [x, y + bodyRadius + 40],
      [x - bodyRadius - 120, y],
      [x + bodyRadius + 120, y],
      [x, y - bodyRadius - 64],
      [x, y + bodyRadius + 84],
    ];
    for (const [lx, ly] of spots) {
      const cx = Math.max(96, Math.min(VIEW_W - 96, lx));
      const cy = Math.max(28, Math.min(VIEW_H - 52, ly));
      const blockedByHud = HUD_RECTS.some(([x0, y0, x1, y1]) =>
        cx > x0 - 70 && cx < x1 + 70 && cy > y0 - 16 && cy < y1 + 16);
      if (blockedByHud) continue;
      const blockedByPlanet = avoidDiscs.some((disc) =>
        Math.hypot(cx - disc.x, cy - disc.y) < disc.r + 110);
      if (!blockedByPlanet) return [cx, cy];
    }
    return null;
  }

  function drawLabelPill(text, x, y, color, font) {
    if (suppressLabels) return;
    ctx.font = font;
    const width = ctx.measureText(text).width + 18;
    ctx.fillStyle = 'rgba(6,10,22,0.72)';
    ctx.beginPath();
    ctx.roundRect(x - width / 2, y - 15, width, 22, 6);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.fillText(text, x, y);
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
        const [px, py] = planetScreenPos(system, cam, i);
        ctx.strokeStyle = 'rgba(160,175,205,0.18)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(x, y, planet.orbitRadius, planet.orbitRadius * 0.62, 0, 0, Math.PI * 2);
        ctx.stroke();
        drawPlanet(px, py, planet);
      });
    }
    const spot = labelSpot(x, y, system.starRadius + 14);
    if (!spot) return;
    const [lx, ly] = spot;
    if (system.charted) {
      drawLabelPill(system.name, lx, ly, '#f3d98b', '700 17px Georgia, serif');
      drawLabelPill('✓ charted', lx, ly + 24, '#9fd8a8', '600 12px Georgia, serif');
    } else if (showName) {
      drawLabelPill(system.name + ' ?', lx, ly, '#e8eefc', '700 16px Georgia, serif');
    } else {
      drawLabelPill('unmapped signal', lx, ly, 'rgba(210,220,240,0.9)', '600 13px Georgia, serif');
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

  // Nebula regions are places, not wallpaper: a tinted wash with a
  // dashed boundary the ship visibly crosses, and a name that
  // appears as the murk closes in.
  function drawRegions(state, cam) {
    for (const region of state.regions) {
      const x = region.x - cam.x;
      const y = region.y - cam.y;
      if (x < -region.r || y < -region.r || x > VIEW_W + region.r || y > VIEW_H + region.r) continue;
      const wash = ctx.createRadialGradient(x, y, region.r * 0.2, x, y, region.r);
      wash.addColorStop(0, region.tint);
      wash.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = wash;
      ctx.beginPath();
      ctx.arc(x, y, region.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = region.edge;
      ctx.setLineDash([14, 10]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, region.r, time * 0.05, time * 0.05 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      const shipInside = state.currentRegion === region;
      const nearEdge = Math.hypot(state.ship.x - region.x, state.ship.y - region.y) < region.r + 500;
      if (shipInside || nearEdge) {
        const spot = labelSpot(x, y - region.r * 0.55, 24);
        if (spot) {
          drawLabelPill(
            `${region.name} · nebula — scan dampened, data ×2`,
            spot[0], spot[1], '#cfe8ff', '700 14px Georgia, serif',
          );
        }
      }
    }
  }

  // Relays: a diamond beacon that pulses awake as the link takes,
  // and thin web-lines to its linked neighbours once the network
  // grows — the chart visibly knitting itself together.
  function drawRelays(state, cam) {
    const linked = state.relays.filter((relay) => relay.linked);
    ctx.strokeStyle = 'rgba(127,212,255,0.35)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < linked.length; i++) {
      for (let j = i + 1; j < linked.length; j++) {
        const a = linked[i];
        const b = linked[j];
        if (Math.hypot(a.x - b.x, a.y - b.y) > 1700) continue;
        ctx.beginPath();
        ctx.moveTo(a.x - cam.x, a.y - cam.y);
        ctx.lineTo(b.x - cam.x, b.y - cam.y);
        ctx.stroke();
      }
    }
    for (const relay of state.relays) {
      const x = relay.x - cam.x;
      const y = relay.y - cam.y;
      if (x < -80 || y < -80 || x > VIEW_W + 80 || y > VIEW_H + 80) continue;
      const pulse = 0.5 + 0.5 * Math.sin(relay.pulse);
      const glow = ctx.createRadialGradient(x, y, 2, x, y, relay.linked ? 52 : 34);
      glow.addColorStop(0, relay.linked ? 'rgba(127,212,255,0.4)' : 'rgba(160,175,200,0.22)');
      glow.addColorStop(1, 'rgba(127,212,255,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, relay.linked ? 52 : 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = relay.linked ? '#7fd4ff' : '#5d6b82';
      ctx.fillRect(-11, -11, 22, 22);
      ctx.strokeStyle = relay.linked ? '#dff4ff' : '#93a5c2';
      ctx.lineWidth = 2;
      ctx.strokeRect(-11, -11, 22, 22);
      ctx.restore();
      ctx.fillStyle = relay.linked ? '#eafcff' : '#aebdd4';
      ctx.beginPath();
      ctx.arc(x, y, 4.5 + pulse * 1.6, 0, Math.PI * 2);
      ctx.fill();
      if (!relay.linked && relay.linkProgress > 0) {
        ctx.strokeStyle = '#7fd4ff';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(x, y, 26, -Math.PI / 2, -Math.PI / 2 + relay.linkProgress * Math.PI * 2);
        ctx.stroke();
      }
      const d = Math.hypot(relay.x - state.ship.x, relay.y - state.ship.y);
      if (relay.linked || d < 520) {
        const spot = labelSpot(x, y, 26);
        if (spot) {
          drawLabelPill(
            relay.linked ? `${relay.name} · linked` : `${relay.name} · hold E to link`,
            spot[0], spot[1], relay.linked ? '#9fe8ff' : '#c9d6ee', '600 13px Georgia, serif',
          );
        }
      }
    }
  }

  // Escape pods: a tumbling capsule with a survivor beacon. The
  // rescue ring fills as the tractor takes hold, so a rescue reads
  // as work being done, not a pickup vanishing.
  function drawPods(state, cam) {
    for (const pod of state.pods) {
      if (pod.rescued) continue;
      const x = pod.x - cam.x;
      const y = pod.y - cam.y;
      if (x < -70 || y < -70 || x > VIEW_W + 70 || y > VIEW_H + 70) continue;
      const d = Math.hypot(pod.x - state.ship.x, pod.y - state.ship.y);
      if (d < 460) {
        ctx.strokeStyle = 'rgba(255,180,90,0.4)';
        ctx.setLineDash([6, 6]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(state.ship.x - cam.x, state.ship.y - cam.y);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(pod.angle);
      ctx.fillStyle = '#c9a86a';
      ctx.beginPath();
      ctx.ellipse(0, 0, 17, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8a6f3e';
      ctx.fillRect(-17, -3, 34, 6);
      ctx.fillStyle = '#dff4ff';
      ctx.beginPath();
      ctx.arc(6, -2, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      if (Math.sin(pod.blink) > 0.1) {
        ctx.fillStyle = '#ffb45a';
        ctx.beginPath();
        ctx.arc(x, y - 16, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      if (pod.rescueProgress > 0) {
        ctx.strokeStyle = '#ffb45a';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(x, y, 26, -Math.PI / 2, -Math.PI / 2 + pod.rescueProgress * Math.PI * 2);
        ctx.stroke();
      }
      if (d < 620) {
        const spot = labelSpot(x, y, 24);
        if (spot) {
          drawLabelPill(
            `Escape pod · ${pod.ship} — close in to rescue`,
            spot[0], spot[1], '#ffd98a', '600 13px Georgia, serif',
          );
        }
      }
    }
  }

  // The Warden: three counter-rotating rings around a burning
  // core, big enough to read as a boss in one frame, with its
  // strength arc and the ward shimmer it holds over the relic.
  function drawGuardian(state, cam) {
    const warded = state.systems.find((s) => s.warded && !s.guardianDown);
    if (warded) {
      const wx = warded.x - cam.x;
      const wy = warded.y - cam.y;
      if (wx > -220 && wy > -220 && wx < VIEW_W + 220 && wy < VIEW_H + 220) {
        const shimmer = 0.5 + 0.5 * Math.sin(time * 2.4);
        ctx.strokeStyle = `rgba(255,110,90,${0.45 + shimmer * 0.3})`;
        ctx.setLineDash([10, 7]);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(wx, wy, 86 + shimmer * 8, time * 0.6, time * 0.6 + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        const spot = labelSpot(wx - 70, wy + 118, 12);
        if (spot) {
          drawLabelPill('WARDED RELIC — drive off the guardian', spot[0], spot[1], '#ff9a8a', '700 14px Georgia, serif');
        }
      }
    }
    const guardian = state.combat.guardian;
    if (!guardian) return;
    const x = guardian.x - cam.x;
    const y = guardian.y - cam.y;
    const glow = ctx.createRadialGradient(x, y, 4, x, y, 160);
    glow.addColorStop(0, guardian.enraged ? 'rgba(255,90,60,0.42)' : 'rgba(255,140,90,0.3)');
    glow.addColorStop(1, 'rgba(255,90,60,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 160, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(x, y);
    for (let ring = 0; ring < 3; ring++) {
      ctx.save();
      ctx.rotate(guardian.spin * (ring % 2 === 0 ? 1 : -1) + ring * 0.7);
      ctx.strokeStyle = ring === 0 ? '#ff8a7a' : ring === 1 ? '#d9c48a' : '#a8433a';
      ctx.lineWidth = 8 - ring * 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 80 - ring * 16, (80 - ring * 16) * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    const core = ctx.createRadialGradient(-9, -9, 3, 0, 0, 34);
    core.addColorStop(0, '#fff2d8');
    core.addColorStop(0.55, '#ff9a5e');
    core.addColorStop(1, '#c73e2a');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, 31, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(x, y, 102, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = guardian.enraged ? '#ff5e4e' : '#ff8a7a';
    ctx.beginPath();
    ctx.arc(x, y, 102, -Math.PI / 2, -Math.PI / 2 + (guardian.hp / guardian.maxHp) * Math.PI * 2);
    ctx.stroke();
    // The Warden's own nameplate rides under its rings, clear
    // of the disc rule that guards every other label from it.
    drawLabelPill(
      guardian.enraged ? 'THE WARDEN · ENRAGED' : 'THE WARDEN',
      Math.max(120, Math.min(VIEW_W - 120, x)),
      Math.max(40, Math.min(VIEW_H - 40, y + 132)),
      '#ffb0a0', '700 15px Georgia, serif',
    );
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
        const spot = labelSpot(x, y, 20);
        if (spot) {
          drawLabelPill(`${wreck.name} · salvage`, spot[0], spot[1], '#ffd98a', '600 13px Georgia, serif');
        }
      }
    }
  }

  function drawCombat(state, cam) {
    const combat = state.combat;
    for (const drone of combat.drones) {
      const x = drone.x - cam.x;
      const y = drone.y - cam.y;
      const glow = ctx.createRadialGradient(x, y, 2, x, y, 62);
      glow.addColorStop(0, 'rgba(255,107,94,0.30)');
      glow.addColorStop(1, 'rgba(255,107,94,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, 62, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(2.25, 2.25);
      ctx.rotate(Math.atan2(state.ship.y - drone.y, state.ship.x - drone.x));
      ctx.fillStyle = '#a8433a';
      ctx.beginPath();
      ctx.moveTo(20, 0);
      ctx.lineTo(-8, -15);
      ctx.lineTo(-18, 0);
      ctx.lineTo(-8, 15);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,10,8,0.6)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#ff8a7a';
      ctx.beginPath();
      ctx.moveTo(20, 0);
      ctx.lineTo(4, -6);
      ctx.lineTo(4, 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd2c2';
      ctx.beginPath();
      ctx.arc(6, 0, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      const maxHp = drone.maxHp || drone.hp;
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(x, y, 48, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ff6b5e';
      ctx.beginPath();
      ctx.arc(x, y, 48, -Math.PI / 2, -Math.PI / 2 + (drone.hp / maxHp) * Math.PI * 2);
      ctx.stroke();
    }
    for (const bullet of combat.bullets) {
      // Tracers with a hot core and a soft halo: cannon fire must
      // read in a single still frame, not just in motion.
      ctx.strokeStyle = bullet.friendly ? 'rgba(255,190,90,0.45)' : 'rgba(255,110,90,0.45)';
      ctx.lineWidth = 13;
      ctx.beginPath();
      ctx.moveTo(bullet.x - cam.x, bullet.y - cam.y);
      ctx.lineTo(bullet.x - bullet.vx * 0.11 - cam.x, bullet.y - bullet.vy * 0.11 - cam.y);
      ctx.stroke();
      ctx.strokeStyle = bullet.friendly ? '#ffe9a8' : '#ff8a7a';
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(bullet.x - cam.x, bullet.y - cam.y);
      ctx.lineTo(bullet.x - bullet.vx * 0.09 - cam.x, bullet.y - bullet.vy * 0.09 - cam.y);
      ctx.stroke();
      ctx.fillStyle = bullet.friendly ? '#fff6d8' : '#ffd2c2';
      ctx.beginPath();
      ctx.arc(bullet.x - cam.x, bullet.y - cam.y, 3.6, 0, Math.PI * 2);
      ctx.fill();
      // A fresh shot still wears its muzzle flash: a hot star at
      // the barrel so firing reads in a single frame.
      if (bullet.friendly && bullet.ttl > 0.98) {
        const mx = bullet.x - bullet.vx * 0.05 - cam.x;
        const my = bullet.y - bullet.vy * 0.05 - cam.y;
        const flash = ctx.createRadialGradient(mx, my, 1, mx, my, 42);
        flash.addColorStop(0, 'rgba(255,246,200,0.98)');
        flash.addColorStop(0.5, 'rgba(255,190,90,0.6)');
        flash.addColorStop(1, 'rgba(255,150,60,0)');
        ctx.fillStyle = flash;
        ctx.beginPath();
        ctx.arc(mx, my, 42, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,240,190,0.95)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(mx - 24, my);
        ctx.lineTo(mx + 24, my);
        ctx.moveTo(mx, my - 24);
        ctx.lineTo(mx, my + 24);
        ctx.stroke();
      }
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
      ctx.fillText('CONTRACT', x, y + 82);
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

  function drawShipTrail(ship, cam) {
    if (!ship.trail || ship.trail.length < 3) return;
    for (let i = 1; i < ship.trail.length; i++) {
      const fade = i / ship.trail.length;
      ctx.strokeStyle = `rgba(127,212,255,${0.05 + fade * 0.3})`;
      ctx.lineWidth = 1 + fade * 2.4;
      ctx.beginPath();
      ctx.moveTo(ship.trail[i - 1].x - cam.x, ship.trail[i - 1].y - cam.y);
      ctx.lineTo(ship.trail[i].x - cam.x, ship.trail[i].y - cam.y);
      ctx.stroke();
    }
    if (ship.slingshot) {
      const spot = labelSpot(ship.x - cam.x, ship.y - cam.y, 64);
      if (spot) {
        drawLabelPill(
          `GRAV SLINGSHOT +${ship.slingshotBoost}% ΔV`,
          spot[0], spot[1],
          '#9fe8ff', '700 15px Georgia, serif',
        );
      }
    }
  }

  function drawShip(ship, cam) {
    const x = ship.x - cam.x;
    const y = ship.y - cam.y;
    if (ship.shieldFlash > 0) {
      // The shield answers a hit with two bright rings sized to
      // the hull, so a still frame shows the blow landing.
      ctx.strokeStyle = `rgba(127,212,255,${Math.min(1, ship.shieldFlash + 0.25)})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(x, y, 84, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(190,240,255,${ship.shieldFlash * 0.75})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, 98, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Engine glow: a halo that swells with the burn, so thrust
    // reads across the whole frame, not just at the nozzle.
    const glow = ship.thrustGlow || 0;
    if (glow > 0.03) {
      const backX = x - Math.cos(ship.angle) * 42;
      const backY = y - Math.sin(ship.angle) * 42;
      const halo = ctx.createRadialGradient(backX, backY, 2, backX, backY, 46 + glow * 62);
      halo.addColorStop(0, ship.braking ? 'rgba(140,220,255,0.55)' : 'rgba(255,180,90,0.6)');
      halo.addColorStop(0.55, ship.braking ? 'rgba(90,160,255,0.22)' : 'rgba(255,120,50,0.25)');
      halo.addColorStop(1, 'rgba(255,120,50,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(backX, backY, 46 + glow * 62, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(2.35, 2.35);
    ctx.rotate(ship.angle);
    if (ship.thrusting) {
      const flame = (26 + glow * 26) + Math.random() * 16;
      const grad = ctx.createLinearGradient(-16, 0, -16 - flame, 0);
      grad.addColorStop(0, 'rgba(255,220,150,0.98)');
      grad.addColorStop(0.4, 'rgba(255,170,80,0.85)');
      grad.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-16, -6);
      ctx.lineTo(-16 - flame, 0);
      ctx.lineTo(-16, 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,246,216,0.95)';
      ctx.beginPath();
      ctx.moveTo(-16, -3);
      ctx.lineTo(-16 - flame * 0.45, 0);
      ctx.lineTo(-16, 3);
      ctx.closePath();
      ctx.fill();
    }
    if (ship.braking) {
      ctx.fillStyle = 'rgba(140,220,255,0.8)';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(20, side * 4);
        ctx.lineTo(30 + Math.random() * 8, side * 9);
        ctx.lineTo(20, side * 11);
        ctx.closePath();
        ctx.fill();
      }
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
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, pulseR, 0, Math.PI * 2);
    ctx.stroke();
    // The array locks onto the world itself: for a planet system
    // the cone, the echo rings, and the progress arc all centre
    // on the lead planet, so the survey visibly wraps the globe.
    let targetX = null;
    let targetY = null;
    let targetR = 0;
    if (scanner.target && scanner.progress > 0) {
      if (scanner.target.kind === 'planet') {
        [targetX, targetY] = planetScreenPos(scanner.target, cam, 0);
        targetR = scanner.target.planets[0].radius;
      } else {
        targetX = scanner.target.x - cam.x;
        targetY = scanner.target.y - cam.y;
        targetR = 58 + scanner.target.starRadius * 1.6;
      }
    }
    // Echo rings: while a scan runs, answering rings expand from
    // the target back toward the ship — the array visibly answers.
    if (targetX !== null) {
      for (let ring = 0; ring < 3; ring++) {
        const phase = (scanner.pulse + ring / 3) % 1;
        ctx.strokeStyle = `rgba(159,232,255,${0.55 * (1 - phase)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(targetX, targetY, targetR * 0.4 + phase * (targetR * 0.9 + 60), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    if (targetX !== null) {
      const angle = Math.atan2(targetY - y, targetX - x);
      const spread = 0.16;
      const dist = Math.hypot(targetX - x, targetY - y);
      const cone = ctx.createLinearGradient(x, y, targetX, targetY);
      cone.addColorStop(0, 'rgba(127,212,255,0.42)');
      cone.addColorStop(1, 'rgba(127,212,255,0.10)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle - spread) * dist, y + Math.sin(angle - spread) * dist);
      ctx.lineTo(x + Math.cos(angle + spread) * dist, y + Math.sin(angle + spread) * dist);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(190,240,255,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(targetX, targetY);
      ctx.stroke();
      const ringR = targetR + 16;
      ctx.strokeStyle = 'rgba(127,212,255,0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(targetX, targetY, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#7fd4ff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(targetX, targetY, ringR, -Math.PI / 2, -Math.PI / 2 + scanner.progress * Math.PI * 2);
      ctx.stroke();
      // The survey readout rides clear of the globe: above it
      // when there is sky, below it when there is not.
      const labelY = targetY - ringR - 22 > 170 ? targetY - ringR - 22 : targetY + ringR + 30;
      drawLabelPill(
        `${scanner.deepSurvey ? 'DEEP SURVEY' : 'SCANNING'} ${Math.round(scanner.progress * 100)}%`,
        Math.max(130, Math.min(VIEW_W - 130, targetX)),
        Math.max(40, Math.min(VIEW_H - 40, labelY)),
        '#bfeaff', '700 16px Georgia, serif',
      );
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
    const age = 1.1 - state.burst.ttl;
    // A discovery lands with a double shockwave and radiating
    // spokes — the find announces itself across the frame.
    for (const [speed, width] of [[210, 4], [130, 2.5]]) {
      ctx.strokeStyle = `rgba(243,217,139,${Math.max(0, state.burst.ttl)})`;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0, age * speed), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = `rgba(255,233,168,${state.burst.ttl * 0.8})`;
    ctx.lineWidth = 2;
    for (let spoke = 0; spoke < 8; spoke++) {
      const angle = (spoke / 8) * Math.PI * 2 + age * 0.7;
      const inner = 26 + age * 60;
      const outer = inner + 34;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(angle) * inner, y + Math.sin(angle) * inner);
      ctx.lineTo(x + Math.cos(angle) * outer, y + Math.sin(angle) * outer);
      ctx.stroke();
    }
    const core = ctx.createRadialGradient(x, y, 1, x, y, 60);
    core.addColorStop(0, `rgba(255,244,200,${state.burst.ttl * 0.7})`);
    core.addColorStop(1, 'rgba(255,220,140,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(x, y, 60, 0, Math.PI * 2);
    ctx.fill();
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
    const sunGlow = ctx.createRadialGradient(470, 300, 8, 470, 300, 170);
    sunGlow.addColorStop(0, 'rgba(255,240,200,0.5)');
    sunGlow.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(300, 130, 340, 340);
    ctx.fillStyle = system.starTint;
    ctx.beginPath();
    ctx.arc(470, 300, 38, 0, Math.PI * 2);
    ctx.fill();
    // The sister world hangs big over the horizon, ringed and
    // banded — the surface is a place under a sky, not a stage.
    drawPlanet(820, 300, { radius: 64, light: planet.light, dark: planet.dark, ringed: true, bandSeed: planet.bandSeed + 31 });
    ctx.fillStyle = 'rgba(20,26,54,0.85)';
    ctx.beginPath();
    ctx.moveTo(0, 560);
    for (let x = 0; x <= VIEW_W; x += 40) {
      const peak = 470 + Math.sin(x * 0.011 + planet.bandSeed) * 46 + Math.sin(x * 0.004) * 30;
      ctx.lineTo(x, peak);
    }
    ctx.lineTo(VIEW_W, 560);
    ctx.closePath();
    ctx.fill();
    // Flat-topped mesas in the middle distance, lit on one face.
    for (const [mesaX, mesaW, mesaH] of [[180, 190, 66], [1010, 230, 84], [560, 130, 44]]) {
      const baseY = 548;
      ctx.fillStyle = 'rgba(38,44,74,0.95)';
      ctx.beginPath();
      ctx.moveTo(mesaX - mesaW / 2, baseY);
      ctx.lineTo(mesaX - mesaW * 0.32, baseY - mesaH);
      ctx.lineTo(mesaX + mesaW * 0.32, baseY - mesaH);
      ctx.lineTo(mesaX + mesaW / 2, baseY);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,230,190,0.14)';
      ctx.beginPath();
      ctx.moveTo(mesaX - mesaW * 0.32, baseY - mesaH);
      ctx.lineTo(mesaX + mesaW * 0.32, baseY - mesaH);
      ctx.lineTo(mesaX + mesaW * 0.4, baseY - mesaH * 0.55);
      ctx.lineTo(mesaX - mesaW * 0.2, baseY - mesaH * 0.55);
      ctx.closePath();
      ctx.fill();
    }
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
    // Foreground detail: seeded pebbles, crystal sprouts, and a
    // dark near ridge so the lower frame is ground, not void.
    let groundSeed = Math.floor(planet.bandSeed * 613) % 2147483647;
    const groundRand = () => {
      groundSeed = (groundSeed * 48271) % 2147483647;
      return groundSeed / 2147483647;
    };
    for (let i = 0; i < 46; i++) {
      const gx = groundRand() * VIEW_W;
      const gy = terrainHeight(system, gx) + 66 + groundRand() * 90;
      ctx.fillStyle = groundRand() < 0.5 ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.ellipse(gx, gy, 3 + groundRand() * 7, 2 + groundRand() * 3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 12; i++) {
      const gx = 40 + groundRand() * (VIEW_W - 80);
      const gy = terrainHeight(system, gx) + 64;
      ctx.fillStyle = 'rgba(255,217,138,0.75)';
      ctx.beginPath();
      ctx.moveTo(gx, gy - 12 - groundRand() * 10);
      ctx.lineTo(gx + 5, gy);
      ctx.lineTo(gx - 5, gy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(6,10,20,0.5)';
    ctx.beginPath();
    ctx.moveTo(0, VIEW_H);
    for (let x = 0; x <= VIEW_W; x += 32) {
      ctx.lineTo(x, VIEW_H - 26 - Math.sin(x * 0.006 + planet.bandSeed * 3) * 14);
    }
    ctx.lineTo(VIEW_W, VIEW_H);
    ctx.closePath();
    ctx.fill();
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
        ctx.fillStyle = '#6b5f4c';
        ctx.beginPath();
        ctx.moveTo(rock.x - rock.r * 1.5, y);
        ctx.lineTo(rock.x - rock.r * 0.4, y - rock.r * 1.7);
        ctx.lineTo(rock.x + rock.r * 1.0, y - rock.r * 0.9);
        ctx.lineTo(rock.x + rock.r * 1.5, y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.beginPath();
        ctx.moveTo(rock.x - rock.r * 0.4, y - rock.r * 1.7);
        ctx.lineTo(rock.x + rock.r * 0.4, y - rock.r * 0.8);
        ctx.lineTo(rock.x - rock.r * 0.7, y - rock.r * 0.7);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#4a4238';
      for (const pillarX of [110, 370, 1180]) {
        const py = terrainHeight(system, pillarX) + 60;
        ctx.fillRect(pillarX - 12, py - 74, 24, 74);
        ctx.fillRect(pillarX - 18, py - 84, 36, 12);
      }
      ctx.fillStyle = '#f3d98b';
      ctx.fillRect(386, terrainHeight(system, 370) - 22, 7, 9);
      // Vent fields: cracked ground breathing orange plumes,
      // ringed with a hazard marker the eye cannot miss.
      for (const vent of rover.vents || []) {
        const vy = terrainHeight(system, vent.x) + 60;
        ctx.fillStyle = 'rgba(20,10,6,0.55)';
        ctx.beginPath();
        ctx.ellipse(vent.x, vy, vent.r, vent.r * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
        const plume = 0.6 + 0.4 * Math.sin(time * 5 + vent.x);
        const ventGlow = ctx.createRadialGradient(vent.x, vy - 8, 2, vent.x, vy - 8, vent.r * 1.5);
        ventGlow.addColorStop(0, `rgba(255,140,60,${0.55 * plume})`);
        ventGlow.addColorStop(1, 'rgba(255,140,60,0)');
        ctx.fillStyle = ventGlow;
        ctx.beginPath();
        ctx.arc(vent.x, vy - 8, vent.r * 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(255,170,80,${0.8 * plume})`;
        ctx.beginPath();
        ctx.moveTo(vent.x - 12, vy);
        ctx.lineTo(vent.x, vy - 44 - plume * 18);
        ctx.lineTo(vent.x + 12, vy);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,150,80,0.75)';
        ctx.setLineDash([7, 6]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(vent.x, vy, vent.r + 8, (vent.r + 8) * 0.3, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        drawLabelPill('⚠ VENT FIELD', vent.x, vy - 112, '#ffb45a', '700 13px Georgia, serif');
      }
      // The surface artifact on its broken pedestal, beacon lit:
      // the prize the whole landing road points at.
      if (rover.relic && !rover.relic.taken) {
        const rx = rover.relic.x;
        const ry = terrainHeight(system, rx) + 60;
        const beam = ctx.createLinearGradient(rx, ry - 170, rx, ry);
        beam.addColorStop(0, 'rgba(243,217,139,0)');
        beam.addColorStop(1, 'rgba(243,217,139,0.35)');
        ctx.fillStyle = beam;
        ctx.fillRect(rx - 13, ry - 170, 26, 170);
        ctx.fillStyle = '#5d4f38';
        ctx.beginPath();
        ctx.moveTo(rx - 34, ry);
        ctx.lineTo(rx - 22, ry - 46);
        ctx.lineTo(rx + 22, ry - 46);
        ctx.lineTo(rx + 34, ry);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#77643f';
        ctx.fillRect(rx - 28, ry - 56, 56, 11);
        ctx.fillStyle = '#4a4238';
        ctx.fillRect(rx - 58, ry - 30, 13, 30);
        ctx.fillRect(rx + 46, ry - 22, 11, 22);
        const pulse = 0.7 + 0.3 * Math.sin(time * 4);
        const relicGlow = ctx.createRadialGradient(rx, ry - 74, 2, rx, ry - 74, 58);
        relicGlow.addColorStop(0, `rgba(255,233,168,${0.75 * pulse})`);
        relicGlow.addColorStop(1, 'rgba(255,233,168,0)');
        ctx.fillStyle = relicGlow;
        ctx.beginPath();
        ctx.arc(rx, ry - 74, 58, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.translate(rx, ry - 74);
        ctx.rotate(Math.PI / 4 + Math.sin(time * 1.4) * 0.12);
        ctx.fillStyle = '#ffe9a8';
        ctx.fillRect(-13, -13, 26, 26);
        ctx.fillStyle = '#c9962e';
        ctx.fillRect(-7, -7, 14, 14);
        ctx.restore();
        drawLabelPill('✦ SURFACE ARTIFACT', rx, ry - 152, '#ffe9a8', '700 14px Georgia, serif');
      }
      for (const crystal of rover.crystals) {
        if (crystal.taken) continue;
        const y = terrainHeight(system, crystal.x) + 60;
        const glow = 0.65 + 0.35 * Math.sin(time * 4 + crystal.x);
        const halo = ctx.createRadialGradient(crystal.x, y - 44, 4, crystal.x, y - 44, 140);
        halo.addColorStop(0, `rgba(255,217,138,${glow * 0.5})`);
        halo.addColorStop(1, 'rgba(255,217,138,0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(crystal.x, y - 44, 140, 0, Math.PI * 2);
        ctx.fill();
        // A crystal grove, not a sprout: seven shards in gold
        // and teal, the tallest a rover-height and a half.
        const shards = [
          [0, 118, 27, '255,217,138'], [-44, 78, 19, '127,232,210'], [44, 88, 21, '255,217,138'],
          [-78, 48, 13, '255,217,138'], [80, 54, 14, '127,232,210'], [-18, 58, 12, '255,240,200'],
          [20, 66, 13, '255,217,138'],
        ];
        for (const [offset, height, half, rgb] of shards) {
          ctx.fillStyle = `rgba(${rgb},${glow})`;
          ctx.beginPath();
          ctx.moveTo(crystal.x + offset, y - height);
          ctx.lineTo(crystal.x + offset + half, y);
          ctx.lineTo(crystal.x + offset - half, y);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.beginPath();
          ctx.moveTo(crystal.x + offset, y - height);
          ctx.lineTo(crystal.x + offset + half * 0.4, y - height * 0.3);
          ctx.lineTo(crystal.x + offset - half * 0.4, y - height * 0.3);
          ctx.closePath();
          ctx.fill();
        }
        // Sparkles drift off the grove so the field feels alive.
        ctx.fillStyle = 'rgba(255,240,200,0.9)';
        for (let spark = 0; spark < 4; spark++) {
          const sparkY = y - 30 - ((time * 26 + spark * 37 + crystal.x) % 110);
          const sparkX = crystal.x + Math.sin(time * 2 + spark * 2.1) * 34;
          ctx.fillRect(sparkX, sparkY, 3, 3);
        }
      }
      const survey = roverSurveyTarget(rover);
      if (survey) {
        const sy = terrainHeight(system, survey.crystal.x) + 60;
        ctx.strokeStyle = 'rgba(127,212,255,0.35)';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(survey.crystal.x, sy - 52, 88, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#7fd4ff';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(survey.crystal.x, sy - 52, 88, -Math.PI / 2, -Math.PI / 2 + survey.progress * Math.PI * 2);
        ctx.stroke();
        drawLabelPill(
          `SURVEY ${Math.round(survey.progress * 100)}%`,
          survey.crystal.x, sy - 162, '#bfeaff', '700 15px Georgia, serif',
        );
      }
      for (const puff of rover.dust) {
        ctx.globalAlpha = puff.ttl;
        ctx.fillStyle = puff.vent ? '#ff9a5e' : '#c9b896';
        ctx.beginPath();
        ctx.arc(puff.x, puff.y + 58, puff.vent ? 7 : 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    const landerY = terrainHeight(system, 640) + 60;
    ctx.save();
    ctx.translate(640, landerY);
    ctx.scale(1.75, 1.75);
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
      ctx.scale(rover.facing * 2.3, 2.3);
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
    // The surface title yields to a live banner (a sample seal,
    // an artifact find): one headline at a time.
    if (!state.banner) {
      ctx.font = '700 34px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f3d98b';
      ctx.fillText(`Surface of ${system.name}`, VIEW_W / 2, 168);
      ctx.font = '19px Georgia, serif';
      ctx.fillStyle = '#e8e4d8';
      ctx.fillText(rover ? 'Drive the rover to the glowing crystals' : 'Surface survey', VIEW_W / 2, 202);
    }
  }

  return {
    draw(state, dt) {
      time += dt;
      if (state.ship.landedAt) {
        drawSurface(state);
        return;
      }
      const cam = cameraFor(state.ship);
      // Pirate hits rattle the frame: the camera kicks a few
      // pixels and settles, scaled by the blow.
      if (state.shake > 0) {
        const kick = state.shake * 9;
        cam.x += (Math.random() - 0.5) * 2 * kick;
        cam.y += (Math.random() - 0.5) * 2 * kick;
        state.shake = Math.max(0, state.shake - dt * 2.4);
      }
      state.camera = cam;
      refreshAvoidDiscs(state, cam);
      drawBackdrop(cam);
      drawRegions(state, cam);
      stepAmbientComets(dt);
      for (const belt of state.belts) {
        for (const rock of belt.rocks) {
          const mining = state.scanner.mining === rock ? state.scanner.mineProgress : 0;
          drawRock(rock, cam, mining);
        }
      }
      for (const system of state.systems) {
        const inScanRange = Math.hypot(system.x - state.ship.x, system.y - state.ship.y) < state.scanner.range;
        drawSystem(system, cam, inScanRange || system.charted || system.revealed);
      }
      drawWrecks(state, cam);
      drawRelays(state, cam);
      drawPods(state, cam);
      drawDistress(state, cam);
      drawHaulers(state, cam);
      drawScanRing(state, cam);
      drawShipTrail(state.ship, cam);
      drawCombat(state, cam);
      drawGuardian(state, cam);
      emitThrust(state.ship);
      drawParticles(cam, dt);
      drawShip(state.ship, cam);
      drawBurst(state, cam, dt);
      drawTargetArrow(state, cam);
      drawStormOverlay(state);
    },
  };
}
