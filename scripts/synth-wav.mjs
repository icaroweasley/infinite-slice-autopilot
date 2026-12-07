import fs from 'node:fs';

const SAMPLE_RATE = 48000;

/**
 * Deterministic PRNG (Mulberry32) so offline WAV synthesis is 100% reproducible.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 2-pole biquad filter (bandpass / highpass / lowpass) applied cleanly to a short foley burst.
 */
function filterBurst(input, type, freq, Q) {
  const out = new Float32Array(input.length);
  const w0 = (2 * Math.PI * Math.max(40, Math.min(freq, SAMPLE_RATE * 0.45))) / SAMPLE_RATE;
  const alpha = Math.sin(w0) / (2 * Math.max(0.35, Q));
  const cosW0 = Math.cos(w0);

  let b0, b1, b2;
  if (type === 'highpass') {
    b0 = (1 + cosW0) / 2;
    b1 = -(1 + cosW0);
    b2 = (1 + cosW0) / 2;
  } else if (type === 'lowpass') {
    b0 = (1 - cosW0) / 2;
    b1 = 1 - cosW0;
    b2 = (1 - cosW0) / 2;
  } else {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
  }
  const a0 = 1 + alpha;
  const a1 = -2 * cosW0;
  const a2 = 1 - alpha;

  const nb0 = b0 / a0, nb1 = b1 / a0, nb2 = b2 / a0;
  const na1 = a1 / a0, na2 = a2 / a0;

  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x0 = input[i];
    const y0 = nb0 * x0 + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
    out[i] = y0;
    x2 = x1; x1 = x0;
    y2 = y1; y1 = y0;
  }
  return out;
}

function mixMono(left, right, startSample, buf, gain, pan = 0) {
  const gL = gain * Math.cos(((pan + 1) * Math.PI) / 4);
  const gR = gain * Math.sin(((pan + 1) * Math.PI) / 4);
  const end = Math.min(left.length, startSample + buf.length);
  for (let i = Math.max(0, startSample); i < end; i++) {
    const v = buf[i - startSample];
    left[i] += v * gL;
    right[i] += v * gR;
  }
}

function makeNoiseBurst(durSec, rand) {
  const len = Math.max(24, Math.floor(durSec * SAMPLE_RATE));
  const buf = new Float32Array(len);
  for (let i = 0; i < len; i++) buf[i] = rand() * 2 - 1;
  return buf;
}

/**
 * Generates an authentic, warm, close-mic acoustic cutting-board knock ("THOCK")
 * tuned for zero ear-fatigue on phone speakers & headphones.
 */
