/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { VoiceEqSettings } from '../types';

export const FLAT_EQ_SETTINGS: VoiceEqSettings = {
  bass: 0,
  warmth: 0,
  presence: 0,
  clarity: 0,
  air: 0,
  pitchShift: 0,
  speed: 1.0,
};

export interface EqBandMeta {
  key: keyof Pick<VoiceEqSettings, 'bass' | 'warmth' | 'presence' | 'clarity' | 'air'>;
  label: string;
  freqLabel: string;
  frequency: number;
  type: BiquadFilterType;
  q?: number;
}

export const EQ_BANDS: EqBandMeta[] = [
  { key: 'bass', label: 'Chest', freqLabel: '120 Hz', frequency: 120, type: 'lowshelf' },
  { key: 'warmth', label: 'Warmth', freqLabel: '350 Hz', frequency: 350, type: 'peaking', q: 1.1 },
  { key: 'presence', label: 'Presence', freqLabel: '1.5 kHz', frequency: 1500, type: 'peaking', q: 1.2 },
  { key: 'clarity', label: 'Clarity', freqLabel: '4 kHz', frequency: 4000, type: 'peaking', q: 1.2 },
  { key: 'air', label: 'Air', freqLabel: '8 kHz', frequency: 8000, type: 'highshelf' },
];

/**
 * Splits a long document into sentence-aligned chunks <= maxChunkChars
 * so Gemini TTS can synthesize longer translated documents seamlessly.
 */
export function splitTextIntoChunks(text: string, maxChunkChars = 900): string[] {
  const cleaned = text.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChunkChars) return [cleaned];

  const paragraphs = cleaned.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = '';

  const pushSentence = (sentence: string) => {
    if (sentence.length > maxChunkChars) {
      // Hard-split oversized sentence on spaces
      const words = sentence.split(/\s+/);
      for (const word of words) {
        if (!current) {
          current = word.slice(0, maxChunkChars);
        } else if (current.length + 1 + word.length <= maxChunkChars) {
          current += ` ${word}`;
        } else {
          chunks.push(current);
          current = word.slice(0, maxChunkChars);
        }
      }
      return;
    }
    if (!current) {
      current = sentence;
    } else if (current.length + 1 + sentence.length <= maxChunkChars) {
      current += ` ${sentence}`;
    } else {
      chunks.push(current);
      current = sentence;
    }
  };

  for (const para of paragraphs) {
    const sentences = para.match(/[^.!?。！？]+[.!?。！？]*\s*/g) || [para];
    for (const s of sentences) {
      const trimmed = s.trim();
      if (trimmed) pushSentence(trimmed);
    }
    if (current) {
      chunks.push(current);
      current = '';
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

/**
 * Concatenates multiple AudioBuffers with a short natural pause between chunks.
 */
export function concatenateAudioBuffers(
  ctx: BaseAudioContext,
  buffers: AudioBuffer[],
  pauseSeconds = 0.14
): AudioBuffer {
  if (buffers.length === 1) return buffers[0];

  const sampleRate = buffers[0].sampleRate;
  const numChannels = Math.max(...buffers.map((b) => b.numberOfChannels));
  const pauseSamples = Math.round(sampleRate * pauseSeconds);
  const totalLength =
    buffers.reduce((sum, b) => sum + b.length, 0) +
    pauseSamples * Math.max(0, buffers.length - 1);

  const combined = ctx.createBuffer(numChannels, totalLength, sampleRate);
  let offset = 0;

  buffers.forEach((buf, idx) => {
    for (let ch = 0; ch < numChannels; ch++) {
      const srcCh = buf.getChannelData(Math.min(ch, buf.numberOfChannels - 1));
      combined.getChannelData(ch).set(srcCh, offset);
    }
    offset += buf.length;
    if (idx < buffers.length - 1) {
      offset += pauseSamples;
    }
  });

  return combined;
}

/**
 * Time-stretches a mono Float32Array using WSOLA (Waveform Similarity Overlap-Add)
 * so pitch can be shifted via playbackRate without changing speaking duration.
 */
export function timeStretchMono(
  input: Float32Array,
  stretchFactor: number,
  sampleRate: number
): Float32Array {
  if (Math.abs(stretchFactor - 1.0) < 0.005 || input.length < 2048) {
    return input;
  }

  const clampedFactor = Math.min(1.6, Math.max(0.6, stretchFactor));
  const winLen = Math.max(512, Math.round((sampleRate * 0.04) / 2) * 2);
  const hopOut = winLen / 2;
  const hopIn = hopOut / clampedFactor;
  const searchRadius = Math.round(sampleRate * 0.008);

  const outLength = Math.max(winLen, Math.round(input.length * clampedFactor));
  const output = new Float32Array(outLength);
  const norm = new Float32Array(outLength);

  const win = new Float32Array(winLen);
  for (let i = 0; i < winLen; i++) {
    win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (winLen - 1)));
  }

  let prevInPos = 0;
  for (let i = 0; i < winLen && i < input.length && i < outLength; i++) {
    output[i] += input[i] * win[i];
    norm[i] += win[i];
  }

  let outPos = hopOut;
  let frameIdx = 1;

  while (outPos + winLen <= outLength) {
    const nominalInPos = Math.round(frameIdx * hopIn);
    if (nominalInPos >= input.length - winLen) break;

    const targetPos = Math.min(input.length - hopOut, prevInPos + hopOut);

    let bestInPos = nominalInPos;
    let bestScore = -Infinity;

    const minCand = Math.max(0, nominalInPos - searchRadius);
    const maxCand = Math.min(input.length - winLen, nominalInPos + searchRadius);

    for (let cand = minCand; cand <= maxCand; cand += 2) {
      let dot = 0;
      let energy = 0;
      for (let i = 0; i < hopOut; i += 2) {
        const a = input[targetPos + i];
        const b = input[cand + i];
        dot += a * b;
        energy += b * b;
      }
      const score = energy > 1e-9 ? dot / Math.sqrt(energy) : dot;
      if (score > bestScore) {
        bestScore = score;
        bestInPos = cand;
      }
    }

    const fineMin = Math.max(minCand, bestInPos - 2);
    const fineMax = Math.min(maxCand, bestInPos + 2);
    for (let cand = fineMin; cand <= fineMax; cand++) {
      let dot = 0;
      let energy = 0;
      for (let i = 0; i < hopOut; i++) {
        const a = input[targetPos + i];
        const b = input[cand + i];
        dot += a * b;
        energy += b * b;
      }
      const score = energy > 1e-9 ? dot / Math.sqrt(energy) : dot;
      if (score > bestScore) {
        bestScore = score;
        bestInPos = cand;
      }
    }

    for (let i = 0; i < winLen; i++) {
      const sample = input[bestInPos + i] * win[i];
      output[outPos + i] += sample;
      norm[outPos + i] += win[i];
    }

    prevInPos = bestInPos;
    outPos += hopOut;
    frameIdx++;
  }

  for (let i = 0; i < outLength; i++) {
    if (norm[i] > 1e-4) {
      output[i] /= norm[i];
    }
  }

  return output;
}

