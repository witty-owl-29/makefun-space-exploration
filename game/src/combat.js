// Hazards: pirate drones hunt the far lanes where the charting pays
// best, asteroid belts punish a careless line, and the warded
// anomaly keeps a guardian — a ringed construct that orbits its
// relic, answers fire with spreads, and bars the scan until it is
// driven off. The ship answers with a nose cannon (mouse click or
// Space), a shield that drinks the first hits, and a hull that
// remembers the rest until a dock repairs it. Running is always an
// option; so is standing and fighting.

import { HOME_X, HOME_Y } from './world.js';
import { addCargo, damageShip, shipSpeed } from './ship.js';

const DRONE_RANGE = 900;
const DRONE_FIRE_RANGE = 420;
const BULLET_SPEED = 620;
const BULLET_LIFE = 1.1;

export function createCombat() {
  return { drones: [], bullets: [], explosions: [], spawnTimer: 8, guardian: null };
}

const GUARDIAN_WAKE_RANGE = 640;
const GUARDIAN_ORBIT = 150;
const GUARDIAN_HP = 18;

// The guardian wakes when the ship closes on its ward and holds an
// orbit around the anomaly, strafing to keep its rings between the
// cannon and the relic. Below half strength it enrages: tighter
// orbit, faster spreads. Driving it off drops the ward for good.
function stepGuardian(state, combat, dt) {
  const ship = state.ship;
  const warded = state.systems.find((s) => s.warded && !s.guardianDown);
  if (!warded) {
    combat.guardian = null;
    return;
  }
  const distToWard = Math.hypot(ship.x - warded.x, ship.y - warded.y);
  if (!combat.guardian) {
    if (distToWard > GUARDIAN_WAKE_RANGE || ship.landedAt || ship.dockedAt) return;
    combat.guardian = {
      x: warded.x + GUARDIAN_ORBIT,
      y: warded.y,
      vx: 0,
      vy: 0,
      hp: GUARDIAN_HP,
      maxHp: GUARDIAN_HP,
      orbitAngle: 0,
      fireTimer: 1.4,
      spin: 0,
      enraged: false,
    };
    state.banner = {
      title: '⚠ The Warden wakes',
      detail: 'A guardian bars this relic — drive it off to drop the ward',
      ttl: 3.2,
    };
    state.audio.alarm();
    return;
  }
  const guardian = combat.guardian;
  guardian.spin += dt * (guardian.enraged ? 3.2 : 1.6);
  guardian.enraged = guardian.hp <= guardian.maxHp / 2;
  const orbit = guardian.enraged ? 105 : GUARDIAN_ORBIT;
  guardian.orbitAngle += dt * (guardian.enraged ? 1.15 : 0.7);
  const anchorX = warded.x + Math.cos(guardian.orbitAngle) * orbit;
  const anchorY = warded.y + Math.sin(guardian.orbitAngle) * orbit;
  guardian.vx += (anchorX - guardian.x) * 2.6 * dt;
  guardian.vy += (anchorY - guardian.y) * 2.6 * dt;
  guardian.vx *= Math.max(0, 1 - 1.8 * dt);
  guardian.vy *= Math.max(0, 1 - 1.8 * dt);
  guardian.x += guardian.vx * dt;
  guardian.y += guardian.vy * dt;
  const dx = ship.x - guardian.x;
  const dy = ship.y - guardian.y;
  const dist = Math.hypot(dx, dy) || 1;
  guardian.fireTimer -= dt;
  if (dist < 560 && guardian.fireTimer <= 0 && !ship.dockedAt && !ship.landedAt) {
    guardian.fireTimer = guardian.enraged ? 0.85 : 1.5;
    const base = Math.atan2(dy, dx);
    const spread = guardian.enraged ? [-0.16, 0, 0.16] : [0];
    for (const offset of spread) {
      combat.bullets.push({
        x: guardian.x,
        y: guardian.y,
        vx: Math.cos(base + offset) * 420,
        vy: Math.sin(base + offset) * 420,
        ttl: BULLET_LIFE,
        friendly: false,
        damage: 7,
      });
    }
    state.audio.enemyShoot();
  }
  if (dist < 52) {
    const hurt = damageShip(ship, 12);
    state.shake = Math.max(state.shake || 0, hurt > 0 ? 0.6 : 0.3);
    ship.vx += (dx / dist) * 160;
    ship.vy += (dy / dist) * 160;
    state.audio.hit();
  }
}

