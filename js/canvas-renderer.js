// Multi-Layered 60fps Canvas Renderer faithful to theflicker.app visual richness

const ROUND_CAP = (ctx, x, y, w, h, r) => {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
};

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(clamp(t, 0, 1) - 1, 3) + c1 * Math.pow(clamp(t, 0, 1) - 1, 2);
};
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

function wrapTextLines(ctx, text, maxWidth) {
  const clean = (text || '').trim();
  if (!clean) return [''];
  const words = clean.split(/\s+/);
  const lines = [];
  let line = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = line + ' ' + words[i];
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      lines.push(line);
      line = words[i];
    }
  }
  lines.push(line);
  return lines;
}

function fitTextBlock(ctx, text, baseSize, maxWidth, fontFamily, weight = '800', italic = false) {
  let size = baseSize;
  const prefix = `${italic ? 'italic ' : ''}${weight} `;
  while (size > 16) {
    ctx.font = `${prefix}${Math.round(size)}px ${fontFamily}`;
    const lines = wrapTextLines(ctx, text, maxWidth);
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width), 0);
    if (widest <= maxWidth && lines.length <= 3) {
      return { size: Math.round(size), lines };
    }
    size *= 0.88;
  }
  ctx.font = `${prefix}${Math.round(size)}px ${fontFamily}`;
  return { size: Math.round(size), lines: wrapTextLines(ctx, text, maxWidth) };
}

function drawCoverImage(ctx, img, w, h, zoom = 1, panX = 0, panY = 0, blurPx = 0, opacity = 1) {
  if (!img || !img.complete || !img.naturalWidth) return;
  ctx.save();
  ctx.globalAlpha = opacity;
  if (blurPx > 0) ctx.filter = `blur(${blurPx}px)`;
  const imgRatio = img.naturalWidth / img.naturalHeight;
  const boxRatio = w / h;
  let drawW, drawH;
  if (imgRatio > boxRatio) {
    drawH = h * zoom;
    drawW = drawH * imgRatio;
  } else {
    drawW = w * zoom;
    drawH = drawW / imgRatio;
  }
  const x = (w - drawW) / 2 + panX * w;
  const y = (h - drawH) / 2 + panY * h;
  ctx.drawImage(img, x, y, drawW, drawH);
  ctx.restore();
}

function drawImageCoverRect(ctx, img, rx, ry, rw, rh, zoom = 1) {
  if (!img || !img.complete || !img.naturalWidth) return;
  const imgRatio = img.naturalWidth / img.naturalHeight;
  const boxRatio = rw / rh;
  let drawW, drawH;
  if (imgRatio > boxRatio) {
    drawH = rh * zoom;
    drawW = drawH * imgRatio;
  } else {
    drawW = rw * zoom;
    drawH = drawW / imgRatio;
  }
  const dx = rx + (rw - drawW) / 2;
  const dy = ry + (rh - drawH) / 2;
  ctx.drawImage(img, dx, dy, drawW, drawH);
}

function drawPhotoLayer(ctx, w, h, time, beat, photoCfg, activeStyle) {
  const { images, useImageBg, imageMode, imgOpacity, imgBlur, imgDim, slideshowSec } = photoCfg || {};
  const shouldShow = (useImageBg || activeStyle.photoShowcase) && images && images.length > 0;
  if (!shouldShow) return { hasPhoto: false, activeImg: null };

  const idx = Math.floor(time / Math.max(2, slideshowSec || 6)) % images.length;
  const img = images[idx];
  const mode = imageMode && imageMode !== 'auto'
    ? imageMode
    : (activeStyle.variant.startsWith('photo-') ? activeStyle.variant.replace('photo-', '') : 'backdrop');

  if (mode === 'backdrop' || mode === 'depth-layer' || mode === 'behind-text') {
    const zoom = 1.04 + 0.04 * Math.sin(time * 0.45) + beat * 0.025;
    drawCoverImage(ctx, img, w, h, zoom, Math.sin(time * 0.25) * 0.015, 0, imgBlur || 0, imgOpacity ?? 0.95);
    if (imgDim > 0) {
      ctx.fillStyle = `rgba(10, 9, 12, ${imgDim})`;
      ctx.fillRect(0, 0, w, h);
    }
  } else if (mode === 'ken-burns' || mode === 'cinema-sub') {
    const cycle = (time % 10) / 10;
    const zoom = 1.05 + cycle * 0.16;
    const panX = (cycle - 0.5) * -0.05;
    drawCoverImage(ctx, img, w, h, zoom, panX, -0.01, imgBlur || 0, imgOpacity ?? 0.95);
    ctx.fillStyle = `rgba(8, 8, 12, ${Math.max(0.25, imgDim ?? 0.28)})`;
    ctx.fillRect(0, 0, w, h);
  } else if (mode === 'beat-pulse') {
    const zoom = 1.06 + beat * 0.11;
    drawCoverImage(ctx, img, w, h, zoom, 0, 0, imgBlur || 0, imgOpacity ?? 0.95);
    ctx.fillStyle = `rgba(10, 9, 12, ${imgDim ?? 0.28})`;
    ctx.fillRect(0, 0, w, h);
  } else {
    drawCoverImage(ctx, img, w, h, 1.15, 0, 0, Math.max(12, imgBlur || 14), (imgOpacity ?? 0.9) * 0.55);
    ctx.fillStyle = `rgba(10, 9, 12, ${Math.max(0.45, imgDim ?? 0.45)})`;
    ctx.fillRect(0, 0, w, h);
  }

  return { hasPhoto: true, activeImg: img, mode };
}

