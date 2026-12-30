import {
  CATEGORIES,
  STYLES,
  BUILTIN_ARTWORKS,
  SAMPLE_LYRICS_HINGLISH,
  SAMPLE_LYRICS_ENGLISH,
  getStyleById
} from './styles-catalog.js';
import { renderLyricFrame } from './canvas-renderer.js';
import { createDemoAudioBuffer } from './demo-audio.js';
import {
  formatTime,
  cuesToText,
  distributePlainLines,
  splitLongLinesIntoChunks,
  parseSubtitleFile,
  exportCuesToSrt,
  autoSyncLyricsWithAudio,
  findActiveCueState
} from './lyrics-engine.js';
import {
  getExportDimensions,
  detectSupportedExportCodec,
  exportLyricVideo
} from './video-exporter.js';

// ==================== APPLICATION STATE ====================
const state = {
  view: 'home',
  category: 'graphic',
  search: '',
  sampleLang: 'hinglish',

  // Studio media & playback
  selectedStyleId: 'ivy-fire-opal',
  aspect: '16:9',
  activeTab: 'media',
  audioBuffer: null,
  audioTitle: 'SwarFlick Chill Synth (Demo).wav',
  isDemoAudio: true,
  duration: 24,
  trimStart: 0,
  trimEnd: 24,
  currentTime: 0,
  isPlaying: false,
  playbackRate: 1.0,
  volume: 0.85,

  // Images for Image-to-Lyrics
  images: [], // [{ id, name, img, url, builtin }]
  useImageBg: false,
  imageMode: 'auto',
  slideshowSec: 6,
  imgOpacity: 0.95,
  imgBlur: 0,
  imgDim: 0.28,

  // Lyrics & Tap Mode
  cues: [...SAMPLE_LYRICS_HINGLISH],
  tapMode: false,
  tapIndex: 0,
  tapHistory: [],

  // Style customizer
  custom: {
    overrideColors: false,
    textColor: '#ffffff',
    accentColor: '#ff4f70',
    bgColor: '#0a090c',
    font: 'auto',
    fontScale: 1,
    beatIntensity: 1,
    visualizer: 'auto',
    creditTag: ''
  },

  // Export options
  exportRes: 720,
  exportFps: 30,
  exportAbort: null,
  lastExportUrl: null
};

// Web Audio playback nodes
let audioCtx = null;
let sourceNode = null;
let analyserNode = null;
let gainNode = null;
let freqData = null;
let playStartCtxTime = 0;
let playStartSongOffset = 0;
let studioRafId = 0;
let homeRafId = 0;
let hoveredGalleryRaf = 0;
let hoveredCardState = null;

// ==================== DOM ELEMENTS ====================
const $ = (id) => document.getElementById(id);

const views = {
  home: $('view-home'),
  styles: $('view-styles'),
  studio: $('view-studio'),
  guide: $('view-guide')
};

function showToast(msg) {
  const banner = $('toastBanner');
  banner.textContent = msg;
  banner.hidden = false;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    banner.hidden = true;
  }, 3200);
}