function synthAcousticBoardChop(surface, speedFactor, jitter, rand, amp) {
  const durSec = 0.040;
  const len = Math.floor(durSec * SAMPLE_RATE);
  const out = new Float32Array(len);

  // Modal body resonances of a real physical cutting surface (warm natural acoustic decay)
  let modes;
  let clickFreq = 1950;
  let clickGain = 0.24;
  if (surface === 'stone') {
    modes = [
      { f: 260, a: 0.46, d: 105 },
      { f: 640, a: 0.30, d: 145 },
      { f: 1420, a: 0.16, d: 195 },
    ];
    clickFreq = 2400;
    clickGain = 0.26;
  } else if (surface === 'glass' || surface === 'ice') {
    modes = [
      { f: 480, a: 0.30, d: 95 },
      { f: 1120, a: 0.20, d: 130 },
      { f: 2250, a: 0.12, d: 175 },
    ];
    clickFreq = 2650;
    clickGain = 0.22;
  } else if (surface === 'metal') {
    modes = [
      { f: 390, a: 0.34, d: 95 },
      { f: 960, a: 0.22, d: 120 },
      { f: 1980, a: 0.12, d: 155 },
    ];
    clickFreq = 2500;
    clickGain = 0.24;
  } else if (surface === 'leaf') {
    modes = [
      { f: 155, a: 0.54, d: 125 },
      { f: 340, a: 0.28, d: 160 },
      { f: 720, a: 0.12, d: 215 },
    ];
    clickFreq = 1650;
    clickGain = 0.18;
  } else {
    // Classic warm close-mic solid oak butcher block ("velvety woody THOCK!")
    modes = [
      { f: 175, a: 0.60, d: 120 },
      { f: 410, a: 0.36, d: 155 },
      { f: 880, a: 0.18, d: 210 },
    ];
    clickFreq = 1950;
    clickGain = 0.24;
  }

  // Smoothly tame upper transient clicks during supersonic 100-1000 cut streams so ears stay relaxed!
  const speedSoftener = speedFactor > 14 ? 0.25 : speedFactor > 6 ? 0.52 : 1.0;

  // 1. Resonant damped wood/stone modes excited by smooth micro-impulse (1.4ms rounded attack)
  for (let i = 0; i < len; i++) {
    const t = i / SAMPLE_RATE;
    const attack = i < 24 ? i / 24 : 1.0;
    let sum = 0;
    for (let m = 0; m < modes.length; m++) {
      const mo = modes[m];
      sum += Math.sin(2 * Math.PI * mo.f * jitter * t) * mo.a * Math.exp(-mo.d * t);
    }
    out[i] = sum * attack;
  }

  // 2. Softened organic blade contact micro-tap (warm bandpassed transient, zero shrill >3.5kHz spike)
  const clickRaw = makeNoiseBurst(0.014, rand);
  const clickFilt = filterBurst(clickRaw, 'bandpass', clickFreq * jitter, 1.2);
  for (let i = 0; i < clickFilt.length && i < len; i++) {
    const t = i / SAMPLE_RATE;
    out[i] += clickFilt[i] * (clickGain * speedSoftener) * Math.exp(-320 * t);
  }

  // 3. Warm low-mid wooden thump body noise + rounded percussive sub-bass chop (76->44 Hz drop)
  const thumpRaw = makeNoiseBurst(0.026, rand);
  const thumpFilt = filterBurst(thumpRaw, 'lowpass', 420 * jitter, 0.8);
  for (let i = 0; i < thumpFilt.length && i < len; i++) {
    const t = i / SAMPLE_RATE;
    const subFreq = (76 - 32 * Math.min(1, t / 0.026)) * Math.min(1.06, Math.max(0.94, jitter));
    const subKick = Math.sin(2 * Math.PI * subFreq * t) * 0.42 * Math.exp(-90 * t);
    out[i] += thumpFilt[i] * 0.46 * Math.exp(-135 * t) + subKick;
  }

  for (let i = 0; i < len; i++) out[i] *= amp;
  return out;
}

/**
 * Generates warm, material-true close-mic foley for slicing through each physical material
 * (egg shell/yolk, juicy fruit, wood/guitar, flesh+bone, ceramic, brushed metal, crystal)
 * with smooth rounded upper frequencies so 1,000-cut speeds stay silky and pleasant!
 */
