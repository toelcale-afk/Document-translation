/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Mp3Encoder } from '@breezystack/lamejs';
import { DocumentLanguage, VoiceEqSettings } from '../types';
import { aiRequestHeaders } from './geminiKey';
import {
  FLAT_EQ_SETTINGS,
  concatenateAudioBuffers,
  encodeAudioBufferToWavBlob,
  renderTunedAudioToWavBlob,
} from './audioProcessing';

export type RecordingLang = Exclude<DocumentLanguage, 'auto'>;

/** Sentences `from` up to (not including) `to` are spoken between `start` and `end` seconds. */
export interface SpokenSpan {
  from: number;
  to: number;
  start: number;
  end: number;
}

export interface PageRecording {
  handoutId: string;
  lang: string;
  page: number;
  /** The exact page text this recording speaks, used to notice when a page has changed. */
  text: string;
  wav: Blob;
  durationSec: number;
  /** Empty for uploaded recordings: follow-along is then estimated from sentence lengths. */
  spans: SpokenSpan[];
  source: 'google-voice' | 'uploaded';
}

export interface StoredTranslation {
  handoutId: string;
  lang: string;
  pages: Array<{ source: string; text: string }>;
}

/** Languages missing from Google's supported voice list. Staff should upload a person's recording. */
const NO_GOOGLE_VOICE = new Set<string>([
  'hmn-white',
  'hmn-green',
  'kar',
  'oj',
  'win',
  'mez',
  'one',
  'pot',
]);

/** Without a listed voice there is no sign Google handles the language well, so a speaker decides. */
export function needsSpeakerCheck(lang: string): boolean {
  return !googleVoiceSupports(lang);
}

export function googleVoiceSupports(lang: string): boolean {
  return !NO_GOOGLE_VOICE.has(lang);
}

const MAX_SPOKEN_CHARS = 900;
const PAUSE_SECONDS = 0.14;
const SAMPLE_RATE = 24000;

/** Must split text exactly as splitPageIntoSentences does inside standaloneHtmlBuilder.ts. */
export function splitPageIntoSentences(pageText: string): string[] {
  const out: string[] = [];
  const paragraphs = pageText
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (const para of paragraphs) {
    const matches = para.match(/[^.!?。！？]+[.!?。！？]+(?=\s|$)|[^.!?。！？]+$/g);
    if (!matches) {
      out.push(para);
      continue;
    }
    for (const m of matches) {
      const t = m.trim();
      if (t) out.push(t);
    }
  }
  return out;
}

export interface SpokenChunk {
  text: string;
  from: number;
  to: number;
}

/** Groups sentences into requests short enough for the voice service, keeping sentence numbers. */
export function groupSentencesForSpeech(sentences: string[]): SpokenChunk[] {
  const chunks: SpokenChunk[] = [];
  let current: SpokenChunk | null = null;
  sentences.forEach((sentence, i) => {
    if (sentence.length > MAX_SPOKEN_CHARS) {
      if (current) chunks.push(current);
      current = null;
      let piece = '';
      for (const word of sentence.split(/\s+/).flatMap((w) => w.match(/[\s\S]{1,900}/g) || [])) {
        if (piece && piece.length + 1 + word.length > MAX_SPOKEN_CHARS) {
          chunks.push({ text: piece, from: i, to: i + 1 });
          piece = word;
        } else {
          piece = piece ? `${piece} ${word}` : word;
        }
      }
      if (piece) chunks.push({ text: piece, from: i, to: i + 1 });
      return;
    }
    if (current && current.text.length + 1 + sentence.length <= MAX_SPOKEN_CHARS) {
      current = { text: `${current.text} ${sentence}`, from: current.from, to: i + 1 };
    } else {
      if (current) chunks.push(current);
      current = { text: sentence, from: i, to: i + 1 };
    }
  });
  if (current) chunks.push(current);
  return chunks;
}