/**
 * Returns a pitch-shifted AudioBuffer (stretched so playing at playbackRate = speed * 2^(semitones/12)
 * preserves original duration * (1 / speed)).
 */
export function createPitchPreparedBuffer(
  ctx: BaseAudioContext,
  sourceBuffer: AudioBuffer,
  pitchShiftSemitones: number
): AudioBuffer {
  if (Math.abs(pitchShiftSemitones) < 0.05) {
    return sourceBuffer;
  }

  const stretchFactor = Math.pow(2, pitchShiftSemitones / 12);
  const channels: Float32Array[] = [];
  for (let c = 0; c < sourceBuffer.numberOfChannels; c++) {
    channels.push(
      timeStretchMono(sourceBuffer.getChannelData(c), stretchFactor, sourceBuffer.sampleRate)
    );
  }

  const outLen = channels[0].length;
  const prepared = ctx.createBuffer(
    sourceBuffer.numberOfChannels,
    outLen,
    sourceBuffer.sampleRate
  );
  for (let c = 0; c < sourceBuffer.numberOfChannels; c++) {
    prepared.getChannelData(c).set(channels[c]);
  }
  return prepared;
}

/**
 * Encodes an AudioBuffer into a standard 16-bit PCM RIFF WAV Blob.
 */
export function encodeAudioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true);  // Linear PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // Bits per sample
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels = Array.from({ length: numChannels }, (_, c) => buffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

/**
 * Renders the raw AudioBuffer through the user's Pitch Shift, Speed, and 5-band EQ
 * offline and returns a downloadable WAV Blob matching the live preview.
 */
export async function renderTunedAudioToWavBlob(
  rawBuffer: AudioBuffer,
  eq: VoiceEqSettings
): Promise<Blob> {
  const pitchRatio =
    Math.abs(eq.pitchShift) < 0.05 ? 1.0 : Math.pow(2, eq.pitchShift / 12);
  const playbackRate = eq.speed * pitchRatio;
  const outputLength = Math.max(
    1,
    Math.ceil((rawBuffer.length * pitchRatio) / Math.max(0.5, playbackRate))
  );

  const offlineCtx = new OfflineAudioContext(
    rawBuffer.numberOfChannels,
    outputLength,
    rawBuffer.sampleRate
  );

  const prepared = createPitchPreparedBuffer(offlineCtx, rawBuffer, eq.pitchShift);
  const source = offlineCtx.createBufferSource();
  source.buffer = prepared;
  source.playbackRate.value = playbackRate;

  const filters = EQ_BANDS.map((band) => {
    const node = offlineCtx.createBiquadFilter();
    node.type = band.type;
    node.frequency.value = band.frequency;
    if (band.q) node.Q.value = band.q;
    node.gain.value = eq[band.key];
    return node;
  });

  source.connect(filters[0]);
  for (let i = 0; i < filters.length - 1; i++) {
    filters[i].connect(filters[i + 1]);
  }
  filters[filters.length - 1].connect(offlineCtx.destination);

  source.start(0);
  const rendered = await offlineCtx.startRendering();
  return encodeAudioBufferToWavBlob(rendered);
}

function applyEdgeFade(buffer: AudioBuffer, fadeSamples: number) {
  if (fadeSamples <= 0) return;
  const len = buffer.length;
  const actualFade = Math.min(fadeSamples, Math.floor(len / 4));
  if (actualFade <= 0) return;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < actualFade; i++) {
      const gain = i / actualFade;
      data[i] *= gain;
      data[len - 1 - i] *= gain;
    }
  }
}