// ==================== ROUTING & NAVIGATION ====================
function parseInitialRoute() {
  const params = new URLSearchParams(window.location.search);
  const hash = window.location.hash.replace(/^#/, '');
  const catParam = params.get('cat');
  const styleParam = params.get('style');

  if (styleParam) {
    state.selectedStyleId = getStyleById(styleParam).id;
    state.view = 'studio';
    return;
  }
  if (catParam) {
    state.category = CATEGORIES.some((c) => c.id === catParam) ? catParam : 'graphic';
    state.view = 'styles';
    return;
  }
  if (hash.startsWith('styles')) {
    const q = hash.split('?')[1];
    if (q) {
      const hp = new URLSearchParams(q);
      if (hp.get('cat')) state.category = hp.get('cat');
    }
    state.view = 'styles';
  } else if (hash === 'studio') {
    state.view = 'studio';
  } else if (hash === 'image-lyrics') {
    openImageToLyricsPreset();
  } else if (hash === 'guide') {
    state.view = 'guide';
  } else {
    state.view = 'home';
  }
}

function setView(viewName, options = {}) {
  if (viewName === 'image-lyrics') {
    openImageToLyricsPreset();
    return;
  }
  state.view = viewName;

  Object.entries(views).forEach(([key, el]) => {
    el.hidden = key !== viewName;
  });

  document.querySelectorAll('.nav-item, .mobile-nav-item').forEach((btn) => {
    const navTarget = btn.dataset.nav;
    const isActive =
      navTarget === viewName ||
      (navTarget === 'image-lyrics' && viewName === 'studio' && state.useImageBg && getStyleById(state.selectedStyleId).category === 'photo');
    btn.classList.toggle('active', isActive);
  });

  // Close mobile drawer
  $('mobileDrawer').hidden = true;
  $('mobileMenuBtn').setAttribute('aria-expanded', 'false');

  if (viewName === 'styles') {
    renderStylesView();
  } else if (viewName === 'studio') {
    syncStudioUI();
    startStudioLoop();
  } else if (viewName === 'home') {
    startHomeShowcaseLoop();
  }

  if (!options.skipHistory) {
    const nextHash = viewName === 'styles' ? `#styles?cat=${state.category}` : `#${viewName}`;
    if (window.location.hash !== nextHash) {
      history.replaceState(null, '', nextHash);
    }
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openImageToLyricsPreset() {
  state.useImageBg = true;
  const current = getStyleById(state.selectedStyleId);
  if (current.category !== 'photo') {
    state.selectedStyleId = 'aurora-depth';
  }
  state.activeTab = 'media';
  setView('studio');
  showToast('Image-to-Lyrics mode enabled — upload your own photo or try the built-in art!');
}

function openStyleInStudio(styleId, aspectOverride = null) {
  const style = getStyleById(styleId);
  state.selectedStyleId = style.id;
  if (aspectOverride) state.aspect = aspectOverride;
  if (style.photoShowcase) {
    state.useImageBg = true;
  }
  setView('studio');
}

// ==================== IMAGE LOADING ====================
function loadArtworkImage(src, name, builtin = false) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve({ id: `${name}-${Math.random().toString(36).slice(2, 7)}`, name, img, url: src, builtin });
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function initBuiltinArtworks() {
  const loaded = await Promise.all(
    BUILTIN_ARTWORKS.map((art) => loadArtworkImage(art.src, art.name, true))
  );
  state.images = loaded.filter(Boolean);
  renderImageThumbs();
}

function handleImageFiles(fileList) {
  const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
  if (!files.length) return;
  files.forEach((file) => {
    const url = URL.createObjectURL(file);
    loadArtworkImage(url, file.name, false).then((entry) => {
      if (!entry) return;
      // Place user uploaded photos at the front!
      state.images.unshift(entry);
      state.useImageBg = true;
      renderImageThumbs();
      syncStudioUI();
      showToast(`Added "${file.name}" for Image-to-Lyrics`);
    });
  });
}

function renderImageThumbs() {
  const wrap = $('imageThumbsRow');
  if (!wrap) return;
  wrap.innerHTML = '';
  state.images.forEach((item, idx) => {
    const tile = document.createElement('div');
    tile.className = `img-thumb-item ${idx === 0 && state.useImageBg ? 'active' : ''}`;
    tile.title = `${item.name} (click to prioritize)`;
    const imgEl = document.createElement('img');
    imgEl.src = item.url;
    imgEl.alt = item.name;
    tile.appendChild(imgEl);

    tile.addEventListener('click', () => {
      if (idx > 0) {
        const [picked] = state.images.splice(idx, 1);
        state.images.unshift(picked);
      }
      state.useImageBg = true;
      renderImageThumbs();
      syncStudioUI();
    });

    if (state.images.length > 1) {
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'img-remove-btn';
      rm.textContent = '×';
      rm.ariaLabel = `Remove ${item.name}`;
      rm.addEventListener('click', (e) => {
        e.stopPropagation();
        state.images.splice(idx, 1);
        renderImageThumbs();
      });
      tile.appendChild(rm);
    }
    wrap.appendChild(tile);
  });
}

// ==================== AUDIO ENGINE ====================
function ensureAudioContext() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AC();
    analyserNode = audioCtx.createAnalyser();
    analyserNode.fftSize = 256;
    freqData = new Uint8Array(analyserNode.frequencyBinCount);
    gainNode = audioCtx.createGain();
    gainNode.gain.value = state.volume;
    analyserNode.connect(gainNode);
    gainNode.connect(audioCtx.destination);
  }
  return audioCtx;
}

function initDemoAudio() {
  const ctx = ensureAudioContext();
  state.audioBuffer = createDemoAudioBuffer(ctx, 24);
  state.audioTitle = 'SwarFlick Chill Synth (Demo).wav';
  state.isDemoAudio = true;
  state.duration = state.audioBuffer.duration;
  state.trimStart = 0;
  state.trimEnd = Number(state.duration.toFixed(1));
  state.currentTime = 0;
  drawWaveform();
  syncStudioUI();
}

async function handleAudioFile(file) {
  if (!file) return;
  try {
    showToast(`Decoding "${file.name}"...`);
    const ctx = ensureAudioContext();
    const arr = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arr);
    stopPlayback();
    state.audioBuffer = decoded;
    state.audioTitle = file.name;
    state.isDemoAudio = false;
    state.duration = decoded.duration;
    state.trimStart = 0;
    state.trimEnd = Number(decoded.duration.toFixed(1));
    state.currentTime = 0;

    // Re-distribute existing lyrics neatly across song if user hasn't synced custom SRT
    const text = $('lyricsTextarea').value.trim();
    if (text) {
      state.cues = autoSyncLyricsWithAudio(decoded, text, state.trimStart, state.trimEnd);
    }

    drawWaveform();
    syncStudioUI();
    showToast(`Loaded "${file.name}" (${formatTime(decoded.duration)})`);
  } catch (err) {
    console.error(err);
    showToast('Could not decode audio file. Please try MP3, WAV, M4A, or OGG.');
  }
}

function drawWaveform() {
  const canvas = $('waveformCanvas');
  if (!canvas || !state.audioBuffer) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const data = state.audioBuffer.getChannelData(0);
  const bars = 96;
  const blockSize = Math.max(1, Math.floor(data.length / bars));
  const barW = (w - bars) / bars;

  for (let i = 0; i < bars; i++) {
    let peak = 0;
    const start = i * blockSize;
    for (let j = 0; j < blockSize; j += Math.max(1, Math.floor(blockSize / 16))) {
      const val = Math.abs(data[start + j] || 0);
      if (val > peak) peak = val;
    }
    const pct = i / bars;
    const sec = pct * state.duration;
    const inTrim = sec >= state.trimStart && sec <= state.trimEnd;
    const bh = Math.max(4, peak * h * 0.9);
    ctx.fillStyle = inTrim ? '#FF4F70' : 'rgba(255,255,255,0.18)';
    ctx.fillRect(i * (barW + 1), (h - bh) / 2, Math.max(2, barW), bh);
  }
}

function startPlayback(fromSec = state.currentTime) {
  const ctx = ensureAudioContext();
  if (ctx.state === 'suspended') ctx.resume();
  if (!state.audioBuffer) initDemoAudio();

  stopSourceOnly();
  const clamped = Math.max(state.trimStart, Math.min(state.trimEnd - 0.05, fromSec));
  state.currentTime = clamped;

  sourceNode = ctx.createBufferSource();
  sourceNode.buffer = state.audioBuffer;
  sourceNode.playbackRate.value = state.playbackRate;
  sourceNode.connect(analyserNode);

  const remaining = Math.max(0.1, state.trimEnd - clamped);
  playStartCtxTime = ctx.currentTime;
  playStartSongOffset = clamped;
  sourceNode.start(0, clamped, remaining);
  state.isPlaying = true;

  sourceNode.onended = () => {
    if (state.isPlaying) {
      // Loop cleanly back to trimStart when preview finishes
      const elapsed = (ctx.currentTime - playStartCtxTime) * state.playbackRate;
      if (playStartSongOffset + elapsed >= state.trimEnd - 0.12) {
        state.currentTime = state.trimStart;
        state.isPlaying = false;
        updateTransportUI();
      }
    }
  };
  updateTransportUI();
}

function stopSourceOnly() {
  if (sourceNode) {
    try {
      sourceNode.onended = null;
      sourceNode.stop();
      sourceNode.disconnect();
    } catch (_) {}
    sourceNode = null;
  }
}

