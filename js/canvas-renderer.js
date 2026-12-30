// Deterministic 60fps Canvas Rendering Engine shared by Gallery Thumbnails, Studio Stage, and Free HD Video Exporter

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
  while (size > 18) {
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
    // Blurred atmospheric backdrop for framed modes (vinyl, polaroid, halo-ring, magazine)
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
  const lineDur = Math.max(0.4, lineEnd - lineStart);
  const lineProg = clamp(lineAge / lineDur, 0, 1);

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

  // Base background gradient
  const baseGrad = ctx.createLinearGradient(0, 0, w, h);
  baseGrad.addColorStop(0, bg);
  baseGrad.addColorStop(1, style.bg2 && !useCustomColors ? style.bg2 : bg);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Draw optional user/demo photo layer
  const photoRes = drawPhotoLayer(ctx, w, h, time, energy, photoCfg, style);

  const minDim = Math.min(w, h);
  const baseFontSize = minDim * 0.145 * fontScale;
  const maxTextW = w * 0.84;

  // ==================== VARIANT RENDERERS ====================
  const v = style.variant;

  if (v === 'graphic-diagonal-split') {
    // Ivy Fire Opal: hot magenta/white diagonal geometric panels + cyan wedge + glossy pill
    if (!photoRes.hasPhoto) {
      ctx.fillStyle = style.bg2;
      ctx.beginPath();
      ctx.moveTo(w * 0.48, 0);
      ctx.lineTo(w, 0);
      ctx.lineTo(w, h);
      ctx.lineTo(w * 0.18, h);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(w * 0.41, h * 0.56);
      ctx.lineTo(w * 0.53, h * 0.36);
      ctx.lineTo(w * 0.58, h * 0.62);
      ctx.closePath();
      ctx.fill();
    }

    const slide = easeOutBack(lineAge * 2.6);
    const { size, lines } = fitTextBlock(ctx, lineText, baseFontSize * 0.9, w * 0.72, font, '800');
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-0.24 + Math.sin(time * 1.4) * 0.02);
    const pillW = Math.min(w * 0.86, Math.max(w * 0.38, Math.max(...lines.map((l) => ctx.measureText(l).width)) + size * 1.4));
    const pillH = lines.length * size * 1.18 + size * 0.75;
    ctx.scale(0.82 + 0.18 * slide + energy * 0.04, 0.82 + 0.18 * slide + energy * 0.04);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.shadowColor = 'rgba(0,0,0,0.22)';
    ctx.shadowBlur = minDim * 0.05;
    ROUND_CAP(ctx, -pillW / 2, -pillH / 2, pillW, pillH, pillH / 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((ln, i) => {
      const ly = (i - (lines.length - 1) / 2) * size * 1.12;
      ctx.fillText(ln, 0, ly);
    });
    ctx.restore();
  } else if (v === 'graphic-black-sash') {
    // Uma Emerald: electric neon lime + diagonal jet-black banner + crisp lime lowercase text
    const swing = -0.34 + Math.sin(time * 1.1) * 0.025;
    if (photoRes.hasPhoto) {
      ctx.fillStyle = 'rgba(24, 250, 53, 0.25)';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(swing);
    const bandH = minDim * (0.28 + energy * 0.03);
    ctx.fillStyle = '#0D0D11';
    ctx.fillRect(-w * 0.9, -bandH / 2, w * 1.8, bandH);

    const { size, lines } = fitTextBlock(ctx, lineText.toLowerCase(), baseFontSize * 1.05, w * 0.85, font, '800');
    const pop = easeOutBack(lineAge * 3.1);
    ctx.scale(0.88 + 0.12 * pop, 0.88 + 0.12 * pop);
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((ln, i) => {
      const ly = (i - (lines.length - 1) / 2) * size * 1.06;
      ctx.fillText(ln, 0, ly);
    });
    ctx.restore();
  } else if (v === 'graphic-candy-pastel') {
    // Amara Lepidolite: clean light studio + wavy ghost silhouettes + 3D pastel candy bubble text
    if (!photoRes.hasPhoto) {
      ctx.fillStyle = '#EFE9F4';
      for (let i = 0; i < 12; i++) {
        const bx = (i / 11) * w;
        const bh = h * (0.38 + 0.18 * Math.sin(time * 1.7 + i * 0.9));
        ROUND_CAP(ctx, bx - w * 0.02, h * 0.08, w * 0.04, bh, w * 0.02);
        ctx.fill();
      }
    }
    const { size, lines } = fitTextBlock(ctx, lineText.toUpperCase(), baseFontSize * 0.98, maxTextW, font, '800');
    const pop = easeOutBack(lineAge * 2.8);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(0.8 + 0.2 * pop + energy * 0.04, 0.8 + 0.2 * pop + energy * 0.04);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    lines.forEach((ln, i) => {
      const ly = (i - (lines.length - 1) / 2) * size * 1.15;
      // 3D pastel extrusion
      for (let d = 8; d >= 1; d--) {
        ctx.fillStyle = `rgba(110, 82, 130, ${0.12 + (8 - d) * 0.04})`;
        ctx.fillText(ln, d * (minDim * 0.002), ly + d * (minDim * 0.0032));
      }
      const grad = ctx.createLinearGradient(-w * 0.3, ly - size / 2, w * 0.3, ly + size / 2);
      grad.addColorStop(0, '#9B8AE0');
      grad.addColorStop(0.5, '#D772A8');
      grad.addColorStop(1, '#F29C94');
      ctx.fillStyle = grad;
      ctx.fillText(ln, 0, ly);
    });
    ctx.restore();
  } else if (v === 'graphic-citrus-pill') {
    // Bruno Jade: lime wheel pattern + frosted dark pill + luminous soft lower word
    if (!photoRes.hasPhoto) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = minDim * 0.009;
      for (let gx = 0; gx < 4; gx++) {
        for (let gy = 0; gy < 3; gy++) {
          const cx = (gx + 0.5) * (w / 4);
          const cy = (gy + 0.5) * (h / 3);
          const rad = minDim * 0.16;
          ctx.beginPath();
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
          ctx.stroke();
          for (let s = 0; s < 6; s++) {
            const ang = s * (Math.PI / 3) + time * 0.35;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad);
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }

    const words = lineText.split(' ');
    const topWord = words.slice(0, Math.ceil(words.length / 2)).join(' ');
    const botWord = words.slice(Math.ceil(words.length / 2)).join(' ');
    const { size } = fitTextBlock(ctx, topWord, baseFontSize * 0.9, w * 0.65, font, '800');
    ctx.save();
    ctx.translate(w / 2, h / 2 - (botWord ? size * 0.45 : 0));
    const pw = Math.min(w * 0.78, Math.max(w * 0.34, ctx.measureText(topWord).width + size * 1.4));
    const ph = size * 1.55;
    ctx.fillStyle = 'rgba(18, 22, 19, 0.84)';
    ROUND_CAP(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(topWord, 0, 0);

    if (botWord) {
      ctx.font = `800 ${Math.round(size * 0.72)}px ${font}`;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.shadowColor = 'rgba(255,255,255,0.6)';
      ctx.shadowBlur = 12;
      ctx.fillText(botWord, 0, ph * 0.82);
    }
    ctx.restore();
  } else if (v.startsWith('graphic-')) {
    // Remaining Graphic Typography variants: crisp geometric poster cuts & bold blocks
    if (!photoRes.hasPhoto) {
      ctx.fillStyle = style.bg2;
      if (v === 'graphic-bauhaus') {
        ctx.fillRect(w * 0.56, 0, w * 0.44, h * 0.58);
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(w * 0.22, h * 0.78, minDim * 0.22, 0, Math.PI * 2);
        ctx.fill();
      } else if (v === 'graphic-checker-wave') {
        const sq = minDim * 0.09;
        for (let x = 0; x < w; x += sq * 2) {
          ctx.fillRect(x, 0, sq, h * 0.14);
          ctx.fillRect(x + sq, h * 0.86, sq, h * 0.14);
        }
      } else if (v === 'graphic-sunburst') {
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.rotate(time * 0.2);
        ctx.fillStyle = 'rgba(251, 86, 7, 0.26)';
        for (let i = 0; i < 14; i++) {
          ctx.rotate((Math.PI * 2) / 14);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(w, -w * 0.08);
          ctx.lineTo(w, w * 0.08);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      } else {
        ctx.fillRect(0, h * 0.78, w, h * 0.22);
      }
    }

    const { size, lines } = fitTextBlock(ctx, lineText.toUpperCase(), baseFontSize * 1.04, maxTextW, font, '800');
    const slideX = (1 - easeOutCubic(lineAge * 3)) * w * 0.08;
    ctx.save();
    ctx.translate(w / 2 + slideX, h / 2);
    ctx.scale(1 + energy * 0.04, 1 + energy * 0.04);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((ln, i) => {
      const ly = (i - (lines.length - 1) / 2) * size * 1.1;
      if (v === 'graphic-echo-stack') {
        ctx.strokeStyle = 'rgba(255,255,255,0.34)';
        ctx.lineWidth = Math.max(2, size * 0.03);
        ctx.strokeText(ln, 0, ly - size * 0.95);
        ctx.strokeText(ln, 0, ly + size * 0.95);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillText(ln, size * 0.05, ly + size * 0.06);
      ctx.fillStyle = textColor;
      ctx.fillText(ln, 0, ly);
    });
    ctx.restore();
  } else if (v.startsWith('3d-')) {
    // 3D Typography: multi-layer extrusion depth + studio fog + specular sweep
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
    // Kinetic Typography: beat-synced slam, vertical elevator, marquee ribbons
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
    // Pop & Comic Typography: starbursts, risograph offset, balloon double-strokes, sticker tilt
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
        // Thick ink outline + solid offset block shadow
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
    // Photo & Image 3D Variants (works with uploaded images OR built-in generated artworks!)
    const img = photoRes.activeImg;
    const { size, lines } = fitTextBlock(ctx, lineText, baseFontSize * 0.96, maxTextW, font, '800');

    if (v === 'photo-depth-layer') {
      // Layer 1: giant glowing lyric behind cutout card
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.round(size * 1.15)}px ${font}`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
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
      // Foreground crisp lyric
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 24;
      ctx.fillStyle = textColor;
      ctx.font = `800 ${size}px ${font}`;
      lines.forEach((ln, i) => {
        ctx.fillText(ln, w / 2, h * 0.78 + i * size * 1.05);
      });
      ctx.restore();
    } else if (v === 'photo-vinyl') {
      const discR = minDim * 0.27;
      const cx = w > h ? w * 0.32 : w * 0.5;
      const cy = w > h ? h * 0.5 : h * 0.37;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(time * 1.15);
      // Vinyl outer grooves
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
      // Center label photo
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

      // Lyrics next to / below vinyl
      ctx.save();
      const tx = w > h ? w * 0.7 : w * 0.5;
      const ty = w > h ? h * 0.5 : h * 0.76;
      const tFit = fitTextBlock(ctx, lineText, baseFontSize * 0.86, w > h ? w * 0.42 : maxTextW, font, '800');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = textColor;
      ctx.font = `800 ${tFit.size}px ${font}`;
      tFit.lines.forEach((ln, i) => {
        ctx.fillText(ln, tx, ty + (i - (tFit.lines.length - 1) / 2) * tFit.size * 1.14);
      });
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
      lines.forEach((ln, i) => {
        ctx.fillText(ln, w / 2, h * 0.8 + i * size * 0.95);
      });
      ctx.restore();
    } else if (v === 'photo-magazine') {
      // Editorial music cover frame
      if (img && img.complete && img.naturalWidth) {
        drawCoverImage(ctx, img, w, h, 1.02 + energy * 0.02, 0, 0, 0, 0.92);
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = minDim * 0.008;
      ctx.strokeRect(w * 0.04, h * 0.05, w * 0.92, h * 0.9);
      ctx.fillStyle = 'rgba(10,9,12,0.45)';
      ctx.fillRect(0, h * 0.65, w, h * 0.35);

      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = `600 ${Math.round(minDim * 0.032)}px 'JetBrains Mono', monospace`;
      ctx.fillText('EDITION · LYRIC STUDIO', w / 2, h * 0.11);

      ctx.fillStyle = textColor;
      ctx.font = `700 ${Math.round(size * 0.88)}px ${font}`;
      lines.forEach((ln, i) => {
        ctx.fillText(ln, w / 2, h * 0.78 + i * size * 0.98);
      });
    } else {
      // Cinema Parallax / Subtitle grade
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h * 0.11);
      ctx.fillRect(0, h * 0.89, w, h * 0.11);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 14;
      ctx.fillStyle = textColor;
      ctx.font = `700 ${Math.round(size * 0.66)}px ${font}`;
      lines.forEach((ln, i) => {
        ctx.fillText(ln, w / 2, h * 0.77 + i * size * 0.8);
      });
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
    lines.forEach((ln, i) => {
      ctx.fillText(ln, 0, (i - (lines.length - 1) / 2) * size * 1.14);
    });
    ctx.restore();
  } else if (v.startsWith('light-')) {
    // 3D Light: aurora bands, twilight mountain layers, bokeh orbs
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
        // Aurora / bokeh circles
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
    lines.forEach((ln, i) => {
      ctx.fillText(ln, w / 2, h * 0.48 + (i - (lines.length - 1) / 2) * size * 1.14);
    });
    ctx.restore();
  } else if (v === 'acoustic-strings') {
    // 6 vibrating guitar strings + lyrics resting gently on the strings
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
    lines.forEach((ln, i) => {
      ctx.fillText(ln, w / 2, h * 0.5 + (i - (lines.length - 1) / 2) * size * 1.15);
    });
    ctx.restore();
  } else if (v.startsWith('book-')) {
    // 3D Book open pages with page-turn illusion
    const bw = Math.min(w * 0.78, h * 1.22);
    const bh = bw * 0.62;
    const bx = (w - bw) / 2;
    const by = (h - bh) / 2;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = 32;
    ctx.fillStyle = v === 'book-midnight-folio' ? '#131A2D' : '#F4ECDD';
    ROUND_CAP(ctx, bx, by, bw, bh, 14);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Spine shadow
    const spine = ctx.createLinearGradient(w / 2 - bw * 0.08, by, w / 2 + bw * 0.08, by);
    spine.addColorStop(0, 'rgba(0,0,0,0)');
    spine.addColorStop(0.5, 'rgba(0,0,0,0.28)');
    spine.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = spine;
    ctx.fillRect(w / 2 - bw * 0.08, by, bw * 0.16, bh);

    // Subtle turning page sweep on new line
    if (lineAge < 0.55) {
      const flip = easeOutCubic(lineAge / 0.55);
      const leafW = (bw / 2) * Math.abs(Math.cos(flip * Math.PI));
      ctx.fillStyle = v === 'book-midnight-folio' ? 'rgba(247, 215, 116, 0.18)' : 'rgba(255,255,255,0.75)';
      ctx.fillRect(flip < 0.5 ? w / 2 : w / 2 - leafW, by + 6, leafW, bh - 12);
    }

    const { size, lines } = fitTextBlock(ctx, lineText, minDim * 0.078 * fontScale, bw * 0.42, font, '700', true);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textColor;
    lines.forEach((ln, i) => {
      ctx.fillText(ln, w / 2 + bw * 0.24, h / 2 + (i - (lines.length - 1) / 2) * size * 1.25);
    });

    if (prevCue) {
      ctx.globalAlpha = 0.48;
      ctx.font = `italic 600 ${Math.round(size * 0.72)}px ${font}`;
      ctx.fillText(prevCue.text, w / 2 - bw * 0.24, h / 2);
    }
    ctx.restore();
  }

  // Optional audio visualizer overlay
  drawVisualizerOverlay(ctx, w, h, time, spectrum, visMode, accent);

  // Optional user-defined song credit / handle tag (blank by default -> ZERO forced watermark!)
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
