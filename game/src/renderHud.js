// Diegetic sci-fi HUD, Field Discovery Log, Star Map route planner, Title overlay, and Mission Debrief.

import { CYCLE_TOTAL_SECONDS, PALETTE, SCREEN, SHIP_CFG, UPGRADES, VIEW } from './config.js';
import { computeRankTitle, formatCycleClock } from './logbook.js';
import { dist } from './rng.js';
import { estimateFuelCost } from './universe.js';

function roundRect(ctx, x, y, w, h, r = 8) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawPanel(ctx, x, y, w, h, border = PALETTE.panelBorder, bg = PALETTE.panel) {
  roundRect(ctx, x, y, w, h, 8);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Subtle diegetic top specular sheen & L-corner brackets
  ctx.save();
  ctx.strokeStyle = border.includes('244') ? 'rgba(244, 184, 96, 0.55)' : 'rgba(91, 231, 255, 0.52)';
  ctx.lineWidth = 1.6;
  const k = 7;
  ctx.beginPath();
  ctx.moveTo(x + 2, y + k + 2);
  ctx.lineTo(x + 2, y + 2);
  ctx.lineTo(x + k + 2, y + 2);
  ctx.moveTo(x + w - k - 2, y + 2);
  ctx.lineTo(x + w - 2, y + 2);
  ctx.lineTo(x + w - 2, y + k + 2);
  ctx.moveTo(x + 2, y + h - k - 2);
  ctx.lineTo(x + 2, y + h - 2);
  ctx.lineTo(x + k + 2, y + h - 2);
  ctx.moveTo(x + w - k - 2, y + h - 2);
  ctx.lineTo(x + w - 2, y + h - 2);
  ctx.lineTo(x + w - 2, y + h - k - 2);
  ctx.stroke();
  ctx.restore();
}

function drawBar(ctx, x, y, w, h, ratio, color, label, valText) {
  ctx.font = '700 10.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = PALETTE.textMuted;
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 4);
  ctx.fillStyle = PALETTE.text;
  ctx.textAlign = 'right';
  ctx.fillText(valText, x + w, y - 4);

  roundRect(ctx, x, y, w, h, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fill();

  const fw = Math.max(0, Math.min(w, w * ratio));
  if (fw > 0) {
    roundRect(ctx, x, y, fw, h, 4);
    ctx.fillStyle = color;
    ctx.fill();
  }
}

function addBtn(buttons, id, x, y, w, h, payload = null) {
  buttons.push({ id, x, y, w, h, payload });
}