function synthFibrousSlice(profile, axis, speedFactor, jitter, rand, amp) {
  const isFast = speedFactor > 10;
  const durSec = isFast ? 0.020 : (axis === 'y' ? 0.082 : 0.052);
  const raw = makeNoiseBurst(durSec, rand);

  // Material-specific acoustic resonance & texture tuning (strictly ear-safe frequencies!)
  let midFreq = axis === 'y' ? 1120 : 880;
  let hiFreq = 2250;
  let midQ = 1.05;
  let hiGain = 0.28;
  let extraToneFreq = 0;
  let extraToneGain = 0;

  if (profile === 'juicy') {
    // Crisp watery fruit / vegetable slice (watermelon, apple, citrus)
    midFreq = axis === 'y' ? 1280 : 980;
    hiFreq = 2550;
    midQ = 0.95;
    hiGain = 0.34;
  } else if (profile === 'wood') {
    // Warm cedar/mahogany woodgrain carve (guitars, wooden crafts)
    midFreq = axis === 'y' ? 760 : 620;
    hiFreq = 1650;
    midQ = 1.35;
    hiGain = 0.24;
    extraToneFreq = 390;
    extraToneGain = 0.22;
  } else if (profile === 'bone') {
    // Clean flesh glide + subtle crisp hollow bone cross-cut knock
    midFreq = 780;
    hiFreq = 1950;
    midQ = 1.25;
    hiGain = 0.26;
    extraToneFreq = 540;
    extraToneGain = isFast ? 0.06 : 0.20;
  } else if (profile === 'shell' || profile === 'ceramic') {
    // Soft delicate eggshell / porcelain light tap-crunch (gentle, never shrill!)
    midFreq = 1380;
    hiFreq = 2450;
    midQ = 1.45;
    hiGain = 0.26;
    extraToneFreq = 1480;
    extraToneGain = isFast ? 0.04 : 0.14;
  } else if (profile === 'crystal' || profile === 'stone') {
    // Smooth mineral / kinetic-sand crunch
    midFreq = 1450;
    hiFreq = 2600;
    midQ = 1.3;
    hiGain = 0.28;
  } else if (profile === 'tech' || profile === 'metal' || profile === 'plastic') {
    // Precision damped titanium / chassis slice (zero tinny buzz)
    midFreq = 1280;
    hiFreq = 2500;
    midQ = 1.4;
    hiGain = 0.26;
    extraToneFreq = 460;
    extraToneGain = 0.14;
  }

  // Smooth high frequencies automatically when speed climbs so 1,000 cuts feels velvety, not screechy!
  const fastSoft = isFast ? 0.42 : speedFactor > 5 ? 0.68 : 1.0;
  const mid = filterBurst(raw, 'bandpass', midFreq * jitter, midQ);
  const hi = filterBurst(raw, 'bandpass', hiFreq * jitter, 1.1);
  const out = new Float32Array(raw.length);

  for (let i = 0; i < raw.length; i++) {
    const u = i / raw.length;
    const t = i / SAMPLE_RATE;
    const env = u < 0.26
      ? Math.pow(u / 0.26, 0.75)
      : Math.exp(-5.0 * ((u - 0.26) / 0.74));
    const crunch = 0.84 + 0.16 * Math.sin(u * 28.0 * jitter);
    const bodyRes = extraToneFreq > 0
      ? Math.sin(2 * Math.PI * extraToneFreq * jitter * t) * Math.exp(-125 * t) * extraToneGain
      : 0;
    out[i] = ((mid[i] * 0.86 + hi[i] * hiGain * fastSoft) * env * crunch + bodyRes) * amp;
  }
  return out;
}

/**
 * Generates a bright, sparkling, ultra-clean notification chime ("PLIM!")
 * played the exact millisecond the outro CTA card springs onto screen.
 */
function synthCtaPlimChime(rand) {
  const durSec = 0.85;
  const len = Math.floor(durSec * SAMPLE_RATE);
  const out = new Float32Array(len);

  // Two-tone ascending crystal bell ("pa-PLIM!"): B5 (987.77 Hz) -> E6 (1318.51 Hz) + silky octave shimmer
  const notes = [
    { start: 0.000, f1: 987.77,  f2: 1975.53, f3: 2963.30, amp: 0.42, decay: 9.5 },
    { start: 0.068, f1: 1318.51, f2: 2637.02, f3: 3955.53, amp: 0.62, decay: 5.2 },
  ];

  for (const n of notes) {
    const startIdx = Math.floor(n.start * SAMPLE_RATE);
    for (let i = startIdx; i < len; i++) {
      const t = (i - startIdx) / SAMPLE_RATE;
      const attack = t < 0.003 ? t / 0.003 : 1.0;
      const env1 = Math.exp(-n.decay * t);
      const env2 = Math.exp(-(n.decay * 1.65) * t);
      const env3 = Math.exp(-(n.decay * 2.8) * t);
      const val =
        Math.sin(2 * Math.PI * n.f1 * t) * 0.62 * env1 +
        Math.sin(2 * Math.PI * n.f2 * t) * 0.28 * env2 +
        Math.sin(2 * Math.PI * n.f3 * t) * 0.12 * env3;
      out[i] += val * attack * n.amp;
    }
  }

  // Tiny 4ms crystalline glass-mallet sparkle right at the attack
  const sparkRaw = makeNoiseBurst(0.014, rand);
  const sparkFilt = filterBurst(sparkRaw, 'bandpass', 5800, 2.4);
  for (let i = 0; i < sparkFilt.length && i < len; i++) {
    const t = i / SAMPLE_RATE;
    out[i] += sparkFilt[i] * 0.18 * Math.exp(-320 * t);
  }
  const spark2Idx = Math.floor(0.068 * SAMPLE_RATE);
  for (let i = 0; i < sparkFilt.length && (spark2Idx + i) < len; i++) {
    const t = i / SAMPLE_RATE;
    out[spark2Idx + i] += sparkFilt[i] * 0.24 * Math.exp(-290 * t);
  }

  return out;
}

