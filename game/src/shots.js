// Deterministic real-simulation scene staging for ?shot=cover|surface|starmap|debrief&seed=42.

import { SCREEN, STEP } from './config.js';
import { addLogEntry, showDiscoveryToast } from './logbook.js';
import { stepShip } from './physics.js';
import { claimOrbitalDiscovery, fireSpectralScan, stepScanner } from './scanner.js';
import { createSurfaceSession, fireSurfaceSonar, interactSurface, stepSurface } from './surface.js';

function steerToward(ship, tx, ty, thrust = true, brake = false) {
  const ang = Math.atan2(ty - ship.y, tx - ship.x);
  return { left: false, right: false, thrust, brake, aimAngle: ang, pointerDrive: thrust };
}

function advanceSpaceSteps(state, steps, targetX, targetY, thrust = true) {
  for (let i = 0; i < steps; i += 1) {
    const inp = steerToward(state.ship, targetX, targetY, thrust, false);
    const ev = stepShip(state.ship, state.universe.sectors[state.sectorIndex], inp, state.upgrades, STEP);
    if (ev.slingshot) {
      state.logbook.slingshots += 1;
      state.logbook.score += 150;
      addLogEntry(state.logbook, state.elapsed, `Slingshot: ${ev.slingshot}`, 'GRAVITY', '+4 Fuel & velocity boost', 'amber');
    }
    stepScanner(state.scanner, state.universe.sectors[state.sectorIndex], state.logbook, state.elapsed, STEP);
    state.elapsed += STEP;
  }
}