function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function decodeSpeech(
  ctx: OfflineAudioContext,
  audioData: string,
  mimeType: string
): Promise<AudioBuffer> {
  const bytes = decodeBase64(audioData);
  const isWav = String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF';
  if (isWav || (mimeType && !/^audio\/(l16|pcm)/i.test(mimeType))) {
    return ctx.decodeAudioData(bytes.buffer as ArrayBuffer);
  }
  const samples = new Int16Array(bytes.buffer, 0, Math.floor(bytes.byteLength / 2));
  const buffer = ctx.createBuffer(1, Math.max(1, samples.length), SAMPLE_RATE);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) channel[i] = samples[i] / 32768;
  return buffer;
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('Stopped', 'AbortError'));
      },
      { once: true }
    );
  });
}

async function requestSpeech(body: object, signal?: AbortSignal): Promise<any> {
  let message = 'The voice service did not answer. Please try again.';
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await wait(2000 * 2 ** (attempt - 1), signal);
    const resp = await fetch('/api/tts-preview', {
      method: 'POST',
      headers: aiRequestHeaders(),
      signal,
      body: JSON.stringify(body),
    });
    const payload = await resp.json().catch(() => ({}));
    if (resp.ok && typeof payload?.audioData === 'string' && payload.audioData) return payload;
    if (typeof payload?.error === 'string') message = payload.error;
    if (resp.status !== 429 && resp.status < 500) break;
  }
  throw new Error(message);
}

/** Records one page with a Google voice. Throws rather than returning a partial recording. */
export async function recordPageWithGoogleVoice(options: {
  handoutId: string;
  lang: RecordingLang;
  page: number;
  text: string;
  voiceName: string;
  styleDirection: string;
  eq: VoiceEqSettings;
  signal?: AbortSignal;
}): Promise<PageRecording> {
  const { handoutId, lang, page, text, voiceName, styleDirection, eq, signal } = options;
  const ctx = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const chunks = groupSentencesForSpeech(splitPageIntoSentences(text));
  const buffers: AudioBuffer[] = [];
  const spans: SpokenSpan[] = [];
  let cursor = 0;
  for (const chunk of chunks) {
    const payload = await requestSpeech(
      { text: chunk.text, voiceName, styleDirection, language: lang },
      signal
    );
    const buffer = await decodeSpeech(ctx, payload.audioData, String(payload.mimeType || ''));
    buffers.push(buffer);
    spans.push({ from: chunk.from, to: chunk.to, start: cursor, end: cursor + buffer.duration });
    cursor += buffer.duration + PAUSE_SECONDS;
  }
  if (buffers.length === 0) throw new Error('This page has no text to record.');

  const raw = concatenateAudioBuffers(ctx, buffers, PAUSE_SECONDS);
  const isTuned = (Object.keys(FLAT_EQ_SETTINGS) as Array<keyof VoiceEqSettings>).some(
    (k) => eq[k] !== FLAT_EQ_SETTINGS[k]
  );
  const wav = isTuned ? await renderTunedAudioToWavBlob(raw, eq) : encodeAudioBufferToWavBlob(raw);
  const speed = isTuned ? eq.speed : 1;
  return {
    handoutId,
    lang,
    page,
    text,
    wav,
    durationSec: raw.duration / speed,
    spans: spans.map((s) => ({ ...s, start: s.start / speed, end: s.end / speed })),
    source: 'google-voice',
  };
}

/** Accepts a person's recording of one page, converting it to a compact mono WAV. */
export async function recordingFromUpload(options: {
  handoutId: string;
  lang: RecordingLang;
  page: number;
  text: string;
  file: File;
}): Promise<PageRecording> {
  const { file, ...rest } = options;
  if (file.size > 150 * 1024 * 1024) throw new Error('That audio file is over 150 MB.');
  let decoded: AudioBuffer;
  try {
    decoded = await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(
      await file.arrayBuffer()
    );
  } catch {
    throw new Error('That file could not be read as audio. Use a WAV, MP3 or M4A file.');
  }
  const mono = new OfflineAudioContext(1, decoded.length, SAMPLE_RATE);
  const source = mono.createBufferSource();
  source.buffer = decoded;
  source.connect(mono.destination);
  source.start(0);
  return {
    ...rest,
    wav: encodeAudioBufferToWavBlob(await mono.startRendering()),
    durationSec: decoded.duration,
    spans: [],
    source: 'uploaded',
  };
}