function resampleBufferIfNeeded(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  targetRate: number
): AudioBuffer {
  if (source.sampleRate === targetRate) return source;
  const outLength = Math.max(1, Math.round((source.length * targetRate) / source.sampleRate));
  const out = ctx.createBuffer(source.numberOfChannels, outLength, targetRate);
  for (let ch = 0; ch < source.numberOfChannels; ch++) {
    const srcData = source.getChannelData(ch);
    const dstData = out.getChannelData(ch);
    for (let i = 0; i < outLength; i++) {
      const srcPos = (i * (srcData.length - 1)) / Math.max(1, outLength - 1);
      const lo = Math.floor(srcPos);
      const hi = Math.min(srcData.length - 1, lo + 1);
      const frac = srcPos - lo;
      dstData[i] = srcData[lo] * (1 - frac) + srcData[hi] * frac;
    }
  }
  return out;
}

/**
 * Extracts a clean slice [startSeconds, endSeconds] from an AudioBuffer.
 */
export function sliceAudioBuffer(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
  startSeconds: number,
  endSeconds: number
): AudioBuffer {
  const sr = buffer.sampleRate;
  const startSample = Math.max(0, Math.min(buffer.length - 1, Math.round(startSeconds * sr)));
  const endSample = Math.max(startSample + 1, Math.min(buffer.length, Math.round(endSeconds * sr)));
  const outLength = Math.max(1, endSample - startSample);
  const slice = ctx.createBuffer(buffer.numberOfChannels, outLength, sr);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = buffer.getChannelData(ch);
    slice.getChannelData(ch).set(src.subarray(startSample, startSample + outLength));
  }
  applyEdgeFade(slice, Math.round(sr * 0.008));
  return slice;
}

/**
 * Cuts out [cutStartSeconds, cutEndSeconds] cleanly from an AudioBuffer.
 */
export function cutAudioSegment(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
  cutStartSeconds: number,
  cutEndSeconds: number
): AudioBuffer {
  const sr = buffer.sampleRate;
  const s0 = Math.max(0, Math.min(buffer.length, Math.round(cutStartSeconds * sr)));
  const s1 = Math.max(s0, Math.min(buffer.length, Math.round(cutEndSeconds * sr)));
  if (s1 <= s0) return buffer;

  const parts: AudioBuffer[] = [];
  if (s0 > 64) {
    parts.push(sliceAudioBuffer(ctx, buffer, 0, s0 / sr));
  }
  if (buffer.length - s1 > 64) {
    parts.push(sliceAudioBuffer(ctx, buffer, s1 / sr, buffer.length / sr));
  }
  if (parts.length === 0) {
    return ctx.createBuffer(buffer.numberOfChannels, Math.max(1, Math.round(sr * 0.05)), sr);
  }
  return concatenateAudioBuffers(ctx, parts, 0.06);
}

/**
 * Trims excess leading/trailing silence from a short speech clip while leaving a
 * natural breathing pad, preventing awkward gaps during mid-sentence spot fixes.
 */