function stopPlayback() {
  if (state.isPlaying && audioCtx) {
    const elapsed = (audioCtx.currentTime - playStartCtxTime) * state.playbackRate;
    state.currentTime = Math.min(state.trimEnd, playStartSongOffset + elapsed);
  }
  stopSourceOnly();
  state.isPlaying = false;
  updateTransportUI();
}

function togglePlayback() {
  if (state.isPlaying) stopPlayback();
  else startPlayback(state.currentTime >= state.trimEnd - 0.15 ? state.trimStart : state.currentTime);
}

// ==================== COLLAGE CARD RENDERER (STYLES & HOME) ====================
function getPhotoImgForCard(style) {
  if (state.images.length) {
    if (style.defaultImage) {
      const found = state.images.find((i) => i.name.toLowerCase().includes(style.defaultImage.split('-')[0]) || i.url.includes(style.defaultImage));
      if (found) return [found.img];
    }
    return [state.images[0].img];
  }
  return [];
}

function renderCardThumbnail(canvas, style, time = 1.15) {
  const ctx = canvas.getContext('2d');
  const sampleText = state.sampleLang === 'english'
    ? (style.category === 'graphic' ? 'ONE MORE TIME' : 'CHASING LIGHT')
    : style.sampleWord;

  renderLyricFrame(ctx, canvas.width, canvas.height, {
    style,
    time,
    cue: { start: 0, end: 3.5, text: sampleText },
    prevCue: { start: -3, end: 0, text: 'Pehli nazar' },
    nextCue: { start: 3.5, end: 7, text: 'Sukoon sa' },
    beat: 0.32 + 0.2 * Math.abs(Math.sin(time * 3)),
    spectrum: null,
    photoCfg: {
      images: getPhotoImgForCard(style),
      useImageBg: Boolean(style.photoShowcase),
      imageMode: 'auto',
      imgOpacity: 0.95,
      imgBlur: 0,
      imgDim: 0.25,
      slideshowSec: 6
    },
    custom: {}
  });
}

function buildCollageInto(container, styleList) {
  container.innerHTML = '';
  for (let i = 0; i < styleList.length; i += 4) {
    const row = document.createElement('div');
    row.className = 'cs-row';
    const slice = styleList.slice(i, i + 4);

    slice.forEach((style) => {
      const card = document.createElement('div');
      card.className = 'style-card';
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', `Use ${style.name} style`);

      const canvas = document.createElement('canvas');
      canvas.className = 'style-card-canvas';
      canvas.width = 480;
      canvas.height = 270;
      renderCardThumbnail(canvas, style, 1.15);

      const overlay = document.createElement('div');
      overlay.className = 'style-card-overlay';
      overlay.innerHTML = `
        <div class="style-card-top">
          <span class="use-style-pill">Use this style →</span>
          <span class="card-free-badge ${style.photoShowcase ? 'photo' : ''}">${style.photoShowcase ? 'IMAGE + LYRICS' : '100% FREE'}</span>
        </div>
        <div class="style-card-bottom">
          <div>
            <p class="style-card-name">${style.name}</p>
            <span class="style-card-cat">${style.tagline}</span>
          </div>
        </div>
      `;

      card.appendChild(canvas);
      card.appendChild(overlay);

      const startHover = () => {
        row.classList.add('has-hover');
        card.classList.add('is-hovered');
        hoveredCardState = { canvas, style, start: performance.now() };
        if (!hoveredGalleryRaf) loopHoveredCard();
      };
      const stopHover = () => {
        row.classList.remove('has-hover');
        card.classList.remove('is-hovered');
        if (hoveredCardState && hoveredCardState.canvas === canvas) {
          hoveredCardState = null;
        }
        renderCardThumbnail(canvas, style, 1.15);
      };

      card.addEventListener('mouseenter', startHover);
      card.addEventListener('mouseleave', stopHover);
      card.addEventListener('focus', startHover);
      card.addEventListener('blur', stopHover);
      card.addEventListener('click', () => openStyleInStudio(style.id));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openStyleInStudio(style.id);
        }
      });

      row.appendChild(card);
    });

    container.appendChild(row);
  }
}

function loopHoveredCard() {
  if (!hoveredCardState) {
    hoveredGalleryRaf = 0;
    return;
  }
  const t = ((performance.now() - hoveredCardState.start) / 1000) % 3.4;
  renderCardThumbnail(hoveredCardState.canvas, hoveredCardState.style, t);
  hoveredGalleryRaf = requestAnimationFrame(loopHoveredCard);
}

// ==================== VIEW: HOME ====================
function initHomeStrips() {
  buildCollageInto($('homeGraphicStrip'), STYLES.filter((s) => s.category === 'graphic').slice(0, 4));
  buildCollageInto($('homePhotoStrip'), STYLES.filter((s) => s.category === 'photo').slice(0, 4));
  buildCollageInto($('homeMixedStrip'), [
    getStyleById('yasmin'),
    getStyleById('tummel-berry'),
    getStyleById('grindelwald'),
    getStyleById('velvet-chapter')
  ]);
}

function startHomeShowcaseLoop() {
  cancelAnimationFrame(homeRafId);
  const canvases = Array.from(document.querySelectorAll('.live-showcase-canvas'));
  canvases.forEach((cv) => {
    const aspect = cv.dataset.aspect;
    if (aspect === '1:1') { cv.width = 480; cv.height = 480; }
    else if (aspect === '9:16') { cv.width = 360; cv.height = 640; }
    else { cv.width = 640; cv.height = 360; }
  });

  const tick = (now) => {
    if (state.view !== 'home') return;
    const t = (now / 1000) % 24;
    const cueState = findActiveCueState(SAMPLE_LYRICS_HINGLISH, t);
    const beat = 0.25 + 0.35 * Math.pow(Math.abs(Math.sin(t * Math.PI * 1.66)), 3);

    canvases.forEach((cv) => {
      const style = getStyleById(cv.dataset.style);
      const ctx = cv.getContext('2d');
      renderLyricFrame(ctx, cv.width, cv.height, {
        style,
        time: t,
        cue: cueState.cue,
        nextCue: cueState.nextCue,
        prevCue: cueState.prevCue,
        beat,
        spectrum: null,
        photoCfg: {
          images: getPhotoImgForCard(style),
          useImageBg: Boolean(style.photoShowcase),
          imageMode: 'auto',
          imgOpacity: 0.95,
          imgBlur: 0,
          imgDim: 0.25,
          slideshowSec: 6
        },
        custom: {}
      });
    });

    homeRafId = requestAnimationFrame(tick);
  };
  homeRafId = requestAnimationFrame(tick);
}

