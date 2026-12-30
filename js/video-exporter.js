import { renderLyricFrame } from './canvas-renderer.js';
import { findActiveCueState } from './lyrics-engine.js';

export function getExportDimensions(aspect, resolution) {
  const res = Number(resolution) === 1080 ? 1080 : 720;
  if (aspect === '1:1') return { width: res, height: res };
  if (aspect === '9:16') {
    return res === 1080 ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
  }
  return res === 1080 ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
}

export function detectSupportedExportCodec() {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', ext: 'webm', label: 'Not supported in this browser' };
  }
  const candidates = [
    { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264 + AAC)' },
    { mime: 'video/mp4', ext: 'mp4', label: 'MP4 Video' },
    { mime: 'video/webm;codecs=vp9,opus', ext: 'webm', label: 'WebM HD (VP9 + Opus)' },
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm', label: 'WebM HD (VP8 + Opus)' },
    { mime: 'video/webm', ext: 'webm', label: 'WebM Video' }
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mime)) {
        return { mimeType: c.mime, ext: c.ext, label: c.label };
      }
    } catch (_) {
      // ignore unsupported query
    }
  }
  return { mimeType: '', ext: 'webm', label: 'WebM Default' };
}

export async function exportLyricVideo({
  audioBuffer,
  trimStart,
  trimEnd,
  cues,
  style,
  photoCfg,
  custom,
  aspect,
  resolution,
  fps,
  monitorAudio,
  onProgress,
  signal
}) {
  const codec = detectSupportedExportCodec();
  const { width, height } = getExportDimensions(aspect, resolution);
  const clipStart = Math.max(0, trimStart || 0);
  const clipEnd = Math.max(clipStart + 1, trimEnd || (audioBuffer ? audioBuffer.duration : 12));
  const duration = clipEnd - clipStart;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const audioCtx = new AudioCtx();
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }

  // Fallback silent buffer if user only dropped images without music
  const activeBuffer = audioBuffer || audioCtx.createBuffer(2, Math.floor(audioCtx.sampleRate * duration), audioCtx.sampleRate);

  const source = audioCtx.createBufferSource();
  source.buffer = activeBuffer;

  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 256;
  const freqData = new Uint8Array(analyser.frequencyBinCount);

  const dest = audioCtx.createMediaStreamDestination();
  const monitorGain = audioCtx.createGain();
  monitorGain.gain.value = monitorAudio ? 0.75 : 0.0;

  source.connect(analyser);
  analyser.connect(dest);
  analyser.connect(monitorGain);
  monitorGain.connect(audioCtx.destination);

  const targetFps = Number(fps) === 60 ? 60 : 30;
  const canvasStream = canvas.captureStream(targetFps);
  const combinedTracks = [
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks()
  ];
  const combinedStream = new MediaStream(combinedTracks);

  const recorderOpts = {
    videoBitsPerSecond: Number(resolution) === 1080 ? 8_000_000 : 4_500_000,
    audioBitsPerSecond: 192_000
  };
  if (codec.mimeType) recorderOpts.mimeType = codec.mimeType;

  const recorder = new MediaRecorder(combinedStream, recorderOpts);
  const chunks = [];

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  return new Promise((resolve, reject) => {
    let rafId = 0;
    let finished = false;

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      try { source.stop(); } catch (_) {}
      combinedTracks.forEach((t) => t.stop());
      audioCtx.close().catch(() => {});
    };

    if (signal) {
      signal.addEventListener('abort', () => {
        if (finished) return;
        finished = true;
        if (recorder.state !== 'inactive') recorder.stop();
        cleanup();
        reject(new DOMException('Export cancelled', 'AbortError'));
      }, { once: true });
    }

    recorder.onerror = (err) => {
      if (finished) return;
      finished = true;
      cleanup();
      reject(err?.error || new Error('MediaRecorder export failed'));
    };

    recorder.onstop = () => {
      if (finished) return;
      finished = true;
      cleanup();
      const mime = codec.mimeType || 'video/webm';
      const blob = new Blob(chunks, { type: mime });
      const url = URL.createObjectURL(blob);
      resolve({ blob, url, ext: codec.ext, mimeType: mime, width, height });
    };

    // Draw initial frame before starting recorder
    const initCue = findActiveCueState(cues, clipStart);
    renderLyricFrame(ctx, width, height, {
      style,
      time: clipStart,
      cue: initCue.cue,
      nextCue: initCue.nextCue,
      prevCue: initCue.prevCue,
      beat: 0.25,
      spectrum: null,
      photoCfg,
      custom
    });

    recorder.start(200);
    const startCtxTime = audioCtx.currentTime;
    source.start(0, clipStart, duration);

    const stepFrame = () => {
      if (finished) return;
      const elapsed = Math.max(0, audioCtx.currentTime - startCtxTime);
      const songTime = clipStart + elapsed;

      analyser.getByteFrequencyData(freqData);
      let bassSum = 0;
      for (let i = 0; i < 12; i++) bassSum += freqData[i];
      const beat = Math.min(1, (bassSum / (12 * 255)) * 1.45);

      const cueState = findActiveCueState(cues, songTime);
      renderLyricFrame(ctx, width, height, {
        style,
        time: songTime,
        cue: cueState.cue,
        nextCue: cueState.nextCue,
        prevCue: cueState.prevCue,
        beat,
        spectrum: freqData,
        photoCfg,
        custom
      });

      const pct = Math.min(100, (elapsed / duration) * 100);
      if (onProgress) onProgress(pct, elapsed, Math.max(0, duration - elapsed));

      if (elapsed >= duration) {
        if (recorder.state !== 'inactive') recorder.stop();
        return;
      }
      rafId = requestAnimationFrame(stepFrame);
    };

    rafId = requestAnimationFrame(stepFrame);
  });
}