function drawTelemetryCluster(ctx, state) {
  const sector = state.universe.sectors[state.sectorIndex];
  const ship = state.ship;
  const inSurface = state.screen === SCREEN.SURFACE;
  const activeUpg = Object.keys(UPGRADES).filter((k) => state.upgrades[k]);

  drawPanel(ctx, 18, 16, 294, activeUpg.length ? 168 : 138);

  // Header badge
  ctx.textAlign = 'left';
  ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cyan;
  ctx.fillText(inSurface ? `ROVER · ${state.surface.body.name.toUpperCase()}` : 'VELA-07 · EXPLORER', 32, 38);

  ctx.font = '600 10.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = PALETTE.amber;
  ctx.textAlign = 'right';
  ctx.fillText(`${sector.name} · ${sector.auRange}`, 298, 38);

  // Resource bars
  const fuelPct = ship.fuel / SHIP_CFG.fuelMax;
  const fuelCol = fuelPct < 0.25 ? PALETTE.coral : PALETTE.amber;
  drawBar(ctx, 32, 60, 124, 8, fuelPct, fuelCol, 'FUEL', `${Math.round(ship.fuel)}/${SHIP_CFG.fuelMax}`);

  if (inSurface) {
    const o2Pct = state.surface.rover.oxygen / 100;
    drawBar(ctx, 174, 60, 124, 8, o2Pct, o2Pct < 0.28 ? PALETTE.coral : PALETTE.cyan, 'ROVER O₂', `${Math.round(state.surface.rover.oxygen)}%`);
  } else {
    const hullPct = ship.hull / SHIP_CFG.hullMax;
    drawBar(ctx, 174, 60, 124, 8, hullPct, hullPct < 0.35 ? PALETTE.coral : PALETTE.emerald, 'HULL', `${Math.round(ship.hull)}%`);
  }

  // Cycle clock, Relics & Score row
  const timeLeft = Math.max(0, CYCLE_TOTAL_SECONDS - state.elapsed);
  ctx.textAlign = 'left';
  ctx.font = '600 10.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = PALETTE.textMuted;
  ctx.fillText('CYCLE CLOCK', 32, 95);
  ctx.fillText('RELICS', 136, 95);
  ctx.fillText('ARCHIVE SCORE', 216, 95);

  ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = timeLeft < 60 ? PALETTE.coral : PALETTE.text;
  ctx.fillText(formatCycleClock(timeLeft), 32, 114);
  ctx.fillStyle = PALETTE.emerald;
  ctx.fillText(`${state.logbook.relics.length}/${state.logbook.totalRelics}`, 136, 114);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText(String(state.logbook.score), 216, 114);

  // Active discovery upgrades
  if (activeUpg.length > 0) {
    let ux = 32;
    for (const k of activeUpg.slice(0, 3)) {
      const u = UPGRADES[k];
      ctx.font = '700 9.5px "Segoe UI", system-ui, sans-serif';
      const w = Math.max(76, ctx.measureText(u.short).width + 14);
      roundRect(ctx, ux, 128, w, 20, 4);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fill();
      ctx.strokeStyle = u.color;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = u.color;
      ctx.textAlign = 'center';
      ctx.fillText(u.short, ux + w / 2, 141.5);
      ux += w + 6;
    }
  }
}

function drawFieldLog(ctx, state) {
  const entries = state.logbook.entries.slice(0, 5);
  const w = 336;
  const h = 44 + entries.length * 42;
  const x = VIEW.width - w - 18;
  const y = 16;

  drawPanel(ctx, x, y, w, h);

  ctx.textAlign = 'left';
  ctx.font = '800 11.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = PALETTE.text;
  ctx.fillText('FIELD DISCOVERY LOG', x + 14, y + 23);

  ctx.textAlign = 'right';
  ctx.font = '600 10px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cyan;
  ctx.fillText(`${state.logbook.entries.length} RECORDS`, x + w - 14, y + 23);

  let ey = y + 40;
  for (const e of entries) {
    const col = e.tone === 'emerald' ? PALETTE.emerald : e.tone === 'amber' ? PALETTE.amber : e.tone === 'coral' ? PALETTE.coral : PALETTE.cyan;
    ctx.fillStyle = col;
    ctx.fillRect(x + 14, ey, 3, 30);

    ctx.textAlign = 'left';
    ctx.font = '700 11.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(e.title.slice(0, 30), x + 24, ey + 11);

    ctx.textAlign = 'right';
    ctx.font = '700 9.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = col;
    ctx.fillText(`${e.tag} · ${e.cycle}`, x + w - 14, ey + 11);

    ctx.textAlign = 'left';
    ctx.font = '500 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(e.detail.slice(0, 48), x + 24, ey + 26);

    ey += 42;
  }
}

function drawDiscoveryToast(ctx, toast) {
  if (!toast) return;
  const fadeOut = Math.min(1, toast.timer * 1.5);
  const fadeIn = Math.min(1, (toast.duration - toast.timer) * 6 + 0.85);
  const alpha = Math.max(0, Math.min(1, Math.min(fadeOut, fadeIn)));
  ctx.save();
  ctx.globalAlpha = alpha;
  const w = 440;
  const h = 68;
  const x = (VIEW.width - w) / 2;
  const y = 18;
  drawPanel(ctx, x, y, w, h, PALETTE.emerald, 'rgba(9, 24, 36, 0.95)');

  ctx.textAlign = 'center';
  ctx.font = '800 10px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = PALETTE.emerald;
  ctx.fillText('DISCOVERY LANDED', VIEW.width / 2, y + 19);

  ctx.font = '800 15.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = PALETTE.text;
  ctx.fillText(toast.title, VIEW.width / 2, y + 39);

  ctx.font = '600 11.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText(toast.effect, VIEW.width / 2, y + 56);
  ctx.restore();
}