// ==================== VIEW: STYLES GALLERY ====================
function renderCategoryPills() {
  const wrap = $('categoryPills');
  wrap.innerHTML = '';
  CATEGORIES.forEach((cat) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cat-pill ${state.category === cat.id ? 'active' : ''}`;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', state.category === cat.id ? 'true' : 'false');

    const labelSpan = document.createElement('span');
    labelSpan.textContent = cat.label;
    btn.appendChild(labelSpan);

    if (cat.badge) {
      const tag = document.createElement('span');
      tag.className = `cat-pill-tag ${cat.id === 'photo' ? 'photo-tag' : ''}`;
      tag.textContent = cat.badge;
      btn.appendChild(tag);
    }

    btn.addEventListener('click', () => {
      state.category = cat.id;
      history.replaceState(null, '', `#styles?cat=${cat.id}`);
      renderStylesView();
    });
    wrap.appendChild(btn);
  });
}

function renderStylesView() {
  renderCategoryPills();

  const q = state.search.trim().toLowerCase();
  const filtered = STYLES.filter((s) => {
    const matchCat = state.category === 'all' || s.category === state.category;
    const matchSearch = !q || s.name.toLowerCase().includes(q) || s.tagline.toLowerCase().includes(q);
    return matchCat && matchSearch;
  });

  $('stylesEyebrow').textContent = `${STYLES.length} STYLES · 100% FREE FOREVER · NO WATERMARK`;
  $('stylesResultMeta').textContent = `Showing ${filtered.length} ${filtered.length === 1 ? 'style' : 'styles'}`;
  $('styleSearchClear').hidden = !state.search;

  const grid = $('stylesGrid');
  const empty = $('stylesEmptyState');
  if (!filtered.length) {
    grid.hidden = true;
    empty.hidden = false;
  } else {
    grid.hidden = false;
    empty.hidden = true;
    buildCollageInto(grid, filtered);
  }
}

// ==================== VIEW: STUDIO ====================
function getStudioCanvasDims() {
  if (state.aspect === '1:1') return { width: 760, height: 760 };
  if (state.aspect === '9:16') return { width: 540, height: 960 };
  return { width: 1280, height: 720 };
}

function startStudioLoop() {
  cancelAnimationFrame(studioRafId);
  const canvas = $('studioCanvas');

  const tick = () => {
    if (state.view !== 'studio') return;
    if (state.isPlaying && audioCtx) {
      const elapsed = (audioCtx.currentTime - playStartCtxTime) * state.playbackRate;
      state.currentTime = Math.min(state.trimEnd, playStartSongOffset + elapsed);
    }

    let beat = 0.22;
    if (state.isPlaying && analyserNode && freqData) {
      analyserNode.getByteFrequencyData(freqData);
      let sum = 0;
      for (let i = 0; i < 12; i++) sum += freqData[i];
      beat = Math.min(1, (sum / (12 * 255)) * 1.45);
    } else if (state.isPlaying) {
      beat = 0.3 + 0.35 * Math.abs(Math.sin(state.currentTime * 4));
    }

    const style = getStyleById(state.selectedStyleId);
    const cueState = findActiveCueState(state.cues, state.currentTime);
    const ctx = canvas.getContext('2d');

    renderLyricFrame(ctx, canvas.width, canvas.height, {
      style,
      time: state.currentTime,
      cue: cueState.cue,
      nextCue: cueState.nextCue,
      prevCue: cueState.prevCue,
      beat,
      spectrum: state.isPlaying ? freqData : null,
      photoCfg: {
        images: state.images.map((i) => i.img),
        useImageBg: state.useImageBg,
        imageMode: state.imageMode,
        imgOpacity: state.imgOpacity,
        imgBlur: state.imgBlur,
        imgDim: state.imgDim,
        slideshowSec: state.slideshowSec
      },
      custom: state.custom
    });

    updateTransportUI(cueState);
    studioRafId = requestAnimationFrame(tick);
  };

  studioRafId = requestAnimationFrame(tick);
}

function updateTransportUI(cueState = null) {
  const playIcon = $('playIcon');
  const pauseIcon = $('pauseIcon');
  if (playIcon && pauseIcon) {
    playIcon.hidden = state.isPlaying;
    pauseIcon.hidden = !state.isPlaying;
  }

  $('currentTimeLabel').textContent = formatTime(state.currentTime);
  $('totalTimeLabel').textContent = formatTime(state.trimEnd);

  const scrubber = $('scrubberInput');
  scrubber.min = state.trimStart;
  scrubber.max = state.trimEnd;
  if (document.activeElement !== scrubber) {
    scrubber.value = state.currentTime;
  }

  const cs = cueState || findActiveCueState(state.cues, state.currentTime);
  $('activeLyricMini').textContent = cs.cue ? cs.cue.text : 'No lyrics';

  if (state.tapMode) {
    const cur = state.cues[state.tapIndex];
    const nxt = state.cues[state.tapIndex + 1];
    $('tapCurrentLabel').textContent = cur ? `Tap for: "${cur.text}"` : 'All lines tapped! Click Done.';
    $('tapNextLabel').textContent = nxt ? `Up next: ${nxt.text}` : 'Final line';
  }
}

function renderCueMarkers() {
  const layer = $('cueMarkersLayer');
  if (!layer) return;
  layer.innerHTML = '';
  const span = Math.max(1, state.trimEnd - state.trimStart);
  state.cues.forEach((c) => {
    const pct = ((c.start - state.trimStart) / span) * 100;
    if (pct >= 0 && pct <= 100) {
      const tick = document.createElement('span');
      tick.className = 'cue-tick';
      tick.style.left = `${pct}%`;
      layer.appendChild(tick);
    }
  });
}

