// Free Lyric Parsing, SRT/LRC Import-Export, Beat-Energy Auto-Sync, and Tap State Helpers

export function formatTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, '0');
  return `${String(mins).padStart(2, '0')}:${rem}`;
}

export function cuesToText(cues) {
  return (cues || []).map((c) => c.text).join('\n');
}

export function distributePlainLines(text, startSec = 0, endSec = 24) {
  const rawLines = (text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (!rawLines.length) return [];
  const winStart = Math.max(0, startSec);
  const winEnd = Math.max(winStart + 1, endSec);
  const step = (winEnd - winStart) / rawLines.length;

  return rawLines.map((line, i) => ({
    start: Number((winStart + i * step).toFixed(2)),
    end: Number((winStart + (i + 1) * step).toFixed(2)),
    text: line
  }));
}

export function splitLongLinesIntoChunks(text, maxWordsPerChunk = 4) {
  const lines = (text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const chunks = [];
  for (const line of lines) {
    const words = line.split(/\s+/);
    if (words.length <= maxWordsPerChunk) {
      chunks.push(line);
      continue;
    }
    for (let i = 0; i < words.length; i += maxWordsPerChunk) {
      chunks.push(words.slice(i, i + maxWordsPerChunk).join(' '));
    }
  }
  return chunks.join('\n');
}

function parseSrtTimestamp(str) {
  const m = str.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
  if (!m) return 0;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0').slice(0, 3)) / 1000;
}

export function parseSubtitleFile(content, fallbackDuration = 30) {
  const clean = (content || '').replace(/^\uFEFF/, '').trim();
  if (!clean) return [];

  // Check LRC format: [mm:ss.xx] lyric
  if (/\[\d{1,2}:\d{2}/.test(clean)) {
    const items = [];
    const lines = clean.split(/\r?\n/);
    for (const line of lines) {
      const match = line.match(/^\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]\s*(.+)$/);
      if (match) {
        const mins = Number(match[1]);
        const secs = Number(match[2]);
        const msStr = (match[3] || '0').padEnd(3, '0').slice(0, 3);
        const start = mins * 60 + secs + Number(msStr) / 1000;
        const text = match[4].trim();
        if (text) items.push({ start: Number(start.toFixed(2)), end: start + 3, text });
      }
    }
    items.sort((a, b) => a.start - b.start);
    for (let i = 0; i < items.length; i++) {
      items[i].end = i < items.length - 1
        ? Number(Math.max(items[i].start + 0.4, items[i + 1].start).toFixed(2))
        : Number(Math.max(items[i].start + 2.5, fallbackDuration).toFixed(2));
    }
    return items;
  }

  // Check SRT format
  if (/-->/.test(clean)) {
    const blocks = clean.split(/\r?\n\s*\r?\n/);
    const cues = [];
    for (const block of blocks) {
      const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const timeIdx = lines.findIndex((l) => l.includes('-->'));
      if (timeIdx === -1) continue;
      const [sStr, eStr] = lines[timeIdx].split('-->');
      const text = lines.slice(timeIdx + 1).join(' ').replace(/<[^>]+>/g, '').trim();
      if (!text) continue;
      const start = parseSrtTimestamp(sStr);
      const end = Math.max(start + 0.3, parseSrtTimestamp(eStr));
      cues.push({ start: Number(start.toFixed(2)), end: Number(end.toFixed(2)), text });
    }
    if (cues.length) return cues;
  }

  // Fallback: plain lines
  return distributePlainLines(clean, 0, fallbackDuration);
}

function toSrtTimestamp(sec) {
  const ms = Math.max(0, Math.round(sec * 1000));
  const hrs = Math.floor(ms / 3600000);
  const mins = Math.floor((ms % 3600000) / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  const rem = ms % 1000;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(rem).padStart(3, '0')}`;
}

export function exportCuesToSrt(cues) {
  return (cues || [])
    .map((cue, idx) => `${idx + 1}\n${toSrtTimestamp(cue.start)} --> ${toSrtTimestamp(cue.end)}\n${cue.text}`)
    .join('\n\n');
}

// Smart RMS Energy & Onset Peak Detector for Free Beat-Aware Lyric Auto-Sync
export function autoSyncLyricsWithAudio(audioBuffer, rawText, trimStart = 0, trimEnd = 24) {
  const lines = (rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return [];

  const start = Math.max(0, trimStart);
  const end = Math.min(audioBuffer ? audioBuffer.duration : trimEnd, Math.max(start + 1, trimEnd));
  if (!audioBuffer) {
    return distributePlainLines(rawText, start, end);
  }

  const ch = audioBuffer.getChannelData(0);
  const sr = audioBuffer.sampleRate;
  const winSec = 0.08;
  const winSamples = Math.max(256, Math.floor(sr * winSec));
  const startSample = Math.floor(start * sr);
  const endSample = Math.min(ch.length, Math.floor(end * sr));

  const frames = [];
  for (let i = startSample; i + winSamples <= endSample; i += winSamples) {
    let sum = 0;
    for (let j = 0; j < winSamples; j++) {
      const v = ch[i + j];
      sum += v * v;
    }
    const rms = Math.sqrt(sum / winSamples);
    frames.push({ time: i / sr, rms });
  }

  if (frames.length < lines.length * 2) {
    return distributePlainLines(rawText, start, end);
  }

  // Score positive energy surges (onset peaks)
  const peaks = [];
  for (let i = 1; i < frames.length - 1; i++) {
    const delta = frames[i].rms - frames[i - 1].rms;
    if (delta > 0.008 && frames[i].rms >= frames[i + 1].rms * 0.92) {
      peaks.push({ time: frames[i].time, score: delta + frames[i].rms * 0.4 });
    }
  }

  // Divide trimmed range evenly and snap each line boundary to nearest strong musical onset
  const step = (end - start) / lines.length;
  const cues = [];
  for (let i = 0; i < lines.length; i++) {
    const ideal = start + i * step;
    let snapped = ideal;
    if (i > 0 && peaks.length) {
      const searchWindow = step * 0.36;
      let best = null;
      for (const p of peaks) {
        const dist = Math.abs(p.time - ideal);
        if (dist <= searchWindow && (!best || p.score > best.score)) {
          best = p;
        }
      }
      if (best && best.time > cues[i - 1].start + 0.35) {
        snapped = best.time;
      }
    }
    cues.push({ start: Number(snapped.toFixed(2)), end: Number((ideal + step).toFixed(2)), text: lines[i] });
  }

  for (let i = 0; i < cues.length; i++) {
    cues[i].end = i < cues.length - 1
      ? Number(cues[i + 1].start.toFixed(2))
      : Number(end.toFixed(2));
  }
  return cues;
}

export function findActiveCueState(cues, time) {
  if (!cues || !cues.length) {
    return { cue: null, prevCue: null, nextCue: null, index: -1 };
  }
  for (let i = 0; i < cues.length; i++) {
    if (time >= cues[i].start && time <= cues[i].end) {
      return {
        cue: cues[i],
        prevCue: i > 0 ? cues[i - 1] : null,
        nextCue: i < cues.length - 1 ? cues[i + 1] : null,
        index: i
      };
    }
  }
  // If between cues or before first cue, pick nearest upcoming/previous gracefully
  if (time < cues[0].start) {
    return { cue: cues[0], prevCue: null, nextCue: cues[1] || null, index: 0 };
  }
  const last = cues.length - 1;
  return { cue: cues[last], prevCue: cues[last - 1] || null, nextCue: null, index: last };
}