function drawActionBar(ctx, state, nearestBody, buttons) {
  const barW = 730;
  const barH = 44;
  const x = (VIEW.width - barW) / 2;
  const y = VIEW.height - barH - 14;
  drawPanel(ctx, x, y, barW, barH);

  let bx = x + 12;
  const drawChip = (id, label, accent, active = false) => {
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    const w = Math.max(100, ctx.measureText(label).width + 20);
    roundRect(ctx, bx, y + 8, w, 28, 6);
    ctx.fillStyle = active ? accent : 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = active ? '#060913' : PALETTE.text;
    ctx.textAlign = 'center';
    ctx.fillText(label, bx + w / 2, y + 26);
    addBtn(buttons, id, bx, y + 8, w, 28);
    bx += w + 10;
  };

  if (state.screen === SCREEN.SURFACE) {
    drawChip('scan', 'SONAR PING [SPACE]', PALETTE.cyan);
    const r = state.surface.rover;
    const atPad = dist(r.x, r.y, state.surface.pad.x, state.surface.pad.y) <= 62;
    const nearPoi = state.surface.pois.find((p) => !p.collected && dist(r.x, r.y, p.x, p.y) <= 56);
    if (atPad) drawChip('interact', 'RETURN TO ORBIT [E]', PALETTE.emerald, true);
    else if (nearPoi) drawChip('interact', `HARVEST ${nearPoi.badge} [E]`, PALETTE.emerald, true);
    else drawChip('interact', 'RETURN AT PAD [E]', PALETTE.textMuted);
    drawChip('mute', state.audio.isMuted() ? 'AUDIO: OFF [R]' : 'AUDIO: ON [R]', PALETTE.textMuted);
    ctx.textAlign = 'right';
    ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText('WASD / Click Drive', x + barW - 14, y + 26);
  } else {
    drawChip('scan', 'SPECTRAL SCAN [SPACE]', PALETTE.cyan);
    if (nearestBody) {
      const lbl = nearestBody.hasSurface
        ? `DEPLOY ROVER: ${nearestBody.name.toUpperCase()} [E]`
        : nearestBody.kind === 'gate'
          ? `WARP CORRIDOR [E]`
          : `SCAN ORBIT: ${nearestBody.name.toUpperCase()} [E]`;
      drawChip('interact', lbl, PALETTE.emerald, true);
    }
    drawChip('map', state.screen === SCREEN.STARMAP ? 'CLOSE MAP [M]' : 'STAR MAP [M]', PALETTE.amber, state.screen === SCREEN.STARMAP);
    drawChip('mute', state.audio.isMuted() ? 'AUDIO: OFF [R]' : 'AUDIO: ON [R]', PALETTE.textMuted);
    ctx.textAlign = 'right';
    ctx.font = '600 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText('WASD Fly · Shift Brake', x + barW - 14, y + 26);
  }
}