function renderCueList() {
  const wrap = $('cueListContainer');
  if (!wrap) return;
  wrap.innerHTML = '';
  $('cueCountLabel').textContent = `${state.cues.length} lines timed`;
  renderCueMarkers();

  state.cues.forEach((cue, idx) => {
    const row = document.createElement('div');
    row.className = 'cue-row';

    const num = document.createElement('span');
    num.className = 'cue-index';
    num.textContent = String(idx + 1).padStart(2, '0');

    const textBtn = document.createElement('button');
    textBtn.type = 'button';
    textBtn.className = 'cue-text-btn';
    textBtn.textContent = cue.text;
    textBtn.title = 'Click to jump playback here';
    textBtn.addEventListener('click', () => {
      state.currentTime = cue.start;
      startPlayback(cue.start);
    });

    const times = document.createElement('div');
    times.className = 'cue-times';

    const startIn = document.createElement('input');
    startIn.type = 'number';
    startIn.step = '0.1';
    startIn.min = '0';
    startIn.className = 'cue-time-input';
    startIn.value = cue.start;
    startIn.ariaLabel = `Line ${idx + 1} start seconds`;
    startIn.addEventListener('change', () => {
      cue.start = Math.max(0, Number(startIn.value) || 0);
      renderCueMarkers();
    });

    const endIn = document.createElement('input');
    endIn.type = 'number';
    endIn.step = '0.1';
    endIn.min = '0.2';
    endIn.className = 'cue-time-input';
    endIn.value = cue.end;
    endIn.ariaLabel = `Line ${idx + 1} end seconds`;
    endIn.addEventListener('change', () => {
      cue.end = Math.max(cue.start + 0.2, Number(endIn.value) || cue.start + 1);
      renderCueMarkers();
    });

    times.appendChild(startIn);
    times.appendChild(endIn);
    row.appendChild(num);
    row.appendChild(textBtn);
    row.appendChild(times);
    wrap.appendChild(row);
  });
}

function renderStudioMiniStyles() {
  const catSel = $('studioCatSelect');
  if (!catSel.options.length) {
    CATEGORIES.forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.label;
      catSel.appendChild(opt);
    });
  }
  const filterCat = catSel.value || 'all';
  const grid = $('studioStyleMiniGrid');
  grid.innerHTML = '';

  const list = STYLES.filter((s) => filterCat === 'all' || s.category === filterCat);
  list.forEach((style) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `mini-style-tile ${style.id === state.selectedStyleId ? 'active' : ''}`;
    btn.innerHTML = `
      <span class="mini-swatch" style="background: linear-gradient(135deg, ${style.bg}, ${style.accent})"></span>
      <span class="mini-style-info">
        <span class="mini-style-name">${style.name}</span>
        <span class="mini-style-cat">${style.category}</span>
      </span>
    `;
    btn.addEventListener('click', () => {
      state.selectedStyleId = style.id;
      if (style.photoShowcase) state.useImageBg = true;
      syncStudioUI();
    });
    grid.appendChild(btn);
  });
}

function switchStudioTab(tabId) {
  state.activeTab = tabId;
  document.querySelectorAll('.studio-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });
  document.querySelectorAll('.tab-pane').forEach((pane) => {
    pane.hidden = pane.id !== `pane-${tabId}`;
  });
}

function syncStudioUI() {
  const style = getStyleById(state.selectedStyleId);
  $('studioStyleName').textContent = style.name;
  $('studioStyleCat').textContent = style.category.toUpperCase();
  $('studioStyleDot').style.background = style.accent;

  // Aspect ratio canvas resize
  const dims = getStudioCanvasDims();
  const canvas = $('studioCanvas');
  if (canvas.width !== dims.width || canvas.height !== dims.height) {
    canvas.width = dims.width;
    canvas.height = dims.height;
  }
  $('stageViewport').dataset.aspect = state.aspect;
  document.querySelectorAll('.aspect-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.aspect === state.aspect);
  });

  // Media fields
  $('studioTrackName').textContent = state.audioTitle;
  $('audioStatusBadge').textContent = state.isDemoAudio ? 'Demo Synth Active' : 'Custom Audio Loaded';
  $('trimStartInput').value = state.trimStart;
  $('trimEndInput').value = state.trimEnd;
  $('useImageBgToggle').checked = state.useImageBg;
  $('imageModeSelect').value = state.imageMode;
  $('slideshowIntervalInput').value = state.slideshowSec;
  $('imgOpacitySlider').value = state.imgOpacity;
  $('imgBlurSlider').value = state.imgBlur;
  $('imgDimSlider').value = state.imgDim;

  // Lyrics fields
  const lyricsBox = $('lyricsTextarea');
  if (document.activeElement !== lyricsBox && !lyricsBox.value) {
    lyricsBox.value = cuesToText(state.cues);
  }
  renderCueList();

  // Style mini grid & customizer
  renderStudioMiniStyles();
  $('overrideColorsCheck').checked = state.custom.overrideColors;
  $('customTextColor').value = state.custom.textColor;
  $('customAccentColor').value = state.custom.accentColor;
  $('customBgColor').value = state.custom.bgColor;
  $('customFontSelect').value = state.custom.font;
  $('visualizerModeSelect').value = state.custom.visualizer;
  $('fontScaleSlider').value = state.custom.fontScale;
  $('beatIntensitySlider').value = state.custom.beatIntensity;
  $('creditTagInput').value = state.custom.creditTag;

  // Export summary
  const expDims = getExportDimensions(state.aspect, state.exportRes);
  const codec = detectSupportedExportCodec();
  $('exportDimsSummary').textContent = `${expDims.width} × ${expDims.height}`;
  $('exportDurationSummary').textContent = `${Math.max(1, state.trimEnd - state.trimStart).toFixed(1)}s`;
  $('exportCodecSummary').textContent = codec.label;

  switchStudioTab(state.activeTab);
  updateTransportUI();
}

// ==================== LYRIC TAP MODE ====================
function toggleTapMode(enable) {
  state.tapMode = enable;
  $('tapHud').hidden = !enable;
  if (enable) {
    // Ensure fresh cues from textarea
    const text = $('lyricsTextarea').value.trim();
    if (text) {
      state.cues = distributePlainLines(text, state.trimStart, state.trimEnd);
    }
    state.tapIndex = 0;
    state.tapHistory = [];
    state.currentTime = state.trimStart;
    startPlayback(state.trimStart);
    showToast('Tap Spacebar or "TAP LINE" as each lyric begins!');
  } else {
    state.playbackRate = 1.0;
    document.querySelectorAll('.speed-btn').forEach((b) => b.classList.toggle('active', b.dataset.rate === '1'));
    if (state.isPlaying) {
      stopPlayback();
      startPlayback(state.currentTime);
    }
    renderCueList();
  }
  updateTransportUI();
}