function drawVisualizerOverlay(ctx, w, h, time, spectrum, mode, accent) {
  if (!mode || mode === 'none') return;
  ctx.save();
  if (mode === 'bars') {
    const bars = 36;
    const gap = w * 0.008;
    const totalW = w * 0.68;
    const barW = (totalW - gap * (bars - 1)) / bars;
    const startX = (w - totalW) / 2;
    const baseY = h * 0.93;
    ctx.fillStyle = accent;
    for (let i = 0; i < bars; i++) {
      const val = spectrum && spectrum.length
        ? spectrum[Math.floor((i / bars) * spectrum.length)] / 255
        : 0.22 + 0.55 * Math.abs(Math.sin(time * 4.5 + i * 0.45));
      const bh = Math.max(4, val * h * 0.095);
      ctx.globalAlpha = 0.35 + val * 0.5;
      ROUND_CAP(ctx, startX + i * (barW + gap), baseY - bh, barW, bh, barW / 2);
      ctx.fill();
    }
  } else if (mode === 'wave') {
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(2, h * 0.005);
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    const pts = 72;
    for (let i = 0; i <= pts; i++) {
      const pct = i / pts;
      const x = w * 0.1 + pct * w * 0.8;
      const sVal = spectrum && spectrum.length ? (spectrum[Math.floor(pct * (spectrum.length - 1))] - 128) / 128 : Math.sin(time * 5 + i * 0.35) * 0.6;
      const amp = Math.sin(pct * Math.PI) * h * 0.045;
      const y = h * 0.87 + sVal * amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else if (mode === 'ring') {
    const r = Math.min(w, h) * 0.34;
    ctx.translate(w / 2, h / 2);
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.005);
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    const pts = 64;
    for (let i = 0; i <= pts; i++) {
      const ang = (i / pts) * Math.PI * 2;
      const val = spectrum && spectrum.length
        ? spectrum[i % spectrum.length] / 255
        : 0.3 + 0.4 * Math.sin(time * 4 + i * 0.6);
      const rad = r + val * Math.min(w, h) * 0.055;
      const px = Math.cos(ang) * rad;
      const py = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  } else if (mode === 'particles') {
    ctx.fillStyle = accent;
    for (let i = 0; i < 24; i++) {
      const seed = i * 19.37;
      const px = ((Math.sin(seed + time * 0.32) * 0.5 + 0.5) * 0.92 + 0.04) * w;
      const py = (((1 - ((time * 0.08 + i * 0.13) % 1))) * 0.9 + 0.05) * h;
      const rad = (1.5 + (i % 4) * 1.1) * (w / 900);
      ctx.globalAlpha = 0.22 + 0.38 * Math.abs(Math.sin(time * 2 + seed));
      ctx.beginPath();
      ctx.arc(px, py, Math.max(1.5, rad), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function renderLyricFrame(ctx, w, h, state) {
  const {
    style,
    time = 0,
    cue = null,
    nextCue = null,
    prevCue = null,
    beat = 0.3,
    spectrum = null,
    photoCfg = null,
    custom = {}
  } = state;

  const lineText = cue ? cue.text : style.sampleWord || 'TU MIL JAAE';
  const lineStart = cue ? cue.start : 0;
  const lineEnd = cue ? cue.end : 3;
  const lineAge = Math.max(0, time - lineStart);

  const useCustomColors = Boolean(custom.overrideColors);
  const bg = useCustomColors ? custom.bgColor : style.bg;
  const accent = useCustomColors ? custom.accentColor : style.accent;
  const textColor = useCustomColors ? custom.textColor : style.text;
  const font = custom.font && custom.font !== 'auto' ? custom.font : style.font;
  const fontScale = custom.fontScale || 1;
  const energy = beat * (custom.beatIntensity ?? 1);
  const visMode = custom.visualizer && custom.visualizer !== 'auto' ? custom.visualizer : style.visualizer;

  ctx.save();
  ctx.clearRect(0, 0, w, h);

  const baseGrad = ctx.createLinearGradient(0, 0, w, h);
  baseGrad.addColorStop(0, bg);
  baseGrad.addColorStop(1, style.bg2 && !useCustomColors ? style.bg2 : bg);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  const photoRes = drawPhotoLayer(ctx, w, h, time, energy, photoCfg, style);

  const minDim = Math.min(w, h);
  const baseFontSize = minDim * 0.145 * fontScale;
  const maxTextW = w * 0.84;
  const v = style.variant;

  // ==================== GRAPHIC TYPOGRAPHY (MATCHING REFERENCE SCREENSHOTS) ====================
  if (v === 'graphic-ivy-opal') {
    // Card 1: Hot magenta left + bright white diagonal right + abstract wavy accents + cyan prism + tilted frosted pill
    if (!photoRes.hasPhoto) {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(w * 0.64, 0);
      ctx.lineTo(w, 0);
      ctx.lineTo(w, h);
      ctx.lineTo(w * 0.25, h);
      ctx.closePath();
      ctx.fill();

      // Colorful wavy loops on right edge
      ctx.save();
      ctx.strokeStyle = '#FF7A00';
      ctx.lineWidth = minDim * 0.045;
      ctx.beginPath();
      ctx.arc(w * 0.89, h * 0.48, minDim * 0.34, 1.3, 4.4);
      ctx.stroke();
      ctx.strokeStyle = '#5B3DF5';
      ctx.lineWidth = minDim * 0.032;
      ctx.beginPath();
      ctx.arc(w * 0.96, h * 0.25, minDim * 0.25, 1.5, 4.6);
      ctx.stroke();
      ctx.restore();

      // Diagonal black crisp separator
      ctx.strokeStyle = '#18141C';
      ctx.lineWidth = Math.max(2, minDim * 0.008);
      ctx.beginPath();
      ctx.moveTo(w * 0.64, 0);
      ctx.lineTo(w * 0.25, h);
      ctx.stroke();

      // Cyan geometric shard
      ctx.fillStyle = '#00D9FF';
      ctx.beginPath();
      ctx.moveTo(w * 0.4, h * 0.72);
      ctx.lineTo(w * 0.49, h * 0.51);
      ctx.lineTo(w * 0.58, h * 0.69);
      ctx.closePath();
      ctx.fill();
    }

    // Left secondary ghost text (like "KABHI")
    ctx.save();
    ctx.translate(w * 0.26, h * 0.42);
    ctx.rotate(0.24);
    ctx.font = `800 ${Math.round(minDim * 0.095)}px ${font}`;
    ctx.fillStyle = 'rgba(20, 14, 24, 0.52)';
    ctx.textAlign = 'center';
    ctx.fillText((prevCue ? prevCue.text.split(' ')[0] : 'KABHI').toUpperCase(), 0, 0);
    ctx.restore();

    // Tilted frosted beveled pill on right/center
    const pop = easeOutBack(lineAge * 2.8);
    const { size, lines } = fitTextBlock(ctx, lineText, baseFontSize * 0.86, w * 0.66, font, '800');
    ctx.save();
    ctx.translate(w * 0.56, h * 0.54);
    ctx.rotate(-0.2 + Math.sin(time * 1.4) * 0.02);
    ctx.scale(0.84 + 0.16 * pop + energy * 0.04, 0.84 + 0.16 * pop + energy * 0.04);

    const pw = Math.min(w * 0.78, Math.max(w * 0.34, Math.max(...lines.map((l) => ctx.measureText(l).width)) + size * 1.3));
    const ph = lines.length * size * 1.15 + size * 0.7;
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = 22;
    ctx.fillStyle = 'rgba(248, 248, 255, 0.9)';
    ROUND_CAP(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Iridescent thin rim on pill
    const rimGrad = ctx.createLinearGradient(-pw / 2, 0, pw / 2, 0);
    rimGrad.addColorStop(0, '#FF4F70');
    rimGrad.addColorStop(0.5, '#00D9FF');
    rimGrad.addColorStop(1, '#FF8A00');
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = Math.max(2, minDim * 0.01);
    ROUND_CAP(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2);
    ctx.stroke();

    ctx.fillStyle = '#14121A';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((ln, i) => {
      ctx.fillText(ln, 0, (i - (lines.length - 1) / 2) * size * 1.1);
    });
    ctx.restore();
  } else if (v === 'graphic-uma-emerald') {
    // Card 2: Neon lime backdrop + tilted jet-black stripe + 2-tone white/lime lowercase text
    if (!photoRes.hasPhoto) {
      ctx.fillStyle = '#14FB34';
      ctx.fillRect(0, 0, w, h);
      // Subtle deeper green corner curve
      ctx.fillStyle = '#0BE028';
      ctx.beginPath();
      ctx.arc(w * 0.9, h * 0.85, minDim * 0.45, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(20, 251, 52, 0.22)';
      ctx.fillRect(0, 0, w, h);
    }

    // White floating capsule behind black ribbon
    ctx.save();
    ctx.translate(w * 0.27, h * 0.48);
    ctx.rotate(-0.42);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ROUND_CAP(ctx, -w * 0.09, -minDim * 0.09, w * 0.18, minDim * 0.18, minDim * 0.09);
    ctx.fill();
    ctx.restore();

    const swing = -0.34 + Math.sin(time * 1.2) * 0.02;
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(swing);
    const bandH = minDim * (0.31 + energy * 0.03);
    ctx.fillStyle = '#0E0E12';
    ctx.fillRect(-w * 0.9, -bandH / 2, w * 1.8, bandH);

    // Two-tone word split ("tu" white, "mil" lime!)
    const words = lineText.toLowerCase().split(' ');
    const w1 = words[0] || '';
    const w2 = words.slice(1).join(' ');
    const { size } = fitTextBlock(ctx, lineText.toLowerCase(), baseFontSize * 1.06, w * 0.82, font, '800');
    const pop = easeOutBack(lineAge * 3);
    ctx.scale(0.88 + 0.12 * pop, 0.88 + 0.12 * pop);
    ctx.font = `800 ${size}px ${font}`;
    ctx.textBaseline = 'middle';

    const w1Width = ctx.measureText(w1).width;
    const spaceW = w2 ? ctx.measureText(' ').width : 0;
    const w2Width = w2 ? ctx.measureText(w2).width : 0;
    const totalW = w1Width + spaceW + w2Width;

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(w1, -totalW / 2, 0);
    if (w2) {
      ctx.fillStyle = textColor;
      ctx.fillText(w2, -totalW / 2 + w1Width + spaceW, 0);
    }
    ctx.restore();
  } else if (v === 'graphic-amara-candy') {
    // Card 3: Pure white studio + soft pale lavender vertical pillars + 3D extruded tilted gradient candy letters
    if (!photoRes.hasPhoto) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(222, 210, 240, 0.34)';
      for (let i = 0; i < 12; i++) {
        const bx = (i + 0.2) * (w / 12);
        const bh = h * (0.28 + 0.24 * Math.abs(Math.sin(i * 1.1 + time * 1.4)));
        ROUND_CAP(ctx, bx, -minDim * 0.04, w / 16, bh, w / 32);
        ctx.fill();
      }
    }

    const { size, lines } = fitTextBlock(ctx, lineText.toUpperCase(), baseFontSize * 1.04, maxTextW, font, '800');
    const pop = easeOutBack(lineAge * 2.8);
    ctx.save();
    ctx.translate(w / 2, h * 0.56);
    ctx.rotate(-0.07 + Math.sin(time * 1.6) * 0.02);
    ctx.scale(0.84 + 0.16 * pop + energy * 0.04, 0.84 + 0.16 * pop + energy * 0.04);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    lines.forEach((ln, i) => {
      const ly = (i - (lines.length - 1) / 2) * size * 1.15;
      // Plump 3D shadow extrusion
      for (let d = 10; d >= 1; d--) {
        ctx.fillStyle = `rgba(98, 70, 118, ${0.06 + (10 - d) * 0.025})`;
        ctx.fillText(ln, d * (minDim * 0.002), ly + d * (minDim * 0.0038));
      }
      const grad = ctx.createLinearGradient(-w * 0.35, ly, w * 0.35, ly + size * 0.4);
      grad.addColorStop(0, '#9688E2');
      grad.addColorStop(0.45, '#DC7BB0');
      grad.addColorStop(1, '#F19290');
      ctx.fillStyle = grad;
      ctx.fillText(ln, 0, ly);
    });
    ctx.restore();
  } else if (v === 'graphic-bruno-citrus') {
    // Card 4: Neon mint lime + crisp citrus slice line-art + dark glossy pill top + luminous white pill bottom
    if (!photoRes.hasPhoto) {
      ctx.fillStyle = '#2AE858';
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.68)';
      ctx.lineWidth = Math.max(2, minDim * 0.011);
      const wheels = [
        [0.14, 0.22, 0.22], [0.5, 0.18, 0.25], [0.88, 0.25, 0.23],
        [0.24, 0.78, 0.24], [0.68, 0.82, 0.22], [0.95, 0.72, 0.2]
      ];
      wheels.forEach(([wx, wy, wr], idx) => {
        const cx = wx * w;
        const cy = wy * h;
        const rad = wr * minDim;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, rad * 0.82, 0, Math.PI * 2);
        ctx.stroke();
        for (let s = 0; s < 7; s++) {
          const ang = (s / 7) * Math.PI * 2 + time * (idx % 2 === 0 ? 0.35 : -0.35);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * rad * 0.12, cy + Math.sin(ang) * rad * 0.12);
          ctx.lineTo(cx + Math.cos(ang) * rad * 0.8, cy + Math.sin(ang) * rad * 0.8);
          ctx.stroke();
        }
      });
      ctx.restore();
    }

    const words = lineText.split(' ');
    const topWord = words.slice(0, Math.ceil(words.length / 2)).join(' ');
    const botWord = words.slice(Math.ceil(words.length / 2)).join(' ');
    const { size } = fitTextBlock(ctx, topWord, baseFontSize * 0.94, w * 0.66, font, '800');

    ctx.save();
    ctx.translate(w / 2, h * (botWord ? 0.38 : 0.5));
    ctx.rotate(Math.sin(time * 1.1) * 0.03);
    const pw = Math.min(w * 0.78, Math.max(w * 0.42, ctx.measureText(topWord).width + size * 1.35));
    const ph = size * 1.48;
    ctx.shadowColor = 'rgba(0,0,0,0.42)';
    ctx.shadowBlur = 24;
    ctx.fillStyle = 'rgba(20, 26, 22, 0.82)';
    ROUND_CAP(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = `800 ${size}px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(topWord, 0, 0);

    if (botWord) {
      const bSize = Math.round(size * 0.72);
      ctx.font = `800 ${bSize}px ${font}`;
      const bpw = Math.max(pw * 0.62, ctx.measureText(botWord).width + bSize * 1.4);
      const bph = bSize * 1.45;
      ctx.shadowColor = 'rgba(255,255,255,0.8)';
      ctx.shadowBlur = 18;
      ctx.fillStyle = 'rgba(255,255,255,0.86)';
      ROUND_CAP(ctx, -bpw / 2, ph * 0.66, bpw, bph, bph / 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(180, 225, 195, 0.95)';
      ctx.fillText(botWord, 0, ph * 0.66 + bph / 2);
    }
    ctx.restore();
  } else if (v === 'graphic-asha-waves') {
    // Card 5: Electric green radial ripples + dark teal capsules
    if (!photoRes.hasPhoto) {
      ctx.fillStyle = '#18FA35';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#0D2224';
      ctx.lineWidth = minDim * 0.014;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.5, minDim * (0.35 + i * 0.14), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#0D2224';
      ROUND_CAP(ctx, w * 0.06, h * 0.08, w * 0.88, h * 0.4, h * 0.2);
      ctx.fill();
      ROUND_CAP(ctx, w * 0.06, h * 0.52, w * 0.88, h * 0.4, h * 0.2);
      ctx.fill();
    }
    const { size, lines } = fitTextBlock(ctx, lineText.toLowerCase(), baseFontSize * 0.95, w * 0.78, font, '800');
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#18FA35';
    ctx.font = `800 ${size}px ${font}`;
    lines.forEach((ln, i) => ctx.fillText(ln, w / 2, h * 0.3 + i * size * 0.95));
    ctx.globalAlpha = 0.28;
    lines.forEach((ln, i) => ctx.fillText(ln, w / 2, h * 0.72 + i * size * 0.95));
    ctx.restore();
  } else if (v === 'graphic-liv-stadium') {
    // Card 6: Concentric tilted magenta/orange stadium rings + bold yellow "ONE MORE TIME"
    if (!photoRes.hasPhoto) {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#FF2A6D');
      g.addColorStop(1, '#FF8811');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-0.18);
    ctx.strokeStyle = '#9D13A8';
    ctx.lineWidth = minDim * 0.045;
    ROUND_CAP(ctx, -w * 0.4, -h * 0.36, w * 0.8, h * 0.72, h * 0.36);
    ctx.stroke();
    ctx.fillStyle = 'rgba(157, 19, 168, 0.72)';
    ROUND_CAP(ctx, -w * 0.33, -h * 0.27, w * 0.66, h * 0.54, h * 0.27);
    ctx.fill();

    const { size, lines } = fitTextBlock(ctx, lineText.toUpperCase(), baseFontSize * 0.95, w * 0.56, font, '800');
    ctx.fillStyle = '#FFE53B';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${size}px ${font}`;
    lines.forEach((ln, i) => ctx.fillText(ln, 0, (i - (lines.length - 1) / 2) * size * 1.08));
    ctx.restore();
  } else if (v === 'graphic-tara-wireframe') {
    // Dark wireframe neon circles/squares/triangles + tilted dark oval pill
    if (!photoRes.hasPhoto) {
      ctx.fillStyle = '#0D0C12';
      ctx.fillRect(0, 0, w, h);
      const shapes = [
        ['#FF2A5F', 0.16, 0.22, 'sq'], ['#18FA35', 0.84, 0.24, 'ci'],
        ['#18FA35', 0.18, 0.78, 'tr'], ['#2B59FF', 0.82, 0.78, 'sq'],
        ['#FF2A5F', 0.5, 0.15, 'di']
      ];
      ctx.lineWidth = Math.max(2, minDim * 0.008);
      shapes.forEach(([col, sx, sy, type], i) => {
        ctx.save();
        ctx.strokeStyle = col;
        ctx.translate(sx * w, sy * h);
        ctx.rotate(time * 0.5 + i);
        const r = minDim * 0.08;
        if (type === 'ci') { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke(); }
        else if (type === 'tr') {
          ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r, r); ctx.lineTo(-r, r); ctx.closePath(); ctx.stroke();
        } else {
          ctx.strokeRect(-r, -r, r * 2, r * 2);
        }
        ctx.restore();
      });
    }

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-0.18);
    ctx.fillStyle = '#120D24';
    ctx.strokeStyle = '#FF2A5F';
    ctx.lineWidth = Math.max(2, minDim * 0.01);
    ROUND_CAP(ctx, -w * 0.34, -h * 0.28, w * 0.68, h * 0.56, h * 0.28);
    ctx.fill();
    ctx.stroke();

    const { size, lines } = fitTextBlock(ctx, lineText.toUpperCase(), baseFontSize * 0.96, w * 0.56, font, '800');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${size}px ${font}`;
    lines.forEach((ln, i) => {
      const ly = (i - (lines.length - 1) / 2) * size * 1.1;
      ctx.fillStyle = '#00E5FF';
      ctx.fillText(ln, -2, ly);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(ln, 0, ly);
    });
    ctx.restore();
  } else if (v === 'graphic-arya-ribbon') {
    // Red backdrop with giant curved white ribbon arch & bold red lowercase text
    if (!photoRes.hasPhoto) {
      ctx.fillStyle = '#E82128';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#C9151B';
      ctx.beginPath();
      ctx.arc(w * 0.25, h * 0.55, minDim * 0.48, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(w / 2, h * 0.52);
    ctx.rotate(-0.08);
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = 'rgba(0,0,0,0.25)';
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.moveTo(-w * 0.42, -h * 0.24);
    ctx.quadraticCurveTo(0, -h * 0.04, w * 0.42, -h * 0.22);
    ctx.lineTo(w * 0.36, h * 0.24);
    ctx.quadraticCurveTo(0, h * 0.36, -w * 0.36, h * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;

    const { size, lines } = fitTextBlock(ctx, lineText.toLowerCase(), baseFontSize * 1.0, w * 0.64, font, '800');
    ctx.fillStyle = '#E82128';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${size}px ${font}`;
    lines.forEach((ln, i) => ctx.fillText(ln, 0, (i - (lines.length - 1) / 2) * size * 1.08));
    ctx.restore();
  } else if (v === 'graphic-rohan-bands') {
    // Lime-black-white horizontal brutalist strips with serif/display word split
    if (!photoRes.hasPhoto) {
      ctx.fillStyle = '#A6FF00';
      ctx.fillRect(0, 0, w, h * 0.24);
      ctx.fillStyle = '#0E0E11';
      ctx.fillRect(0, h * 0.24, w, h * 0.34);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, h * 0.58, w, h * 0.24);
      ctx.fillStyle = '#A6FF00';
      ctx.fillRect(0, h * 0.82, w, h * 0.18);
    }
    const { size, lines } = fitTextBlock(ctx, lineText.toUpperCase(), baseFontSize * 0.96, maxTextW, font, '700');
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#A6FF00';
    ctx.font = `700 ${size}px ${font}`;
    lines.forEach((ln, i) => ctx.fillText(ln, w / 2, h * 0.41 + i * size * 0.95));
    ctx.restore();
  } else if (v.startsWith('graphic-')) {
    // Remaining Graphic styles (sara, maeve, kiran, zoya, dev, noor, meera)
    if (!photoRes.hasPhoto) {
      if (v === 'graphic-maeve-rays') {
        ctx.fillStyle = '#121216';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#EEFF00';
        ctx.beginPath();
        ctx.moveTo(w * 0.16, h); ctx.lineTo(w * 0.65, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h); ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#26E7B5';
        ctx.beginPath();
        ctx.moveTo(w * 0.08, h * 0.28); ctx.lineTo(w * 0.38, h * 0.43); ctx.lineTo(w * 0.12, h * 0.55); ctx.closePath();
        ctx.fill();
        ctx.save();
        ctx.translate(w / 2, h * 0.56);
        ctx.rotate(-0.14);
        ctx.fillStyle = '#121216';
        ctx.fillRect(-w * 0.46, -h * 0.24, w * 0.92, h * 0.44);
        ctx.restore();
      } else if (v === 'graphic-dev-dots') {
        ctx.fillStyle = '#FFFBF5';
        ctx.fillRect(0, 0, w, h);
        const dotCols = ['#FFB800', '#590D6E', '#2A1810', '#FFD84D'];
        for (let gx = 0; gx < 5; gx++) {
          for (let gy = 0; gy < 3; gy++) {
            ctx.fillStyle = dotCols[(gx + gy) % dotCols.length];
            ctx.beginPath();
            ctx.arc((gx + 0.4) * (w / 5), (gy + 0.5) * (h / 3), minDim * 0.14, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (v === 'graphic-noor-grid') {
        ctx.fillStyle = '#101016';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(255,255,255,0.09)';
        ctx.lineWidth = 1;
        for (let x = 0; x < w; x += w / 12) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
        for (let y = 0; y < h; y += h / 7) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
        ctx.fillStyle = '#F6DC43';
        ctx.fillRect(0, h * 0.35, w, h * 0.3);
      } else if (v === 'graphic-sara-cobalt') {
        ctx.fillStyle = '#1849FF';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#FFC62B';
        ctx.fillRect(0, h * 0.54, w, h * 0.46);
        ctx.fillStyle = '#5B1A7A';
        ROUND_CAP(ctx, w * 0.06, h * 0.58, w * 0.42, h * 0.44, h * 0.12);
        ctx.fill();
      } else {
        ctx.fillStyle = style.bg2;
        ctx.fillRect(0, h * 0.55, w, h * 0.45);
      }
    }

    const { size, lines } = fitTextBlock(ctx, lineText.toUpperCase(), baseFontSize * 1.04, maxTextW, font, '800');
    const slide = easeOutBack(lineAge * 2.8);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(v === 'graphic-zoya-blocks' ? -0.05 : 0);
    ctx.scale(0.86 + 0.14 * slide + energy * 0.04, 0.86 + 0.14 * slide + energy * 0.04);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (v === 'graphic-kiran-glass' || v === 'graphic-dev-dots' || v === 'graphic-meera-mint' || v === 'graphic-sara-cobalt') {
      const pw = Math.min(w * 0.84, Math.max(w * 0.44, Math.max(...lines.map((l) => ctx.measureText(l).width)) + size * 1.3));
      const ph = lines.length * size * 1.15 + size * 0.65;
      ctx.fillStyle = v === 'graphic-meera-mint'
        ? 'rgba(18, 52, 54, 0.9)'
        : (v === 'graphic-sara-cobalt' ? '#11121A' : 'rgba(22, 34, 48, 0.72)');
      ROUND_CAP(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2);
      ctx.fill();
    }
    if (v === 'graphic-maeve-rays') {
      lines.forEach((ln, i) => {
        const ly = (i - (lines.length - 1) / 2) * size * 1.1;
        for (let d = 6; d >= 1; d--) {
          ctx.fillStyle = '#9EA800';
          ctx.fillText(ln, d * 2, ly + d * 2.5);
        }
      });
    }
    ctx.fillStyle = textColor;
    lines.forEach((ln, i) => ctx.fillText(ln, 0, (i - (lines.length - 1) / 2) * size * 1.1));
    ctx.restore();
  } else if (v === '3d-amber-echo' || v === '3d-silver-cascade') {
    // Stacked perspective echo lines fading deep into space (matching Yasmin & Lionel in 3D Typography screenshot!)
    if (!photoRes.hasPhoto) {
      const g = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, minDim * 0.75);
      g.addColorStop(0, style.bg2);
      g.addColorStop(1, style.bg);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    const { size, lines } = fitTextBlock(ctx, lineText.toUpperCase(), baseFontSize * 0.92, maxTextW, font, '800', v === '3d-silver-cascade');
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(v === '3d-silver-cascade' ? -0.05 : 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const echoOffsets = [-2.2, -1.1, 1.1, 2.2];
    echoOffsets.forEach((off) => {
      ctx.globalAlpha = Math.max(0.08, 0.36 - Math.abs(off) * 0.12);
      ctx.fillStyle = accent;
      lines.forEach((ln, i) => {
        ctx.font = `${v === '3d-silver-cascade' ? 'italic ' : ''}800 ${Math.round(size * (1 - Math.abs(off) * 0.06))}px ${font}`;
        ctx.fillText(ln, 0, off * size * 1.05 + (i - (lines.length - 1) / 2) * size * 1.02);
      });
    });

    ctx.globalAlpha = 1;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 22 + energy * 18;
    ctx.fillStyle = textColor;
    ctx.font = `${v === '3d-silver-cascade' ? 'italic ' : ''}800 ${size}px ${font}`;
    lines.forEach((ln, i) => ctx.fillText(ln, 0, (i - (lines.length - 1) / 2) * size * 1.05));
    ctx.restore();
  } else if (v === '3d-neon-script' || v === '3d-emerald-script') {
    // Glowing neon cursive lyric stack (matching Aankhon Mein / Ise Kaun in 3D Typography screenshot!)
    const { size, lines } = fitTextBlock(ctx, lineText, baseFontSize * 0.96, maxTextW, font, '700', true);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-0.04);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `italic 700 ${size}px ${font}`;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 32 + energy * 22;
    ctx.fillStyle = textColor;
    lines.forEach((ln, i) => {
      const ly = (i - (lines.length - 1) / 2) * size * 1.16;
      ctx.fillText(ln, 0, ly);
      ctx.fillStyle = '#FFFFFF';
      ctx.globalAlpha = 0.65;
      ctx.fillText(ln, 0, ly);
      ctx.globalAlpha = 1;
      ctx.fillStyle = i === 0 ? accent : textColor;
    });
    ctx.restore();
  } else if (v === '3d-aditya-pop') {
    // Home hero & studio aditya2 style: electric magenta-purple sky + bold extruded neon green 3D text!
    const { size, lines } = fitTextBlock(ctx, lineText.toUpperCase(), baseFontSize * 1.15, maxTextW, font, '800');
    const pop = easeOutBack(lineAge * 2.8);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(0.84 + 0.16 * pop + energy * 0.05, 0.84 + 0.16 * pop + energy * 0.05);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${size}px ${font}`;
    lines.forEach((ln, i) => {
      const ly = (i - (lines.length - 1) / 2) * size * 1.08;
      for (let d = 10; d >= 1; d--) {
        ctx.fillStyle = '#092B0E';
        ctx.fillText(ln, d * (minDim * 0.0028), ly + d * (minDim * 0.0038));
      }
      ctx.lineWidth = Math.max(2, size * 0.05);
      ctx.strokeStyle = '#071F0B';
      ctx.strokeText(ln, 0, ly);
      ctx.fillStyle = textColor;
      ctx.fillText(ln, 0, ly);
    });
    ctx.restore();
  } else if (v.startsWith('3d-')) {
    const layers = 14;
    const { size, lines } = fitTextBlock(ctx, lineText.toUpperCase(), baseFontSize * 1.02, maxTextW, font, '800');
    const floatY = Math.sin(time * 2.1) * minDim * 0.018;
    const tilt = Math.sin(time * 1.2) * 0.03;
    const pop = easeOutBack(lineAge * 2.4);

    ctx.save();
    ctx.translate(w / 2, h / 2 + floatY);
    ctx.rotate(tilt);
    ctx.scale(0.84 + 0.16 * pop + energy * 0.045, 0.84 + 0.16 * pop + energy * 0.045);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    lines.forEach((ln, i) => {
      const ly = (i - (lines.length - 1) / 2) * size * 1.12;
      for (let d = layers; d >= 1; d--) {
        const ratio = d / layers;
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.09 + (1 - ratio) * 0.25;
        ctx.fillText(ln, d * (minDim * 0.0022), ly + d * (minDim * 0.0032));
      }
      ctx.globalAlpha = 1;
      ctx.shadowColor = accent;
      ctx.shadowBlur = 18 + energy * 22;
      ctx.fillStyle = textColor;
      ctx.fillText(ln, 0, ly);
    });
    ctx.restore();
  } else if (v.startsWith('kinetic-')) {
    const { size, lines } = fitTextBlock(ctx, lineText, baseFontSize * 1.06, maxTextW, font, '800');
    if (v === 'kinetic-elevator') {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (prevCue) {
        ctx.globalAlpha = 0.28;
        ctx.font = `700 ${Math.round(size * 0.56)}px ${font}`;
        ctx.fillStyle = textColor;
        ctx.fillText(prevCue.text, w / 2, h * 0.26);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = accent;
      lines.forEach((ln, i) => {
        ctx.font = `800 ${size}px ${font}`;
        ctx.fillText(ln, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.1);
      });
      if (nextCue) {
        ctx.globalAlpha = 0.34;
        ctx.font = `600 ${Math.round(size * 0.56)}px ${font}`;
        ctx.fillStyle = textColor;
        ctx.fillText(nextCue.text, w / 2, h * 0.76);
      }
      ctx.restore();
    } else {
      const slam = easeOutBack(lineAge * 3.5);
      ctx.save();
      ctx.translate(w / 2, h / 2);
      const scale = (1.35 - 0.35 * slam) + energy * 0.06;
      ctx.scale(scale, scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (v === 'kinetic-marquee-cross') {
        ctx.font = `700 ${Math.round(minDim * 0.05)}px ${font}`;
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        const offset = ((time * 90) % w);
        ctx.fillText(`${lineText}  •  ${lineText}  •  ${lineText}`, -w / 2 + offset, -h * 0.34);
        ctx.fillText(`${lineText}  •  ${lineText}  •  ${lineText}`, w / 2 - offset, h * 0.34);
      }

      lines.forEach((ln, i) => {
        const ly = (i - (lines.length - 1) / 2) * size * 1.12;
        if (v === 'kinetic-box-wipe') {
          const bw = ctx.measureText(ln).width + size * 0.7;
          const progW = bw * easeOutCubic(lineAge * 4);
          ctx.fillStyle = accent;
          ROUND_CAP(ctx, -bw / 2, ly - size * 0.62, progW, size * 1.24, size * 0.16);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
        } else {
          ctx.fillStyle = textColor;
        }
        ctx.font = `800 ${size}px ${font}`;
        ctx.fillText(ln, 0, ly);
      });
      ctx.restore();
    }
  } else if (v.startsWith('pop-') || v.startsWith('comic-')) {
    if (!photoRes.hasPhoto && (v === 'pop-starburst' || v === 'pop-speed-lines')) {
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(time * 0.18);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      for (let i = 0; i < 16; i++) {
        ctx.rotate((Math.PI * 2) / 16);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(w * 0.8, -minDim * 0.04);
        ctx.lineTo(w * 0.8, minDim * 0.04);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    const { size, lines } = fitTextBlock(ctx, lineText, baseFontSize * 1.02, maxTextW, font, '800');
    const bounce = easeOutBack(lineAge * 3);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(Math.sin(time * 2.5) * 0.035);
    ctx.scale(0.84 + 0.16 * bounce + energy * 0.05, 0.84 + 0.16 * bounce + energy * 0.05);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    lines.forEach((ln, i) => {
      const ly = (i - (lines.length - 1) / 2) * size * 1.15;
      if (v === 'pop-risograph') {
        const shift = size * 0.06 + energy * size * 0.05;
        ctx.fillStyle = '#00E5FF';
        ctx.fillText(ln, -shift, ly - shift * 0.5);
        ctx.fillStyle = '#FF2A85';
        ctx.fillText(ln, shift, ly + shift * 0.5);
        ctx.fillStyle = '#111115';
        ctx.fillText(ln, 0, ly);
      } else if (v === 'comic-balloon' || v === 'comic-sticker') {
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#141118';
        ctx.lineWidth = size * 0.24;
        ctx.strokeText(ln, 0, ly);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = size * 0.13;
        ctx.strokeText(ln, 0, ly);
        ctx.fillStyle = accent;
        ctx.fillText(ln, 0, ly);
      } else {
        ctx.fillStyle = '#111115';
        ctx.fillText(ln, size * 0.08, ly + size * 0.09);
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#111115';
        ctx.lineWidth = size * 0.11;
        ctx.strokeText(ln, 0, ly);
        ctx.fillStyle = textColor;
        ctx.fillText(ln, 0, ly);
      }
    });
    ctx.restore();
  } else if (v.startsWith('photo-')) {
    const img = photoRes.activeImg;
    const { size, lines } = fitTextBlock(ctx, lineText, baseFontSize * 0.96, maxTextW, font, '800');

    if (v === 'photo-depth-layer') {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.round(size * 1.15)}px ${font}`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.fillText(lineText.toUpperCase(), w / 2, h * 0.34);

      if (img && img.complete && img.naturalWidth) {
        const cw = Math.min(w * 0.62, minDim * 0.56);
        const ch = Math.min(h * 0.45, cw * 0.86);
        const cx = (w - cw) / 2;
        const cy = h * 0.22 + Math.sin(time * 1.5) * minDim * 0.012;
        ctx.save();
        ctx.shadowColor = accent;
        ctx.shadowBlur = 28 + energy * 18;
        ROUND_CAP(ctx, cx, cy, cw, ch, 18);
        ctx.clip();
        drawImageCoverRect(ctx, img, cx, cy, cw, ch, 1.06 + energy * 0.04);
        ctx.restore();
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 2;
        ROUND_CAP(ctx, cx, cy, cw, ch, 18);
        ctx.stroke();
      }
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 24;
      ctx.fillStyle = textColor;
      ctx.font = `800 ${size}px ${font}`;
      lines.forEach((ln, i) => ctx.fillText(ln, w / 2, h * 0.78 + i * size * 1.05));
      ctx.restore();
    } else if (v === 'photo-vinyl') {
      const discR = minDim * 0.27;
      const cx = w > h ? w * 0.32 : w * 0.5;
      const cy = w > h ? h * 0.5 : h * 0.37;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(time * 1.15);
      ctx.fillStyle = '#0E0E12';
      ctx.beginPath();
      ctx.arc(0, 0, discR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.1)';
      ctx.lineWidth = 1.5;
      for (let r = discR * 0.55; r < discR * 0.94; r += discR * 0.08) {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (img && img.complete && img.naturalWidth) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, discR * 0.44, 0, Math.PI * 2);
        ctx.clip();
        drawImageCoverRect(ctx, img, -discR * 0.44, -discR * 0.44, discR * 0.88, discR * 0.88, 1.02);
        ctx.restore();
      }
      ctx.fillStyle = '#0A090C';
      ctx.beginPath();
      ctx.arc(0, 0, discR * 0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      const tx = w > h ? w * 0.7 : w * 0.5;
      const ty = w > h ? h * 0.5 : h * 0.76;
      const tFit = fitTextBlock(ctx, lineText, baseFontSize * 0.86, w > h ? w * 0.42 : maxTextW, font, '800');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = textColor;
      ctx.font = `800 ${tFit.size}px ${font}`;
      tFit.lines.forEach((ln, i) => ctx.fillText(ln, tx, ty + (i - (tFit.lines.length - 1) / 2) * tFit.size * 1.14));
      ctx.restore();
    } else if (v === 'photo-polaroid') {
      const cardW = minDim * 0.54;
      const cardH = cardW * 1.14;
      ctx.save();
      ctx.translate(w / 2, h * 0.46);
      ctx.rotate(Math.sin(time * 0.9) * 0.06);
      ctx.fillStyle = '#FAF7F2';
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 28;
      ROUND_CAP(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 10);
      ctx.fill();
      ctx.shadowBlur = 0;

      if (img && img.complete && img.naturalWidth) {
        const pad = cardW * 0.07;
        ctx.save();
        ROUND_CAP(ctx, -cardW / 2 + pad, -cardH / 2 + pad, cardW - pad * 2, cardW - pad * 2, 4);
        ctx.clip();
        drawImageCoverRect(ctx, img, -cardW / 2 + pad, -cardH / 2 + pad, cardW - pad * 2, cardW - pad * 2, 1.04);
        ctx.restore();
      }
      ctx.fillStyle = '#241E22';
      ctx.font = `italic 700 ${Math.round(minDim * 0.048)}px ${font}`;
      ctx.textAlign = 'center';
      ctx.fillText(lineText, 0, cardH * 0.39);
      ctx.restore();
    } else if (v === 'photo-halo-ring') {
      const rad = minDim * 0.22;
      const cy = h * 0.42;
      ctx.save();
      ctx.beginPath();
      ctx.arc(w / 2, cy, rad + energy * minDim * 0.04, 0, Math.PI * 2);
      ctx.strokeStyle = accent;
      ctx.lineWidth = minDim * 0.015;
      ctx.shadowColor = accent;
      ctx.shadowBlur = 30 + energy * 24;
      ctx.stroke();

      if (img && img.complete && img.naturalWidth) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(w / 2, cy, rad, 0, Math.PI * 2);
        ctx.clip();
        drawImageCoverRect(ctx, img, w / 2 - rad, cy - rad, rad * 2, rad * 2, 1.04);
        ctx.restore();
      }
      ctx.shadowColor = 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = 16;
      ctx.fillStyle = textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.round(size * 0.85)}px ${font}`;
      lines.forEach((ln, i) => ctx.fillText(ln, w / 2, h * 0.8 + i * size * 0.95));
      ctx.restore();
    } else {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h * 0.11);
      ctx.fillRect(0, h * 0.89, w, h * 0.11);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 14;
      ctx.fillStyle = textColor;
      ctx.font = `700 ${Math.round(size * 0.66)}px ${font}`;
      lines.forEach((ln, i) => ctx.fillText(ln, w / 2, h * 0.77 + i * size * 0.8));
    }
  } else if (v === 'emoji-orbit') {
    const emojis = style.emojis || ['🎵', '✨', '❤️', '💫'];
    ctx.save();
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2 + time * 0.5;
      const rx = w * (0.35 + (i % 2) * 0.08);
      const ry = h * (0.32 + ((i + 1) % 2) * 0.08);
      const ex = w / 2 + Math.cos(ang) * rx;
      const ey = h / 2 + Math.sin(ang) * ry + Math.sin(time * 3 + i) * minDim * 0.025;
      const esize = minDim * (0.075 + energy * 0.02);
      ctx.font = `${Math.round(esize)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.globalAlpha = 0.85;
      ctx.fillText(emojis[i % emojis.length], ex, ey);
    }
    ctx.restore();

    const { size, lines } = fitTextBlock(ctx, lineText, baseFontSize, maxTextW, font, '800');
    const pop = easeOutBack(lineAge * 2.8);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(0.86 + 0.14 * pop + energy * 0.04, 0.86 + 0.14 * pop + energy * 0.04);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = accent;
    ctx.shadowBlur = 20;
    ctx.fillStyle = textColor;
    lines.forEach((ln, i) => ctx.fillText(ln, 0, (i - (lines.length - 1) / 2) * size * 1.14));
    ctx.restore();
  } else if (v.startsWith('light-')) {
    if (!photoRes.hasPhoto) {
      if (v === 'light-hills' || v === 'light-nebula') {
        const sunGrad = ctx.createRadialGradient(w / 2, h * 0.56, 10, w / 2, h * 0.56, minDim * 0.55);
        sunGrad.addColorStop(0, accent);
        sunGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = sunGrad;
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = 'rgba(10, 8, 18, 0.72)';
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += w / 20) {
          const hy = h * 0.68 + Math.sin(x * 0.008 + time * 0.3) * h * 0.05;
          ctx.lineTo(x, hy);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
      } else {
        for (let i = 0; i < 9; i++) {
          const bx = ((i * 0.17 + time * 0.03) % 1.2 - 0.1) * w;
          const by = (0.2 + 0.6 * Math.abs(Math.sin(i * 1.9 + time * 0.25))) * h;
          const br = minDim * (0.08 + (i % 3) * 0.04 + energy * 0.02);
          const g = ctx.createRadialGradient(bx, by, 2, bx, by, br);
          g.addColorStop(0, accent);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.globalAlpha = 0.25;
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(bx, by, br, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }

    const { size, lines } = fitTextBlock(ctx, lineText, baseFontSize * 0.96, maxTextW, font, '800');
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = easeOutCubic(lineAge * 2.2);
    ctx.shadowColor = accent;
    ctx.shadowBlur = 24 + energy * 18;
    ctx.fillStyle = textColor;
    lines.forEach((ln, i) => ctx.fillText(ln, w / 2, h * 0.48 + (i - (lines.length - 1) / 2) * size * 1.14));
    ctx.restore();
  } else if (v === 'acoustic-strings') {
    const stringCount = 6;
    const topY = h * 0.3;
    const stepY = (h * 0.4) / (stringCount - 1);
    const pluckAmp = Math.max(0.15, (1 - clamp(lineAge * 1.2, 0, 1)) * 0.95 + energy * 0.8);

    ctx.save();
    for (let s = 0; s < stringCount; s++) {
      const sy = topY + s * stepY;
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.42 + (s === 2 ? 0.35 : 0);
      ctx.lineWidth = Math.max(1.2, (minDim * 0.0025) * (1 + s * 0.16));
      ctx.beginPath();
      for (let x = 0; x <= w; x += w / 24) {
        const wave = Math.sin((x / w) * Math.PI) * Math.sin(time * (28 - s * 2) + s) * minDim * 0.022 * pluckAmp;
        if (x === 0) ctx.moveTo(x, sy + wave);
        else ctx.lineTo(x, sy + wave);
      }
      ctx.stroke();
    }
    ctx.restore();

    const { size, lines } = fitTextBlock(ctx, lineText, baseFontSize * 0.88, maxTextW, font, '700');
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textColor;
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 14;
    lines.forEach((ln, i) => ctx.fillText(ln, w / 2, h * 0.5 + (i - (lines.length - 1) / 2) * size * 1.15));
    ctx.restore();
  } else if (v.startsWith('book-')) {
    // Rich warm 3D open-book scene matching theflicker.app 3D Book spotlight ("Dil ye mera kehta hai")
    const bw = Math.min(w * 0.8, h * 1.26);
    const bh = bw * 0.65;
    const bx = (w - bw) / 2;
    const by = (h - bh) / 2;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 36;
    const bookGrad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
    bookGrad.addColorStop(0, '#593729');
    bookGrad.addColorStop(0.49, '#845744');
    bookGrad.addColorStop(0.5, '#2A1811');
    bookGrad.addColorStop(0.52, '#A0705B');
    bookGrad.addColorStop(1, '#5A382B');
    ctx.fillStyle = bookGrad;
    ROUND_CAP(ctx, bx, by, bw, bh, 12);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Silhouette botanical stems on right page
    ctx.fillStyle = 'rgba(30, 18, 14, 0.55)';
    ctx.beginPath();
    ctx.moveTo(w / 2 + bw * 0.08, by + bh);
    ctx.quadraticCurveTo(w / 2 + bw * 0.25, by + bh * 0.45, w / 2 + bw * 0.4, by + bh * 0.14);
    ctx.lineWidth = minDim * 0.015;
    ctx.strokeStyle = 'rgba(30, 18, 14, 0.55)';
    ctx.stroke();

    // Pop-up cutout big initial letter at book center spine
    const initial = (lineText[0] || 'D').toUpperCase();
    ctx.fillStyle = '#F2ECE4';
    ctx.font = `800 ${Math.round(bh * 0.44)}px 'Bebas Neue', sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(initial, w / 2 - bw * 0.04, by + bh * 0.42);

    // Warm crisp serif lyric on left page
    const { size, lines } = fitTextBlock(ctx, lineText, minDim * 0.072 * fontScale, bw * 0.42, font, '700');
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#F7F1E9';
    ctx.font = `700 ${size}px ${font}`;
    lines.forEach((ln, i) => ctx.fillText(ln, bx + bw * 0.07, by + bh * 0.64 + i * size * 1.15));
    ctx.restore();
  }

  drawVisualizerOverlay(ctx, w, h, time, spectrum, visMode, accent);

  if (custom.creditTag && custom.creditTag.trim()) {
    ctx.save();
    ctx.font = `600 ${Math.round(minDim * 0.026)}px 'JetBrains Mono', monospace`;
    ctx.fillStyle = 'rgba(255,255,255,0.74)';
    ctx.textAlign = 'right';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 6;
    ctx.fillText(custom.creditTag.trim(), w * 0.96, h * 0.95);
    ctx.restore();
  }

  ctx.restore();
}