function drawStarMapOverlay(ctx, state, buttons) {
  ctx.fillStyle = 'rgba(4, 6, 13, 0.78)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  const mw = 960;
  const mh = 510;
  const mx = (VIEW.width - mw) / 2;
  const my = 104;
  drawPanel(ctx, mx, my, mw, mh, PALETTE.panelBorderWarm, 'rgba(10, 16, 34, 0.95)');

  ctx.textAlign = 'left';
  ctx.font = '800 18px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = PALETTE.text;
  ctx.fillText('STRATEGIC 3-SECTOR STAR CHART & ROUTE PLANNER', mx + 24, my + 34);

  ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText('Select any charted site in current sector to lock navigation vector & fuel estimate · Press [M] to return to cockpit', mx + 24, my + 56);

  // Draw 3 sectors side-by-side
  const colW = 292;
  for (let si = 0; si < 3; si += 1) {
    const sec = state.universe.sectors[si];
    const cx = mx + 24 + si * (colW + 18);
    const cy = my + 76;
    const ch = 355;
    const isHere = state.sectorIndex === si;

    drawPanel(ctx, cx, cy, colW, ch, isHere ? PALETTE.amber : 'rgba(91, 231, 255, 0.2)', 'rgba(6, 11, 24, 0.9)');

    ctx.textAlign = 'left';
    ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = isHere ? PALETTE.amber : PALETTE.cyan;
    ctx.fillText(`${sec.code} · ${sec.name}`, cx + 14, cy + 26);

    ctx.textAlign = 'right';
    ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(isHere ? 'CURRENT SECTOR' : sec.auRange, cx + colW - 14, cy + 26);

    // Mini orbital plot with sector nebula glow
    const mapCx = cx + colW / 2;
    const mapCy = cy + 126;
    const scale = 0.115;

    const plotGlow = ctx.createRadialGradient(mapCx, mapCy, 8, mapCx, mapCy, 114);
    plotGlow.addColorStop(0, `${sec.starGlow}28`);
    plotGlow.addColorStop(0.65, `rgba(${sec.nebulaTint[0]}, ${sec.nebulaTint[1]}, ${sec.nebulaTint[2]}, 0.14)`);
    plotGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = plotGlow;
    ctx.beginPath();
    ctx.arc(mapCx, mapCy, 114, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(141, 162, 199, 0.16)';
    ctx.lineWidth = 1;
    for (const r of [42, 78, 108]) {
      ctx.beginPath();
      ctx.arc(mapCx, mapCy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Star dot with soft corona
    const sg = ctx.createRadialGradient(mapCx, mapCy, 2, mapCx, mapCy, 18);
    sg.addColorStop(0, '#ffffff');
    sg.addColorStop(0.45, sec.starColor);
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(mapCx, mapCy, 18, 0, Math.PI * 2);
    ctx.fill();

    // Route legs between bodies in sector
    ctx.strokeStyle = 'rgba(244, 184, 96, 0.25)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    sec.bodies.forEach((b, idx) => {
      const px = mapCx + b.x * scale;
      const py = mapCy + b.y * scale;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // Bodies list below plot
    let ly = cy + 230;
    for (const b of sec.bodies) {
      const px = mapCx + b.x * scale;
      const py = mapCy + b.y * scale;
      const known = b.scanned || b.visited;
      const isTgt = isHere && state.targetBodyId === b.id;

      ctx.fillStyle = b.relicCollected ? PALETTE.emerald : isTgt ? PALETTE.amber : known ? PALETTE.cyan : '#4b5a78';
      ctx.beginPath();
      ctx.arc(px, py, isTgt ? 5.5 : 4.2, 0, Math.PI * 2);
      ctx.fill();
      if (b.ringed) {
        ctx.strokeStyle = b.relicCollected ? PALETTE.emerald : isTgt ? PALETTE.amber : 'rgba(176, 224, 255, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(px, py, 9, 3.2, b.ringTilt, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (isTgt) {
        const sx = mapCx + state.ship.x * scale;
        const sy = mapCy + state.ship.y * scale;
        ctx.save();
        ctx.strokeStyle = PALETTE.amber;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.restore();
      }

      // List row
      const rowY = ly - 12;
      if (isHere) {
        roundRect(ctx, cx + 10, rowY, colW - 20, 22, 4);
        ctx.fillStyle = isTgt ? 'rgba(244, 184, 96, 0.16)' : 'rgba(255,255,255,0.03)';
        ctx.fill();
        addBtn(buttons, 'targetBody', cx + 10, rowY, colW - 20, 22, b.id);
      }

      ctx.textAlign = 'left';
      ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = known ? PALETTE.text : PALETTE.textMuted;
      ctx.fillText(known ? b.name : 'Uncharted Signal', cx + 18, ly + 3);

      const est = isHere ? `${estimateFuelCost(state.ship.x, state.ship.y, b.x, b.y, state.upgrades)}F` : b.kind.toUpperCase();
      ctx.textAlign = 'right';
      ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = b.relicCollected ? PALETTE.emerald : isTgt ? PALETTE.amber : PALETTE.cyan;
      ctx.fillText(b.relicCollected ? 'DONE' : est, cx + colW - 18, ly + 3);
      ly += 24;
    }

    // Ship position marker
    if (isHere) {
      const sx = mapCx + state.ship.x * scale;
      const sy = mapCy + state.ship.y * scale;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(sx, sy, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Inter-sector link arrows placed cleanly in column gutters
  ctx.fillStyle = PALETTE.amber;
  ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('▶', mx + 24 + colW + 9, my + 206);
  ctx.fillText('▶', mx + 24 + colW * 2 + 27, my + 206);

  // Color-coded legend strip & Close / Return to cockpit button
  const legendItems = [
    { label: 'CHARTED', col: PALETTE.cyan, hollow: false, x: VIEW.width / 2 - 205 },
    { label: 'LOCKED TARGET', col: PALETTE.amber, hollow: false, x: VIEW.width / 2 - 102 },
    { label: 'RELIC SECURED', col: PALETTE.emerald, hollow: false, x: VIEW.width / 2 + 26 },
    { label: 'UNCHARTED SIGNAL', col: PALETTE.textMuted, hollow: true, x: VIEW.width / 2 + 158 },
  ];
  ctx.font = '600 10.5px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  for (const item of legendItems) {
    ctx.beginPath();
    ctx.arc(item.x, my + mh - 65, 3.6, 0, Math.PI * 2);
    if (item.hollow) {
      ctx.strokeStyle = item.col;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    } else {
      ctx.fillStyle = item.col;
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(item.label, item.x + 8, my + mh - 61.5);
  }

  const btnW = 210;
  const btnX = (VIEW.width - btnW) / 2;
  const btnY = my + mh - 50;
  roundRect(ctx, btnX, btnY, btnW, 34, 6);
  ctx.fillStyle = PALETTE.amber;
  ctx.fill();
  ctx.fillStyle = '#060913';
  ctx.font = '800 12.5px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('RETURN TO FLIGHT [M]', VIEW.width / 2, btnY + 21);
  addBtn(buttons, 'map', btnX, btnY, btnW, 34);
}

function drawTitleOverlay(ctx, buttons) {
  const pw = 560;
  const ph = 250;
  const px = (VIEW.width - pw) / 2;
  const py = (VIEW.height - ph) / 2 + 12;
  drawPanel(ctx, px, py, pw, ph, PALETTE.panelBorderWarm, 'rgba(6, 10, 22, 0.88)');

  ctx.textAlign = 'center';
  ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = PALETTE.cyan;
  ctx.fillText('DEEP-SPACE & PLANETARY ROVER EXPEDITION', VIEW.width / 2, py + 38);

  ctx.font = '900 44px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = PALETTE.text;
  ctx.fillText('VELA DRIFT', VIEW.width / 2, py + 92);

  ctx.font = '500 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = PALETTE.textMuted;
  ctx.fillText('Ride gravity slingshots, pulse spectral scans, deploy the surface rover,', VIEW.width / 2, py + 126);
  ctx.fillText('harvest deuterium & recover 7 ancient relics across 3 sectors.', VIEW.width / 2, py + 148);

  const bw = 240;
  const bh = 44;
  const bx = (VIEW.width - bw) / 2;
  const by = py + 178;
  roundRect(ctx, bx, by, bw, bh, 8);
  ctx.fillStyle = PALETTE.amber;
  ctx.fill();
  ctx.fillStyle = '#060913';
  ctx.font = '800 15px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('LAUNCH EXPEDITION [ENTER]', VIEW.width / 2, by + 27);
  addBtn(buttons, 'start', bx, by, bw, bh);
}

function drawDebriefOverlay(ctx, state, buttons) {
  ctx.fillStyle = 'rgba(4, 6, 13, 0.72)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  const pw = 580;
  const ph = 330;
  const px = (VIEW.width - pw) / 2;
  const py = (VIEW.height - ph) / 2;
  drawPanel(ctx, px, py, pw, ph, PALETTE.emerald, 'rgba(8, 14, 30, 0.94)');

  ctx.textAlign = 'center';
  ctx.font = '800 11.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = PALETTE.emerald;
  ctx.fillText(state.endReason || 'EXPEDITION CYCLE ARCHIVED', VIEW.width / 2, py + 38);

  ctx.font = '900 30px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = PALETTE.text;
  ctx.fillText(computeRankTitle(state.logbook), VIEW.width / 2, py + 76);

  // Metrics grid
  const stats = [
    ['ARCHIVE SCORE', String(state.logbook.score), PALETTE.amber],
    ['RELICS CHARTED', `${state.logbook.relics.length} / ${state.logbook.totalRelics}`, PALETTE.emerald],
    ['SECTOR REACHED', `0${state.sectorIndex + 1} / 03`, PALETTE.cyan],
    ['SLINGSHOTS', String(state.logbook.slingshots), PALETTE.text],
  ];
  const cw = 122;
  stats.forEach(([lbl, val, col], idx) => {
    const sx = px + 30 + idx * (cw + 12);
    const sy = py + 102;
    drawPanel(ctx, sx, sy, cw, 68, 'rgba(91, 231, 255, 0.2)', 'rgba(255,255,255,0.03)');
    ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(lbl, sx + cw / 2, sy + 24);
    ctx.font = '800 20px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = col;
    ctx.fillText(val, sx + cw / 2, sy + 50);
  });

  // Recovered relics strip
  ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = PALETTE.textMuted;
  const relicList = state.logbook.relics.length ? state.logbook.relics.join(' · ') : 'No surface relics recovered on this cycle';
  ctx.fillText(relicList.slice(0, 74), VIEW.width / 2, py + 206);

  ctx.fillStyle = PALETTE.cyan;
  ctx.fillText(`Surfaces Explored: ${state.logbook.surfacesExplored}  ·  Spectral Scans: ${state.logbook.scansFired}  ·  Fuel Left: ${Math.round(state.ship.fuel)}`, VIEW.width / 2, py + 232);

  const bw = 240;
  const bh = 42;
  const bx = (VIEW.width - bw) / 2;
  const by = py + 258;
  roundRect(ctx, bx, by, bw, bh, 8);
  ctx.fillStyle = PALETTE.emerald;
  ctx.fill();
  ctx.fillStyle = '#060913';
  ctx.font = '800 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('NEW EXPEDITION [ENTER]', VIEW.width / 2, by + 26);
  addBtn(buttons, 'restart', bx, by, bw, bh);
}

/** Render HUD, Field Log, Overlays, and update clickable HUD buttons. */
export function renderHud(ctx, state, nearestBody, buttons) {
  buttons.length = 0;

  if (state.screen === SCREEN.TITLE) {
    drawTelemetryCluster(ctx, state);
    drawFieldLog(ctx, state);
    drawTitleOverlay(ctx, buttons);
    return;
  }

  drawTelemetryCluster(ctx, state);
  drawFieldLog(ctx, state);
  drawDiscoveryToast(ctx, state.logbook.toast);

  if (state.screen === SCREEN.STARMAP) {
    drawStarMapOverlay(ctx, state, buttons);
  } else if (state.screen === SCREEN.DEBRIEF) {
    drawDebriefOverlay(ctx, state, buttons);
  } else {
    drawActionBar(ctx, state, nearestBody, buttons);
  }
}