function recordTapHit() {
  if (!state.tapMode || state.tapIndex >= state.cues.length) return;
  let nowSongTime = state.currentTime;
  if (state.isPlaying && audioCtx) {
    const elapsed = (audioCtx.currentTime - playStartCtxTime) * state.playbackRate;
    nowSongTime = Math.min(state.trimEnd, playStartSongOffset + elapsed);
  }
  const idx = state.tapIndex;
  const t = Number(nowSongTime.toFixed(2));
  state.tapHistory.push({ idx, prevStart: state.cues[idx].start, prevEnd: state.cues[idx].end });
  state.cues[idx].start = t;
  if (idx > 0) {
    state.cues[idx - 1].end = Number(Math.max(state.cues[idx - 1].start + 0.25, t).toFixed(2));
  }
  state.cues[idx].end = idx < state.cues.length - 1
    ? Number(Math.min(state.trimEnd, t + 3).toFixed(2))
    : Number(state.trimEnd.toFixed(2));

  state.tapIndex++;
  renderCueList();
  updateTransportUI();
  if (state.tapIndex >= state.cues.length) {
    showToast('All lyric lines tapped! Click Done to save.');
  }
}

function undoTapHit() {
  const last = state.tapHistory.pop();
  if (!last) return;
  state.cues[last.idx].start = last.prevStart;
  state.cues[last.idx].end = last.prevEnd;
  state.tapIndex = last.idx;
  renderCueList();
  updateTransportUI();
}