const MP3_KBPS = 48;

/** Website copy: roughly an eighth of the WAV size, still clear for speech. */
export async function wavToMp3(wav: Blob): Promise<Blob> {
  // Every stored recording was written by encodeAudioBufferToWavBlob: 44-byte header, 16-bit PCM.
  const view = new DataView(await wav.arrayBuffer());
  const channels = view.getUint16(22, true);
  const sampleRate = view.getUint32(24, true);
  const samples = new Int16Array(view.buffer, 44);
  const left = channels === 1 ? samples : samples.filter((_, i) => i % channels === 0);
  const encoder = new Mp3Encoder(1, sampleRate, MP3_KBPS);
  const parts: BlobPart[] = [];
  const blockSize = 1152 * 200;
  for (let i = 0; i < left.length; i += blockSize) {
    parts.push(new Uint8Array(encoder.encodeBuffer(left.subarray(i, i + blockSize))));
    await new Promise((resolve) => setTimeout(resolve, 0)); // keep the page responsive
  }
  parts.push(new Uint8Array(encoder.flush()));
  return new Blob(parts, { type: 'audio/mpeg' });
}

/* ---------- Browser storage ---------- */

const DB_NAME = 'cp_center_recordings_v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const pages = req.result.createObjectStore('pages', { keyPath: ['handoutId', 'lang', 'page'] });
      pages.createIndex('handoutId', 'handoutId');
      const translations = req.result.createObjectStore('translations', {
        keyPath: ['handoutId', 'lang'],
      });
      translations.createIndex('handoutId', 'handoutId');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function runTx<T>(
  stores: string[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction) => IDBRequest<T> | void
): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      const req = work(tx);
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('This browser is out of storage space.'));
    });
  } finally {
    db.close();
  }
}

export async function saveRecording(rec: PageRecording): Promise<void> {
  await runTx(['pages'], 'readwrite', (tx) => {
    tx.objectStore('pages').put(rec);
  });
}

export async function deleteRecording(handoutId: string, lang: string, page: number): Promise<void> {
  await runTx(['pages'], 'readwrite', (tx) => {
    tx.objectStore('pages').delete([handoutId, lang, page]);
  });
}

export async function loadRecordings(handoutId: string): Promise<PageRecording[]> {
  return (
    (await runTx<PageRecording[]>(['pages'], 'readonly', (tx) =>
      tx.objectStore('pages').index('handoutId').getAll(handoutId)
    )) || []
  );
}

export async function saveTranslation(t: StoredTranslation): Promise<void> {
  await runTx(['translations'], 'readwrite', (tx) => {
    tx.objectStore('translations').put(t);
  });
}

export async function loadTranslations(handoutId: string): Promise<StoredTranslation[]> {
  return (
    (await runTx<StoredTranslation[]>(['translations'], 'readonly', (tx) =>
      tx.objectStore('translations').index('handoutId').getAll(handoutId)
    )) || []
  );
}

export async function loadAllTranslations(): Promise<StoredTranslation[]> {
  return (
    (await runTx<StoredTranslation[]>(['translations'], 'readonly', (tx) =>
      tx.objectStore('translations').getAll()
    )) || []
  );
}

export async function deleteRecordingsForHandout(handoutId: string): Promise<void> {
  await runTx(['pages', 'translations'], 'readwrite', (tx) => {
    for (const name of ['pages', 'translations']) {
      const cursorReq = tx.objectStore(name).index('handoutId').openCursor(IDBKeyRange.only(handoutId));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        cursor.delete();
        cursor.continue();
      };
    }
  });
}
