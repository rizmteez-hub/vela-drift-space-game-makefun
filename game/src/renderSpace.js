// Master-grade 2D space renderer: dual-tone nebula cache, per-pixel 3D shaded planets, eclipse-shadowed rings, lensing anomalies, VELA-07 starship.

import { PALETTE, SHIP_CFG, VIEW } from './config.js';
import { clamp, fbm2D, lerp, mulberry32 } from './rng.js';
import { estimateFuelCost } from './universe.js';

const backdropCache = new Map();
const planetSpriteCache = new Map();
const starSpriteCache = new Map();

function hexToRgb(hex) {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function getBackdrop(sector, seed) {
  const key = `${seed}-${sector.index}`;
  if (backdropCache.has(key)) return backdropCache.get(key);

  const canvas = document.createElement('canvas');
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  const ctx = canvas.getContext('2d');

  // Deep abyssal space gradient
  const bg = ctx.createRadialGradient(VIEW.width * 0.52, VIEW.height * 0.44, 30, VIEW.width * 0.5, VIEW.height * 0.5, 900);
  bg.addColorStop(0, '#0f1c3b');
  bg.addColorStop(0.48, '#080e22');
  bg.addColorStop(1, '#03050c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  // Dual-tone domain-warped volumetric nebula + absorption dust lanes
  const nw = 240;
  const nh = 135;
  const nebCanvas = document.createElement('canvas');
  nebCanvas.width = nw;
  nebCanvas.height = nh;
  const nctx = nebCanvas.getContext('2d');
  const img = nctx.createImageData(nw, nh);
  const [tr, tg, tb] = sector.nebulaTint;
  const secTint = sector.index === 0 ? [244, 165, 86] : sector.index === 1 ? [255, 198, 108] : [75, 224, 255];

  for (let y = 0; y < nh; y += 1) {
    for (let x = 0; x < nw; x += 1) {
      const warpX = fbm2D(x / 46, y / 46, seed + sector.index * 19, 3) * 1.4;
      const warpY = fbm2D(x / 46 + 5.2, y / 46 + 1.8, seed + sector.index * 23, 3) * 1.4;
      const n1 = fbm2D(x / 42 + warpX, y / 34 + warpY, seed + sector.index * 31, 4);
      const n2 = fbm2D(x / 22 + warpX * 0.7, y / 20 - warpY * 0.5, seed + sector.index * 71, 3);
      const dustRift = Math.abs(fbm2D(x / 30 + 2.4, y / 26 + 8.1, seed + sector.index * 97, 3) - 0.5);
      const carve = smoothCut(dustRift, 0.03, 0.16);
      const diagBand = Math.exp(-Math.pow((y / nh - (0.72 - 0.45 * (x / nw))) * 3.1, 2));
      const density = clamp((n1 * 0.62 + n2 * 0.38 - 0.31 + diagBand * 0.12) * 1.6 * (0.45 + 0.55 * carve), 0, 1);
      const warmMix = clamp((n2 - 0.48) * 2.2, 0, 1);

      const idx = (y * nw + x) * 4;
      img.data[idx] = Math.min(255, Math.round(lerp(tr, secTint[0], warmMix * 0.68) + n1 * 48));
      img.data[idx + 1] = Math.min(255, Math.round(lerp(tg, secTint[1], warmMix * 0.68) + n2 * 44));
      img.data[idx + 2] = Math.min(255, Math.round(lerp(tb, secTint[2], warmMix * 0.68) + n1 * 62));
      img.data[idx + 3] = Math.min(138, Math.round(density * 145));
    }
  }
  nctx.putImageData(img, 0, 0);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(nebCanvas, 0, 0, VIEW.width, VIEW.height);
  ctx.restore();

  // Multi-depth starfield: 340 pinpoint stars + 12 diffraction-spiked hero stars
  const rand = mulberry32(seed + sector.index * 503);
  for (let i = 0; i < 340; i += 1) {
    const sx = rand() * VIEW.width;
    const sy = rand() * VIEW.height;
    const tier = rand();
    const r = tier < 0.08 ? 1.7 + rand() * 0.6 : tier < 0.3 ? 1.05 + rand() * 0.4 : 0.55 + rand() * 0.55;
    const alpha = tier < 0.08 ? 0.85 : 0.22 + rand() * 0.65;
    const tint = rand();
    const col = tint < 0.24 ? `148, 226, 255` : tint < 0.42 ? `255, 214, 152` : `236, 244, 255`;
    ctx.fillStyle = `rgba(${col}, ${alpha})`;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 12; i += 1) {
    const sx = 40 + rand() * (VIEW.width - 80);
    const sy = 40 + rand() * (VIEW.height - 80);
    const spike = 6 + rand() * 8;
    const warm = rand() < 0.4;
    const col = warm ? '255, 224, 175' : '185, 238, 255';
    const g = ctx.createRadialGradient(sx, sy, 0.5, sx, sy, spike * 1.4);
    g.addColorStop(0, `rgba(${col}, 0.85)`);
    g.addColorStop(0.35, `rgba(${col}, 0.22)`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, spike * 1.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(${col}, 0.55)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sx - spike, sy);
    ctx.lineTo(sx + spike, sy);
    ctx.moveTo(sx, sy - spike);
    ctx.lineTo(sx, sy + spike);
    ctx.stroke();
  }

  backdropCache.set(key, canvas);
  return canvas;
}

function smoothCut(val, edge0, edge1) {
  const t = clamp((val - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function getStarSprite(sector, seed) {
  const key = `${seed}-star-${sector.index}`;
  if (starSpriteCache.has(key)) return starSpriteCache.get(key);

  const r = sector.star.radius * 0.78;
  const size = Math.ceil(r * 2 + 8);
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const cx = size / 2;
  const cy = size / 2;
  const cCore = hexToRgb(sector.starColor);
  const cGlow = hexToRgb(sector.starGlow);

  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      const dx = px - cx;
      const dy = py - cy;
      const d = Math.hypot(dx, dy);
      if (d > r + 1.5) continue;

      const nx = dx / r;
      const ny = dy / r;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const gran = fbm2D(nx * 5.2 + sector.index * 3.1, ny * 5.2 + 1.4, seed + 409, 4);
      const limb = Math.pow(nz, 0.58);
      const heat = clamp(limb * 0.85 + gran * 0.42, 0, 1.15);

      const cr = lerp(cGlow[0], 255, clamp(heat, 0, 1));
      const cg = lerp(cGlow[1], lerp(cCore[1], 255, 0.72), clamp(heat, 0, 1));
      const cb = lerp(cGlow[2], lerp(cCore[2], 255, 0.65), clamp(heat, 0, 1));

      const edgeA = clamp((r + 1.2 - d) / 1.4, 0, 1);
      const idx = (py * size + px) * 4;
      img.data[idx] = Math.min(255, Math.round(cr));
      img.data[idx + 1] = Math.min(255, Math.round(cg));
      img.data[idx + 2] = Math.min(255, Math.round(cb));
      img.data[idx + 3] = Math.round(edgeA * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  starSpriteCache.set(key, c);
  return c;
}

function getPlanetSprite(body, star, seed) {
  // Re-quantize light vector slightly or bake per planet (stars & planets are fixed in sector coordinates)
  const key = `${seed}-${body.id}`;
  if (planetSpriteCache.has(key)) return planetSpriteCache.get(key);

  const R = body.radius;
  const pad = 4;
  const size = Math.ceil(R * 2 + pad * 2);
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const cx = size / 2;
  const cy = size / 2;

  const lx0 = star.x - body.x;
  const ly0 = star.y - body.y;
  const lz0 = R * 2.1 + 95;
  const lLen = Math.max(1, Math.hypot(lx0, ly0, lz0));
  const Lx = lx0 / lLen;
  const Ly = ly0 / lLen;
  const Lz = lz0 / lLen;

  // Half-vector for Blinn-Phong specular (View vector = [0, 0, 1])
  const hx0 = Lx;
  const hy0 = Ly;
  const hz0 = Lz + 1;
  const hLen = Math.max(1e-4, Math.hypot(hx0, hy0, hz0));
  const Hx = hx0 / hLen;
  const Hy = hy0 / hLen;
  const Hz = hz0 / hLen;

  const pSeed = seed + body.name.length * 131 + Math.round(R * 17);
  const rimCol = hexToRgb(body.palette.rim);

  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      const dx = px - cx;
      const dy = py - cy;
      const d = Math.hypot(dx, dy);
      if (d > R + 1.4) continue;

      const nx = clamp(dx / R, -1, 1);
      const ny = clamp(dy / R, -1, 1);
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));

      // Slight axial tilt for 3D spherical feel
      const tx = nx * 0.96 - ny * 0.27;
      const ty = nx * 0.27 + ny * 0.96;
      const u = Math.atan2(tx, nz + 0.12) * 1.45;
      const v = Math.asin(clamp(ty, -0.999, 0.999)) * 1.65;

      const ndotl = nx * Lx + ny * Ly + nz * Lz;
      const diff = clamp((ndotl + 0.13) / 1.13, 0, 1);
      const lit = Math.pow(diff, 0.88);
      const terminator = smoothCut(ndotl, -0.18, 0.25);
      const fresnel = Math.pow(1 - nz, 2.7) * (0.28 + 0.72 * smoothCut(ndotl, -0.25, 0.35));
      const specDot = Math.max(0, nx * Hx + ny * Hy + nz * Hz);

      let sr = 0;
      let sg = 0;
      let sb = 0;
      let emissive = 0;
      let er = 0;
      let eg = 0;
      let eb = 0;
      let specAmt = 0;

      if (body.biome === 'cryo') {
        const terrain = fbm2D(u * 1.9 + 2.3, v * 1.9 + 1.1, pSeed, 4);
        const ridge = Math.abs(fbm2D(u * 3.8 + 7.2, v * 3.8 - 2.1, pSeed + 51, 3) - 0.5);
        const fissure = smoothCut(0.048 - ridge, 0, 0.045);
        const polar = smoothCut(Math.abs(ty), 0.62, 0.88);
        const clouds = smoothCut(fbm2D(u * 2.6 - 4.1, v * 2.1 + 3.7, pSeed + 99, 3), 0.57, 0.78);

        if (terrain > 0.49 || polar > 0.45) {
          const iceT = clamp((terrain - 0.49) * 2.4 + polar * 0.7, 0, 1);
          sr = lerp(115, 224, iceT);
          sg = lerp(176, 246, iceT);
          sb = lerp(224, 255, iceT);
          specAmt = Math.pow(specDot, 22) * 0.18;
        } else {
          const seaT = clamp(terrain / 0.49, 0, 1);
          sr = lerp(18, 52, seaT);
          sg = lerp(46, 114, seaT);
          sb = lerp(98, 178, seaT);
          specAmt = Math.pow(specDot, 36) * 0.45;
        }
        if (clouds > 0.05) {
          sr = lerp(sr, 232, clouds * 0.48);
          sg = lerp(sg, 246, clouds * 0.48);
          sb = lerp(sb, 255, clouds * 0.48);
        }
        emissive = fissure * 0.78;
        er = 86;
        eg = 236;
        eb = 255;
      } else if (body.biome === 'volcanic') {
        const rock = fbm2D(u * 2.4 + 1.7, v * 2.4 + 5.2, pSeed, 4);
        const crack = Math.abs(fbm2D(u * 3.4 - 1.2, v * 3.4 + 2.8, pSeed + 77, 4) - 0.5);
        const lava = smoothCut(0.056 - crack, 0, 0.052);
        const basaltT = clamp(rock * 1.35 - 0.25, 0, 1);
        sr = lerp(34, 128, basaltT);
        sg = lerp(24, 58, basaltT);
        sb = lerp(30, 52, basaltT);
        emissive = lava * 1.25;
        er = lerp(255, 255, lava);
        eg = lerp(92, 205, lava * lava);
        eb = lerp(28, 72, lava * lava);
        specAmt = Math.pow(specDot, 18) * 0.08;
      } else if (body.biome === 'gas') {
        const warp = fbm2D(u * 2.1 + 3.1, v * 2.6 + 1.9, pSeed, 4);
        const swirl = fbm2D(u * 3.8 + warp * 1.6, v * 5.2, pSeed + 33, 3);
        const bands = Math.sin((ty + (warp - 0.5) * 0.28) * 14.5 + swirl * 1.8) * 0.5 + 0.5;
        const stormDist = Math.hypot((u - 0.35) * 1.35, (v + 0.24) * 2.25);
        const storm = smoothCut(0.46 - stormDist, 0, 0.42);
        const stormRing = Math.sin(stormDist * 14) * 0.5 + 0.5;

        sr = lerp(26, 132, bands * 0.7 + swirl * 0.3);
        sg = lerp(92, 232, bands * 0.72 + swirl * 0.28);
        sb = lerp(96, 198, bands * 0.6 + swirl * 0.4);
        if (storm > 0.02) {
          sr = lerp(sr, lerp(244, 196, stormRing), storm * 0.72);
          sg = lerp(sg, lerp(224, 250, stormRing), storm * 0.72);
          sb = lerp(sb, lerp(164, 214, stormRing), storm * 0.72);
        }
        specAmt = Math.pow(specDot, 14) * 0.06;
      } else if (body.biome === 'desert') {
        const dune = fbm2D(u * 2.5 + 4.4, v * 2.5 - 1.3, pSeed, 4);
        const ripple = Math.sin(u * 14 + dune * 5.2) * 0.08 + 0.5;
        const height = clamp(dune * 0.78 + ripple * 0.22, 0, 1);
        sr = lerp(118, 245, height);
        sg = lerp(62, 200, height);
        sb = lerp(34, 120, height);
        specAmt = Math.pow(specDot, 16) * 0.1;
      } else {
        // crystal (Glass Citadel)
        const n = fbm2D(u * 2.8 + 1.2, v * 2.8 + 4.1, pSeed, 4);
        const ridge = 1 - Math.abs(fbm2D(u * 4.5, v * 4.5, pSeed + 61, 3) * 2 - 1);
        const facet = clamp(ridge * 0.65 + n * 0.35, 0, 1);
        sr = lerp(22, 165, facet);
        sg = lerp(74, 252, facet);
        sb = lerp(104, 240, facet);
        specAmt = Math.pow(specDot, 32) * 0.55;
        emissive = smoothCut(ridge, 0.74, 0.96) * 0.45;
        er = 128;
        eg = 255;
        eb = 236;
      }

      // Ambient dark side bounce + direct sun light + emissive cracks + Fresnel atmospheric rim
      const amb = 0.085;
      const shade = amb + lit * (0.94 - amb);
      let rCol = sr * shade + er * emissive * (1 - terminator * 0.25) + 255 * specAmt * terminator + rimCol[0] * fresnel * 0.85;
      let gCol = sg * shade + eg * emissive * (1 - terminator * 0.25) + 255 * specAmt * terminator + rimCol[1] * fresnel * 0.85;
      let bCol = sb * shade + eb * emissive * (1 - terminator * 0.25) + 255 * specAmt * terminator + rimCol[2] * fresnel * 0.85;

      const edgeA = clamp((R + 1.0 - d) / 1.35, 0, 1);
      const idx = (py * size + px) * 4;
      img.data[idx] = Math.min(255, Math.round(rCol));
      img.data[idx + 1] = Math.min(255, Math.round(gCol));
      img.data[idx + 2] = Math.min(255, Math.round(bCol));
      img.data[idx + 3] = Math.round(edgeA * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  planetSpriteCache.set(key, c);
  return c;
}

function drawRingHalf(ctx, body, star, frontHalf) {
  ctx.save();
  ctx.translate(body.x, body.y);

  // Clip to ring half-plane before/after planet sphere
  ctx.save();
  ctx.rotate(body.ringTilt);
  const start = frontHalf ? 0 : Math.PI;
  const end = frontHalf ? Math.PI : Math.PI * 2;
  const rx = body.radius * 2.15;
  const ry = body.radius * 0.56;

  // Clip out planet eclipse wedge cleanly in ring plane before stroking back half-rings
  if (!frontHalf) {
    const antiAng = Math.atan2(body.y - star.y, body.x - star.x) - body.ringTilt;
    const span = 0.28;
    ctx.beginPath();
    ctx.rect(-rx * 1.3, -ry * 2.2, rx * 2.6, ry * 4.4);
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, rx * 1.3, antiAng - span, antiAng + span);
    ctx.closePath();
    ctx.clip('evenodd');
  }

  // Main wide icy/gas ring
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 0.93, ry * 0.93, 0, start, end);
  ctx.lineWidth = body.radius * 0.22;
  ctx.strokeStyle = body.biome === 'gas' ? 'rgba(126, 238, 206, 0.36)' : 'rgba(176, 224, 255, 0.34)';
  ctx.stroke();

  // Subtle Cassini inner sheen & outer warm shepherd band
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 0.78, ry * 0.78, 0, start, end);
  ctx.lineWidth = body.radius * 0.09;
  ctx.strokeStyle = body.biome === 'volcanic' ? 'rgba(255, 178, 108, 0.34)' : 'rgba(244, 198, 118, 0.30)';
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 1.04, ry * 1.04, 0, start, end);
  ctx.lineWidth = body.radius * 0.05;
  ctx.strokeStyle = 'rgba(232, 246, 255, 0.22)';
  ctx.stroke();

  ctx.restore();
  ctx.restore();
}

function drawPlanetBody(ctx, body, star, seed, time, isTarget) {
  if (body.ringed) drawRingHalf(ctx, body, star, false);

  // Subtle orbit gravity well indicator
  if (body.gravity >= 0.95) {
    ctx.save();
    ctx.setLineDash([4, 9]);
    ctx.strokeStyle = body.pingGlow > 0 ? 'rgba(91, 231, 255, 0.45)' : 'rgba(141, 162, 199, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(body.x, body.y, body.radius + 64, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Atmospheric outer halo shifted slightly toward sunlit side
  const lx = star.x - body.x;
  const ly = star.y - body.y;
  const ld = Math.max(1, Math.hypot(lx, ly));
  const haloX = body.x + (lx / ld) * body.radius * 0.18;
  const haloY = body.y + (ly / ld) * body.radius * 0.18;
  const halo = ctx.createRadialGradient(haloX, haloY, body.radius * 0.72, body.x, body.y, body.radius * 1.52);
  halo.addColorStop(0, `${body.palette.rim}52`);
  halo.addColorStop(0.55, `${body.palette.rim}18`);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(body.x, body.y, body.radius * 1.52, 0, Math.PI * 2);
  ctx.fill();

  if (body.kind === 'gate') {
    ctx.save();
    ctx.translate(body.x, body.y);
    // Swirl energy core
    const vortex = ctx.createRadialGradient(0, 0, 2, 0, 0, body.radius - 6);
    vortex.addColorStop(0, '#ffffff');
    vortex.addColorStop(0.32, body.palette.rim);
    vortex.addColorStop(0.75, `${body.palette.base}88`);
    vortex.addColorStop(1, 'rgba(10, 20, 45, 0.05)');
    ctx.fillStyle = vortex;
    ctx.beginPath();
    ctx.arc(0, 0, body.radius - 5, 0, Math.PI * 2);
    ctx.fill();

    // Outer metallic stator ring + 4 anchor pylons
    ctx.rotate(time * 0.45);
    ctx.strokeStyle = '#92b2e0';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, body.radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = body.palette.rim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, body.radius, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 4; i += 1) {
      const pa = (i * Math.PI) / 2;
      ctx.save();
      ctx.rotate(pa);
      ctx.fillStyle = '#1b2b48';
      ctx.strokeStyle = PALETTE.amber;
      ctx.lineWidth = 1.4;
      ctx.fillRect(body.radius - 6, -5, 11, 10);
      ctx.strokeRect(body.radius - 6, -5, 11, 10);
      ctx.restore();
    }

    ctx.rotate(-time * 0.9);
    ctx.setLineDash([8, 7]);
    ctx.strokeStyle = '#ffffffaa';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, body.radius - 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (body.kind === 'relay') {
    ctx.save();
    ctx.translate(body.x, body.y);
    ctx.rotate(time * 0.24);
    // Solar wing arrays
    ctx.fillStyle = '#1c4070';
    ctx.strokeStyle = '#6ec8ff';
    ctx.lineWidth = 1.3;
    ctx.fillRect(-28, -6, 20, 12);
    ctx.strokeRect(-28, -6, 20, 12);
    ctx.fillRect(8, -6, 20, 12);
    ctx.strokeRect(8, -6, 20, 12);
    // Central habitat hub & dish
    ctx.fillStyle = '#c8d8f0';
    ctx.strokeStyle = PALETTE.amber;
    ctx.fillRect(-7, -14, 14, 28);
    ctx.strokeRect(-7, -14, 14, 28);
    ctx.fillStyle = time % 1 < 0.5 ? PALETTE.emerald : PALETTE.cyan;
    ctx.beginPath();
    ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (body.kind === 'anomaly') {
    // Interstellar gravitational-lensing black hole + accretion disk
    ctx.save();
    ctx.translate(body.x, body.y);
    const R = body.radius;

    // Back tilted violet/cyan accretion swirl
    ctx.save();
    ctx.rotate(-0.34);
    const disk = ctx.createRadialGradient(0, 0, R * 0.45, 0, 0, R * 1.55);
    disk.addColorStop(0, 'rgba(91, 231, 255, 0)');
    disk.addColorStop(0.45, 'rgba(139, 107, 255, 0.72)');
    disk.addColorStop(0.72, 'rgba(91, 231, 255, 0.55)');
    disk.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = disk;
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 1.68, R * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Gravitational lensing upper/lower photon halo arcs
    const lens = ctx.createRadialGradient(0, 0, R * 0.4, 0, 0, R * 0.92);
    lens.addColorStop(0, '#04020a');
    lens.addColorStop(0.56, '#05020d');
    lens.addColorStop(0.66, '#f2feff');
    lens.addColorStop(0.78, 'rgba(91, 231, 255, 0.75)');
    lens.addColorStop(1, 'rgba(139, 107, 255, 0)');
    ctx.fillStyle = lens;
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.92, 0, Math.PI * 2);
    ctx.fill();

    // Pitch-black event horizon shadow
    ctx.fillStyle = '#030108';
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.52, 0, Math.PI * 2);
    ctx.fill();

    // Bright front photon rim & swirling foreground disk arc
    ctx.save();
    ctx.rotate(-0.34);
    ctx.strokeStyle = 'rgba(175, 245, 255, 0.9)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 1.38, R * 0.34, 0, 0.05, Math.PI - 0.05);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(244, 184, 96, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 1.12, R * 0.25, 0, 0.1, Math.PI - 0.1);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  } else {
    // Draw baked per-pixel 3D shaded planet sphere
    const sprite = getPlanetSprite(body, star, seed);
    ctx.drawImage(sprite, body.x - sprite.width / 2, body.y - sprite.height / 2);
  }

  if (body.ringed) drawRingHalf(ctx, body, star, true);

  // Shaded orbiting moon
  if (body.hasMoon) {
    const mx = body.x + Math.cos(body.moonAngle) * body.moonDist;
    const my = body.y + Math.sin(body.moonAngle) * body.moonDist * 0.72;
    const ml = Math.max(1, Math.hypot(star.x - mx, star.y - my));
    const mg = ctx.createRadialGradient(
      mx + ((star.x - mx) / ml) * 2.5,
      my + ((star.y - my) / ml) * 2.5,
      1,
      mx,
      my,
      7.2
    );
    mg.addColorStop(0, '#eef5ff');
    mg.addColorStop(0.55, '#8fa3c2');
    mg.addColorStop(1, '#1a2438');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(mx, my, 6.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Target brackets
  if (isTarget || body.pingGlow > 0.02) {
    const pad = body.radius + 12;
    const color = isTarget ? PALETTE.amber : PALETTE.cyan;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.9;
    const len = 10;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const cx = body.x + sx * pad;
      const cy = body.y + sy * pad;
      ctx.beginPath();
      ctx.moveTo(cx, cy - sy * len);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx - sx * len, cy);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Crisp diegetic planetary name tag
  if (body.scanned || body.visited || isTarget) {
    ctx.save();
    ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    const labelY = body.y + body.radius + 23;
    const statusTag = body.relicCollected
      ? 'RELIC SECURED'
      : body.visited
        ? 'CHARTED'
        : body.hasSurface
          ? 'LANDABLE · ROVER'
          : body.kind === 'gate'
            ? 'WARP GATE'
            : 'SCAN / DOCK';
    ctx.fillStyle = 'rgba(6, 10, 22, 0.84)';
    const w = Math.max(98, ctx.measureText(body.name).width + 20);
    ctx.fillRect(body.x - w / 2, labelY - 12, w, 28);
    ctx.strokeStyle = isTarget ? 'rgba(244, 184, 96, 0.62)' : 'rgba(91, 231, 255, 0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(body.x - w / 2, labelY - 12, w, 28);
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(body.name, body.x, labelY + 1);
    ctx.font = '600 9.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = body.relicCollected ? PALETTE.emerald : isTarget ? PALETTE.amber : PALETTE.cyan;
    ctx.fillText(statusTag, body.x, labelY + 12);
    ctx.restore();
  }
}

function drawShadedAsteroid(ctx, a, star) {
  const lx = star.x - a.x;
  const ly = star.y - a.y;
  const ld = Math.max(1, Math.hypot(lx, ly));
  const ux = lx / ld;
  const uy = ly / ld;

  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.rotate(a.angle);

  // Rotate light vector into asteroid local space
  const c = Math.cos(-a.angle);
  const s = Math.sin(-a.angle);
  const rx = (ux * c - uy * s) * a.radius * 0.55;
  const ry = (ux * s + uy * c) * a.radius * 0.55;

  const grad = ctx.createRadialGradient(rx, ry, a.radius * 0.1, -rx * 0.35, -ry * 0.35, a.radius * 1.25);
  grad.addColorStop(0, '#c2c8d6');
  grad.addColorStop(0.55, a.tint);
  grad.addColorStop(1, '#1e2433');

  ctx.fillStyle = grad;
  ctx.strokeStyle = 'rgba(200, 218, 245, 0.24)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  a.verts.forEach((v, idx) => (idx === 0 ? ctx.moveTo(v.x, v.y) : ctx.lineTo(v.x, v.y)));
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Micro-crater shading detail
  ctx.fillStyle = 'rgba(10, 14, 24, 0.36)';
  ctx.beginPath();
  ctx.arc(a.radius * 0.18, -a.radius * 0.14, a.radius * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawShip(ctx, ship, upgrades, time) {
  // Smooth glowing drift breadcrumb ribbon
  if (ship.trail.length > 1) {
    ctx.save();
    for (let i = 1; i < ship.trail.length; i += 1) {
      const a = ship.trail[i - 1];
      const b = ship.trail[i];
      const alpha = Math.max(0, b.life / b.maxLife);
      ctx.strokeStyle = b.thrust ? `rgba(91, 231, 255, ${alpha * 0.28})` : `rgba(141, 162, 199, ${alpha * 0.16})`;
      ctx.lineWidth = b.thrust ? 6.5 : 3.4;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      ctx.strokeStyle = b.thrust ? `rgba(215, 250, 255, ${alpha * 0.72})` : `rgba(175, 198, 232, ${alpha * 0.45})`;
      ctx.lineWidth = b.thrust ? 2.1 : 1.2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Particles
  for (const p of ship.particles) {
    const a = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.4 + a * 0.7), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Velocity prograde indicator
  const spd = Math.hypot(ship.vx, ship.vy);
  if (spd > 15) {
    ctx.save();
    ctx.strokeStyle = 'rgba(87, 227, 156, 0.5)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    ctx.lineTo(ship.x + ship.vx * 0.34, ship.y + ship.vy * 0.34);
    ctx.stroke();
    ctx.restore();
  }

  // Slingshot ring flash
  if (ship.slingshotFlash > 0) {
    ctx.save();
    ctx.strokeStyle = `rgba(244, 184, 96, ${Math.min(1, ship.slingshotFlash) * 0.85})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, 26 + (1.8 - ship.slingshotFlash) * 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Heroic sculpted VELA-07 Explorer Starship
  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.angle);
  if (ship.invuln > 0 && Math.floor(time * 16) % 2 === 0) ctx.globalAlpha = 0.55;

  // Twin engine volumetric bloom & plasma plumes when thrusting
  if (ship.thrusting) {
    const flicker = 0.88 + Math.sin(time * 48) * 0.14;
    const plumeLen = (26 + (upgrades.ionVanes ? 10 : 0)) * flicker;
    const plumeColor = upgrades.ionVanes ? '#f4b860' : '#5be7ff';

    const engBloom = ctx.createRadialGradient(-14, 0, 2, -14, 0, 28);
    engBloom.addColorStop(0, upgrades.ionVanes ? 'rgba(244, 184, 96, 0.55)' : 'rgba(91, 231, 255, 0.55)');
    engBloom.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = engBloom;
    ctx.beginPath();
    ctx.arc(-14, 0, 28, 0, Math.PI * 2);
    ctx.fill();

    for (const ny of [-4.2, 4.2]) {
      const g = ctx.createLinearGradient(-12, ny, -12 - plumeLen, ny);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.35, plumeColor);
      g.addColorStop(1, 'rgba(91, 231, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-12, ny - 3.2);
      ctx.lineTo(-12 - plumeLen, ny);
      ctx.lineTo(-12, ny + 3.2);
      ctx.closePath();
      ctx.fill();
    }
  } else if (ship.braking) {
    // Forward RCS retro-thruster puffs
    ctx.fillStyle = 'rgba(244, 184, 96, 0.72)';
    for (const ny of [-5, 5]) {
      ctx.beginPath();
      ctx.moveTo(10, ny);
      ctx.lineTo(20, ny + (ny < 0 ? -3 : 3));
      ctx.lineTo(13, ny + (ny < 0 ? -1 : 1));
      ctx.closePath();
      ctx.fill();
    }
  }

  // Swept wing main hull with beveled shading
  const hullGrad = ctx.createLinearGradient(-14, -15, 18, 15);
  hullGrad.addColorStop(0, '#edf4ff');
  hullGrad.addColorStop(0.55, '#c2d3ee');
  hullGrad.addColorStop(1, '#7993bf');
  ctx.fillStyle = hullGrad;
  ctx.strokeStyle = '#536e9c';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(21, 0);
  ctx.lineTo(6, -6.5);
  ctx.lineTo(-11, -16);
  ctx.lineTo(-15.5, -10);
  ctx.lineTo(-10, -4.5);
  ctx.lineTo(-14, 0);
  ctx.lineTo(-10, 4.5);
  ctx.lineTo(-15.5, 10);
  ctx.lineTo(-11, 16);
  ctx.lineTo(6, 6.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner armored fuselage spine & twin nacelle pods
  ctx.fillStyle = '#33486e';
  ctx.fillRect(-13, -6.5, 6, 3.6);
  ctx.fillRect(-13, 2.9, 6, 3.6);
  ctx.fillStyle = '#9db4db';
  ctx.beginPath();
  ctx.moveTo(19, 0);
  ctx.lineTo(-4, -3.5);
  ctx.lineTo(-9, 0);
  ctx.lineTo(-4, 3.5);
  ctx.closePath();
  ctx.fill();

  // Warm amber explorer wing stripes
  ctx.fillStyle = PALETTE.amber;
  ctx.fillRect(-9.5, -11.8, 7.5, 2.2);
  ctx.fillRect(-9.5, 9.6, 7.5, 2.2);

  // Specular cyan glass cockpit canopy
  const glass = ctx.createLinearGradient(1, -2.5, 11, 2.5);
  glass.addColorStop(0, '#ffffff');
  glass.addColorStop(0.4, PALETTE.cyan);
  glass.addColorStop(1, '#1b6f99');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(6.5, 0, 6.2, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/** Render the active space sector centered smoothly around the ship. */
export function renderSpaceScene(ctx, state, trajectory) {
  const sector = state.universe.sectors[state.sectorIndex];
  const ship = state.ship;
  const seed = state.universe.seed;
  const target = sector.bodies.find((b) => b.id === state.targetBodyId) || null;

  ctx.drawImage(getBackdrop(sector, seed), 0, 0);

  const camX = ship.x + ship.vx * 0.14;
  const camY = ship.y + ship.vy * 0.14;

  ctx.save();
  ctx.translate(VIEW.width / 2 - camX, VIEW.height / 2 - camY);

  // Faint orbital guide rings around central star
  ctx.strokeStyle = 'rgba(141, 162, 199, 0.08)';
  ctx.lineWidth = 1;
  for (const r of [240, 440, 680, 920]) {
    ctx.beginPath();
    ctx.arc(sector.star.x, sector.star.y, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Central Star / Convective Sun or Vespera Pulsar
  const s = sector.star;
  if (sector.index === 2) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(state.elapsed * 0.28);
    // Outer violet relativistic beam
    const beam = ctx.createLinearGradient(-520, 0, 520, 0);
    beam.addColorStop(0, 'rgba(91, 231, 255, 0)');
    beam.addColorStop(0.5, 'rgba(139, 107, 255, 0.42)');
    beam.addColorStop(1, 'rgba(91, 231, 255, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-520, -42);
    ctx.lineTo(-520, 42);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(520, -42);
    ctx.lineTo(520, 42);
    ctx.closePath();
    ctx.fill();

    // Inner blazing cyan plasma jet core
    const jet = ctx.createLinearGradient(-440, 0, 440, 0);
    jet.addColorStop(0, 'rgba(200, 250, 255, 0)');
    jet.addColorStop(0.5, 'rgba(180, 248, 255, 0.72)');
    jet.addColorStop(1, 'rgba(200, 250, 255, 0)');
    ctx.fillStyle = jet;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-440, -10);
    ctx.lineTo(-440, 10);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(440, -10);
    ctx.lineTo(440, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const corona = ctx.createRadialGradient(s.x, s.y, s.radius * 0.22, s.x, s.y, s.radius * 3.3);
  corona.addColorStop(0, '#ffffff');
  corona.addColorStop(0.24, sector.starColor);
  corona.addColorStop(0.58, `${sector.starGlow}4d`);
  corona.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = corona;
  ctx.beginPath();
  ctx.arc(s.x, s.y, s.radius * 3.3, 0, Math.PI * 2);
  ctx.fill();

  const starSprite = getStarSprite(sector, seed);
  ctx.drawImage(starSprite, s.x - starSprite.width / 2, s.y - starSprite.height / 2);

  // Route preview line to target body
  if (target) {
    ctx.save();
    ctx.setLineDash([7, 7]);
    ctx.strokeStyle = 'rgba(244, 184, 96, 0.5)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
    ctx.restore();
    const tDist = Math.hypot(target.x - ship.x, target.y - ship.y);
    if (tDist > target.radius + 95) {
      const ratio = 0.44;
      const midX = ship.x + (target.x - ship.x) * ratio;
      const midY = ship.y + (target.y - ship.y) * ratio;
      const estFuel = estimateFuelCost(ship.x, ship.y, target.x, target.y, state.upgrades);
      ctx.save();
      ctx.font = '700 10.5px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(6, 9, 19, 0.88)';
      ctx.fillRect(midX - 40, midY - 9, 80, 17);
      ctx.strokeStyle = 'rgba(244, 184, 96, 0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(midX - 40, midY - 9, 80, 17);
      ctx.fillStyle = PALETTE.amber;
      ctx.fillText(`EST ${estFuel} FUEL`, midX, midY + 3);
      ctx.restore();
    }
  }

  // Predictive orbital arc
  if (trajectory.length > 2) {
    ctx.save();
    for (let i = 0; i < trajectory.length; i += 2) {
      const p = trajectory[i];
      ctx.fillStyle = `rgba(91, 231, 255, ${0.44 * (1 - i / trajectory.length)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.85, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 3D-Shaded Cratered Asteroids
  for (const a of sector.asteroids) {
    drawShadedAsteroid(ctx, a, sector.star);
  }

  // Planets, Relays, Anomalies & Gates
  for (const body of sector.bodies) {
    drawPlanetBody(ctx, body, sector.star, seed, state.elapsed, target?.id === body.id);
  }

  // Spectral Scan Waves & Echoes
  for (const w of state.scanner.waves) {
    const progress = w.radius / w.maxRadius;
    const alpha = Math.max(0.12, (1 - progress) * 0.9);
    ctx.save();
    ctx.strokeStyle = `rgba(91, 231, 255, ${alpha})`;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(91, 231, 255, ${alpha * 0.25})`;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(w.x, w.y, Math.max(4, w.radius - 8), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  for (const e of state.scanner.echoes) {
    const a = e.life / e.maxLife;
    ctx.save();
    ctx.strokeStyle = `rgba(87, 227, 156, ${a})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.radius + (1 - a) * 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawShip(ctx, ship, state.upgrades, state.elapsed);

  // Off-screen target edge directional chevron
  if (target) {
    const dx = target.x - camX;
    const dy = target.y - camY;
    if (Math.abs(dx) > VIEW.width * 0.45 || Math.abs(dy) > VIEW.height * 0.44) {
      const ang = Math.atan2(dy, dx);
      const ax = camX + Math.cos(ang) * 320;
      const ay = camY + Math.sin(ang) * 220;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.fillStyle = PALETTE.amber;
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-7, -7);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-7, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.restore();
}