function breakWard(state, combat, warded) {
  warded.guardianDown = true;
  combat.guardian = null;
  explode(combat, warded.x, warded.y, true);
  state.credits += 120;
  const gotRelic = addCargo(state.ship, 'artifact', 1) > 0;
  if (gotRelic) state.relics = (state.relics || 0) + 1;
  state.log.unshift({
    title: 'The Warden is driven off',
    detail: `Ward broken over ${warded.name} · +120 cr${gotRelic ? ' · warded relic recovered' : ' · hold full — relic left in the vault'}`,
    day: state.day,
  });
  state.log = state.log.slice(0, 7);
  state.banner = {
    title: '✦ Ward broken',
    detail: `${warded.name} is open — scan it for the deep chart`,
    ttl: 3.4,
  };
  state.audio.explosion();
  state.shake = Math.max(state.shake || 0, 0.5);
}

function spawnDrone(state, combat) {
  const ship = state.ship;
  const angle = Math.random() * Math.PI * 2;
  const dist = 620 + Math.random() * 200;
  const hp = 3 + Math.floor(Math.random() * 2);
  combat.drones.push({
    x: ship.x + Math.cos(angle) * dist,
    y: ship.y + Math.sin(angle) * dist,
    vx: 0,
    vy: 0,
    hp,
    maxHp: hp,
    fireTimer: 1 + Math.random(),
    wobble: Math.random() * Math.PI * 2,
  });
}

export function firePlayerShot(state, combat) {
  const ship = state.ship;
  if (ship.fireCooldown > 0 || ship.landedAt || ship.dockedAt) return false;
  ship.fireCooldown = 0.22;
  combat.bullets.push({
    x: ship.x + Math.cos(ship.angle) * 30,
    y: ship.y + Math.sin(ship.angle) * 30,
    vx: Math.cos(ship.angle) * BULLET_SPEED + ship.vx * 0.4,
    vy: Math.sin(ship.angle) * BULLET_SPEED + ship.vy * 0.4,
    ttl: BULLET_LIFE,
    friendly: true,
    damage: ship.weaponDamage,
  });
  state.audio.shoot();
  return true;
}

function explode(combat, x, y, big) {
  combat.explosions.push({ x, y, ttl: big ? 0.8 : 0.45, big });
}

function stepDrones(state, combat, dt) {
  const ship = state.ship;
  for (let i = combat.drones.length - 1; i >= 0; i--) {
    const drone = combat.drones[i];
    const dx = ship.x - drone.x;
    const dy = ship.y - drone.y;
    const dist = Math.hypot(dx, dy);
    drone.wobble += dt * 3;
    if (dist > DRONE_RANGE * 1.6) {
      combat.drones.splice(i, 1);
      continue;
    }
    const want = dist > 240 ? 1 : dist < 150 ? -0.7 : 0;
    const strafe = Math.sin(drone.wobble) * 0.6;
    drone.vx += ((dx / dist) * want + (-dy / dist) * strafe) * 190 * dt;
    drone.vy += ((dy / dist) * want + (dx / dist) * strafe) * 190 * dt;
    drone.vx *= Math.max(0, 1 - 1.1 * dt);
    drone.vy *= Math.max(0, 1 - 1.1 * dt);
    drone.x += drone.vx * dt;
    drone.y += drone.vy * dt;
    drone.fireTimer -= dt;
    if (dist < DRONE_FIRE_RANGE && drone.fireTimer <= 0 && !ship.dockedAt) {
      drone.fireTimer = 1.1 + Math.random() * 0.7;
      combat.bullets.push({
        x: drone.x,
        y: drone.y,
        vx: (dx / dist) * 380,
        vy: (dy / dist) * 380,
        ttl: BULLET_LIFE,
        friendly: false,
        damage: 6,
      });
      state.audio.enemyShoot();
    }
    if (dist < 34) {
      const hurt = damageShip(ship, 10);
      state.shake = Math.max(state.shake || 0, hurt > 0 ? 0.55 : 0.3);
      explode(combat, drone.x, drone.y, false);
      combat.drones.splice(i, 1);
      state.audio.hit();
    }
  }
}

