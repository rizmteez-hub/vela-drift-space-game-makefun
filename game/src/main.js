// Main entry loop connecting universe state, flight physics, spectral scanner, surface rover, audio, and UI.

import { createAudio } from './audio.js';
import { CYCLE_TOTAL_SECONDS, SCREEN, SHIP_CFG, STEP, VIEW } from './config.js';
import { createInput } from './input.js';
import { addLogEntry, createLogbook, showDiscoveryToast, stepLogbook } from './logbook.js';
import { createShip, predictTrajectory, stepShip } from './physics.js';
import { renderHud } from './renderHud.js';
import { renderSpaceScene } from './renderSpace.js';
import { renderSurfaceScene } from './renderSurface.js';
import { clamp, dist } from './rng.js';
import { claimOrbitalDiscovery, createScanner, fireSpectralScan, stepScanner } from './scanner.js';
import { stageShotScene } from './shots.js';
import { createSurfaceSession, fireSurfaceSonar, interactSurface, stepSurface } from './surface.js';
import { generateUniverse } from './universe.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const audio = createAudio();

const urlParams = new URLSearchParams(window.location.search);
const shotParam = urlParams.get('shot');
const seedParam = Number(urlParams.get('seed')) || 42;

let state = null;
let shotFrozen = Boolean(shotParam);
let lastTime = performance.now();
let acc = 0;

function wakeIfFrozen() {
  if (!shotFrozen) return;
  shotFrozen = false;
  lastTime = performance.now();
  acc = 0;
  requestAnimationFrame(loop);
}

function createGameState(seed = 42, showTitle = true) {
  return {
    universe: generateUniverse(seed),
    sectorIndex: 0,
    ship: createShip(),
    scanner: createScanner(),
    surface: null,
    logbook: createLogbook(),
    upgrades: {
      cryoScoop: false,
      spectralArray: false,
      ionVanes: false,
      gravitonHull: false,
    },
    targetBodyId: 'kestrel-iv',
    screen: showTitle ? SCREEN.TITLE : SCREEN.SPACE,
    elapsed: 0,
    endReason: '',
    audio,
  };
}