/**
 * Renders an exact timeline of hyper-realistic acoustic ASMR foley events into a 48kHz 16-bit Stereo WAV file.
 */
export function synthesizeAsmrWav({ durationSec, audioEvents, outputPath, seed = 20261121 }) {
  const totalSamples = Math.max(SAMPLE_RATE, Math.ceil((durationSec + 0.35) * SAMPLE_RATE));
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const rand = mulberry32(seed);

  let lastCutSec = -1;
  let lastCascadeSec = -1;

  for (const ev of audioEvents) {
    const tSec = ev.timeSec || 0;
    const sampleIdx = Math.floor(tSec * SAMPLE_RATE);
    if (sampleIdx < 0 || sampleIdx >= totalSamples) continue;

    if (ev.kind === 'cut') {
      const sf = ev.speedFactor || 1;
      const minGap = sf > 18 ? 0.011 : sf > 8 ? 0.016 : sf > 3 ? 0.020 : 0.014;
      if (tSec - lastCutSec < minGap) continue;
      lastCutSec = tSec;

      const jitter = 0.96 + rand() * 0.08;
      // Keep fast rounds warm rather than pitching upward into harsh tinny frequencies!
      const speedPitch = sf > 14 ? 1.03 : sf > 6 ? 1.02 : 1.0;
      const gainScale = sf > 18 ? 0.40 : sf > 8 ? 0.54 : sf > 3 ? 0.74 : 0.96;
      const pan = (rand() - 0.5) * 0.14;
      const profile = ev.soundProfile || 'culinary';
      const surface = ev.surfaceAudio || 'wood';

      // 1. Material-true blade-through-object slice (warmed smoothly above 3kHz)
      const sliceBuf = synthFibrousSlice(profile, ev.axis, sf, jitter * speedPitch, rand, 0.54 * gainScale);
      const preRoll = ev.axis === 'y' ? 0 : Math.floor((sf > 10 ? 0.006 : 0.018) * SAMPLE_RATE);
      mixMono(left, right, sampleIdx - preRoll, sliceBuf, 1.0, pan);

      // 2. Warm close-mic cutting-board "THOCK" + soft sub kick right on impact
      if (ev.axis !== 'y') {
        const chopBuf = synthAcousticBoardChop(surface, sf, jitter * speedPitch, rand, 0.70 * gainScale);
        mixMono(left, right, sampleIdx, chopBuf, 1.0, pan * 0.45);
      }
    } else if (ev.kind === 'cascade') {
      if (tSec - lastCascadeSec < 0.060) continue;
      lastCascadeSec = tSec;

      const tier = ev.tier || 1;
      const profile = ev.soundProfile || 'culinary';
      const intensity = Math.min(1.15, ev.intensity || 0.8);

      if (tier === 1) {
        // Soft natural piece tumbles settling on the board (warm wood/ceramic/bone taps)
        const taps = Math.min(5, Math.max(2, Math.round(intensity * 3.2)));
        for (let k = 0; k < taps; k++) {
          const offset = Math.floor((0.055 + k * 0.040 + rand() * 0.024) * SAMPLE_RATE);
          const tapDur = 0.028;
          const raw = makeNoiseBurst(tapDur, rand);
          const fBase =
            profile === 'crystal' || profile === 'shell' || profile === 'ceramic' ? 1350 + rand() * 520 :
            profile === 'metal' || profile === 'tech' ? 980 + rand() * 420 :
            profile === 'bone' ? 760 + rand() * 340 :
            340 + rand() * 170;
          const filt = filterBurst(raw, 'bandpass', fBase, 1.8);
          for (let i = 0; i < filt.length; i++) {
            const u = i / filt.length;
            filt[i] *= Math.exp(-8.0 * u) * (i < 16 ? i / 16 : 1.0);
          }
          mixMono(left, right, sampleIdx + offset, filt, 0.30 * intensity, (rand() - 0.5) * 0.50);
        }
      } else {
        // Velvety kinetic-sand / gentle rain shower for 100 & 1,000 cuts (ZERO harsh high-freq screech!)
        const dur = tier === 3 ? 0.30 : 0.18;
        const raw = makeNoiseBurst(dur, rand);
        const warmBodyFreq =
          profile === 'crystal' || profile === 'ceramic' || profile === 'shell' ? 1550 :
          profile === 'wood' || profile === 'bone' ? 980 :
          1220;
        const body = filterBurst(raw, 'bandpass', warmBodyFreq, 0.85);
        const air = filterBurst(raw, 'bandpass', 2450, 0.9);
        const out = new Float32Array(raw.length);
        for (let i = 0; i < raw.length; i++) {
          const t = i / raw.length;
          const env = t < 0.12 ? t / 0.12 : Math.exp(-4.2 * ((t - 0.12) / 0.88));
          out[i] = (body[i] * 0.82 + air[i] * 0.28) * env;
        }
        const gain = (tier === 3 ? 0.30 : 0.22) * intensity;
        mixMono(left, right, sampleIdx + Math.floor(0.012 * SAMPLE_RATE), out, gain, (rand() - 0.5) * 0.35);
        if (tier === 3) {
          // Warm velvet sub-bass settle thump on final 1,000-cut collapse
          const dropLen = Math.floor(0.20 * SAMPLE_RATE);
          const drop = new Float32Array(dropLen);
          for (let i = 0; i < dropLen; i++) {
            const t = i / SAMPLE_RATE;
            const f = 80 * Math.exp(-7.0 * t);
            drop[i] = Math.sin(2 * Math.PI * f * t) * Math.exp(-12 * t) * 0.44;
          }
          mixMono(left, right, sampleIdx, drop, intensity, 0);
        }
      }
    } else if (ev.kind === 'ctaChime') {
      const chimeBuf = synthCtaPlimChime(rand);
      // Slight gentle stereo shimmer centered cleanly for phone speakers
      mixMono(left, right, sampleIdx, chimeBuf, 0.92, -0.06);
      mixMono(left, right, sampleIdx + Math.floor(0.004 * SAMPLE_RATE), chimeBuf, 0.32, 0.12);
    }
  }

  // Master Studio Warmth Low-Pass (rolls off fatiguing >4.6kHz frequencies cleanly for comfortable viewing!)
  const warmLeft = filterBurst(left, 'lowpass', 4600, 0.65);
  const warmRight = filterBurst(right, 'lowpass', 4600, 0.65);

  // Write 16-bit Stereo PCM WAV with smooth analog soft-clipper
  const dataBytes = totalSamples * 4;
  const wav = Buffer.alloc(44 + dataBytes);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + dataBytes, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(SAMPLE_RATE, 24);
  wav.writeUInt32LE(SAMPLE_RATE * 4, 28);
  wav.writeUInt16LE(4, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(dataBytes, 40);

  let ptr = 44;
  for (let i = 0; i < totalSamples; i++) {
    const sL = Math.tanh(warmLeft[i] * 1.85) * 0.93;
    const sR = Math.tanh(warmRight[i] * 1.85) * 0.93;
    wav.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(sL * 32767))), ptr);
    wav.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(sR * 32767))), ptr + 2);
    ptr += 4;
  }

  fs.writeFileSync(outputPath, wav);
  return { outputPath, sampleRate: SAMPLE_RATE, durationSec: totalSamples / SAMPLE_RATE };
}
