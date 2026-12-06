// Procedural 3-sector universe builder: stars, planets, relays, asteroids, anomalies, and fuel-cost routes.

import { SECTORS_META } from './config.js';
import { dist, mulberry32 } from './rng.js';

function makePlanet(opts) {
  return {
    id: opts.id,
    name: opts.name,
    kind: opts.kind, // 'planet' | 'relay' | 'anomaly' | 'gate'
    biome: opts.biome, // 'cryo' | 'volcanic' | 'gas' | 'desert' | 'crystal' | 'relay' | 'anomaly' | 'gate'
    sectorIndex: opts.sectorIndex,
    x: opts.x,
    y: opts.y,
    radius: opts.radius,
    gravity: opts.gravity ?? 1.0,
    hasSurface: Boolean(opts.hasSurface),
    ringed: Boolean(opts.ringed),
    ringTilt: opts.ringTilt ?? -0.32,
    palette: opts.palette,
    hasMoon: Boolean(opts.hasMoon),
    moonAngle: opts.moonAngle ?? 0.8,
    moonDist: (opts.radius || 32) * 1.95,
    scanned: Boolean(opts.scanned),
    visited: false,
    surfaceCleared: false,
    relicCollected: false,
    relicName: opts.relicName ?? null,
    fuelYield: opts.fuelYield ?? 0,
    hullYield: opts.hullYield ?? 0,
    upgradeKey: opts.upgradeKey ?? null,
    revealIds: opts.revealIds ?? [],
    discoveryTitle: opts.discoveryTitle ?? opts.name,
    discoveryEffect: opts.discoveryEffect ?? '',
    flavorText: opts.flavorText ?? '',
    targetSector: opts.targetSector ?? null,
    signalStrength: opts.signalStrength ?? 1,
    pingGlow: 0,
  };
}

function buildAsteroids(rand, sectorIndex, count, innerR, outerR, avoidBodies) {
  const rocks = [];
  let attempts = 0;
  while (rocks.length < count && attempts < count * 12) {
    attempts += 1;
    const angle = rand() * Math.PI * 2;
    const r = innerR + rand() * (outerR - innerR);
    const x = Math.cos(angle) * r * 1.22;
    const y = Math.sin(angle) * r * 0.84;
    let clear = true;
    for (const b of avoidBodies) {
      if (dist(x, y, b.x, b.y) < b.radius + 95) {
        clear = false;
        break;
      }
    }
    if (!clear) continue;
    const size = 9 + rand() * 16;
    const verts = [];
    const nVerts = 7 + Math.floor(rand() * 4);
    for (let i = 0; i < nVerts; i += 1) {
      const va = (i / nVerts) * Math.PI * 2;
      const vr = size * (0.72 + rand() * 0.42);
      verts.push({ x: Math.cos(va) * vr, y: Math.sin(va) * vr });
    }
    rocks.push({
      id: `ast-${sectorIndex}-${rocks.length}`,
      x,
      y,
      vx: (rand() - 0.5) * 10,
      vy: (rand() - 0.5) * 10,
      radius: size,
      angle: rand() * Math.PI * 2,
      spin: (rand() - 0.5) * 0.9,
      verts,
      tint: sectorIndex === 1 ? '#8c7260' : '#6c7a96',
    });
  }
  return rocks;
}

