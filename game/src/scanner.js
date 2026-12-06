// Spectral scan pulse, echo ripples, and discovery unlock logic that modifies ship capabilities.

import { SHIP_CFG, UPGRADES } from './config.js';
import { addLogEntry, showDiscoveryToast } from './logbook.js';
import { dist } from './rng.js';

export function createScanner() {
  return {
    waves: [], // { x, y, radius, maxRadius, speed, hitIds: Set<string> }
    echoes: [], // { x, y, label, tone, life, maxLife }
    cooldown: 0,
  };
}

export function fireSpectralScan(scanner, ship, upgrades, logbook, elapsedSeconds) {
  if (scanner.cooldown > 0) return false;
  const maxRadius = SHIP_CFG.baseScanRadius * (upgrades.spectralArray ? 1.4 : 1.0);
  scanner.waves.push({
    x: ship.x,
    y: ship.y,
    radius: 18,
    maxRadius,
    speed: SHIP_CFG.scanSpeed,
    hitIds: new Set(),
  });
  scanner.cooldown = 0.65;
  logbook.scansFired += 1;
  if (logbook.scansFired === 1) {
    addLogEntry(logbook, elapsedSeconds, 'Spectral Pulse Fired', 'SCANNER', 'Detecting nearby planetary signatures', 'cyan');
  }
  return true;
}

export function stepScanner(scanner, sector, logbook, elapsedSeconds, dt) {
  if (scanner.cooldown > 0) scanner.cooldown = Math.max(0, scanner.cooldown - dt);

  for (let i = scanner.waves.length - 1; i >= 0; i -= 1) {
    const w = scanner.waves[i];
    w.radius += w.speed * dt;
    for (const b of sector.bodies) {
      if (w.hitIds.has(b.id)) continue;
      const d = dist(w.x, w.y, b.x, b.y);
      if (d <= w.radius + b.radius * 0.5) {
        w.hitIds.add(b.id);
        b.pingGlow = 1.0;
        const newlyCharted = !b.scanned;
        b.scanned = true;
        scanner.echoes.push({
          x: b.x,
          y: b.y,
          radius: b.radius + 8,
          label: newlyCharted ? `NEW: ${b.name}` : b.name,
          life: 2.0,
          maxLife: 2.0,
        });
        if (newlyCharted) {
          logbook.score += 120;
          const tag = b.hasSurface ? 'LANDABLE' : b.kind.toUpperCase();
          addLogEntry(logbook, elapsedSeconds, `Charted ${b.name}`, tag, b.flavorText, 'cyan');
        }
      }
    }
    if (w.radius >= w.maxRadius) scanner.waves.splice(i, 1);
  }

  for (let i = scanner.echoes.length - 1; i >= 0; i -= 1) {
    scanner.echoes[i].life -= dt;
    if (scanner.echoes[i].life <= 0) scanner.echoes.splice(i, 1);
  }
}

/** Reveal cross-sector bodies unlocked by nav charts or beacons. */
function revealByIds(universe, ids) {
  if (!ids || ids.length === 0) return;
  const set = new Set(ids);
  for (const sec of universe.sectors) {
    for (const b of sec.bodies) {
      if (set.has(b.id)) b.scanned = true;
    }
  }
}

/** Apply orbital/relay/anomaly discovery rewards to ship, upgrades, and logbook. */
export function claimOrbitalDiscovery(state, body) {
  if (body.visited) return false;
  body.visited = true;
  body.scanned = true;

  if (body.fuelYield > 0 && !body.hasSurface) {
    state.ship.fuel = Math.min(SHIP_CFG.fuelMax, state.ship.fuel + body.fuelYield);
  }
  if (body.hullYield > 0 && !body.hasSurface) {
    state.ship.hull = Math.min(SHIP_CFG.hullMax, state.ship.hull + body.hullYield);
  }
  if (body.upgradeKey && !body.hasSurface) {
    state.upgrades[body.upgradeKey] = true;
  }
  if (body.revealIds?.length) {
    revealByIds(state.universe, body.revealIds);
  }
  if (body.relicName && !body.hasSurface && !body.relicCollected) {
    body.relicCollected = true;
    state.logbook.relics.push(body.relicName);
    state.logbook.score += body.id === 'vespera-singularity' ? 450 : 300;
  } else {
    state.logbook.score += 180;
  }

  if (!body.hasSurface) {
    const upgName = body.upgradeKey ? UPGRADES[body.upgradeKey].short : body.kind.toUpperCase();
    addLogEntry(state.logbook, state.elapsed, body.discoveryTitle, upgName, body.discoveryEffect, 'emerald');
    showDiscoveryToast(state.logbook, body.discoveryTitle, body.discoveryEffect, body.biome, 4.2);
  }
  return true;
}
