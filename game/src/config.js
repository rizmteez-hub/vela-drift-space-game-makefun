// Core constants, physics tuning, sector metadata, upgrade definitions, and palette tokens for VELA DRIFT.

export const VIEW = {
  width: 1280,
  height: 720,
};

export const STEP = 1 / 60;

export const PALETTE = {
  bg: '#060913',
  bgDeep: '#04060d',
  panel: 'rgba(10, 16, 32, 0.82)',
  panelSolid: '#0b1224',
  panelBorder: 'rgba(91, 231, 255, 0.28)',
  panelBorderWarm: 'rgba(244, 184, 96, 0.42)',
  text: '#edf3ff',
  textMuted: '#8da2c7',
  cyan: '#5be7ff',
  cyanSoft: 'rgba(91, 231, 255, 0.18)',
  amber: '#f4b860',
  amberSoft: 'rgba(244, 184, 96, 0.20)',
  emerald: '#57e39c',
  emeraldSoft: 'rgba(87, 227, 156, 0.18)',
  coral: '#ff6b6b',
  coralSoft: 'rgba(255, 107, 107, 0.20)',
  violet: '#b689ff',
};

export const SHIP_CFG = {
  radius: 14,
  turnSpeed: 3.35,
  thrustAccel: 265,
  retroAccel: 175,
  linearDrag: 0.22,
  maxSpeed: 340,
  fuelMax: 100,
  hullMax: 100,
  fuelBurnPerSec: 3.1,
  retroBurnPerSec: 2.0,
  gravityG: 360000,
  slingshotMinSpeed: 135,
  slingshotBonusFuel: 0.35,
  baseScanRadius: 560,
  scanSpeed: 540,
  interactMargin: 42,
};

export const ROVER_CFG = {
  width: 1320,
  height: 820,
  speed: 145,
  reverseSpeed: 80,
  turnSpeed: 2.75,
  oxygenMax: 100,
  oxygenDrainPerSec: 1.55,
  sonarRadius: 430,
  sonarSpeed: 420,
  interactRadius: 54,
};

export const CYCLE_TOTAL_SECONDS = 420;

export const UPGRADES = {
  cryoScoop: {
    id: 'cryoScoop',
    name: 'Cryo-Scoop',
    short: 'CRYO-SCOOP',
    effect: '-22% thrust fuel burn',
    color: '#5be7ff',
  },
  spectralArray: {
    id: 'spectralArray',
    name: 'Deep Spectral Array',
    short: 'SPEC-ARRAY',
    effect: '+40% scan & sonar range',
    color: '#57e39c',
  },
  ionVanes: {
    id: 'ionVanes',
    name: 'Ion Drift Vanes',
    short: 'ION VANES',
    effect: '+22% thrust & slingshot',
    color: '#f4b860',
  },
  gravitonHull: {
    id: 'gravitonHull',
    name: 'Graviton Plating',
    short: 'GRAV-HULL',
    effect: '-40% collision & heat dmg',
    color: '#b689ff',
  },
};

export const SECTORS_META = [
  {
    index: 0,
    code: 'SEC-01',
    name: 'INNER CRADLE',
    auRange: '02.4 AU',
    starName: 'Solis-V',
    starColor: '#ffd484',
    starGlow: '#ff9642',
    nebulaTint: [30, 88, 165],
    worldHalfW: 1180,
    worldHalfH: 820,
  },
  {
    index: 1,
    code: 'SEC-02',
    name: 'AMBER BELT',
    auRange: '14.8 AU',
    starName: 'Aurelia-K',
    starColor: '#ffae5c',
    starGlow: '#e85b35',
    nebulaTint: [175, 92, 42],
    worldHalfW: 1320,
    worldHalfH: 900,
  },
  {
    index: 2,
    code: 'SEC-03',
    name: 'ABYSSAL VEIL',
    auRange: '31.6 AU',
    starName: 'Vespera Pulsar',
    starColor: '#c8f5ff',
    starGlow: '#8b6bff',
    nebulaTint: [98, 52, 168],
    worldHalfW: 1380,
    worldHalfH: 940,
  },
];

export const SCREEN = {
  TITLE: 'title',
  SPACE: 'space',
  SURFACE: 'surface',
  STARMAP: 'starmap',
  DEBRIEF: 'debrief',
};
