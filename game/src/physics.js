// Newtonian 2D spaceflight physics, gravity wells, slingshot detection, particle trails, and trajectory prediction.

import { SHIP_CFG } from './config.js';
import { clamp, dist } from './rng.js';

export function createShip() {
  return {
    x: -145,
    y: 120,
    vx: 16,
    vy: -24,
    angle: -2.15,
    fuel: SHIP_CFG.fuelMax,
    hull: SHIP_CFG.hullMax,
    thrusting: false,
    braking: false,
    invuln: 0,
    slingshotCooldown: 0,
    slingshotFlash: 0,
    trail: [], // [{ x, y, life, thrust }]
    particles: [], // exhaust and spark particles
    trailAcc: 0,
  };
}

function gravityAccelAt(x, y, sector) {
  let ax = 0;
  let ay = 0;
  const star = sector.star;
  const sdx = star.x - x;
  const sdy = star.y - y;
  const sd2 = sdx * sdx + sdy * sdy + 4200;
  const sd = Math.sqrt(sd2);
  const sf = (SHIP_CFG.gravityG * star.gravity) / (sd2 * sd);
  ax += sdx * sf;
  ay += sdy * sf;

  for (const b of sector.bodies) {
    if (b.gravity <= 0.3) continue;
    const dx = b.x - x;
    const dy = b.y - y;
    const d2 = dx * dx + dy * dy + 2400;
    const d = Math.sqrt(d2);
    if (d > 420) continue;
    const f = (SHIP_CFG.gravityG * 0.38 * b.gravity) / (d2 * d);
    ax += dx * f;
    ay += dy * f;
  }
  return { ax, ay };
}