function findNearestInteractable() {
  if (!state || state.screen !== SCREEN.SPACE) return null;
  const sector = state.universe.sectors[state.sectorIndex];
  let best = null;
  let bestD = Infinity;
  for (const b of sector.bodies) {
    const d = dist(state.ship.x, state.ship.y, b.x, b.y);
    if (d <= b.radius + SHIP_CFG.interactMargin && d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

function handleInteract() {
  if (!state) return;
  audio.unlock();

  if (state.screen === SCREEN.SURFACE) {
    const res = interactSurface(state);
    if (res.harvested) {
      audio.playDiscovery();
      announce(`${res.harvested.title} harvested.`);
    } else if (res.returnTriggered) {
      state.surface = null;
      state.screen = SCREEN.SPACE;
      state.ship.vx = 0;
      state.ship.vy = 0;
      audio.playWarp();
      announce('Returned to orbital flight.');
      // Victory check when all 7 relics are recovered
      if (state.logbook.relics.length >= state.logbook.totalRelics) {
        state.endReason = 'ALL ANCIENT RELICS RECOVERED';
        state.logbook.score += Math.round(state.ship.fuel * 6);
        state.screen = SCREEN.DEBRIEF;
      }
    }
    return;
  }

  if (state.screen !== SCREEN.SPACE) return;
  const near = findNearestInteractable();
  if (!near) return;

  if (near.kind === 'gate' && near.targetSector !== null) {
    const destIdx = near.targetSector;
    state.sectorIndex = destIdx;
    const destSec = state.universe.sectors[destIdx];
    const entryGate = destSec.bodies.find((b) => b.kind === 'gate' && b.targetSector === (destIdx === 0 ? 1 : destIdx - 1)) || destSec.bodies[0];
    state.ship.x = entryGate.x + (entryGate.x < 0 ? 85 : -85);
    state.ship.y = entryGate.y;
    state.ship.vx = entryGate.x < 0 ? 60 : -60;
    state.ship.vy = 0;
    state.ship.trail = [];
    state.targetBodyId = destSec.bodies.find((b) => !b.relicCollected && b.kind !== 'gate')?.id || destSec.bodies[0].id;
    state.logbook.score += 200;
    addLogEntry(state.logbook, state.elapsed, `Entered ${destSec.name}`, destSec.code, `Transit gate stabilized at ${destSec.auRange}`, 'amber');
    showDiscoveryToast(state.logbook, `Sector Jump: ${destSec.name}`, `Welcome to ${destSec.starName} (${destSec.auRange})`, 'anomaly', 3.4);
    audio.playWarp();
    announce(`Jumped to ${destSec.name}.`);
    return;
  }

  if (near.hasSurface) {
    state.logbook.surfacesExplored += 1;
    state.surface = createSurfaceSession(near, state.universe.seed);
    state.screen = SCREEN.SURFACE;
    audio.playWarp();
    announce(`Rover deployed on ${near.name}.`);
    return;
  }

  if (claimOrbitalDiscovery(state, near)) {
    audio.playDiscovery();
    announce(`${near.discoveryTitle}: ${near.discoveryEffect}`);
  }
}

function handleScan() {
  if (!state) return;
  audio.unlock();
  if (state.screen === SCREEN.TITLE) {
    handleStartOrConfirm();
    return;
  }
  if (state.screen === SCREEN.SPACE) {
    if (fireSpectralScan(state.scanner, state.ship, state.upgrades, state.logbook, state.elapsed)) {
      audio.playScan();
    }
  } else if (state.screen === SCREEN.SURFACE && state.surface) {
    if (fireSurfaceSonar(state.surface, state.upgrades)) {
      audio.playScan();
    }
  }
}

function handleStartOrConfirm() {
  if (!state) return;
  audio.unlock();
  if (state.screen === SCREEN.TITLE) {
    state.screen = SCREEN.SPACE;
    fireSpectralScan(state.scanner, state.ship, state.upgrades, state.logbook, state.elapsed);
    audio.playScan();
    announce('Expedition launched. Press WASD to fly and Space to scan.');
  } else if (state.screen === SCREEN.DEBRIEF) {
    state = createGameState(state.universe.seed + 1, false);
    fireSpectralScan(state.scanner, state.ship, state.upgrades, state.logbook, state.elapsed);
    audio.playScan();
    announce('New expedition launched.');
  } else if (state.screen === SCREEN.STARMAP) {
    state.screen = SCREEN.SPACE;
  }
}

function announce(msg) {
  if (statusEl) statusEl.textContent = msg;
}

const input = createInput(canvas, {
  onAnyInput: wakeIfFrozen,
  onMovementKey() {
    if (state && (state.screen === SCREEN.TITLE || state.screen === SCREEN.DEBRIEF)) {
      handleStartOrConfirm();
    }
  },
  onScan: handleScan,
  onInteract: handleInteract,
  onToggleMap() {
    if (!state) return;
    if (state.screen === SCREEN.SPACE) state.screen = SCREEN.STARMAP;
    else if (state.screen === SCREEN.STARMAP) state.screen = SCREEN.SPACE;
  },
  onToggleMute() {
    const m = audio.toggleMute();
    announce(m ? 'Audio muted.' : 'Audio enabled.');
  },
  onStartOrConfirm: handleStartOrConfirm,
  onEscape() {
    if (state && state.screen === SCREEN.STARMAP) state.screen = SCREEN.SPACE;
  },
  onHudClick(id, payload) {
    audio.unlock();
    if (id === 'start' || id === 'restart') handleStartOrConfirm();
    else if (id === 'scan') handleScan();
    else if (id === 'interact') handleInteract();
    else if (id === 'map') {
      state.screen = state.screen === SCREEN.STARMAP ? SCREEN.SPACE : SCREEN.STARMAP;
    } else if (id === 'mute') {
      audio.toggleMute();
    } else if (id === 'targetBody' && payload) {
      state.targetBodyId = payload;
      state.screen = SCREEN.SPACE;
    }
  },
  onCanvasClick(lx, ly) {
    audio.unlock();
    if (!state) return false;
    if (state.screen === SCREEN.TITLE || state.screen === SCREEN.DEBRIEF) {
      handleStartOrConfirm();
      return true;
    }
    if (state.screen !== SCREEN.SPACE) return false;
    const sector = state.universe.sectors[state.sectorIndex];
    const camX = state.ship.x + state.ship.vx * 0.14;
    const camY = state.ship.y + state.ship.vy * 0.14;
    const wx = camX + (lx - VIEW.width / 2);
    const wy = camY + (ly - VIEW.height / 2);
    for (const b of sector.bodies) {
      if (dist(wx, wy, b.x, b.y) <= b.radius + 18) {
        state.targetBodyId = b.id;
        announce(`Navigation target locked: ${b.name}`);
        return true;
      }
    }
    return false;
  },
});

function resizeCanvas() {
  const dpr = clamp(window.devicePixelRatio || 1, 1, 2);
  canvas.width = Math.round(VIEW.width * dpr);
  canvas.height = Math.round(VIEW.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// Initialize game or deterministic staged screenshot scene
state = createGameState(seedParam, !shotParam);
if (shotParam) {
  stageShotScene(shotParam, state);
}

function stepSimulation(dt) {
  if (!state || shotFrozen) return;
  stepLogbook(state.logbook, dt);

  if (state.screen === SCREEN.TITLE) {
    state.elapsed += dt * 0.4;
    return;
  }

  if (state.screen === SCREEN.DEBRIEF || state.screen === SCREEN.STARMAP) {
    return;
  }

  state.elapsed += dt;
  if (state.elapsed >= CYCLE_TOTAL_SECONDS) {
    state.endReason = 'SOLAR CYCLE COMPLETE';
    state.screen = SCREEN.DEBRIEF;
    audio.setThrust(false);
    return;
  }

  if (state.screen === SCREEN.SPACE) {
    const sector = state.universe.sectors[state.sectorIndex];
    const ev = stepShip(state.ship, sector, input, state.upgrades, dt);
    audio.setThrust(state.ship.thrusting);
    stepScanner(state.scanner, sector, state.logbook, state.elapsed, dt);

    if (ev.slingshot) {
      state.logbook.slingshots += 1;
      state.logbook.score += 150;
      addLogEntry(state.logbook, state.elapsed, `Slingshot: ${ev.slingshot}`, 'GRAVITY', '+4 Fuel & orbital boost', 'amber');
      showDiscoveryToast(state.logbook, `Gravity Slingshot: ${ev.slingshot}`, '+4 Fuel & slingshot momentum boost', 'cryo', 2.8);
      audio.playDiscovery();
    }
    if (ev.damaged > 0) {
      audio.playHit();
      addLogEntry(state.logbook, state.elapsed, 'Hull Impact Warning', `-${ev.damaged}%`, 'Avoid asteroid field & star corona', 'coral');
      if (state.ship.hull <= 0) {
        state.endReason = 'HULL INTEGRITY LOST';
        state.screen = SCREEN.DEBRIEF;
        audio.setThrust(false);
        return;
      }
    }
    if (state.ship.fuel <= 0.1 && Math.hypot(state.ship.vx, state.ship.vy) < 8 && !findNearestInteractable()) {
      state.endReason = 'DEUTERIUM RESERVES DEPLETED';
      state.screen = SCREEN.DEBRIEF;
      audio.setThrust(false);
    }
  } else if (state.screen === SCREEN.SURFACE) {
    audio.setThrust(false);
    const { o2Empty } = stepSurface(state, input, dt);
    if (o2Empty) {
      // Emergency auto-recall to orbit with minor hull stress
      state.surface = null;
      state.screen = SCREEN.SPACE;
      state.ship.hull = Math.max(10, state.ship.hull - 10);
      addLogEntry(state.logbook, state.elapsed, 'Emergency Rover Recall', 'O₂ LOW', 'Returned safely to orbit (-10% Hull)', 'coral');
      announce('Rover O2 exhausted; recalled to orbit.');
    }
  }
}

function drawFrame() {
  audio.setContext(state.screen, state.sectorIndex);
  const sector = state.universe.sectors[state.sectorIndex];
  const near = findNearestInteractable();
  if (state.screen === SCREEN.SURFACE) {
    renderSurfaceScene(ctx, state);
  } else {
    const traj = state.screen === SCREEN.SPACE ? predictTrajectory(state.ship, sector, 20) : [];
    renderSpaceScene(ctx, state, traj);
  }
  renderHud(ctx, state, near, input.buttons);
}

function loop(now) {
  const frameDt = clamp((now - lastTime) / 1000, 0, 0.05);
  lastTime = now;
  acc += frameDt;
  while (acc >= STEP) {
    stepSimulation(STEP);
    acc -= STEP;
  }
  drawFrame();
  if (!shotFrozen) requestAnimationFrame(loop);
}

drawFrame();
if (!shotFrozen) {
  requestAnimationFrame(loop);
} else {
  // Expose clean client-side screenshot check & ensure crisp initial paint
  announce(`Staged scene: ${shotParam}`);
}