export function trimSilenceEdges(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
  threshold = 0.006,
  padSeconds = 0.025
): AudioBuffer {
  const sr = buffer.sampleRate;
  const len = buffer.length;
  if (len <= Math.round(sr * 0.08)) return buffer;

  const ch0 = buffer.getChannelData(0);
  let first = 0;
  while (first < len && Math.abs(ch0[first]) < threshold) {
    first++;
  }
  let last = len - 1;
  while (last > first && Math.abs(ch0[last]) < threshold) {
    last--;
  }

  if (last <= first) return buffer;

  const padSamples = Math.round(sr * padSeconds);
  const startSample = Math.max(0, first - padSamples);
  const endSample = Math.min(len, last + padSamples + 1);
  if (startSample === 0 && endSample === len) return buffer;

  return sliceAudioBuffer(ctx, buffer, startSample / sr, endSample / sr);
}

/**
 * Splices a replacement AudioBuffer into [replaceStartSeconds, replaceEndSeconds]
 * inside fullBuffer so only that exact spot/section changes.
 */
export function spliceReplacementIntoBuffer(
  ctx: BaseAudioContext,
  fullBuffer: AudioBuffer,
  replaceStartSeconds: number,
  replaceEndSeconds: number,
  replacementBuffer: AudioBuffer,
  pauseSeconds = 0.1,
  trimReplacementEdges = false
): AudioBuffer {
  const sr = fullBuffer.sampleRate;
  let normalizedReplacement = resampleBufferIfNeeded(ctx, replacementBuffer, sr);
  if (trimReplacementEdges) {
    normalizedReplacement = trimSilenceEdges(ctx, normalizedReplacement);
  }
  const startSec = Math.max(0, Math.min(fullBuffer.duration, replaceStartSeconds));
  const endSec = Math.max(startSec, Math.min(fullBuffer.duration, replaceEndSeconds));

  const parts: AudioBuffer[] = [];
  if (startSec > 0.02) {
    parts.push(sliceAudioBuffer(ctx, fullBuffer, 0, startSec));
  }
  parts.push(normalizedReplacement);
  if (fullBuffer.duration - endSec > 0.02) {
    parts.push(sliceAudioBuffer(ctx, fullBuffer, endSec, fullBuffer.duration));
  }
  return concatenateAudioBuffers(ctx, parts, pauseSeconds);
}

/**
 * Computes normalized peak amplitudes (0..1) across an AudioBuffer for
 * rendering an interactive timeline waveform scrubber.
 */
export function extractWaveformPeaks(buffer: AudioBuffer, barCount = 120): number[] {
  const count = Math.max(16, Math.min(240, Math.round(barCount)));
  const channel = buffer.getChannelData(0);
  const totalSamples = channel.length;
  if (totalSamples === 0) return new Array(count).fill(0.08);

  const blockSize = Math.max(1, Math.floor(totalSamples / count));
  const rawPeaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < count; i++) {
    const start = i * blockSize;
    const end = i === count - 1 ? totalSamples : Math.min(totalSamples, start + blockSize);
    const step = Math.max(1, Math.floor((end - start) / 64));
    let peak = 0;
    for (let s = start; s < end; s += step) {
      const abs = Math.abs(channel[s]);
      if (abs > peak) peak = abs;
    }
    rawPeaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  return rawPeaks.map((p) => Math.max(0.06, Math.min(1, p / maxPeak)));
}

/**
 * Snaps an approximate timestamp (in seconds) to the nearest low-energy speech
 * pause within +/- searchWindowSec so automatic spot detection lands cleanly on
 * word or sentence boundaries instead of mid-syllable.
 */
export function snapTimeToNearestPause(
  buffer: AudioBuffer,
  approxSec: number,
  searchWindowSec = 0.5
): number {
  const dur = buffer.duration;
  if (dur <= 0) return 0;
  const clampedCenter = Math.max(0, Math.min(dur, approxSec));
  const sr = buffer.sampleRate;
  const ch = buffer.getChannelData(0);

  const winStart = Math.max(0, clampedCenter - searchWindowSec);
  const winEnd = Math.min(dur, clampedCenter + searchWindowSec);
  const stepSec = 0.02; // 20ms analysis frames
  const frameSamples = Math.max(1, Math.round(sr * stepSec));

  let bestTime = clampedCenter;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let t = winStart; t <= winEnd; t += stepSec) {
    const startSample = Math.max(0, Math.min(ch.length - 1, Math.round(t * sr)));
    const endSample = Math.min(ch.length, startSample + frameSamples);
    let sumSq = 0;
    const count = Math.max(1, endSample - startSample);
    for (let s = startSample; s < endSample; s++) {
      const v = ch[s];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / count);
    const distPenalty = Math.abs(t - clampedCenter) / Math.max(0.05, searchWindowSec);
    // Favor low amplitude while preferring pauses closer to the estimated position
    const score = rms * 4.5 + distPenalty * 0.12;
    if (score < bestScore) {
      bestScore = score;
      bestTime = t;
    }
  }

  return Math.round(Math.max(0, Math.min(dur, bestTime)) * 100) / 100;
}



