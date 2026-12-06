// Master-grade planetary surface renderer: 3D hill-shaded craters, biome outcrops, monolith relics, steaming geysers, octagonal pad & 6-wheel rover.

import { PALETTE, ROVER_CFG, VIEW } from './config.js';
import { clamp, dist, fbm2D, lerp, mulberry32 } from './rng.js';

const surfaceBgCache = new Map();

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function getSurfaceBackdrop(surface) {
  const key = `${surface.body.id}`;
  if (surfaceBgCache.has(key)) return surfaceBgCache.get(key);

  const W = ROVER_CFG.width;
  const H = ROVER_CFG.height;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // High-res offscreen hillshade buffer (440x273 upscaled smoothly to 1320x820)
  const bw = 440;
  const bh = 273;
  const sx = bw / W;
  const sy = bh / H;
  const seed = Math.round(surface.body.radius * 37) + surface.body.name.length * 101;
  const rand = mulberry32(seed);
  const biome = surface.body.biome;

  // Generate procedural craters clear of the pad and immediate POIs
  const craters = [];
  for (let i = 0; i < 20; i += 1) {
    const cx = (0.06 + rand() * 0.88) * bw;
    const cy = (0.08 + rand() * 0.84) * bh;
    const cr = 10 + rand() * 26;
    const px = cx / sx;
    const py = cy / sy;
    if (dist(px, py, surface.pad.x, surface.pad.y) < cr / sx + 48) continue;
    let clear = true;
    for (const p of surface.pois) {
      if (dist(px, py, p.x, p.y) < cr / sx + 34) {
        clear = false;
        break;
      }
    }
    if (clear) craters.push({ cx, cy, cr, depth: 0.22 + rand() * 0.22 });
  }

  // Continuous heightfield array
  const hMap = new Float32Array(bw * bh);
  const offset = seed * 0.13;
  for (let y = 0; y < bh; y += 1) {
    for (let x = 0; x < bw; x += 1) {
      let h = fbm2D(x / 58 + offset, y / 58 + offset * 0.6, seed, 4);
      const ridge = 1 - Math.abs(fbm2D(x / 30 + offset * 0.4, y / 30 - offset, seed + 19, 3) * 2 - 1);
      if (biome === 'cryo') h = h * 0.72 + ridge * 0.28;
      else if (biome === 'crystal') h = h * 0.55 + Math.pow(ridge, 1.4) * 0.45;
      else if (biome === 'desert') h = h * 0.68 + (Math.sin(x * 0.08 + h * 4.5) * 0.5 + 0.5) * 0.32;
      else h = h * 0.75 + ridge * 0.25;

      for (const c of craters) {
        const d = Math.hypot(x - c.cx, y - c.cy) / c.cr;
        if (d < 1.45) {
          const bowl = Math.exp(-Math.pow(d / 0.56, 2));
          const rim = Math.exp(-Math.pow((d - 0.94) / 0.22, 2));
          const peak = c.cr > 22 ? Math.exp(-Math.pow(d / 0.14, 2)) * 0.24 : 0;
          h += (-bowl + rim * 0.48 + peak) * c.depth;
        }
      }
      hMap[y * bw + x] = clamp(h, 0.02, 1.15);
    }
  }

  const buf = document.createElement('canvas');
  buf.width = bw;
  buf.height = bh;
  const bctx = buf.getContext('2d');
  const img = bctx.createImageData(bw, bh);

  // Normalized sunlight vector from upper-left
  const Lx = -0.68;
  const Ly = -0.56;
  const Lz = 0.47;

  for (let y = 0; y < bh; y += 1) {
    const ym = Math.max(0, y - 1);
    const yp = Math.min(bh - 1, y + 1);
    for (let x = 0; x < bw; x += 1) {
      const xm = Math.max(0, x - 1);
      const xp = Math.min(bw - 1, x + 1);

      const h = hMap[y * bw + x];
      const dzdx = (hMap[y * bw + xp] - hMap[y * bw + xm]) * 11.5;
      const dzdy = (hMap[yp * bw + x] - hMap[ym * bw + x]) * 11.5;
      const nLen = Math.hypot(dzdx, dzdy, 1);
      const nx = -dzdx / nLen;
      const ny = -dzdy / nLen;
      const nz = 1 / nLen;

      const dot = nx * Lx + ny * Ly + nz * Lz;
      const hill = clamp(0.46 + dot * 0.78, 0.16, 1.36);

      // Subtle organic topographic contour line glow inside pixel shader
      const contourFrac = Math.abs(((h * 6.5) % 1) - 0.5);
      const iso = smoothstep(0.024, 0, Math.abs(contourFrac - 0.5) < 0.03 ? 0 : contourFrac) * 0.16;

      // Crevasse / glowing vein fissure noise
      const fissureNoise = Math.abs(fbm2D(x / 34 + 3.2, y / 34 - 1.9, seed + 88, 3) - 0.5);
      const fissure = smoothstep(0.032, 0.004, fissureNoise) * smoothstep(0.54, 0.25, h);

      let r, g, b;
      const t = clamp((h - 0.12) / 0.82, 0, 1);
      if (biome === 'volcanic') {
        r = lerp(34, 152, t) * hill + fissure * 245;
        g = lerp(22, 64, t) * hill + fissure * 105;
        b = lerp(28, 52, t) * hill + fissure * 24;
      } else if (biome === 'desert') {
        r = lerp(74, 212, t) * hill + iso * 45;
        g = lerp(42, 146, t) * hill + iso * 34;
        b = lerp(24, 78, t) * hill + iso * 18;
      } else if (biome === 'crystal') {
        r = lerp(14, 72, t) * hill + fissure * 85;
        g = lerp(44, 174, t) * hill + fissure * 215;
        b = lerp(64, 192, t) * hill + fissure * 205;
      } else {
        // cryo
        r = lerp(18, 96, t) * hill + fissure * 65 + iso * 48;
        g = lerp(38, 152, t) * hill + fissure * 190 + iso * 82;
        b = lerp(74, 214, t) * hill + fissure * 235 + iso * 110;
      }

      const idx = (y * bw + x) * 4;
      img.data[idx] = Math.min(255, Math.round(r));
      img.data[idx + 1] = Math.min(255, Math.round(g));
      img.data[idx + 2] = Math.min(255, Math.round(b));
      img.data[idx + 3] = 255;
    }
  }
  bctx.putImageData(img, 0, 0);

  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(buf, 0, 0, W, H);

  // Stamp 3D-shaded biome rock boulders & ice/crystal spires with directional drop shadows
  for (let i = 0; i < 40; i += 1) {
    const rx = 50 + rand() * (W - 100);
    const ry = 55 + rand() * (H - 110);
    if (dist(rx, ry, surface.pad.x, surface.pad.y) < 92) continue;
    if (dist(rx, ry, surface.pad.x + 38, surface.pad.y - 12) < 60) continue;
    let ok = true;
    for (const p of surface.pois) {
      if (dist(rx, ry, p.x, p.y) < 70) ok = false;
    }
    if (!ok) continue;

    const rad = 5 + rand() * 11;
    // Directional cast shadow (+x, +y away from upper-left sun)
    ctx.fillStyle = 'rgba(4, 8, 18, 0.42)';
    ctx.beginPath();
    ctx.ellipse(rx + rad * 0.65, ry + rad * 0.5, rad * 1.15, rad * 0.72, 0.55, 0, Math.PI * 2);
    ctx.fill();

    // Shaded boulder polygon
    const nVerts = biome === 'crystal' ? 5 : 6 + Math.floor(rand() * 3);
    ctx.save();
    ctx.translate(rx, ry);
    const rg = ctx.createLinearGradient(-rad, -rad, rad, rad);
    if (biome === 'cryo') {
      rg.addColorStop(0, '#c8f0ff');
      rg.addColorStop(0.55, '#4b86b8');
      rg.addColorStop(1, '#193152');
    } else if (biome === 'volcanic') {
      rg.addColorStop(0, '#8f5a4a');
      rg.addColorStop(0.6, '#3b2424');
      rg.addColorStop(1, '#140c0f');
    } else if (biome === 'desert') {
      rg.addColorStop(0, '#f0be7a');
      rg.addColorStop(0.6, '#965a2e');
      rg.addColorStop(1, '#3b2112');
    } else {
      rg.addColorStop(0, '#b5fff2');
      rg.addColorStop(0.55, '#2b8f9c');
      rg.addColorStop(1, '#112c3b');
    }
    ctx.fillStyle = rg;
    ctx.beginPath();
    for (let v = 0; v < nVerts; v += 1) {
      const va = (v / nVerts) * Math.PI * 2 + rand() * 0.35;
      const vr = rad * (0.68 + rand() * 0.4);
      if (v === 0) ctx.moveTo(Math.cos(va) * vr, Math.sin(va) * vr);
      else ctx.lineTo(Math.cos(va) * vr, Math.sin(va) * vr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Faint survey crosshair ticks only (no blocky staircase grid!)
  ctx.strokeStyle = 'rgba(220, 240, 255, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 220; x < W; x += 220) {
    for (let y = 160; y < H; y += 165) {
      ctx.beginPath();
      ctx.moveTo(x - 7, y);
      ctx.lineTo(x + 7, y);
      ctx.moveTo(x, y - 7);
      ctx.lineTo(x, y + 7);
      ctx.stroke();
    }
  }

  surfaceBgCache.set(key, canvas);
  return canvas;
}

function drawLanderPad(ctx, pad, nearPad, time) {
  ctx.save();
  ctx.translate(pad.x, pad.y);

  // Scorch blast halo & ground shadow
  const scorch = ctx.createRadialGradient(0, 0, 14, 0, 0, 56);
  scorch.addColorStop(0, 'rgba(6, 10, 20, 0.62)');
  scorch.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = scorch;
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.fill();

  // Outer dashed guide circle
  ctx.strokeStyle = nearPad ? PALETTE.emerald : PALETTE.cyan;
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, 42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // 4 diagonal landing struts
  ctx.strokeStyle = '#6b82aa';
  ctx.lineWidth = 3.5;
  for (const ang of [0.78, 2.35, 3.92, 5.49]) {
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * 18, Math.sin(ang) * 18);
    ctx.lineTo(Math.cos(ang) * 32, Math.sin(ang) * 32);
    ctx.stroke();
  }

  // Octagonal steel platform
  ctx.fillStyle = '#1b2944';
  ctx.strokeStyle = '#7e9bc9';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const vx = Math.cos(a) * 26;
    const vy = Math.sin(a) * 26;
    if (i === 0) ctx.moveTo(vx, vy);
    else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Recessed central docking ring & amber chevron H-plate
  ctx.fillStyle = '#0e172a';
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.amber;
  ctx.fillRect(-10, -3.5, 20, 7);

  // Blinking corner beacons
  const pulse = Math.sin(time * 5) > 0;
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    ctx.fillStyle = nearPad ? PALETTE.emerald : pulse ? PALETTE.cyan : '#275973';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 21, Math.sin(a) * 21, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = nearPad ? PALETTE.emerald : PALETTE.text;
  ctx.fillText(nearPad ? '[E] LAUNCH TO ORBIT' : 'LANDER PAD', 0, 56);
  ctx.restore();
}

function drawSurfacePoi(ctx, p, biome, near, time) {
  const color = p.collected
    ? '#4d6080'
    : p.kind === 'relic'
      ? PALETTE.emerald
      : p.kind === 'data'
        ? PALETTE.amber
        : PALETTE.cyan;

  ctx.save();
  ctx.translate(p.x, p.y);

  if (!p.collected) {
    const glow = ctx.createRadialGradient(0, 0, 3, 0, 0, 42);
    glow.addColorStop(0, `${color}66`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 42, 0, Math.PI * 2);
    ctx.fill();
  }

  if (p.kind === 'relic') {
    // Ground ruin halo & directional shadow
    ctx.strokeStyle = p.collected ? '#36445c' : 'rgba(87, 227, 156, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(4, 8, 18, 0.48)';
    ctx.beginPath();
    ctx.ellipse(9, 7, 14, 7, 0.5, 0, Math.PI * 2);
    ctx.fill();

    // Faceted crystalline alien monolith obelisk
    const obGrad = ctx.createLinearGradient(-12, -16, 12, 16);
    obGrad.addColorStop(0, p.collected ? '#2a374f' : '#c8ffe5');
    obGrad.addColorStop(0.5, p.collected ? '#1b2436' : PALETTE.emerald);
    obGrad.addColorStop(1, '#0c3b2c');
    ctx.fillStyle = obGrad;
    ctx.strokeStyle = p.collected ? '#4c5f7d' : '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -19);
    ctx.lineTo(11, -3);
    ctx.lineTo(7, 15);
    ctx.lineTo(-7, 15);
    ctx.lineTo(-11, -3);
    ctx.closePath();
    ctx.fill();
    if (!p.collected) ctx.stroke();

    if (!p.collected) {
      // Orbiting energy motes
      for (let m = 0; m < 4; m += 1) {
        const ma = time * 1.9 + (m * Math.PI) / 2;
        ctx.fillStyle = '#d4ffec';
        ctx.beginPath();
        ctx.arc(Math.cos(ma) * 18, Math.sin(ma) * 14, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (p.kind === 'fuel') {
    // Cracked geological geyser vent + animated vapor plume
    const ventCol = biome === 'volcanic' ? '#ff944d' : PALETTE.cyan;
    ctx.strokeStyle = 'rgba(8, 14, 26, 0.65)';
    ctx.lineWidth = 2.2;
    for (let f = 0; f < 5; f += 1) {
      const fa = (f / 5) * Math.PI * 2 + 0.3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(fa) * 20, Math.sin(fa) * 18);
      ctx.stroke();
    }
    ctx.fillStyle = '#0d1a2e';
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.collected ? '#2d445c' : ventCol;
    ctx.beginPath();
    ctx.ellipse(0, 0, 8, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (!p.collected) {
      for (let v = 0; v < 4; v += 1) {
        const phase = (time * 0.75 + v * 0.25) % 1;
        const vy = -6 - phase * 26;
        const vx = Math.sin(time * 2.5 + v * 1.7) * 5;
        ctx.fillStyle = biome === 'volcanic'
          ? `rgba(255, 175, 110, ${(1 - phase) * 0.42})`
          : `rgba(170, 244, 255, ${(1 - phase) * 0.42})`;
        ctx.beginPath();
        ctx.arc(vx, vy, 3.5 + phase * 6.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    // Deployed Surveyor Telemetry Pod
    ctx.fillStyle = 'rgba(4, 8, 18, 0.45)';
    ctx.beginPath();
    ctx.ellipse(7, 6, 15, 8, 0.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1f3f6e';
    ctx.strokeStyle = p.collected ? '#4d6080' : PALETTE.amber;
    ctx.lineWidth = 1.4;
    ctx.fillRect(-16, -4, 32, 8);
    ctx.strokeRect(-16, -4, 32, 8);

    ctx.fillStyle = p.collected ? '#2a374f' : '#e6eefc';
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.collected ? '#4d6080' : PALETTE.amber;
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  if (p.revealed || p.collected || near) {
    ctx.font = '600 11.5px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    const label = p.collected ? `${p.title} · HARVESTED` : near ? `[E] ${p.badge}` : `${p.title} · ${p.badge}`;
    const w = Math.max(115, ctx.measureText(label).width + 18);
    ctx.fillStyle = 'rgba(6, 9, 19, 0.86)';
    ctx.fillRect(-w / 2, -42, w, 20);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(-w / 2, -42, w, 20);
    ctx.fillStyle = p.collected ? PALETTE.textMuted : color;
    ctx.fillText(label, 0, -28);
  }
  ctx.restore();
}

function drawRover(ctx, rover, time) {
  // Embossed dual tire tracks
  ctx.save();
  for (let i = 1; i < rover.tracks.length; i += 1) {
    const a = rover.tracks[i - 1];
    const b = rover.tracks[i];
    if (Math.hypot(b.x1 - a.x1, b.y1 - a.y1) > 28) continue;
    ctx.strokeStyle = 'rgba(200, 228, 255, 0.14)';
    ctx.lineWidth = 5.2;
    ctx.beginPath();
    ctx.moveTo(a.x1, a.y1);
    ctx.lineTo(b.x1, b.y1);
    ctx.moveTo(a.x2, a.y2);
    ctx.lineTo(b.x2, b.y2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(8, 14, 28, 0.62)';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(a.x1, a.y1);
    ctx.lineTo(b.x1, b.y1);
    ctx.moveTo(a.x2, a.y2);
    ctx.lineTo(b.x2, b.y2);
    ctx.stroke();
  }
  ctx.restore();

  // Surface dust puffs
  for (const p of rover.dust) {
    ctx.fillStyle = `rgba(210, 228, 248, ${(p.life / p.maxLife) * 0.36})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4 + (1 - p.life / p.maxLife) * 6, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.translate(rover.x, rover.y);

  // Soft ground contact shadow
  ctx.fillStyle = 'rgba(4, 8, 18, 0.45)';
  ctx.save();
  ctx.translate(5, 5);
  ctx.rotate(rover.angle);
  ctx.fillRect(-15, -12, 30, 24);
  ctx.restore();

  ctx.rotate(rover.angle);

  // Volumetric dual-beam headlamp
  const cone = ctx.createRadialGradient(14, 0, 4, 14, 0, 215);
  cone.addColorStop(0, 'rgba(255, 246, 210, 0.36)');
  cone.addColorStop(0.45, 'rgba(135, 238, 255, 0.15)');
  cone.addColorStop(1, 'rgba(91, 231, 255, 0)');
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(14, -5);
  ctx.lineTo(220, -78);
  ctx.lineTo(220, 78);
  ctx.lineTo(14, 5);
  ctx.closePath();
  ctx.fill();

  // Rocker-bogie suspension struts
  ctx.strokeStyle = '#7e97c2';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-12, -10);
  ctx.lineTo(11, -10);
  ctx.moveTo(-12, 10);
  ctx.lineTo(11, 10);
  ctx.stroke();

  // 6 treaded tires
  ctx.fillStyle = '#141c2c';
  ctx.strokeStyle = '#6c82aa';
  ctx.lineWidth = 1;
  for (const wx of [-12, 0, 11]) {
    for (const wy of [-13, 9]) {
      ctx.fillRect(wx - 4.2, wy, 8.4, 4);
      ctx.strokeRect(wx - 4.2, wy, 8.4, 4);
    }
  }

  // Sculpted chassis + solar wings + dish mast
  const chGrad = ctx.createLinearGradient(-15, -8, 15, 8);
  chGrad.addColorStop(0, '#eef5ff');
  chGrad.addColorStop(1, '#9fb6de');
  ctx.fillStyle = chGrad;
  ctx.strokeStyle = '#4c6591';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(15, -6);
  ctx.lineTo(15, 6);
  ctx.lineTo(10, 8.5);
  ctx.lineTo(-14, 8.5);
  ctx.lineTo(-14, -8.5);
  ctx.lineTo(10, -8.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#234a80';
  ctx.fillRect(-12, -5.5, 11, 11);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillRect(2, -5, 9, 10);

  // Rotating parabolic dish + blinking beacon mast
  ctx.fillStyle = Math.sin(time * 8) > 0 ? PALETTE.cyan : '#3b6f8a';
  ctx.beginPath();
  ctx.arc(-6, 0, 3.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/** Render the playable planetary surface exploration scene centered on the rover. */
export function renderSurfaceScene(ctx, state) {
  const s = state.surface;
  if (!s) return;
  const r = s.rover;

  ctx.fillStyle = '#060913';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  const camX = Math.max(VIEW.width / 2, Math.min(ROVER_CFG.width - VIEW.width / 2, r.x));
  const camY = Math.max(VIEW.height / 2, Math.min(ROVER_CFG.height - VIEW.height / 2, r.y));

  ctx.save();
  ctx.translate(VIEW.width / 2 - camX, VIEW.height / 2 - camY);

  ctx.drawImage(getSurfaceBackdrop(s), 0, 0);

  const nearPad = dist(r.x, r.y, s.pad.x, s.pad.y) <= ROVER_CFG.interactRadius + 8;
  drawLanderPad(ctx, s.pad, nearPad, state.elapsed);

  for (const p of s.pois) {
    const near = !p.collected && dist(r.x, r.y, p.x, p.y) <= ROVER_CFG.interactRadius;
    drawSurfacePoi(ctx, p, s.body.biome, near, state.elapsed);
  }

  // Dual-ring glowing surface sonar waves
  for (const w of s.sonarWaves) {
    const alpha = clamp(1 - w.radius / w.maxRadius * 0.4, 0.25, 0.85);
    ctx.save();
    ctx.strokeStyle = `rgba(91, 231, 255, ${alpha})`;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(91, 231, 255, ${alpha * 0.22})`;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(w.x, w.y, Math.max(4, w.radius - 7), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawRover(ctx, r, state.elapsed);
  ctx.restore();
}