/** Advance starship physics by dt seconds; returns gameplay events { slingshot, damaged, outOfFuel }. */
export function stepShip(ship, sector, input, upgrades, dt) {
  const events = { slingshot: null, damaged: 0 };

  if (ship.invuln > 0) ship.invuln = Math.max(0, ship.invuln - dt);
  if (ship.slingshotCooldown > 0) ship.slingshotCooldown = Math.max(0, ship.slingshotCooldown - dt);
  if (ship.slingshotFlash > 0) ship.slingshotFlash = Math.max(0, ship.slingshotFlash - dt);

  // Steering: keyboard turn or mouse aim target
  let turn = 0;
  if (input.left) turn -= 1;
  if (input.right) turn += 1;
  if (turn !== 0) {
    ship.angle += turn * SHIP_CFG.turnSpeed * dt;
  } else if (input.aimAngle !== null) {
    let diff = input.aimAngle - ship.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const step = SHIP_CFG.turnSpeed * 1.25 * dt;
    ship.angle += Math.abs(diff) <= step ? diff : Math.sign(diff) * step;
  }

  const thrustMult = upgrades.ionVanes ? 1.22 : 1.0;
  const burnMult = upgrades.cryoScoop ? 0.78 : 1.0;
  const canBurn = ship.fuel > 0.05;

  ship.thrusting = Boolean(input.thrust && canBurn);
  ship.braking = Boolean(input.brake && canBurn && !ship.thrusting);

  const cos = Math.cos(ship.angle);
  const sin = Math.sin(ship.angle);

  if (ship.thrusting) {
    const accel = SHIP_CFG.thrustAccel * thrustMult;
    ship.vx += cos * accel * dt;
    ship.vy += sin * accel * dt;
    ship.fuel = Math.max(0, ship.fuel - SHIP_CFG.fuelBurnPerSec * burnMult * dt);
    // Emit ion exhaust particles
    for (let i = 0; i < 2; i += 1) {
      const spread = (Math.random() - 0.5) * 0.42;
      const spd = 110 + Math.random() * 90;
      ship.particles.push({
        x: ship.x - cos * 15,
        y: ship.y - sin * 15,
        vx: ship.vx - Math.cos(ship.angle + spread) * spd,
        vy: ship.vy - Math.sin(ship.angle + spread) * spd,
        life: 0.36 + Math.random() * 0.22,
        maxLife: 0.58,
        size: 2.6 + Math.random() * 2.2,
        color: upgrades.ionVanes ? '#f4b860' : '#5be7ff',
      });
    }
  } else if (ship.braking) {
    const spd = Math.hypot(ship.vx, ship.vy);
    if (spd > 4) {
      const decel = SHIP_CFG.retroAccel * dt;
      const ratio = Math.max(0, (spd - decel) / spd);
      ship.vx *= ratio;
      ship.vy *= ratio;
      ship.fuel = Math.max(0, ship.fuel - SHIP_CFG.retroBurnPerSec * burnMult * dt);
    } else {
      ship.vx *= 0.85;
      ship.vy *= 0.85;
    }
  }

  // Gravity & subtle linear drift drag
  const { ax, ay } = gravityAccelAt(ship.x, ship.y, sector);
  ship.vx += ax * dt;
  ship.vy += ay * dt;
  const damp = Math.exp(-SHIP_CFG.linearDrag * dt);
  ship.vx *= damp;
  ship.vy *= damp;

  const spd = Math.hypot(ship.vx, ship.vy);
  const maxSpd = SHIP_CFG.maxSpeed * (upgrades.ionVanes ? 1.15 : 1.0);
  if (spd > maxSpd) {
    ship.vx = (ship.vx / spd) * maxSpd;
    ship.vy = (ship.vy / spd) * maxSpd;
  }

  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;

  // Soft sector boundary containment
  const hw = sector.worldHalfW;
  const hh = sector.worldHalfH;
  if (ship.x < -hw) { ship.x = -hw; ship.vx = Math.abs(ship.vx) * 0.45; }
  if (ship.x > hw) { ship.x = hw; ship.vx = -Math.abs(ship.vx) * 0.45; }
  if (ship.y < -hh) { ship.y = -hh; ship.vy = Math.abs(ship.vy) * 0.45; }
  if (ship.y > hh) { ship.y = hh; ship.vy = -Math.abs(ship.vy) * 0.45; }

  // Breadcrumb drift trail
  ship.trailAcc += dt;
  if (ship.trailAcc >= 0.05) {
    ship.trailAcc = 0;
    ship.trail.push({ x: ship.x, y: ship.y, life: 2.2, maxLife: 2.2, thrust: ship.thrusting });
    if (ship.trail.length > 72) ship.trail.shift();
  }
  for (let i = ship.trail.length - 1; i >= 0; i -= 1) {
    ship.trail[i].life -= dt;
    if (ship.trail[i].life <= 0) ship.trail.splice(i, 1);
  }
  for (let i = ship.particles.length - 1; i >= 0; i -= 1) {
    const p = ship.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) ship.particles.splice(i, 1);
  }

  // Update orbital moons, asteroid drift, and check gravity slingshot / collisions
  const dmgMult = upgrades.gravitonHull ? 0.6 : 1.0;

  // Star solar corona burn check
  const starDist = dist(ship.x, ship.y, sector.star.x, sector.star.y);
  if (starDist < sector.star.radius + 20 && ship.invuln <= 0) {
    const dmg = Math.round(14 * dmgMult);
    ship.hull = Math.max(0, ship.hull - dmg);
    ship.invuln = 1.0;
    events.damaged = dmg;
    const nx = (ship.x - sector.star.x) / Math.max(1, starDist);
    const ny = (ship.y - sector.star.y) / Math.max(1, starDist);
    ship.vx = nx * 165;
    ship.vy = ny * 165;
  }

  for (const b of sector.bodies) {
    if (b.hasMoon) b.moonAngle += dt * 0.42;
    if (b.pingGlow > 0) b.pingGlow = Math.max(0, b.pingGlow - dt * 0.9);
    const d = dist(ship.x, ship.y, b.x, b.y);
    // Gravity slingshot skim bonus near heavy bodies
    if (
      b.gravity >= 0.95 &&
      d > b.radius + 12 &&
      d < b.radius + 68 &&
      spd >= SHIP_CFG.slingshotMinSpeed &&
      ship.slingshotCooldown <= 0
    ) {
      ship.slingshotCooldown = 8.5;
      ship.slingshotFlash = 1.8;
      const boost = upgrades.ionVanes ? 1.18 : 1.1;
      ship.vx *= boost;
      ship.vy *= boost;
      ship.fuel = Math.min(SHIP_CFG.fuelMax, ship.fuel + 4);
      events.slingshot = b.name;
    }
    // Gentle bounce if brushing planet surface sphere
    if (d < b.radius + SHIP_CFG.radius * 0.7) {
      const nx = (ship.x - b.x) / Math.max(1, d);
      const ny = (ship.y - b.y) / Math.max(1, d);
      ship.x = b.x + nx * (b.radius + SHIP_CFG.radius * 0.8);
      ship.y = b.y + ny * (b.radius + SHIP_CFG.radius * 0.8);
      ship.vx *= 0.35;
      ship.vy *= 0.35;
    }
  }

  for (const a of sector.asteroids) {
    a.angle += a.spin * dt;
    a.x += a.vx * dt;
    a.y += a.vy * dt;
    if (a.x < -hw) a.x = hw;
    if (a.x > hw) a.x = -hw;
    if (a.y < -hh) a.y = hh;
    if (a.y > hh) a.y = -hh;
    const d = dist(ship.x, ship.y, a.x, a.y);
    if (d < a.radius + SHIP_CFG.radius - 2 && ship.invuln <= 0) {
      const dmg = Math.round(10 * dmgMult);
      ship.hull = Math.max(0, ship.hull - dmg);
      ship.invuln = 0.85;
      events.damaged = dmg;
      const nx = (ship.x - a.x) / Math.max(1, d);
      const ny = (ship.y - a.y) / Math.max(1, d);
      ship.vx += nx * 120;
      ship.vy += ny * 120;
      for (let i = 0; i < 8; i += 1) {
        const ang = Math.random() * Math.PI * 2;
        const s = 60 + Math.random() * 90;
        ship.particles.push({
          x: ship.x,
          y: ship.y,
          vx: Math.cos(ang) * s,
          vy: Math.sin(ang) * s,
          life: 0.4,
          maxLife: 0.4,
          size: 2.5,
          color: '#ff6b6b',
        });
      }
    }
  }

  return events;
}

/** Predict future orbital arc positions for HUD trajectory indicator. */
export function predictTrajectory(ship, sector, steps = 22) {
  const pts = [];
  let px = ship.x;
  let py = ship.y;
  let vx = ship.vx;
  let vy = ship.vy;
  const h = 0.08;
  for (let i = 0; i < steps; i += 1) {
    const { ax, ay } = gravityAccelAt(px, py, sector);
    vx += ax * h;
    vy += ay * h;
    const damp = Math.exp(-SHIP_CFG.linearDrag * h);
    vx *= damp;
    vy *= damp;
    px += vx * h;
    py += vy * h;
    pts.push({ x: px, y: py });
  }
  return pts;
}