function stepBullets(state, combat, dt) {
  const ship = state.ship;
  for (let i = combat.bullets.length - 1; i >= 0; i--) {
    const bullet = combat.bullets[i];
    bullet.ttl -= dt;
    bullet.x += bullet.vx * dt;
    bullet.y += bullet.vy * dt;
    if (bullet.ttl <= 0) {
      combat.bullets.splice(i, 1);
      continue;
    }
    if (bullet.friendly) {
      let consumed = false;
      if (combat.guardian && Math.hypot(combat.guardian.x - bullet.x, combat.guardian.y - bullet.y) < 54) {
        combat.guardian.hp -= bullet.damage;
        consumed = true;
        if (combat.guardian.hp <= 0) {
          const warded = state.systems.find((s) => s.warded && !s.guardianDown);
          explode(combat, combat.guardian.x, combat.guardian.y, true);
          if (warded) breakWard(state, combat, warded);
          else combat.guardian = null;
        } else {
          state.audio.hit();
        }
      }
      for (let j = combat.drones.length - 1; j >= 0 && !consumed; j--) {
        const drone = combat.drones[j];
        if (Math.hypot(drone.x - bullet.x, drone.y - bullet.y) < 36) {
          drone.hp -= bullet.damage;
          consumed = true;
          if (drone.hp <= 0) {
            explode(combat, drone.x, drone.y, true);
            const salvage = 18 + Math.floor(Math.random() * 22);
            state.credits += salvage;
            const gotRelic = Math.random() < 0.35 && addCargo(ship, 'artifact', 1) > 0;
            if (gotRelic) state.relics = (state.relics || 0) + 1;
            state.log.unshift({
              title: 'Drone destroyed',
              detail: `Salvage +${salvage} cr${gotRelic ? ' · relic artifact recovered' : ''}`,
              day: state.day,
            });
            state.log = state.log.slice(0, 7);
            state.audio.explosion();
            combat.drones.splice(j, 1);
          } else {
            state.audio.hit();
          }
          break;
        }
      }
      if (consumed) combat.bullets.splice(i, 1);
    } else if (Math.hypot(ship.x - bullet.x, ship.y - bullet.y) < 22 && !ship.dockedAt && !ship.landedAt) {
      const hurt = damageShip(ship, bullet.damage);
      // A hit the shield drinks still rattles the frame; one that
      // bites the hull rattles it harder.
      state.shake = Math.max(state.shake || 0, hurt > 0 ? 0.5 : 0.28);
      explode(combat, bullet.x, bullet.y, false);
      state.audio.hit();
      combat.bullets.splice(i, 1);
    }
  }
  for (let i = combat.explosions.length - 1; i >= 0; i--) {
    combat.explosions[i].ttl -= dt;
    if (combat.explosions[i].ttl <= 0) combat.explosions.splice(i, 1);
  }
}

export function stepAsteroidCollisions(state, dt) {
  const ship = state.ship;
  if (ship.landedAt || ship.dockedAt) return;
  const speed = shipSpeed(ship);
  for (const belt of state.belts) {
    for (const rock of belt.rocks) {
      const dist = Math.hypot(rock.x - ship.x, rock.y - ship.y);
      if (dist < rock.r + 16) {
        const pushX = (ship.x - rock.x) / (dist || 1);
        const pushY = (ship.y - rock.y) / (dist || 1);
        ship.x = rock.x + pushX * (rock.r + 17);
        ship.y = rock.y + pushY * (rock.r + 17);
        ship.vx = pushX * Math.max(40, speed * 0.4);
        ship.vy = pushY * Math.max(40, speed * 0.4);
        if (speed > 55) {
          const hurt = damageShip(ship, Math.min(16, speed * 0.07));
          state.shake = Math.max(state.shake || 0, hurt > 0 ? 0.6 : 0.25);
          if (hurt > 0) {
            state.audio.crash();
            state.banner = {
              title: 'Asteroid strike',
              detail: `Hull −${Math.round(hurt)} — slow down in the belts`,
              ttl: 2.2,
            };
          }
        }
      }
    }
  }
  void dt;
}

export function mineNearestRock(state) {
  const ship = state.ship;
  let best = null;
  let bestDist = 130;
  for (const belt of state.belts) {
    for (const rock of belt.rocks) {
      if (rock.oreLeft <= 0) continue;
      const dist = Math.hypot(rock.x - ship.x, rock.y - ship.y);
      if (dist < bestDist) {
        best = rock;
        bestDist = dist;
      }
    }
  }
  return best;
}

export function stepCombat(state, combat, dt) {
  const ship = state.ship;
  const farFromHome = Math.hypot(ship.x - HOME_X, ship.y - HOME_Y);
  combat.spawnTimer -= dt;
  if (combat.spawnTimer <= 0) {
    combat.spawnTimer = 9 + Math.random() * 8;
    const cap = farFromHome > 2600 ? 3 : farFromHome > 1700 ? 2 : 0;
    if (combat.drones.length < cap && !ship.landedAt && !ship.dockedAt) {
      spawnDrone(state, combat);
      state.banner = {
        title: '⚠ Pirate drone closing',
        detail: 'Click or Space to fire — or burn away',
        ttl: 2.4,
      };
      state.audio.alarm();
    }
  }
  stepDrones(state, combat, dt);
  stepGuardian(state, combat, dt);
  stepBullets(state, combat, dt);
  stepAsteroidCollisions(state, dt);
  if (ship.hull <= 0 && !state.outcome) state.outcome = 'lost-hull';
}
