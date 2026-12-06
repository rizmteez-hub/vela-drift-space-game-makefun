// Discovery logbook, telemetry scoring, and active discovery toast banner state.

export function createLogbook() {
  return {
    entries: [
      {
        cycle: '00:00',
        title: 'Expedition Launched',
        tag: 'SOLIS-V',
        detail: 'Chart Sector 01 & scan targets with [SPACE]',
        tone: 'cyan',
      },
    ],
    relics: [],
    totalRelics: 7,
    score: 0,
    slingshots: 0,
    scansFired: 0,
    surfacesExplored: 0,
    toast: null, // { title, effect, biome, timer, duration }
  };
}

export function formatCycleClock(secondsLeft) {
  const s = Math.max(0, Math.ceil(secondsLeft));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function addLogEntry(logbook, elapsedSeconds, title, tag, detail, tone = 'emerald') {
  const cycle = formatCycleClock(elapsedSeconds);
  logbook.entries.unshift({ cycle, title, tag, detail, tone });
  if (logbook.entries.length > 24) logbook.entries.length = 24;
}

export function showDiscoveryToast(logbook, title, effect, biome = 'cryo', duration = 4.5) {
  logbook.toast = {
    title,
    effect,
    biome,
    timer: duration,
    duration,
  };
}

export function stepLogbook(logbook, dt) {
  if (logbook.toast) {
    logbook.toast.timer -= dt;
    if (logbook.toast.timer <= 0) logbook.toast = null;
  }
}

export function computeRankTitle(logbook) {
  const r = logbook.relics.length;
  if (r >= 6) return 'GRAND ASTROGRAPHER';
  if (r >= 4) return 'DEEP-RIM PIONEER';
  if (r >= 2) return 'SECTOR NAVIGATOR';
  return 'SCOUT PILOT';
}