/** Build the complete deterministic 3-sector galaxy for a given seed. */
export function generateUniverse(seed = 42) {
  const rand = mulberry32(seed);
  const jit = (span) => (rand() - 0.5) * span;

  // Sector 0: INNER CRADLE
  const s0Bodies = [
    makePlanet({
      id: 'kestrel-iv',
      name: 'Kestrel-IV',
      kind: 'planet',
      biome: 'cryo',
      sectorIndex: 0,
      x: -290 + jit(40),
      y: -145 + jit(30),
      radius: 46,
      gravity: 1.05,
      hasSurface: true,
      hasMoon: true,
      moonAngle: 0.7,
      scanned: true,
      relicName: 'Cryo-Brine Core',
      fuelYield: 26,
      upgradeKey: 'cryoScoop',
      discoveryTitle: 'Subsurface Brine Sea',
      discoveryEffect: 'Cryo-Scoop online (-22% fuel burn) & +26 Fuel',
      flavorText: 'Thermal vents pierce a fractured nitrogen glacier.',
      palette: { base: '#3d89c9', band: '#7fd7ff', core: '#1b355c', rim: '#8bf0ff' },
    }),
    makePlanet({
      id: 'cinder-spire',
      name: 'Cinder Spire',
      kind: 'planet',
      biome: 'volcanic',
      sectorIndex: 0,
      x: 195 + jit(36),
      y: -270 + jit(32),
      radius: 36,
      gravity: 0.95,
      hasSurface: true,
      relicName: 'Basalt Magma Shard',
      fuelYield: 18,
      hullYield: 14,
      discoveryTitle: 'Tectonic Capacitor Vein',
      discoveryEffect: '+18 Fuel, +14 Hull & thermal calibration',
      flavorText: 'Molten silicate ridges & ancient caldera',
      palette: { base: '#a84735', band: '#ff8f4c', core: '#3c1518', rim: '#ff9466' },
    }),
    makePlanet({
      id: 'veridian-ring',
      name: 'Veridian Giant',
      kind: 'planet',
      biome: 'gas',
      sectorIndex: 0,
      x: 420 + jit(45),
      y: 120 + jit(40),
      radius: 62,
      gravity: 1.45,
      hasSurface: false,
      ringed: true,
      ringTilt: -0.28,
      hasMoon: true,
      moonAngle: 2.4,
      fuelYield: 32,
      upgradeKey: 'ionVanes',
      revealIds: ['ochre-monolith', 'gate-cradle'],
      discoveryTitle: 'Ionized Upper Jetstream',
      discoveryEffect: 'Ion Drift Vanes (+22% thrust) & +32 Fuel',
      flavorText: 'Hydrogen storms rich for atmospheric skimming',
      palette: { base: '#2c8b78', band: '#6be3b5', core: '#133a3d', rim: '#6effcf' },
    }),
    makePlanet({
      id: 'relay-solis-02',
      name: 'Relay Station-02',
      kind: 'relay',
      biome: 'relay',
      sectorIndex: 0,
      x: -440 + jit(35),
      y: 255 + jit(35),
      radius: 26,
      gravity: 0.25,
      hasSurface: false,
      fuelYield: 34,
      hullYield: 22,
      revealIds: ['boreal-ix', 'shattered-beacon'],
      discoveryTitle: 'Automated Tanker Cache',
      discoveryEffect: '+34 Fuel, +22 Hull & Amber Belt Nav-Chart',
      flavorText: 'Pre-collapse buoy holding reserve fuel',
      palette: { base: '#6b7e9f', band: '#f4b860', core: '#1b263c', rim: '#5be7ff' },
    }),
    makePlanet({
      id: 'gate-cradle',
      name: 'Amber Drift Gate',
      kind: 'gate',
      biome: 'gate',
      sectorIndex: 0,
      x: 820,
      y: -60,
      radius: 34,
      gravity: 0.4,
      targetSector: 1,
      discoveryTitle: 'Transit Ring Unlocked',
      discoveryEffect: 'Jump corridor open to Sector 02: Amber Belt',
      flavorText: 'Ring-stabilized fold gate tuned to Aurelia-K.',
      palette: { base: '#274f72', band: '#5be7ff', core: '#0d1b30', rim: '#5be7ff' },
    }),
  ];

  // Sector 1: AMBER BELT
  const s1Bodies = [
    makePlanet({
      id: 'gate-belt-back',
      name: 'Cradle Return Gate',
      kind: 'gate',
      biome: 'gate',
      sectorIndex: 1,
      x: -880,
      y: 70,
      radius: 32,
      gravity: 0.35,
      scanned: true,
      targetSector: 0,
      discoveryTitle: 'Return Corridor Active',
      discoveryEffect: 'Jump corridor back to Sector 01: Inner Cradle',
      flavorText: 'Outbound anchor back toward Solis-V.',
      palette: { base: '#274f72', band: '#5be7ff', core: '#0d1b30', rim: '#5be7ff' },
    }),
    makePlanet({
      id: 'ochre-monolith',
      name: 'Ochre Monolith',
      kind: 'planet',
      biome: 'desert',
      sectorIndex: 1,
      x: -360 + jit(40),
      y: -290 + jit(35),
      radius: 44,
      gravity: 1.0,
      hasSurface: true,
      relicName: 'Star-Dial Obelisk',
      fuelYield: 22,
      upgradeKey: 'spectralArray',
      discoveryTitle: 'Buried Star-Dial Array',
      discoveryEffect: 'Deep Spectral Array (+40% scan) & +22 Fuel',
      flavorText: 'Saffron dunes hiding a resonant obsidian sundial.',
      palette: { base: '#c98842', band: '#f5cb78', core: '#542c16', rim: '#ffd98a' },
    }),
    makePlanet({
      id: 'shattered-beacon',
      name: 'Shattered Beacon',
      kind: 'anomaly',
      biome: 'anomaly',
      sectorIndex: 1,
      x: 110 + jit(35),
      y: 340 + jit(35),
      radius: 30,
      gravity: 0.55,
      relicName: 'Encoded Blackbox',
      fuelYield: 26,
      hullYield: 20,
      revealIds: ['glass-citadel', 'vespera-singularity'],
      discoveryTitle: 'Surveyor Fleet Blackbox',
      discoveryEffect: '+26 Fuel, +20 Hull & Abyssal Veil coordinates',
      flavorText: 'Split hull fragments broadcasting deep-rim coordinates.',
      palette: { base: '#9e5eff', band: '#5be7ff', core: '#261447', rim: '#c4a6ff' },
    }),
    makePlanet({
      id: 'boreal-ix',
      name: 'Boreal-IX',
      kind: 'planet',
      biome: 'cryo',
      sectorIndex: 1,
      x: 470 + jit(45),
      y: -170 + jit(35),
      radius: 50,
      gravity: 1.15,
      hasSurface: true,
      ringed: true,
      ringTilt: 0.24,
      relicName: 'Glacial Resonator',
      fuelYield: 30,
      upgradeKey: 'gravitonHull',
      discoveryTitle: 'Resonator Lattice',
      discoveryEffect: 'Graviton Plating (-40% hull dmg) & +30 Fuel',
      flavorText: 'Icy ringlet shepherd hiding crystalline fault caves.',
      palette: { base: '#4d77b8', band: '#a6d9ff', core: '#192a4f', rim: '#91e6ff' },
    }),
    makePlanet({
      id: 'gate-belt-deep',
      name: 'Abyssal Veil Gate',
      kind: 'gate',
      biome: 'gate',
      sectorIndex: 1,
      x: 920,
      y: 120,
      radius: 34,
      gravity: 0.4,
      targetSector: 2,
      discoveryTitle: 'Deep Rim Gate Locked',
      discoveryEffect: 'Jump corridor open to Sector 03: Abyssal Veil',
      flavorText: 'High-energy transit ring pointed toward the outer pulsar.',
      palette: { base: '#593399', band: '#b689ff', core: '#180d36', rim: '#b689ff' },
    }),
  ];

  // Sector 2: ABYSSAL VEIL
  const s2Bodies = [
    makePlanet({
      id: 'gate-deep-back',
      name: 'Belt Return Gate',
      kind: 'gate',
      biome: 'gate',
      sectorIndex: 2,
      x: -900,
      y: -90,
      radius: 32,
      gravity: 0.35,
      scanned: true,
      targetSector: 1,
      discoveryTitle: 'Return Corridor Active',
      discoveryEffect: 'Jump corridor back to Sector 02: Amber Belt',
      flavorText: 'Anchor ring linking back to Aurelia-K.',
      palette: { base: '#593399', band: '#b689ff', core: '#180d36', rim: '#b689ff' },
    }),
    makePlanet({
      id: 'glass-citadel',
      name: 'Glass Citadel',
      kind: 'planet',
      biome: 'crystal',
      sectorIndex: 2,
      x: -260 + jit(40),
      y: 280 + jit(35),
      radius: 48,
      gravity: 1.1,
      hasSurface: true,
      relicName: 'Prism Harmonic Key',
      fuelYield: 32,
      hullYield: 25,
      discoveryTitle: 'Quartz Spire Vault',
      discoveryEffect: '+32 Fuel, +25 Hull & Harmonic Key',
      flavorText: 'Natural quartz needles bending pulsar light into spectra.',
      palette: { base: '#3aa6b8', band: '#b5ffef', core: '#163b4d', rim: '#8effeb' },
    }),
    makePlanet({
      id: 'vespera-singularity',
      name: 'Vespera Anomaly',
      kind: 'anomaly',
      biome: 'anomaly',
      sectorIndex: 2,
      x: 340 + jit(35),
      y: -250 + jit(35),
      radius: 44,
      gravity: 1.55,
      relicName: 'Chrono-Seed Core',
      fuelYield: 28,
      discoveryTitle: 'Pulsar Horizon Echo',
      discoveryEffect: '+28 Fuel & +450 Telemetry Bonus',
      flavorText: 'Rotating accretion halo humming with ancient beacons.',
      palette: { base: '#8d5eff', band: '#5be7ff', core: '#120726', rim: '#62f4ff' },
    }),
    makePlanet({
      id: 'ark-vault',
      name: 'Ark Sanctuary',
      kind: 'planet',
      biome: 'volcanic',
      sectorIndex: 2,
      x: 690 + jit(30),
      y: 195 + jit(30),
      radius: 52,
      gravity: 1.2,
      hasSurface: true,
      ringed: true,
      ringTilt: -0.18,
      relicName: 'Origin Star Atlas',
      fuelYield: 40,
      discoveryTitle: 'The Origin Star Atlas',
      discoveryEffect: 'Master Relic Secured (+1,200 Archive Score)',
      flavorText: 'Obsidian shell cradling the outer rim sanctuary vault.',
      palette: { base: '#c44d6f', band: '#ffbe73', core: '#331224', rim: '#ffd187' },
    }),
  ];

  const sectors = [
    {
      ...SECTORS_META[0],
      star: { x: 0, y: 0, radius: 58, gravity: 1.75 },
      bodies: s0Bodies,
      asteroids: buildAsteroids(rand, 0, 14, 210, 740, s0Bodies),
    },
    {
      ...SECTORS_META[1],
      star: { x: 0, y: 0, radius: 64, gravity: 1.85 },
      bodies: s1Bodies,
      asteroids: buildAsteroids(rand, 1, 24, 230, 860, s1Bodies),
    },
    {
      ...SECTORS_META[2],
      star: { x: 0, y: 0, radius: 54, gravity: 2.0 },
      bodies: s2Bodies,
      asteroids: buildAsteroids(rand, 2, 22, 240, 880, s2Bodies),
    },
  ];

  return { seed, sectors };
}

/** Estimate fuel cost to burn from current ship/origin to target body. */
export function estimateFuelCost(fromX, fromY, toX, toY, upgrades) {
  const d = dist(fromX, fromY, toX, toY);
  const mult = upgrades?.cryoScoop ? 0.78 : 1.0;
  return Math.max(3, Math.round((d / 48) * mult));
}