// ==================== WIRE EVENTS ====================
function bindEvents() {
  // Nav buttons
  document.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      setView(el.dataset.nav);
    });
  });

  document.querySelectorAll('[data-open-cat]').forEach((el) => {
    el.addEventListener('click', () => {
      state.category = el.dataset.openCat;
      setView('styles');
    });
  });

  $('navOpenStudioBtn').addEventListener('click', () => setView('studio'));
  $('mobileMenuBtn').addEventListener('click', () => {
    const drawer = $('mobileDrawer');
    const open = drawer.hidden;
    drawer.hidden = !open;
    $('mobileMenuBtn').setAttribute('aria-expanded', String(open));
  });

  // Home CTA buttons
  $('homeCreateBtn').addEventListener('click', () => setView('studio'));
  $('homeStylesBtn').addEventListener('click', () => {
    state.category = 'graphic';
    setView('styles');
  });
  $('homeImageBtn').addEventListener('click', openImageToLyricsPreset);
  $('homeDemoTrackBtn').addEventListener('click', () => {
    initDemoAudio();
    state.useImageBg = true;
    setView('studio');
    startPlayback(0);
  });
  $('homeOpenGraphicBtn').addEventListener('click', () => {
    state.category = 'graphic';
    setView('styles');
  });
  $('homeExportInfoBtn').addEventListener('click', () => {
    state.activeTab = 'export';
    setView('studio');
  });

  // Home format preview cards
  document.querySelectorAll('.format-preview-card').forEach((card) => {
    card.addEventListener('click', () => {
      openStyleInStudio(card.dataset.launchStyle, card.dataset.launchAspect);
    });
  });

  // Home drops
  $('homeAudioInput').addEventListener('change', async (e) => {
    if (e.target.files[0]) {
      await handleAudioFile(e.target.files[0]);
      setView('studio');
    }
  });
  $('homeImageInput').addEventListener('change', (e) => {
    if (e.target.files.length) {
      handleImageFiles(e.target.files);
      openImageToLyricsPreset();
    }
  });

  // Styles Gallery Search & Lang Toggle
  $('styleSearchInput').addEventListener('input', (e) => {
    state.search = e.target.value;
    renderStylesView();
  });
  $('styleSearchClear').addEventListener('click', () => {
    state.search = '';
    $('styleSearchInput').value = '';
    renderStylesView();
  });
  $('resetFiltersBtn').addEventListener('click', () => {
    state.category = 'graphic';
    state.search = '';
    $('styleSearchInput').value = '';
    renderStylesView();
  });

  document.querySelectorAll('.lang-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      state.sampleLang = chip.dataset.sampleLang;
      document.querySelectorAll('.lang-chip').forEach((c) => c.classList.toggle('active', c === chip));
      renderStylesView();
    });
  });

  // Studio Topbar
  $('studioActiveStyleBtn').addEventListener('click', () => switchStudioTab('style'));
  $('studioShuffleStyleBtn').addEventListener('click', () => {
    const others = STYLES.filter((s) => s.id !== state.selectedStyleId);
    const pick = others[Math.floor(Math.random() * others.length)];
    state.selectedStyleId = pick.id;
    syncStudioUI();
    showToast(`Style switched to ${pick.name}`);
  });
  $('studioDemoPresetBtn').addEventListener('click', () => {
    initDemoAudio();
    state.useImageBg = true;
    state.cues = [...SAMPLE_LYRICS_HINGLISH];
    $('lyricsTextarea').value = cuesToText(state.cues);
    syncStudioUI();
    startPlayback(0);
    showToast('Loaded demo beat, artwork & Hinglish lyrics');
  });
  $('studioQuickExportBtn').addEventListener('click', () => switchStudioTab('export'));

  document.querySelectorAll('.aspect-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.aspect = btn.dataset.aspect;
      syncStudioUI();
    });
  });

  // Studio Tabs
  document.querySelectorAll('.studio-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchStudioTab(btn.dataset.tab));
  });

  // Transport controls
  $('playPauseBtn').addEventListener('click', togglePlayback);
  $('scrubberInput').addEventListener('input', (e) => {
    const t = Number(e.target.value);
    state.currentTime = t;
    if (state.isPlaying) startPlayback(t);
    else updateTransportUI();
  });
  $('volumeSlider').addEventListener('input', (e) => {
    state.volume = Number(e.target.value);
    if (gainNode) gainNode.gain.value = state.volume;
  });
  $('saveFramePngBtn').addEventListener('click', () => {
    const url = $('studioCanvas').toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `swarflick-${state.selectedStyleId}.png`;
    a.click();
    showToast('Saved high-res PNG frame!');
  });

  // Media Tab: Audio & Trim & Image
  const setupDropZone = (zone, onFiles) => {
    ['dragenter', 'dragover'].forEach((ev) => zone.addEventListener(ev, (e) => {
      e.preventDefault();
      zone.classList.add('dragover');
    }));
    ['dragleave', 'drop'].forEach((ev) => zone.addEventListener(ev, (e) => {
      e.preventDefault();
      zone.classList.remove('dragover');
    }));
    zone.addEventListener('drop', (e) => {
      if (e.dataTransfer?.files?.length) onFiles(e.dataTransfer.files);
    });
  };

  setupDropZone($('studioAudioDrop'), (files) => handleAudioFile(files[0]));
  setupDropZone($('studioImageDrop'), (files) => handleImageFiles(files));
  setupDropZone($('homeAudioDrop'), async (files) => {
    await handleAudioFile(files[0]);
    setView('studio');
  });
  setupDropZone($('homeImageDrop'), (files) => {
    handleImageFiles(files);
    openImageToLyricsPreset();
  });

  $('studioAudioInput').addEventListener('change', (e) => handleAudioFile(e.target.files[0]));
  $('restoreDemoAudioBtn').addEventListener('click', () => {
    stopPlayback();
    initDemoAudio();
    showToast('Restored built-in demo song');
  });

  $('trimStartInput').addEventListener('change', (e) => {
    state.trimStart = Math.max(0, Math.min(state.trimEnd - 1, Number(e.target.value) || 0));
    if (state.currentTime < state.trimStart) state.currentTime = state.trimStart;
    drawWaveform();
    syncStudioUI();
  });
  $('trimEndInput').addEventListener('change', (e) => {
    state.trimEnd = Math.min(state.duration, Math.max(state.trimStart + 1, Number(e.target.value) || state.duration));
    drawWaveform();
    syncStudioUI();
  });
  document.querySelectorAll('.mini-pill[data-clip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.mini-pill[data-clip]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const clip = btn.dataset.clip;
      state.trimEnd = clip === 'full'
        ? Number(state.duration.toFixed(1))
        : Number(Math.min(state.duration, state.trimStart + Number(clip)).toFixed(1));
      drawWaveform();
      syncStudioUI();
    });
  });

  $('studioImageInput').addEventListener('change', (e) => handleImageFiles(e.target.files));
  $('useImageBgToggle').addEventListener('change', (e) => {
    state.useImageBg = e.target.checked;
    renderImageThumbs();
  });
  $('imageModeSelect').addEventListener('change', (e) => {
    state.imageMode = e.target.value;
    state.useImageBg = true;
    $('useImageBgToggle').checked = true;
  });
  $('slideshowIntervalInput').addEventListener('change', (e) => {
    state.slideshowSec = Math.max(2, Number(e.target.value) || 6);
  });
  $('imgOpacitySlider').addEventListener('input', (e) => { state.imgOpacity = Number(e.target.value); });
  $('imgBlurSlider').addEventListener('input', (e) => { state.imgBlur = Number(e.target.value); });
  $('imgDimSlider').addEventListener('input', (e) => { state.imgDim = Number(e.target.value); });

  // Lyrics Tab
  $('applyLyricsBtn').addEventListener('click', () => {
    state.cues = distributePlainLines($('lyricsTextarea').value, state.trimStart, state.trimEnd);
    renderCueList();
    showToast(`Applied ${state.cues.length} lyric lines`);
  });
  $('splitLinesBtn').addEventListener('click', () => {
    const chunked = splitLongLinesIntoChunks($('lyricsTextarea').value, 3);
    $('lyricsTextarea').value = chunked;
    state.cues = autoSyncLyricsWithAudio(state.audioBuffer, chunked, state.trimStart, state.trimEnd);
    renderCueList();
    showToast('Split long lyrics into punchy Reels chunks');
  });
  $('autoBeatSyncBtn').addEventListener('click', () => {
    const text = $('lyricsTextarea').value.trim();
    if (!text) return showToast('Paste your lyrics first!');
    state.cues = autoSyncLyricsWithAudio(state.audioBuffer, text, state.trimStart, state.trimEnd);
    renderCueList();
    showToast('Synced lyrics to musical beat peaks!');
  });
  $('srtFileInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseSubtitleFile(text, state.trimEnd);
    if (parsed.length) {
      state.cues = parsed;
      $('lyricsTextarea').value = cuesToText(parsed);
      renderCueList();
      showToast(`Imported ${parsed.length} cues from "${file.name}"`);
    }
  });
  $('exportSrtBtn').addEventListener('click', () => {
    const srt = exportCuesToSrt(state.cues);
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'swarflick-lyrics.srt';
    a.click();
    showToast('Downloaded .SRT subtitle file!');
  });

  // Tap mode
  $('startTapModeBtn').addEventListener('click', () => toggleTapMode(!state.tapMode));
  $('tapHitBtn').addEventListener('click', recordTapHit);
  $('tapUndoBtn').addEventListener('click', undoTapHit);
  $('tapFinishBtn').addEventListener('click', () => toggleTapMode(false));
  document.querySelectorAll('.speed-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.playbackRate = Number(btn.dataset.rate);
      document.querySelectorAll('.speed-btn').forEach((b) => b.classList.toggle('active', b === btn));
      if (state.isPlaying) startPlayback(state.currentTime);
    });
  });

  // Style Customizer Tab
  $('studioCatSelect').addEventListener('change', renderStudioMiniStyles);
  $('overrideColorsCheck').addEventListener('change', (e) => { state.custom.overrideColors = e.target.checked; });
  $('customTextColor').addEventListener('input', (e) => {
    state.custom.textColor = e.target.value;
    state.custom.overrideColors = true;
    $('overrideColorsCheck').checked = true;
  });
  $('customAccentColor').addEventListener('input', (e) => {
    state.custom.accentColor = e.target.value;
    state.custom.overrideColors = true;
    $('overrideColorsCheck').checked = true;
  });
  $('customBgColor').addEventListener('input', (e) => {
    state.custom.bgColor = e.target.value;
    state.custom.overrideColors = true;
    $('overrideColorsCheck').checked = true;
  });
  $('customFontSelect').addEventListener('change', (e) => { state.custom.font = e.target.value; });
  $('visualizerModeSelect').addEventListener('change', (e) => { state.custom.visualizer = e.target.value; });
  $('fontScaleSlider').addEventListener('input', (e) => { state.custom.fontScale = Number(e.target.value); });
  $('beatIntensitySlider').addEventListener('input', (e) => { state.custom.beatIntensity = Number(e.target.value); });
  $('creditTagInput').addEventListener('input', (e) => { state.custom.creditTag = e.target.value; });
  $('resetCustomStyleBtn').addEventListener('click', () => {
    state.custom = {
      overrideColors: false,
      textColor: '#ffffff',
      accentColor: '#ff4f70',
      bgColor: '#0a090c',
      font: 'auto',
      fontScale: 1,
      beatIntensity: 1,
      visualizer: 'auto',
      creditTag: ''
    };
    syncStudioUI();
    showToast('Reset custom style overrides');
  });

  // Export Tab
  document.querySelectorAll('#exportResChoices .choice-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.exportRes = Number(btn.dataset.res);
      document.querySelectorAll('#exportResChoices .choice-pill').forEach((b) => b.classList.toggle('active', b === btn));
      syncStudioUI();
    });
  });
  document.querySelectorAll('#exportFpsChoices .choice-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.exportFps = Number(btn.dataset.fps);
      document.querySelectorAll('#exportFpsChoices .choice-pill').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  $('startExportBtn').addEventListener('click', startVideoExportFlow);
  $('cancelExportBtn').addEventListener('click', () => {
    if (state.exportAbort) state.exportAbort.abort();
  });
  $('exportAgainBtn').addEventListener('click', () => {
    $('exportResultPanel').hidden = true;
    $('startExportBtn').hidden = false;
  });

  // Keyboard shortcuts inside Studio
  window.addEventListener('keydown', (e) => {
    if (state.view !== 'studio') return;
    const tag = (e.target?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

    if (e.code === 'Space') {
      e.preventDefault();
      if (state.tapMode) recordTapHit();
      else togglePlayback();
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      const t = Math.min(state.trimEnd, state.currentTime + 2);
      state.currentTime = t;
      if (state.isPlaying) startPlayback(t);
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      const t = Math.max(state.trimStart, state.currentTime - 2);
      state.currentTime = t;
      if (state.isPlaying) startPlayback(t);
    } else if (e.key.toLowerCase() === 's') {
      $('studioShuffleStyleBtn').click();
    }
  });
}

async function startVideoExportFlow() {
  stopPlayback();
  if (state.lastExportUrl) {
    URL.revokeObjectURL(state.lastExportUrl);
    state.lastExportUrl = null;
  }

  const progBox = $('exportProgressPanel');
  const resBox = $('exportResultPanel');
  const startBtn = $('startExportBtn');
  progBox.hidden = false;
  resBox.hidden = true;
  startBtn.hidden = true;
  $('exportProgressFill').style.width = '0%';
  $('exportProgressPct').textContent = '0%';

  state.exportAbort = new AbortController();
  const style = getStyleById(state.selectedStyleId);

  try {
    const result = await exportLyricVideo({
      audioBuffer: state.audioBuffer,
      trimStart: state.trimStart,
      trimEnd: state.trimEnd,
      cues: state.cues,
      style,
      photoCfg: {
        images: state.images.map((i) => i.img),
        useImageBg: state.useImageBg,
        imageMode: state.imageMode,
        imgOpacity: state.imgOpacity,
        imgBlur: state.imgBlur,
        imgDim: state.imgDim,
        slideshowSec: state.slideshowSec
      },
      custom: state.custom,
      aspect: state.aspect,
      resolution: state.exportRes,
      fps: state.exportFps,
      monitorAudio: $('exportMonitorAudioCheck').checked,
      signal: state.exportAbort.signal,
      onProgress: (pct, elapsed, rem) => {
        $('exportProgressFill').style.width = `${pct.toFixed(1)}%`;
        $('exportProgressPct').textContent = `${Math.round(pct)}%`;
        $('exportProgressEta').textContent = `${elapsed.toFixed(1)}s rendered · ${rem.toFixed(1)}s left`;
      }
    });

    state.lastExportUrl = result.url;
    progBox.hidden = true;
    resBox.hidden = false;
    $('exportedVideoPreview').src = result.url;
    const dlLink = $('downloadExportLink');
    dlLink.href = result.url;
    dlLink.download = `swarflick-${style.id}-${state.aspect.replace(':', 'x')}.${result.ext}`;
    showToast(`Export complete! (${result.width}×${result.height} ${result.ext.toUpperCase()})`);
  } catch (err) {
    progBox.hidden = true;
    startBtn.hidden = false;
    if (err.name === 'AbortError') {
      showToast('Video export cancelled.');
    } else {
      console.error(err);
      showToast(`Export failed: ${err.message || 'Browser encoder error'}`);
    }
  } finally {
    state.exportAbort = null;
  }
}

// ==================== PWA INSTALL & OFFLINE SUPPORT ====================
let deferredInstallPrompt = null;

function setupPwa() {
  if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const btn = $('installAppBtn');
    if (btn) btn.classList.add('ready');
  });

  const triggerInstall = async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      if (choice.outcome === 'accepted') {
        showToast('SwarFlick installed on your device!');
      }
      return;
    }
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    showToast(
      isIos
        ? 'Tap Safari Share (↑) → "Add to Home Screen" to install SwarFlick App!'
        : 'Open browser menu (⋮) → "Install app / Add to Home screen" to install SwarFlick!'
    );
  };

  $('installAppBtn')?.addEventListener('click', triggerInstall);
  $('mobileInstallBtn')?.addEventListener('click', () => {
    $('mobileDrawer').hidden = true;
    triggerInstall();
  });
}

// ==================== BOOTSTRAP ====================
async function boot() {
  setupPwa();
  parseInitialRoute();
  bindEvents();
  await initBuiltinArtworks();
  initDemoAudio();
  $('lyricsTextarea').value = cuesToText(state.cues);
  initHomeStrips();
  setView(state.view, { skipHistory: true });
}

boot();
