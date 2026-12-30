// Procedural copyright-free 24s lo-fi indie pop beat generator (works offline, zero external APIs)

export function createDemoAudioBuffer(audioCtx, durationSec = 24) {
  const sampleRate = audioCtx.sampleRate || 44100;
  const totalSamples = Math.floor(sampleRate * durationSec);
  const buffer = audioCtx.createBuffer(2, totalSamples, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  const bpm = 100;
  const beatSec = 60 / bpm; // 0.6s per beat

  // Warm indie chord progression (Am7 - Fmaj7 - Cmaj7 - G6)
  const chords = [
    [220.0, 261.63, 329.63, 392.0],
    [174.61, 220.0, 261.63, 329.63],
    [130.81, 196.0, 246.94, 329.63],
    [196.0, 246.94, 293.66, 329.63]
  ];
  const melodyNotes = [440, 523.25, 493.88, 392, 440, 587.33, 523.25, 392];

  // Deterministic pseudo-noise for crisp snare/hat
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646 * 2 - 1;
  };

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const beatPos = t / beatSec;
    const beatIdx = Math.floor(beatPos);
    const beatFrac = beatPos - beatIdx;
    const barIdx = Math.floor(beatIdx / 4);
    const chord = chords[barIdx % chords.length];

    // Pad / electric keys
    const padEnv = Math.min(1, (t % (beatSec * 4)) * 4) * Math.exp(-((t % (beatSec * 4)) * 0.45));
    let padL = 0;
    let padR = 0;
    for (let n = 0; n < chord.length; n++) {
      const f = chord[n];
      const wave = Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * f * 2 * t);
      padL += wave * (n % 2 === 0 ? 0.12 : 0.08);
      padR += wave * (n % 2 === 1 ? 0.12 : 0.08);
    }
    padL *= padEnv;
    padR *= padEnv;

    // Kick drum on beat 0 and 2 (and syncopated 2.5)
    let kick = 0;
    const step = beatIdx % 4;
    if (step === 0 || step === 2) {
      const kt = beatFrac * beatSec;
      if (kt < 0.26) {
        const kickFreq = 46 + 115 * Math.exp(-kt * 28);
        kick = Math.sin(2 * Math.PI * kickFreq * kt) * Math.exp(-kt * 14) * 0.45;
      }
    }

    // Crisp lo-fi snare on beats 1 and 3
    let snare = 0;
    if (step === 1 || step === 3) {
      const st = beatFrac * beatSec;
      if (st < 0.16) {
        snare = (rand() * 0.65 + Math.sin(2 * Math.PI * 185 * st) * 0.35) * Math.exp(-st * 24) * 0.24;
      }
    }

    // Eighth-note closed hi-hat
    const hatPhase = (beatPos * 2) % 1;
    const ht = hatPhase * (beatSec / 2);
    const hat = ht < 0.045 ? rand() * Math.exp(-ht * 70) * 0.075 : 0;

    // Pluck bell melody every 2 beats
    const melIdx = Math.floor(beatPos / 2);
    const melT = (beatPos / 2 - melIdx) * (beatSec * 2);
    const mf = melodyNotes[melIdx % melodyNotes.length];
    const pluck = melT < 0.8 ? (Math.sin(2 * Math.PI * mf * melT) * 0.14 * Math.exp(-melT * 4.5)) : 0;

    // Soft master fade in/out
    const fade = Math.min(1, t * 4, (durationSec - t) * 2);
    left[i] = Math.tanh((padL + kick + snare + hat + pluck) * fade);
    right[i] = Math.tanh((padR + kick + snare - hat * 0.6 + pluck * 0.9) * fade);
  }

  return buffer;
}