/** Configure a real, mid-action simulation frame matching the requested shot key. */
export function stageShotScene(shot, state) {
  const sec0 = state.universe.sectors[0];
  state.screen = SCREEN.SPACE;

  // Baseline journey into Inner Cradle toward Kestrel-IV & Veridian Giant
  const kestrel = sec0.bodies.find((b) => b.id === 'kestrel-iv');
  const relay = sec0.bodies.find((b) => b.id === 'relay-solis-02');
  const veridian = sec0.bodies.find((b) => b.id === 'veridian-ring');
  const cinder = sec0.bodies.find((b) => b.id === 'cinder-spire');

  state.targetBodyId = veridian.id;
  claimOrbitalDiscovery(state, relay);
  advanceSpaceSteps(state, 55, kestrel.x, kestrel.y, true);

  if (shot === 'cover') {
    // Frame 1: Cover — Ship banking cleanly past Solis-V toward ringed Veridian Giant with spectral wave
    state.elapsed = 12;
    state.ship.trail = [];
    state.ship.particles = [];
    state.ship.x = 18;
    state.ship.y = -24;
    state.ship.vx = 132;
    state.ship.vy = 42;
    state.ship.angle = 0.31;
    state.ship.fuel = 82;
    state.ship.hull = 96;
    state.targetBodyId = veridian.id;
    cinder.scanned = true;
    veridian.scanned = true;
    kestrel.scanned = true;
    addLogEntry(state.logbook, state.elapsed, 'Charted Veridian Giant', 'GAS GIANT', 'Hydrogen storms & ionized jetstream', 'cyan');
    advanceSpaceSteps(state, 36, veridian.x, veridian.y, true);
    fireSpectralScan(state.scanner, state.ship, state.upgrades, state.logbook, state.elapsed);
    for (let i = 0; i < 20; i += 1) {
      const inp = steerToward(state.ship, veridian.x, veridian.y, true, false);
      stepShip(state.ship, sec0, inp, state.upgrades, STEP);
      stepScanner(state.scanner, sec0, state.logbook, state.elapsed, STEP);
      state.elapsed += STEP;
    }
    state.logbook.toast = null;
    return;
  }

  if (shot === 'surface') {
    // Frame 2: Surface Rover Expedition on Kestrel-IV with tracks, sonar wave & Discovery Landed banner
    state.elapsed = 52;
    state.ship.x = kestrel.x + 28;
    state.ship.y = kestrel.y + 18;
    state.ship.fuel = 74;
    state.upgrades.ionVanes = true;
    state.logbook.surfacesExplored = 1;
    state.surface = createSurfaceSession(kestrel, state.universe.seed);
    state.screen = SCREEN.SURFACE;

    const poiFuel = state.surface.pois.find((p) => p.kind === 'fuel');
    const poiRelic = state.surface.pois.find((p) => p.kind === 'relic');
    for (const p of state.surface.pois) p.revealed = true;
    // Drive rover from pad -> fuel vent -> near relic with active sonar & DISCOVERY LANDED card
    for (let i = 0; i < 165; i += 1) {
      const target = i < 66 ? poiFuel : poiRelic;
      const ang = Math.atan2(target.y - state.surface.rover.y, target.x - state.surface.rover.x);
      stepSurface(state, { left: false, right: false, thrust: true, brake: false, aimAngle: ang, pointerDrive: true }, STEP);
      state.elapsed += STEP;
      if (i === 62) interactSurface(state);
      if (i === 138) fireSurfaceSonar(state.surface, state.upgrades);
    }
    showDiscoveryToast(state.logbook, kestrel.discoveryTitle, kestrel.discoveryEffect, kestrel.biome, 4.5);
    return;
  }

  if (shot === 'starmap') {
    // Frame 3: Sector 1 Amber Belt + Strategic 3-Sector Star Map route planner with 2 upgrades & 3 relics
    state.elapsed = 104;
    state.upgrades.cryoScoop = true;
    state.upgrades.ionVanes = true;
    kestrel.relicCollected = true;
    kestrel.visited = true;
    cinder.scanned = true;
    cinder.visited = true;
    veridian.visited = true;
    state.logbook.relics.push('Cryo-Brine Core', 'Basalt Magma Shard');
    state.logbook.surfacesExplored = 2;
    state.logbook.slingshots = 2;
    state.logbook.score = 1480;
    state.sectorIndex = 1;
    const sec1 = state.universe.sectors[1];
    const boreal = sec1.bodies.find((b) => b.id === 'boreal-ix');
    const ochre = sec1.bodies.find((b) => b.id === 'ochre-monolith');
    const beacon = sec1.bodies.find((b) => b.id === 'shattered-beacon');
    ochre.scanned = true;
    boreal.scanned = true;
    beacon.scanned = true;
    state.targetBodyId = boreal.id;
    state.ship.x = -210;
    state.ship.y = 85;
    state.ship.fuel = 68;
    state.ship.hull = 88;
    addLogEntry(state.logbook, state.elapsed, 'Transit Ring Cleared', 'AMBER BELT', 'Entered Aurelia-K orbital sector', 'amber');
    addLogEntry(state.logbook, state.elapsed + 12, 'Ion Drift Vanes Online', 'UPGRADE', '+22% thrust & slingshot boost', 'emerald');
    state.screen = SCREEN.STARMAP;
    state.logbook.toast = null;
    return;
  }

  if (shot === 'debrief') {
    // Frame 4: Sector 2 Abyssal Veil Pulsar & Vespera Anomaly + Ark Sanctuary & Glass Citadel cleanly framed
    state.elapsed = 198;
    state.upgrades.cryoScoop = true;
    state.upgrades.ionVanes = true;
    state.upgrades.spectralArray = true;
    state.upgrades.gravitonHull = true;
    state.sectorIndex = 2;
    const sec2 = state.universe.sectors[2];
    for (const b of sec2.bodies) b.scanned = true;
    const vespera = sec2.bodies.find((b) => b.id === 'vespera-singularity');
    const ark = sec2.bodies.find((b) => b.id === 'ark-vault');
    state.targetBodyId = ark.id;
    state.ship.trail = [];
    state.ship.particles = [];
    state.ship.x = 128;
    state.ship.y = 58;
    state.ship.vx = 96;
    state.ship.vy = 14;
    state.ship.angle = 0.20;
    state.ship.fuel = 64;
    state.ship.hull = 82;
    state.ship.slingshotFlash = 1.1;
    state.logbook.relics.push('Cryo-Brine Core', 'Basalt Magma Shard', 'Star-Dial Obelisk', 'Glacial Resonator', 'Prism Harmonic Key');
    state.logbook.surfacesExplored = 4;
    state.logbook.slingshots = 3;
    state.logbook.score = 2640;
    addLogEntry(state.logbook, state.elapsed, 'Quartz Spire Vault', 'RELIC', 'Harmonic Key & +32 Fuel secured', 'emerald');
    addLogEntry(state.logbook, state.elapsed + 8, 'Vespera Horizon Lock', 'ANOMALY', 'Approaching Ark Sanctuary relic', 'amber');
    advanceSpaceSteps(state, 18, ark.x, ark.y - 60, true);
    fireSpectralScan(state.scanner, state.ship, state.upgrades, state.logbook, state.elapsed);
    for (let i = 0; i < 16; i += 1) {
      const inp = steerToward(state.ship, ark.x, ark.y - 30, true, false);
      stepShip(state.ship, sec2, inp, state.upgrades, STEP);
      stepScanner(state.scanner, sec2, state.logbook, state.elapsed, STEP);
      state.elapsed += STEP;
    }
    state.logbook.toast = null;
  }
}
