// Playable planetary surface rover expedition: procedural biome heightmap, wheel tracks, sonar, and POI harvesting.

import { ROVER_CFG, SHIP_CFG, UPGRADES } from './config.js';
import { addLogEntry, showDiscoveryToast } from './logbook.js';
import { clamp, dist, fbm2D, mulberry32 } from './rng.js';

const GRID_COLS = 66;
const GRID_ROWS = 41;

function buildTerrainGrid(body, seed) {
  const heights = new Float32Array(GRID_COLS * GRID_ROWS);
  const offset = seed * 0.37 + body.name.length * 13.7;
  for (let gy = 0; gy < GRID_ROWS; gy += 1) {
    for (let gx = 0; gx < GRID_COLS; gx += 1) {
      const nx = gx / 11 + offset;
      const ny = gy / 11 + offset * 0.7;
      let h = fbm2D(nx, ny, seed, 4);
      if (body.biome === 'volcanic') {
        const crater = Math.hypot((gx - 42) / 14, (gy - 16) / 10);
        if (crater < 1.1) h -= Math.cos(crater * 1.3) * 0.25;
      } else if (body.biome === 'crystal') {
        h = Math.abs(h - 0.5) * 1.65 + 0.18;
      }
      heights[gy * GRID_COLS + gx] = clamp(h, 0.05, 0.98);
    }
  }
  return { cols: GRID_COLS, rows: GRID_ROWS, heights };
}

function makeSurfacePois(body, rand) {
  const w = ROVER_CFG.width;
  const h = ROVER_CFG.height;
  const pois = [
    {
      id: 'poi-fuel',
      kind: 'fuel',
      title: body.biome === 'cryo' ? 'Cryo-Vent Geyser' : body.biome === 'volcanic' ? 'Thermal Magma Vent' : 'Solar Condensate Well',
      badge: `+${body.fuelYield || 24} FUEL`,
      x: w * (0.28 + rand() * 0.14),
      y: h * (0.24 + rand() * 0.18),
      collected: false,
      revealed: false,
    },
    {
      id: 'poi-relic',
      kind: 'relic',
      title: body.discoveryTitle,
      badge: body.relicName || 'ANCIENT RELIC',
      x: w * (0.68 + rand() * 0.14),
      y: h * (0.22 + rand() * 0.2),
      collected: false,
      revealed: false,
    },
    {
      id: 'poi-data',
      kind: 'data',
      title: body.upgradeKey ? UPGRADES[body.upgradeKey].name : 'Survey Telemetry Beacon',
      badge: body.upgradeKey ? UPGRADES[body.upgradeKey].short : '+15 HULL / CHART',
      x: w * (0.64 + rand() * 0.16),
      y: h * (0.66 + rand() * 0.14),
      collected: false,
      revealed: false,
    },
  ];
  return pois;
}

/** Enter surface exploration mode on a landable planet. */
export function createSurfaceSession(body, seed) {
  const rand = mulberry32(seed + body.name.length * 91);
  const pad = { x: ROVER_CFG.width * 0.22, y: ROVER_CFG.height * 0.72 };
  return {
    body,
    terrain: buildTerrainGrid(body, seed + body.radius),
    pad,
    rover: {
      x: pad.x + 38,
      y: pad.y - 12,
      angle: -0.58,
      speed: 0,
      wheelPhase: 0,
      oxygen: ROVER_CFG.oxygenMax,
      tracks: [],
      trackAcc: 0,
      dust: [],
    },
    pois: makeSurfacePois(body, rand),
    sonarWaves: [],
    sonarCooldown: 0,
    harvestedFuel: 0,
    harvestedHull: 0,
    foundRelic: body.relicCollected,
    foundUpgrade: false,
  };
}

export function fireSurfaceSonar(surface, upgrades) {
  if (surface.sonarCooldown > 0) return false;
  const maxR = ROVER_CFG.sonarRadius * (upgrades.spectralArray ? 1.4 : 1.0);
  surface.sonarWaves.push({
    x: surface.rover.x,
    y: surface.rover.y,
    radius: 16,
    maxRadius: maxR,
  });
  surface.sonarCooldown = 0.6;
  return true;
}

/** Harvest nearby POI on planet surface; returns { harvested, returnTriggered }. */
export function interactSurface(state) {
  const s = state.surface;
  if (!s) return { harvested: null, returnTriggered: false };
  const r = s.rover;

  // Return to orbit if at lander pad
  if (dist(r.x, r.y, s.pad.x, s.pad.y) <= ROVER_CFG.interactRadius + 8) {
    return { harvested: null, returnTriggered: true };
  }

  for (const p of s.pois) {
    if (p.collected) continue;
    if (dist(r.x, r.y, p.x, p.y) <= ROVER_CFG.interactRadius) {
      p.collected = true;
      p.revealed = true;
      if (p.kind === 'fuel') {
        const gain = s.body.fuelYield || 24;
        state.ship.fuel = Math.min(SHIP_CFG.fuelMax, state.ship.fuel + gain);
        s.harvestedFuel += gain;
        state.logbook.score += 180;
        addLogEntry(state.logbook, state.elapsed, p.title, s.body.name.toUpperCase(), `Extracted +${gain} Deuterium Fuel`, 'cyan');
        showDiscoveryToast(state.logbook, p.title, `Extracted +${gain} Fuel on ${s.body.name}`, s.body.biome, 3.8);
      } else if (p.kind === 'relic') {
        s.foundRelic = true;
        if (!s.body.relicCollected) {
          s.body.relicCollected = true;
          state.logbook.relics.push(s.body.relicName || p.title);
        }
        s.body.surfaceCleared = true;
        state.logbook.score += s.body.id === 'ark-vault' ? 1200 : 420;
        addLogEntry(state.logbook, state.elapsed, s.body.discoveryTitle, 'RELIC', s.body.discoveryEffect, 'emerald');
        showDiscoveryToast(state.logbook, s.body.discoveryTitle, s.body.discoveryEffect, s.body.biome, 4.5);
      } else if (p.kind === 'data') {
        s.foundUpgrade = true;
        if (s.body.upgradeKey) {
          state.upgrades[s.body.upgradeKey] = true;
          const upg = UPGRADES[s.body.upgradeKey];
          state.logbook.score += 320;
          addLogEntry(state.logbook, state.elapsed, `${upg.name} Online`, 'UPGRADE', upg.effect, 'amber');
          showDiscoveryToast(state.logbook, `${upg.name} Installed`, upg.effect, s.body.biome, 4.2);
        } else {
          const hullGain = s.body.hullYield || 18;
          state.ship.hull = Math.min(SHIP_CFG.hullMax, state.ship.hull + hullGain);
          s.harvestedHull += hullGain;
          state.logbook.score += 220;
          addLogEntry(state.logbook, state.elapsed, p.title, 'SURVEY', `+${hullGain} Hull Repair & Surface Chart`, 'emerald');
          showDiscoveryToast(state.logbook, p.title, `+${hullGain} Hull restored & terrain mapped`, s.body.biome, 3.8);
        }
      }
      return { harvested: p, returnTriggered: false };
    }
  }
  return { harvested: null, returnTriggered: false };
}

export function stepSurface(state, input, dt) {
  const s = state.surface;
  if (!s) return { o2Empty: false };
  const r = s.rover;

  r.oxygen = Math.max(0, r.oxygen - ROVER_CFG.oxygenDrainPerSec * dt);
  if (s.sonarCooldown > 0) s.sonarCooldown = Math.max(0, s.sonarCooldown - dt);

  let turn = 0;
  if (input.left) turn -= 1;
  if (input.right) turn += 1;
  let throttle = 0;
  if (input.thrust) throttle += 1;
  if (input.brake) throttle -= 0.6;

  // Support pointer target drive on surface
  if (turn === 0 && throttle === 0 && input.aimAngle !== null && input.pointerDrive) {
    let diff = input.aimAngle - r.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const step = ROVER_CFG.turnSpeed * 1.4 * dt;
    r.angle += Math.abs(diff) <= step ? diff : Math.sign(diff) * step;
    throttle = 1;
  } else {
    r.angle += turn * ROVER_CFG.turnSpeed * dt;
  }

  const targetSpd = throttle >= 0 ? throttle * ROVER_CFG.speed : throttle * ROVER_CFG.reverseSpeed;
  r.speed += (targetSpd - r.speed) * Math.min(1, dt * 8);
  r.wheelPhase += r.speed * dt * 0.14;

  const prevX = r.x;
  const prevY = r.y;
  r.x = clamp(r.x + Math.cos(r.angle) * r.speed * dt, 36, ROVER_CFG.width - 36);
  r.y = clamp(r.y + Math.sin(r.angle) * r.speed * dt, 48, ROVER_CFG.height - 48);

  if (Math.hypot(r.x - prevX, r.y - prevY) > 0.2) {
    r.trackAcc += Math.hypot(r.x - prevX, r.y - prevY);
    if (r.trackAcc >= 10) {
      r.trackAcc = 0;
      const nx = -Math.sin(r.angle) * 7;
      const ny = Math.cos(r.angle) * 7;
      r.tracks.push({ x1: r.x + nx, y1: r.y + ny, x2: r.x - nx, y2: r.y - ny, life: 18 });
      if (r.tracks.length > 140) r.tracks.shift();
      r.dust.push({
        x: r.x - Math.cos(r.angle) * 14,
        y: r.y - Math.sin(r.angle) * 14,
        vx: (Math.random() - 0.5) * 18,
        vy: (Math.random() - 0.5) * 18,
        life: 0.5,
        maxLife: 0.5,
      });
    }
  }

  for (let i = r.dust.length - 1; i >= 0; i -= 1) {
    const p = r.dust[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) r.dust.splice(i, 1);
  }

  for (let i = s.sonarWaves.length - 1; i >= 0; i -= 1) {
    const w = s.sonarWaves[i];
    w.radius += ROVER_CFG.sonarSpeed * dt;
    for (const p of s.pois) {
      if (!p.revealed && dist(w.x, w.y, p.x, p.y) <= w.radius) {
        p.revealed = true;
      }
    }
    if (w.radius >= w.maxRadius) s.sonarWaves.splice(i, 1);
  }

  // Auto-reveal within short visual headlight range
  for (const p of s.pois) {
    if (!p.revealed && dist(r.x, r.y, p.x, p.y) <= 135) p.revealed = true;
  }

  return { o2Empty: r.oxygen <= 0 };
}
