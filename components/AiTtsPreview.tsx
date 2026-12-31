/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Play,
  Square,
  Loader2,
  Volume2,
  AlertCircle,
  ChevronDown,
  Sliders,
  Sparkles,
  RotateCcw,
  Download,
  FileDown,
  FileUp,
  CheckCircle2,
  X,
  Scissors,
  Upload,
  Undo2,
  FileAudio,
  Flag,
  Search,
} from 'lucide-react';
import { DocumentLanguage, Voice, VoiceEqSettings } from '../types';
import AudioVisualizer from './AudioVisualizer';
import {
  EQ_BANDS,
  FLAT_EQ_SETTINGS,
  concatenateAudioBuffers,
  createPitchPreparedBuffer,
  cutAudioSegment,
  encodeAudioBufferToWavBlob,
  extractWaveformPeaks,
  renderTunedAudioToWavBlob,
  sliceAudioBuffer,
  snapTimeToNearestPause,
  spliceReplacementIntoBuffer,
  splitTextIntoChunks,
  trimSilenceEdges,
} from '../utils/audioProcessing';
import {
  loadHandoutMediaFromVault,
  saveHandoutMediaToVault,
} from '../utils/localAudioVault';
import { publishLiveReaderAudio } from '../utils/handoutStorage';

interface AiTtsPreviewProps {
  text: string;
  voices: Voice[];
  allVoices?: Voice[];
  selectedVoiceName: string;
  onSelectVoice: (voiceName: string) => void;
  styleDirection?: string;
  language?: DocumentLanguage;
  hmongPhoneticAssist?: boolean;
  eq: VoiceEqSettings;
  onEqChange: (nextEq: VoiceEqSettings) => void;
  suggestedEq?: VoiceEqSettings;
  onStyleDirectionChange?: (nextStyle: string) => void;
  pages?: string[];
  changedPageIndices?: number[];
  onUpdatePageText?: (pageIndex: number, nextText: string) => void;
  handoutId?: string;
  onAudioSavedToVault?: (summary: { durationSec: number; pageCount: number }) => void;
  onChangedPagesAudioUpdated?: (updatedPages: number[]) => void;
}

const MAX_DOCUMENT_CHARS = 150000;

function decodeBase64(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

async function decodePcmAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number = 24000,
  numChannels: number = 1
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(
    data.buffer,
    data.byteOffset,
    Math.floor(data.byteLength / 2)
  );
  const frameCount = Math.floor(dataInt16.length / numChannels);
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

function hasRiffWaveHeader(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x41 &&
    bytes[10] === 0x56 &&
    bytes[11] === 0x45
  );
}

function formatDb(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  if (rounded > 0) return `+${rounded.toFixed(1)} dB`;
  if (rounded < 0) return `${rounded.toFixed(1)} dB`;
  return '0.0 dB';
}

function formatSemitones(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  if (rounded > 0) return `+${rounded.toFixed(1)} st`;
  if (rounded < 0) return `${rounded.toFixed(1)} st`;
  return '0.0 st';
}

function clampVal(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function formatTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = safe - mins * 60;
  const whole = Math.floor(secs);
  const tenths = Math.floor((secs - whole) * 10);
  return `${mins}:${String(whole).padStart(2, '0')}.${tenths}`;
}

function roundTenth(seconds: number): number {
  return Math.round(Math.max(0, seconds) * 100) / 100;
}

const AiTtsPreview: React.FC<AiTtsPreviewProps> = ({
  text,
  voices,
  allVoices,
  selectedVoiceName,
  onSelectVoice,
  styleDirection = '',
  language = 'auto',
  hmongPhoneticAssist = true,
  eq,
  onEqChange,
  suggestedEq,
  onStyleDirectionChange,
  pages,
  changedPageIndices = [],
  onUpdatePageText,
  handoutId,
  onAudioSavedToVault,
  onChangedPagesAudioUpdated,
}) => {
  const voiceList = allVoices && allVoices.length > 0 ? allVoices : voices;
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [readyMode, setReadyMode] = useState<'none' | 'sample' | 'full'>('none');
  const [autoListenOnSwitch, setAutoListenOnSwitch] = useState(false);

  // Per-page audio editor state
  const [showPageAudioEditor, setShowPageAudioEditor] = useState(true);
  const [editorPageIdx, setEditorPageIdx] = useState(0);
  const [isEditingPageAudio, setIsEditingPageAudio] = useState(false);
  const [pageAudioNotice, setPageAudioNotice] = useState<string | null>(null);
  const [baseWavDuration, setBaseWavDuration] = useState<number>(0);
  const [pageStartSec, setPageStartSec] = useState<number>(0);
  const [pageEndSec, setPageEndSec] = useState<number>(0);
  const [cutStartSec, setCutStartSec] = useState<number>(0);
  const [cutEndSec, setCutEndSec] = useState<number>(0);
  const [pageReadyMap, setPageReadyMap] = useState<Record<number, boolean>>({});
  const [canUndoAudioEdit, setCanUndoAudioEdit] = useState(false);

  // Targeted WAV spot-fix editor state
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);
  const [playheadSec, setPlayheadSec] = useState<number>(0);
  const [loadedWavName, setLoadedWavName] = useState<string | null>(null);
  const [spotFindQuery, setSpotFindQuery] = useState<string>('');
  const [spotReplacementText, setSpotReplacementText] = useState<string>('');
  const [isFixingSpot, setIsFixingSpot] = useState<boolean>(false);
  const spotFindCursorRef = useRef<{ query: string; index: number }>({ query: '', index: 0 });

  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const filterNodesRef = useRef<BiquadFilterNode[]>([]);
  const cachedKeyRef = useRef<string>('');
  const cachedRawBufferRef = useRef<AudioBuffer | null>(null);
  const previousRawBufferRef = useRef<AudioBuffer | null>(null);
  const perPageBuffersRef = useRef<Record<number, AudioBuffer>>({});
  const pageRangesRef = useRef<Array<{ start: number; end: number }>>([]);
  const cachedSampleKeyRef = useRef<string>('');
  const cachedSampleBufferRef = useRef<AudioBuffer | null>(null);
  const profileInputRef = useRef<HTMLInputElement>(null);
  const baseWavInputRef = useRef<HTMLInputElement>(null);
  const pageClipInputRef = useRef<HTMLInputElement>(null);
  const spotClipInputRef = useRef<HTMLInputElement>(null);
  const waveformContainerRef = useRef<HTMLDivElement>(null);
  const synthAbortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);

  // Playback position tracking for live pitch re-buffering & waveform playhead
  const activeOrigOffsetRef = useRef<number>(0);
  const activePlaybackBaseOffsetRef = useRef<number>(0);
  const segmentStartTimeRef = useRef<number>(0);
  const activeSpeedRef = useRef<number>(1.0);
  const activePitchShiftRef = useRef<number>(0);
  const pitchDebounceRef = useRef<number | null>(null);
  const eqRef = useRef<VoiceEqSettings>(eq);
  eqRef.current = eq;

  const syncBufferMetrics = useCallback((buf: AudioBuffer | null) => {
    if (!buf) {
      setBaseWavDuration(0);
      setWaveformPeaks([]);
      setPlayheadSec(0);
      return;
    }
    setBaseWavDuration(buf.duration);
    setWaveformPeaks(extractWaveformPeaks(buf, 120));
  }, []);

  const trimmedDocText = text.trim().slice(0, MAX_DOCUMENT_CHARS);
  const trimmedStyleDir = styleDirection.trim().slice(0, 220);
  const totalChunksCount = trimmedDocText ? splitTextIntoChunks(trimmedDocText, 900).length : 0;
  const currentFullKey = `${selectedVoiceName}|${language}|${hmongPhoneticAssist ? '1' : '0'}|${trimmedDocText}|${trimmedStyleDir}`;

  useEffect(() => {
    if (cachedKeyRef.current === currentFullKey && cachedRawBufferRef.current) {
      setReadyMode('full');
    } else if (cachedSampleKeyRef.current === currentFullKey && cachedSampleBufferRef.current) {
      setReadyMode('sample');
    } else if (!cachedRawBufferRef.current) {
      setReadyMode('none');
    }
  }, [currentFullKey]);

  const recomputeProportionalRanges = useCallback(
    (totalDuration: number, pageList: string[]) => {
      const weights = pageList.map((p) => Math.max(40, p.trim().length));
      const sum = weights.reduce((a, b) => a + b, 0) || 1;
      const ranges: Array<{ start: number; end: number }> = [];
      let cursor = 0;
      for (let i = 0; i < pageList.length; i++) {
        const dur = (weights[i] / sum) * totalDuration;
        const start = Math.round(cursor * 100) / 100;
        const end = i === pageList.length - 1 ? Math.round(totalDuration * 100) / 100 : Math.round((cursor + dur) * 100) / 100;
        ranges.push({ start, end });
        cursor += dur;
      }
      pageRangesRef.current = ranges;
      return ranges;
    },
    []
  );

  useEffect(() => {
    if (!pages || pages.length === 0) return;
    const clampedIdx = Math.min(editorPageIdx, pages.length - 1);
    if (clampedIdx !== editorPageIdx) {
      setEditorPageIdx(clampedIdx);
      return;
    }
    const r = pageRangesRef.current[clampedIdx];
    if (r) {
      setPageStartSec(r.start);
      setPageEndSec(r.end);
      setCutStartSec(r.start);
      setCutEndSec(Math.min(r.end, Math.round((r.start + Math.min(3, (r.end - r.start) / 2)) * 100) / 100));
    }
  }, [editorPageIdx, pages]);

  useEffect(() => {
    if (changedPageIndices.length > 0 && pages && pages.length > 0) {
      setEditorPageIdx(Math.min(changedPageIndices[0], pages.length - 1));
    }
  }, [changedPageIndices, pages]);

  const persistCurrentAudioToVault = useCallback(async () => {
    if (!handoutId) return;
    const fullBuf = cachedRawBufferRef.current;
    const perPageEntries = Object.entries(perPageBuffersRef.current);
    if (!fullBuf && perPageEntries.length === 0) return;

    const perPageBlobs: Record<number, Blob> = {};
    for (const [k, buf] of perPageEntries) {
      const idx = Number(k);
      if (Number.isInteger(idx) && buf) {
        perPageBlobs[idx] = encodeAudioBufferToWavBlob(buf);
      }
    }
    const fullWavBlob = fullBuf ? encodeAudioBufferToWavBlob(fullBuf) : undefined;
    await saveHandoutMediaToVault(handoutId, {
      fullWavBlob,
      perPageWavBlobs: perPageBlobs,
      pageRanges: pageRangesRef.current,
    });
    if (fullWavBlob) {
      void publishLiveReaderAudio(handoutId, fullWavBlob);
    }
    onAudioSavedToVault?.({
      durationSec: fullBuf ? fullBuf.duration : 0,
      pageCount: Object.keys(perPageBlobs).length,
    });
  }, [handoutId, onAudioSavedToVault]);

  // Automatically restore saved full WAV and per-page audio clips when switching/loading a saved handout
  useEffect(() => {
    let cancelled = false;
    if (!handoutId) return;

    const restoreSavedAudio = async () => {
      const saved = await loadHandoutMediaFromVault(handoutId);
      if (cancelled) return;
      if (!saved || (!saved.fullWavBlob && Object.keys(saved.perPageWavBlobs || {}).length === 0)) {
        perPageBuffersRef.current = {};
        cachedRawBufferRef.current = null;
        cachedKeyRef.current = '';
        pageRangesRef.current = [];
        setPageReadyMap({});
        syncBufferMetrics(null);
        setLoadedWavName(null);
        setReadyMode('none');
        setPageAudioNotice(null);
        return;
      }

      try {
        const ctx =
          audioContextRef.current && audioContextRef.current.state !== 'closed'
            ? audioContextRef.current
            : new (window.AudioContext || (window as any).webkitAudioContext)({
                sampleRate: 24000,
              });
        audioContextRef.current = ctx;

        const restoredPerPage: Record<number, AudioBuffer> = {};
        const readyFlags: Record<number, boolean> = {};
        const blobEntries = Object.entries(saved.perPageWavBlobs || {});
        for (const [k, blob] of blobEntries) {
          if (cancelled || !blob) continue;
          const idx = Number(k);
          const arr = await blob.arrayBuffer();
          restoredPerPage[idx] = await ctx.decodeAudioData(arr.slice(0));
          readyFlags[idx] = true;
        }

        let restoredFull: AudioBuffer | null = null;
        if (saved.fullWavBlob && !cancelled) {
          const arr = await saved.fullWavBlob.arrayBuffer();
          restoredFull = await ctx.decodeAudioData(arr.slice(0));
        }
        if (cancelled) return;

        perPageBuffersRef.current = restoredPerPage;
        cachedRawBufferRef.current = restoredFull;
        cachedKeyRef.current = restoredFull ? currentFullKey : '';
        pageRangesRef.current = saved.pageRanges || [];
        setPageReadyMap(readyFlags);
        syncBufferMetrics(restoredFull);
        setLoadedWavName(restoredFull ? 'Saved Handout Audio' : null);
        setReadyMode(restoredFull ? 'full' : 'none');

        const activeRange =
          pageRangesRef.current[Math.min(editorPageIdx, Math.max(0, pageRangesRef.current.length - 1))];
        if (activeRange) {
          setPageStartSec(activeRange.start);
          setPageEndSec(activeRange.end);
          setCutStartSec(activeRange.start);
          setCutEndSec(
            Math.min(activeRange.end, Math.round((activeRange.start + 2) * 100) / 100)
          );
        }

        const pageCount = Object.keys(restoredPerPage).length;
        if (saved.fullWavBlob) {
          void publishLiveReaderAudio(handoutId, saved.fullWavBlob);
          onAudioSavedToVault?.({
            durationSec: restoredFull ? restoredFull.duration : 0,
            pageCount,
          });
        }
        setPageAudioNotice(
          `Restored saved audio (${restoredFull ? `${restoredFull.duration.toFixed(1)}s` : `${pageCount} pages`}) automatically — untouched pages will be reused.`
        );
      } catch (err) {
        console.warn('Unable to decode saved handout audio:', err);
      }
    };

    void restoreSavedAudio();
    return () => {
      cancelled = true;
    };
  }, [handoutId]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      synthAbortRef.current?.abort();
      if (pitchDebounceRef.current) window.clearTimeout(pitchDebounceRef.current);
      if (sourceNodeRef.current) {
        sourceNodeRef.current.onended = null;
        try {
          sourceNodeRef.current.stop();
        } catch {}
        sourceNodeRef.current = null;
      }
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close().catch(() => {});
      }
    };
  }, []);

  const stopAudio = useCallback(() => {
    if (pitchDebounceRef.current) {
      window.clearTimeout(pitchDebounceRef.current);
      pitchDebounceRef.current = null;
    }
    if (sourceNodeRef.current) {
      sourceNodeRef.current.onended = null;
      try {
        sourceNodeRef.current.stop();
      } catch {}
      sourceNodeRef.current = null;
    }
    activeOrigOffsetRef.current = 0;
    if (isMountedRef.current) {
      setIsPlaying(false);
    }
  }, []);

  const ensureAudioChain = useCallback((ctx: AudioContext, currentEq: VoiceEqSettings) => {
    if (filterNodesRef.current.length !== EQ_BANDS.length) {
      const filters = EQ_BANDS.map((band) => {
        const node = ctx.createBiquadFilter();
        node.type = band.type;
        node.frequency.value = band.frequency;
        if (band.q) node.Q.value = band.q;
        node.gain.value = currentEq[band.key];
        return node;
      });
      for (let i = 0; i < filters.length - 1; i++) {
        filters[i].connect(filters[i + 1]);
      }
      filters[filters.length - 1].connect(ctx.destination);
      filterNodesRef.current = filters;
    } else {
      EQ_BANDS.forEach((band, idx) => {
        filterNodesRef.current[idx].gain.setTargetAtTime(
          currentEq[band.key],
          ctx.currentTime,
          0.02
        );
      });
    }
    return filterNodesRef.current[0];
  }, []);

  const startBufferPlayback = useCallback(
    (
      ctx: AudioContext,
      rawBuffer: AudioBuffer,
      currentEq: VoiceEqSettings,
      startOrigSeconds = 0,
      timelineBaseSeconds = 0
    ) => {
      if (sourceNodeRef.current) {
        sourceNodeRef.current.onended = null;
        try {
          sourceNodeRef.current.stop();
        } catch {}
        sourceNodeRef.current = null;
      }

      const preparedBuffer = createPitchPreparedBuffer(ctx, rawBuffer, currentEq.pitchShift);
      const pitchRatio =
        Math.abs(currentEq.pitchShift) < 0.05
          ? 1.0
          : Math.pow(2, currentEq.pitchShift / 12);

      const firstFilter = ensureAudioChain(ctx, currentEq);
      const source = ctx.createBufferSource();
      source.buffer = preparedBuffer;
      source.playbackRate.value = currentEq.speed * pitchRatio;
      source.connect(firstFilter);

      const offsetInPrepared = Math.min(
        Math.max(0, startOrigSeconds * pitchRatio),
        Math.max(0, preparedBuffer.duration - 0.03)
      );

      activeOrigOffsetRef.current = startOrigSeconds;
      activePlaybackBaseOffsetRef.current = timelineBaseSeconds;
      segmentStartTimeRef.current = ctx.currentTime;
      activeSpeedRef.current = currentEq.speed;
      activePitchShiftRef.current = currentEq.pitchShift;

      source.onended = () => {
        if (sourceNodeRef.current === source && isMountedRef.current) {
          sourceNodeRef.current = null;
          activeOrigOffsetRef.current = 0;
          setIsPlaying(false);
        }
      };

      sourceNodeRef.current = source;
      source.start(0, offsetInPrepared);
      setIsPlaying(true);
    },
    [ensureAudioChain]
  );

  // Smoothly animate waveform playhead while audio is playing
  useEffect(() => {
    if (!isPlaying || baseWavDuration <= 0) return;
    let rafId = 0;
    const tick = () => {
      const ctx = audioContextRef.current;
      if (ctx && ctx.state === 'running' && sourceNodeRef.current) {
        const elapsed = Math.max(0, ctx.currentTime - segmentStartTimeRef.current);
        const currentPos =
          activePlaybackBaseOffsetRef.current +
          activeOrigOffsetRef.current +
          elapsed * activeSpeedRef.current;
        setPlayheadSec(Math.min(baseWavDuration, Math.max(0, currentPos)));
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, baseWavDuration]);

  // Live-update EQ filter gains and speed while playing
  useEffect(() => {
    const ctx = audioContextRef.current;
    if (!ctx || ctx.state === 'closed') return;

    if (filterNodesRef.current.length === EQ_BANDS.length) {
      EQ_BANDS.forEach((band, idx) => {
        filterNodesRef.current[idx].gain.setTargetAtTime(eq[band.key], ctx.currentTime, 0.02);
      });
    }

    if (isPlaying && sourceNodeRef.current) {
      const elapsed = Math.max(0, ctx.currentTime - segmentStartTimeRef.current);
      activeOrigOffsetRef.current += elapsed * activeSpeedRef.current;
      segmentStartTimeRef.current = ctx.currentTime;
      activeSpeedRef.current = eq.speed;

      const pitchRatio =
        Math.abs(activePitchShiftRef.current) < 0.05
          ? 1.0
          : Math.pow(2, activePitchShiftRef.current / 12);
      sourceNodeRef.current.playbackRate.setTargetAtTime(
        eq.speed * pitchRatio,
        ctx.currentTime,
        0.02
      );
    }
  }, [eq.bass, eq.warmth, eq.presence, eq.clarity, eq.air, eq.speed, isPlaying]);

  // Live-update pitch shift with short debounce when playing
  useEffect(() => {
    if (!isPlaying) return;
    if (Math.abs(eq.pitchShift - activePitchShiftRef.current) < 0.05) return;

    if (pitchDebounceRef.current) window.clearTimeout(pitchDebounceRef.current);
    pitchDebounceRef.current = window.setTimeout(() => {
      const ctx = audioContextRef.current;
      const rawBuffer = cachedRawBufferRef.current;
      if (!ctx || !rawBuffer || !isMountedRef.current) return;

      const elapsed = Math.max(0, ctx.currentTime - segmentStartTimeRef.current);
      const currentOrigOffset = activeOrigOffsetRef.current + elapsed * activeSpeedRef.current;
      if (currentOrigOffset < rawBuffer.duration - 0.08) {
        startBufferPlayback(ctx, rawBuffer, eqRef.current, currentOrigOffset);
      }
    }, 150);

    return () => {
      if (pitchDebounceRef.current) window.clearTimeout(pitchDebounceRef.current);
    };
  }, [eq.pitchShift, isPlaying, startBufferPlayback]);

  const cancelSynthesis = useCallback(() => {
    synthAbortRef.current?.abort();
    synthAbortRef.current = null;
  }, []);

  const ensureAudioContext = async (): Promise<AudioContext> => {
    if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
      audioContextRef.current = new (window.AudioContext ||
        (window as any).webkitAudioContext)({ sampleRate: 24000 });
      filterNodesRef.current = [];
    } else if (audioContextRef.current.state === 'suspended') {
      await audioContextRef.current.resume();
    }
    return audioContextRef.current;
  };

  const synthesizeTextToBuffer = async (
    rawTextToSpeak: string,
    ctx: AudioContext,
    voiceToUse: string,
    signal?: AbortSignal
  ): Promise<AudioBuffer> => {
    const trimmedStyle = styleDirection.trim().slice(0, 220);
    const chunks = splitTextIntoChunks(rawTextToSpeak.trim(), 900);
    const buffers: AudioBuffer[] = [];

    for (let i = 0; i < chunks.length; i++) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      if (chunks.length > 1) {
        setProgressLabel(`${i + 1}/${chunks.length}`);
      } else {
        setProgressLabel('');
      }

      let response: Response | null = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        response = await fetch('/api/tts-preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            voiceName: voiceToUse,
            text: chunks[i],
            styleDirection: trimmedStyle || undefined,
            language,
            hmongPhoneticAssist,
          }),
        });
        if (response.status !== 429) break;
        await new Promise((r) => window.setTimeout(r, 2000));
      }

      const payload = await response!.json().catch(() => ({}));
      if (!response!.ok) {
        const msg =
          typeof payload?.error === 'string'
            ? payload.error
            : 'Failed to generate speech. Please try again.';
        throw new Error(msg);
      }

      const audioData = typeof payload?.audioData === 'string' ? payload.audioData : '';
      const mimeType =
        typeof payload?.mimeType === 'string' ? payload.mimeType.toLowerCase() : '';
      if (!audioData) throw new Error('No audio data received from API');

      const rawBytes = decodeBase64(audioData);
      const isContainerAudio =
        hasRiffWaveHeader(rawBytes) ||
        (mimeType !== '' &&
          !mimeType.startsWith('audio/l16') &&
          !mimeType.startsWith('audio/pcm'));
      const decoded = isContainerAudio
        ? await ctx.decodeAudioData(
            rawBytes.buffer.slice(
              rawBytes.byteOffset,
              rawBytes.byteOffset + rawBytes.byteLength
            ) as ArrayBuffer
          )
        : await decodePcmAudioData(rawBytes, ctx, 24000);

      buffers.push(decoded);
    }

    return concatenateAudioBuffers(ctx, buffers);
  };

  const syncBufferRangesFromPageBuffers = (
    ctx: AudioContext,
    pageList: string[]
  ): AudioBuffer | null => {
    const ordered: AudioBuffer[] = [];
    const ranges: Array<{ start: number; end: number }> = [];
    let cursor = 0;
    for (let i = 0; i < pageList.length; i++) {
      const buf = perPageBuffersRef.current[i];
      if (!buf) return null;
      ordered.push(buf);
      ranges.push({
        start: Math.round(cursor * 100) / 100,
        end: Math.round((cursor + buf.duration) * 100) / 100,
      });
      cursor += buf.duration + 0.14;
    }
    const stitched = concatenateAudioBuffers(ctx, ordered, 0.14);
    pageRangesRef.current = ranges;
    cachedRawBufferRef.current = stitched;
    cachedKeyRef.current = currentFullKey;
    syncBufferMetrics(stitched);
    setReadyMode('full');
    return stitched;
  };

  const handleLoadExistingWav = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    stopAudio();
    setError(null);
    setPageAudioNotice(null);
    setIsEditingPageAudio(true);

    try {
      const ctx = await ensureAudioContext();
      const arr = await file.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);
      previousRawBufferRef.current = cachedRawBufferRef.current;
      setCanUndoAudioEdit(Boolean(cachedRawBufferRef.current));
      cachedRawBufferRef.current = decoded;
      cachedKeyRef.current = currentFullKey;
      syncBufferMetrics(decoded);
      setLoadedWavName(file.name);
      setPlayheadSec(0);
      setReadyMode('full');

      const activePages = pages && pages.length > 0 ? pages : [text || 'Audio recording'];
      const ranges = recomputeProportionalRanges(decoded.duration, activePages);
      const nextReady: Record<number, boolean> = {};
      ranges.forEach((r, idx) => {
        perPageBuffersRef.current[idx] = sliceAudioBuffer(ctx, decoded, r.start, r.end);
        nextReady[idx] = true;
      });
      setPageReadyMap(nextReady);
      const activeRange = ranges[Math.min(editorPageIdx, ranges.length - 1)];
      if (activeRange) {
        setPageStartSec(activeRange.start);
        setPageEndSec(activeRange.end);
      }
      setCutStartSec(0);
      setCutEndSec(Math.min(roundTenth(decoded.duration), 3));
      setPageAudioNotice(
        `Loaded "${file.name}" (${formatTimestamp(decoded.duration)}). Click anywhere on the waveform to listen, mark the exact spot, and fix only that part.`
      );
      void persistCurrentAudioToVault();
    } catch {
      setError('Could not decode that audio file. Please upload a valid WAV, MP3, or M4A recording.');
    } finally {
      setIsEditingPageAudio(false);
    }
  };

  const handlePlaySinglePage = async (pageIdx: number) => {
    if (!pages || !pages[pageIdx]) return;
    if (isLoading || isExporting || isEditingPageAudio) return;
    stopAudio();
    setError(null);
    setPageAudioNotice(null);

    try {
      const ctx = await ensureAudioContext();
      if (perPageBuffersRef.current[pageIdx]) {
        startBufferPlayback(ctx, perPageBuffersRef.current[pageIdx], eqRef.current, 0);
        return;
      }
      if (cachedRawBufferRef.current && pageRangesRef.current[pageIdx]) {
        const r = pageRangesRef.current[pageIdx];
        const sliced = sliceAudioBuffer(ctx, cachedRawBufferRef.current, r.start, r.end);
        startBufferPlayback(ctx, sliced, eqRef.current, 0);
        return;
      }
      setPageAudioNotice(`Click "Regenerate Page ${pageIdx + 1}" or load an existing WAV to listen to this page.`);
    } catch (err: any) {
      setError(err?.message || 'Unable to play page audio.');
    }
  };

  const handleRegenerateSinglePage = async (pageIdx: number) => {
    if (!pages || !pages[pageIdx]?.trim() || !selectedVoiceName) return;
    if (isLoading || isExporting || isEditingPageAudio) return;

    stopAudio();
    setError(null);
    setPageAudioNotice(null);
    setIsEditingPageAudio(true);

    try {
      const ctx = await ensureAudioContext();
      const controller = new AbortController();
      synthAbortRef.current = controller;

      const pageBuf = await synthesizeTextToBuffer(
        pages[pageIdx],
        ctx,
        selectedVoiceName,
        controller.signal
      );

      previousRawBufferRef.current = cachedRawBufferRef.current;
      setCanUndoAudioEdit(Boolean(cachedRawBufferRef.current));

      perPageBuffersRef.current[pageIdx] = pageBuf;
      setPageReadyMap((prev) => ({ ...prev, [pageIdx]: true }));

      if (cachedRawBufferRef.current) {
        const range = pageRangesRef.current[pageIdx] || { start: pageStartSec, end: pageEndSec };
        const start = Number.isFinite(pageStartSec) ? pageStartSec : range.start;
        const end = Number.isFinite(pageEndSec) ? pageEndSec : range.end;
        const spliced = spliceReplacementIntoBuffer(ctx, cachedRawBufferRef.current, start, end, pageBuf);
        cachedRawBufferRef.current = spliced;
        cachedKeyRef.current = currentFullKey;
        syncBufferMetrics(spliced);
        setReadyMode('full');

        const delta = pageBuf.duration + 0.2 - (end - start);
        const updatedEnd = Math.max(start, Math.round((end + delta) * 100) / 100);
        pageRangesRef.current = pageRangesRef.current.map((r, idx) => {
          if (idx === pageIdx) return { start, end: updatedEnd };
          if (idx > pageIdx) {
            return {
              start: Math.max(0, Math.round((r.start + delta) * 100) / 100),
              end: Math.max(0, Math.round((r.end + delta) * 100) / 100),
            };
          }
          return r;
        });
        setPageEndSec(updatedEnd);
        setPageAudioNotice(
          `Regenerated Page ${pageIdx + 1} (${pageBuf.duration.toFixed(1)}s) and spliced it cleanly into the full WAV.`
        );
      } else {
        const synced = syncBufferRangesFromPageBuffers(ctx, pages);
        if (synced) {
          setPageAudioNotice(
            `Regenerated Page ${pageIdx + 1}. All ${pages.length} pages are stitched and ready to download.`
          );
        } else {
          setPageAudioNotice(
            `Generated audio for Page ${pageIdx + 1} (${pageBuf.duration.toFixed(1)}s). Preview it or generate remaining pages / export.`
          );
        }
      }

      startBufferPlayback(ctx, pageBuf, eqRef.current, 0);
      void persistCurrentAudioToVault();
      onChangedPagesAudioUpdated?.([pageIdx]);
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setError(err?.message || `Failed to regenerate audio for Page ${pageIdx + 1}.`);
      }
    } finally {
      synthAbortRef.current = null;
      setProgressLabel('');
      setIsEditingPageAudio(false);
    }
  };

  const handleAutoUpdateChangedPagesAudio = async () => {
    if (!pages || pages.length === 0 || !selectedVoiceName || changedPageIndices.length === 0) {
      return;
    }
    if (isLoading || isExporting || isEditingPageAudio) return;

    stopAudio();
    setError(null);
    setPageAudioNotice(null);
    setIsEditingPageAudio(true);

    try {
      const ctx = await ensureAudioContext();
      const controller = new AbortController();
      synthAbortRef.current = controller;

      previousRawBufferRef.current = cachedRawBufferRef.current;
      setCanUndoAudioEdit(Boolean(cachedRawBufferRef.current));

      const targetIndices = changedPageIndices.filter(
        (idx) => idx >= 0 && idx < pages.length && Boolean(pages[idx]?.trim())
      );

      for (let i = 0; i < targetIndices.length; i++) {
        const pIdx = targetIndices[i];
        if (!isMountedRef.current || controller.signal.aborted) return;
        setProgressLabel(`Updating Page ${pIdx + 1} (${i + 1}/${targetIndices.length})`);
        const updatedBuf = await synthesizeTextToBuffer(
          pages[pIdx],
          ctx,
          selectedVoiceName,
          controller.signal
        );
        perPageBuffersRef.current[pIdx] = updatedBuf;
        setPageReadyMap((prev) => ({ ...prev, [pIdx]: true }));
      }

      if (!isMountedRef.current || controller.signal.aborted) return;

      // Re-stitch all pages preserving untouched saved pages, or synthesize any missing pages automatically
      const allPageBuffers: AudioBuffer[] = [];
      const nextRanges: Array<{ start: number; end: number }> = [];
      let cursor = 0;
      for (let p = 0; p < pages.length; p++) {
        const content = (pages[p] || '').trim();
        if (!content) continue;
        let buf = perPageBuffersRef.current[p];
        if (!buf) {
          setProgressLabel(`Building missing Page ${p + 1}/${pages.length}`);
          buf = await synthesizeTextToBuffer(content, ctx, selectedVoiceName, controller.signal);
          perPageBuffersRef.current[p] = buf;
          setPageReadyMap((prev) => ({ ...prev, [p]: true }));
        }
        allPageBuffers.push(buf);
        nextRanges.push({
          start: Math.round(cursor * 100) / 100,
          end: Math.round((cursor + buf.duration) * 100) / 100,
        });
        cursor += buf.duration + 0.14;
      }

      if (allPageBuffers.length > 0) {
        const stitched = concatenateAudioBuffers(ctx, allPageBuffers, 0.14);
        cachedRawBufferRef.current = stitched;
        cachedKeyRef.current = currentFullKey;
        pageRangesRef.current = nextRanges;
        syncBufferMetrics(stitched);
        setReadyMode('full');
        await persistCurrentAudioToVault();
        onChangedPagesAudioUpdated?.(targetIndices);
        setPageAudioNotice(
          `Auto-updated audio for ${targetIndices.map((i) => `Page ${i + 1}`).join(', ')} only, kept all other saved pages intact, and saved the stitched WAV (${stitched.duration.toFixed(1)}s).`
        );
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setError(err?.message || 'Failed to auto-update changed pages audio.');
      }
    } finally {
      synthAbortRef.current = null;
      setProgressLabel('');
      setIsEditingPageAudio(false);
    }
  };

  const handleUploadPageReplacementClip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !pages) return;

    stopAudio();
    setError(null);
    setPageAudioNotice(null);
    setIsEditingPageAudio(true);

    try {
      const ctx = await ensureAudioContext();
      const arr = await file.arrayBuffer();
      const clipBuf = await ctx.decodeAudioData(arr);

      previousRawBufferRef.current = cachedRawBufferRef.current;
      setCanUndoAudioEdit(Boolean(cachedRawBufferRef.current));

      perPageBuffersRef.current[editorPageIdx] = clipBuf;
      setPageReadyMap((prev) => ({ ...prev, [editorPageIdx]: true }));

      if (cachedRawBufferRef.current) {
        const start = Number.isFinite(pageStartSec) ? pageStartSec : 0;
        const end = Number.isFinite(pageEndSec) ? pageEndSec : start;
        const spliced = spliceReplacementIntoBuffer(ctx, cachedRawBufferRef.current, start, end, clipBuf);
        cachedRawBufferRef.current = spliced;
        cachedKeyRef.current = currentFullKey;
        syncBufferMetrics(spliced);
        setReadyMode('full');

        const delta = clipBuf.duration + 0.2 - (end - start);
        const updatedEnd = Math.max(start, Math.round((end + delta) * 100) / 100);
        pageRangesRef.current = pageRangesRef.current.map((r, idx) => {
          if (idx === editorPageIdx) return { start, end: updatedEnd };
          if (idx > editorPageIdx) {
            return {
              start: Math.max(0, Math.round((r.start + delta) * 100) / 100),
              end: Math.max(0, Math.round((r.end + delta) * 100) / 100),
            };
          }
          return r;
        });
        setPageEndSec(updatedEnd);
        setPageAudioNotice(
          `Replaced Page ${editorPageIdx + 1} with "${file.name}" (${clipBuf.duration.toFixed(1)}s) inside the full WAV.`
        );
      } else {
        setPageAudioNotice(
          `Attached "${file.name}" (${clipBuf.duration.toFixed(1)}s) as Page ${editorPageIdx + 1} audio.`
        );
      }
      startBufferPlayback(ctx, clipBuf, eqRef.current, 0);
      void persistCurrentAudioToVault();
      onChangedPagesAudioUpdated?.([editorPageIdx]);
    } catch {
      setError('Could not decode replacement audio clip.');
    } finally {
      setIsEditingPageAudio(false);
    }
  };

  const handleCutTimeRangeFromAudio = async () => {
    if (cutEndSec <= cutStartSec) {
      setError('Cut end time must be greater than cut start time.');
      return;
    }
    stopAudio();
    setError(null);
    setPageAudioNotice(null);

    try {
      const ctx = await ensureAudioContext();
      if (cachedRawBufferRef.current) {
        previousRawBufferRef.current = cachedRawBufferRef.current;
        setCanUndoAudioEdit(true);
        const trimmed = cutAudioSegment(ctx, cachedRawBufferRef.current, cutStartSec, cutEndSec);
        cachedRawBufferRef.current = trimmed;
        cachedKeyRef.current = currentFullKey;
        syncBufferMetrics(trimmed);
        setReadyMode('full');
        setPlayheadSec(Math.min(trimmed.duration, cutStartSec));
        setCutEndSec(Math.min(roundTenth(trimmed.duration), cutStartSec));

        const cutDur = Math.max(0, cutEndSec - cutStartSec - 0.06);
        const nextEnd = Math.max(pageStartSec, Math.round((pageEndSec - cutDur) * 100) / 100);
        setPageEndSec(nextEnd);
        if (perPageBuffersRef.current[editorPageIdx] && nextEnd > pageStartSec) {
          perPageBuffersRef.current[editorPageIdx] = sliceAudioBuffer(
            ctx,
            trimmed,
            pageStartSec,
            nextEnd
          );
        }
        setPageAudioNotice(
          `Cut ${(cutEndSec - cutStartSec).toFixed(2)}s (${formatTimestamp(cutStartSec)}–${formatTimestamp(cutEndSec)}) out of the WAV. Everything else stayed untouched.`
        );
      } else if (perPageBuffersRef.current[editorPageIdx]) {
        const curPageBuf = perPageBuffersRef.current[editorPageIdx];
        const trimmedPage = cutAudioSegment(ctx, curPageBuf, cutStartSec, cutEndSec);
        perPageBuffersRef.current[editorPageIdx] = trimmedPage;
        setPageAudioNotice(
          `Cut ${(cutEndSec - cutStartSec).toFixed(2)}s out of Page ${editorPageIdx + 1} audio.`
        );
      }
      void persistCurrentAudioToVault();
    } catch {
      setError('Could not trim that audio segment.');
    }
  };

  const handleSeekWaveform = async (targetSec: number, autoPlay = true) => {
    const buf = cachedRawBufferRef.current;
    if (!buf) return;
    const clamped = Math.max(0, Math.min(buf.duration, targetSec));
    setPlayheadSec(clamped);
    if (!autoPlay) return;
    setError(null);
    try {
      const ctx = await ensureAudioContext();
      startBufferPlayback(ctx, buf, eqRef.current, clamped, 0);
    } catch (err: any) {
      setError(err?.message || 'Unable to start playback at that position.');
    }
  };

  const handleWaveformClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = waveformContainerRef.current;
    const buf = cachedRawBufferRef.current;
    if (!el || !buf || buf.duration <= 0) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    void handleSeekWaveform(ratio * buf.duration, true);
  };

  const handleMarkSpotStart = () => {
    const start = roundTenth(playheadSec);
    setCutStartSec(start);
    if (cutEndSec < start) {
      setCutEndSec(Math.min(roundTenth(baseWavDuration), roundTenth(start + 2)));
    }
  };

  const handleMarkSpotEnd = () => {
    const end = roundTenth(playheadSec);
    if (end < cutStartSec) {
      setCutEndSec(cutStartSec);
      setCutStartSec(end);
    } else {
      setCutEndSec(end);
    }
  };

  const handleAutoFindSpotInWav = async () => {
    const buf = cachedRawBufferRef.current;
    const needle = spotFindQuery.trim();
    if (!buf || !needle) return;
    setError(null);

    const activePages = pages && pages.length > 0 ? pages : text.trim() ? [text] : [];
    if (activePages.length === 0) {
      setError('Add or load the handout text in Step 1 so the app can locate that phrase in the WAV automatically.');
      return;
    }

    const ranges =
      pageRangesRef.current.length === activePages.length
        ? pageRangesRef.current
        : recomputeProportionalRanges(buf.duration, activePages);

    const qLower = needle.toLowerCase();
    const matches: Array<{ pageIdx: number; startSec: number; endSec: number }> = [];

    activePages.forEach((pageContent, pIdx) => {
      const lower = pageContent.toLowerCase();
      const range = ranges[pIdx];
      if (!range || pageContent.length === 0) return;
      const pageDur = Math.max(0.2, range.end - range.start);
      let searchFrom = 0;
      while (searchFrom < lower.length) {
        const idx = lower.indexOf(qLower, searchFrom);
        if (idx === -1) break;
        const fracStart = idx / Math.max(1, pageContent.length);
        const fracEnd = (idx + needle.length) / Math.max(1, pageContent.length);
        const estStart = range.start + fracStart * pageDur;
        const estEnd = Math.max(estStart + 0.35, range.start + fracEnd * pageDur);
        matches.push({ pageIdx: pIdx, startSec: estStart, endSec: Math.min(buf.duration, estEnd) });
        searchFrom = idx + needle.length;
      }
    });

    if (matches.length === 0) {
      setError(`Could not find "${needle}" in the handout text.`);
      return;
    }

    let pickIdx = 0;
    if (spotFindCursorRef.current.query === qLower) {
      pickIdx = (spotFindCursorRef.current.index + 1) % matches.length;
    }
    spotFindCursorRef.current = { query: qLower, index: pickIdx };

    const hit = matches[pickIdx];
    const snappedStart = snapTimeToNearestPause(buf, Math.max(0, hit.startSec - 0.12), 0.55);
    const snappedEnd = Math.max(
      roundTenth(snappedStart + 0.3),
      snapTimeToNearestPause(buf, Math.min(buf.duration, hit.endSec + 0.12), 0.55)
    );

    setCutStartSec(snappedStart);
    setCutEndSec(Math.min(roundTenth(buf.duration), snappedEnd));
    setPlayheadSec(snappedStart);
    setPageAudioNotice(
      `Auto-found "${needle}" (${pickIdx + 1}/${matches.length}, Page ${hit.pageIdx + 1}) at ${formatTimestamp(snappedStart)}–${formatTimestamp(snappedEnd)} snapped to speech pauses. Playing that spot now — nudge Start/End if needed.`
    );

    stopAudio();
    try {
      const ctx = await ensureAudioContext();
      const slice = sliceAudioBuffer(ctx, buf, snappedStart, Math.min(buf.duration, snappedEnd));
      startBufferPlayback(ctx, slice, eqRef.current, 0, snappedStart);
    } catch {
      // Ignore autoplay restriction
    }
  };

  const handlePlaySelectedSpot = async () => {
    const buf = cachedRawBufferRef.current;
    if (!buf || isLoading || isEditingPageAudio || isFixingSpot) return;
    const start = Math.max(0, Math.min(buf.duration, cutStartSec));
    const end = Math.max(start, Math.min(buf.duration, cutEndSec));
    if (end - start < 0.05) {
      await handleSeekWaveform(start, true);
      return;
    }
    stopAudio();
    setError(null);
    try {
      const ctx = await ensureAudioContext();
      const slice = sliceAudioBuffer(ctx, buf, start, end);
      setPlayheadSec(start);
      startBufferPlayback(ctx, slice, eqRef.current, 0, start);
    } catch (err: any) {
      setError(err?.message || 'Unable to play selected spot.');
    }
  };

  const handlePreviewSpotContext = async (customStart?: number, customEnd?: number) => {
    const buf = cachedRawBufferRef.current;
    if (!buf || isLoading) return;
    const start = Math.max(0, Math.min(buf.duration, customStart ?? cutStartSec));
    const end = Math.max(start, Math.min(buf.duration, customEnd ?? cutEndSec));
    const contextStart = Math.max(0, start - 2);
    const contextEnd = Math.min(buf.duration, end + 2);
    stopAudio();
    setError(null);
    try {
      const ctx = await ensureAudioContext();
      const slice = sliceAudioBuffer(ctx, buf, contextStart, contextEnd);
      setPlayheadSec(contextStart);
      startBufferPlayback(ctx, slice, eqRef.current, 0, contextStart);
    } catch (err: any) {
      setError(err?.message || 'Unable to preview audio around this spot.');
    }
  };

  const applySpotSpliceToWav = async (
    ctx: AudioContext,
    rawPatchBuffer: AudioBuffer,
    description: string
  ) => {
    const fullBuf = cachedRawBufferRef.current;
    if (!fullBuf) return;

    previousRawBufferRef.current = fullBuf;
    setCanUndoAudioEdit(true);

    const start = Math.max(0, Math.min(fullBuf.duration, cutStartSec));
    const end = Math.max(start, Math.min(fullBuf.duration, cutEndSec));
    const isInsert = end - start < 0.05;

    const trimmedPatch = trimSilenceEdges(ctx, rawPatchBuffer, 0.006, 0.025);
    const spliced = spliceReplacementIntoBuffer(
      ctx,
      fullBuf,
      start,
      end,
      trimmedPatch,
      0.03,
      false
    );

    const delta = spliced.duration - fullBuf.duration;
    if (pageRangesRef.current.length > 0) {
      const updatedRanges = pageRangesRef.current.map((r) => {
        if (r.end <= start) return r;
        if (r.start >= end) {
          return {
            start: Math.max(0, roundTenth(r.start + delta)),
            end: Math.max(0, roundTenth(r.end + delta)),
          };
        }
        return {
          start: r.start,
          end: Math.max(r.start, roundTenth(r.end + delta)),
        };
      });
      pageRangesRef.current = updatedRanges;
      updatedRanges.forEach((r, idx) => {
        if (r.end > r.start && r.end <= spliced.duration + 0.05) {
          perPageBuffersRef.current[idx] = sliceAudioBuffer(
            ctx,
            spliced,
            r.start,
            Math.min(spliced.duration, r.end)
          );
        }
      });
      const activeRange = updatedRanges[editorPageIdx];
      if (activeRange) {
        setPageStartSec(activeRange.start);
        setPageEndSec(activeRange.end);
      }
    }

    cachedRawBufferRef.current = spliced;
    cachedKeyRef.current = currentFullKey;
    syncBufferMetrics(spliced);
    setReadyMode('full');

    const newSpotStart = roundTenth(start);
    const newSpotEnd = Math.min(
      roundTenth(spliced.duration),
      roundTenth(start + trimmedPatch.duration)
    );
    setCutStartSec(newSpotStart);
    setCutEndSec(newSpotEnd);

    setPageAudioNotice(
      `${isInsert ? 'Inserted' : 'Patched'} ${description} at ${formatTimestamp(newSpotStart)}–${formatTimestamp(newSpotEnd)} (${trimmedPatch.duration.toFixed(1)}s). The rest of your previous WAV is untouched — playing around the fix now.`
    );

    void persistCurrentAudioToVault();
    await handlePreviewSpotContext(newSpotStart, newSpotEnd);
  };

  const handleFixSpotWithAiVoice = async () => {
    const phrase = spotReplacementText.trim();
    if (!cachedRawBufferRef.current) {
      setError('Load a previous WAV or generate audio first before fixing a spot.');
      return;
    }
    if (!phrase) {
      setError('Type the corrected word, date, or sentence you want in this spot.');
      return;
    }
    if (!selectedVoiceName) {
      setError('Select a voice first.');
      return;
    }
    if (isLoading || isExporting || isEditingPageAudio || isFixingSpot) return;

    stopAudio();
    setError(null);
    setPageAudioNotice(null);
    setIsFixingSpot(true);

    try {
      const ctx = await ensureAudioContext();
      const controller = new AbortController();
      synthAbortRef.current = controller;

      const patchBuf = await synthesizeTextToBuffer(
        phrase,
        ctx,
        selectedVoiceName,
        controller.signal
      );

      if (!isMountedRef.current || controller.signal.aborted) return;
      await applySpotSpliceToWav(ctx, patchBuf, `"${phrase.slice(0, 48)}${phrase.length > 48 ? '…' : ''}"`);
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setError(err?.message || 'Could not generate replacement audio for that spot.');
      }
    } finally {
      synthAbortRef.current = null;
      setProgressLabel('');
      setIsFixingSpot(false);
    }
  };

  const handleReplaceSpotWithClip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !cachedRawBufferRef.current) return;

    stopAudio();
    setError(null);
    setPageAudioNotice(null);
    setIsFixingSpot(true);

    try {
      const ctx = await ensureAudioContext();
      const arr = await file.arrayBuffer();
      const clipBuf = await ctx.decodeAudioData(arr);
      await applySpotSpliceToWav(ctx, clipBuf, `clip "${file.name}"`);
    } catch {
      setError('Could not decode that audio clip. Please upload a valid WAV, MP3, or M4A file.');
    } finally {
      setIsFixingSpot(false);
    }
  };

  const handleDownloadPatchedWav = async () => {
    const buf = cachedRawBufferRef.current;
    if (!buf || isExporting) return;
    setError(null);
    setIsExporting(true);
    try {
      const wavBlob = await renderTunedAudioToWavBlob(buf, eqRef.current);
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement('a');
      const timestamp = new Date().toISOString().slice(0, 10);
      const baseSlug = (loadedWavName || `${selectedVoiceName || 'handout'}-audio`)
        .replace(/\.[^.]+$/, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'handout-audio';
      a.href = url;
      a.download = `${baseSlug}-fixed-${timestamp}.wav`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err: any) {
      setError(err?.message || 'Could not export the fixed WAV file.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleUndoAudioEdit = () => {
    if (!previousRawBufferRef.current) return;
    stopAudio();
    const restored = previousRawBufferRef.current;
    previousRawBufferRef.current = null;
    cachedRawBufferRef.current = restored;
    syncBufferMetrics(restored);
    setCanUndoAudioEdit(false);
    if (pages && pages.length > 0) {
      recomputeProportionalRanges(restored.duration, pages);
    }
    setPageAudioNotice('Restored previous WAV audio before your last edit.');
    void persistCurrentAudioToVault();
  };

  const handleExportSinglePageWav = async (pageIdx: number) => {
    if (!perPageBuffersRef.current[pageIdx]) return;
    setError(null);
    setIsExporting(true);
    try {
      const wavBlob = await renderTunedAudioToWavBlob(
        perPageBuffersRef.current[pageIdx],
        eqRef.current
      );
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `page-${pageIdx + 1}-${selectedVoiceName.toLowerCase()}.wav`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError(`Could not export Page ${pageIdx + 1} WAV.`);
    } finally {
      setIsExporting(false);
    }
  };

  const getOrSynthesizeRawBuffer = async (options?: {
    sampleOnly?: boolean;
    voiceOverride?: string;
  }): Promise<{
    ctx: AudioContext;
    buffer: AudioBuffer;
  } | null> => {
    const voiceToUse = options?.voiceOverride || selectedVoiceName;
    const sampleOnly = Boolean(options?.sampleOnly);
    const trimmedText = text.trim().slice(0, MAX_DOCUMENT_CHARS);
    const trimmedStyle = styleDirection.trim().slice(0, 220);
    if (!trimmedText || !voiceToUse) return null;

    const ctx = await ensureAudioContext();
    const cacheKey = `${voiceToUse}|${language}|${hmongPhoneticAssist ? '1' : '0'}|${trimmedText}|${trimmedStyle}`;

    if (
      !sampleOnly &&
      changedPageIndices.length === 0 &&
      cachedKeyRef.current === cacheKey &&
      cachedRawBufferRef.current
    ) {
      return { ctx, buffer: cachedRawBufferRef.current };
    }

    // If multi-page mode is active and full recording requested, synthesize per-page and reuse saved untouched pages automatically
    if (!sampleOnly && pages && pages.length > 1) {
      const controller = new AbortController();
      synthAbortRef.current = controller;
      const pageBuffers: AudioBuffer[] = [];
      const ranges: Array<{ start: number; end: number }> = [];
      const changedSet = new Set(changedPageIndices);
      const refreshedPages: number[] = [];
      let cursor = 0;

      for (let p = 0; p < pages.length; p++) {
        if (!isMountedRef.current || controller.signal.aborted) return null;
        const pageContent = (pages[p] || '').trim();
        if (!pageContent) continue;

        let pageBuf = changedSet.has(p) ? undefined : perPageBuffersRef.current[p];
        if (!pageBuf) {
          setProgressLabel(
            changedSet.has(p) ? `Updating Page ${p + 1}/${pages.length}` : `Page ${p + 1}/${pages.length}`
          );
          pageBuf = await synthesizeTextToBuffer(pageContent, ctx, voiceToUse, controller.signal);
          perPageBuffersRef.current[p] = pageBuf;
          setPageReadyMap((prev) => ({ ...prev, [p]: true }));
          if (changedSet.has(p)) refreshedPages.push(p);
        }
        pageBuffers.push(pageBuf);
        ranges.push({
          start: Math.round(cursor * 100) / 100,
          end: Math.round((cursor + pageBuf.duration) * 100) / 100,
        });
        cursor += pageBuf.duration + 0.14;
      }

      if (!isMountedRef.current || controller.signal.aborted || pageBuffers.length === 0) return null;
      const combined = concatenateAudioBuffers(ctx, pageBuffers, 0.14);
      pageRangesRef.current = ranges;
      cachedKeyRef.current = cacheKey;
      cachedRawBufferRef.current = combined;
      syncBufferMetrics(combined);
      if (voiceToUse === selectedVoiceName) {
        setReadyMode('full');
      }
      void persistCurrentAudioToVault();
      if (refreshedPages.length > 0) {
        onChangedPagesAudioUpdated?.(refreshedPages);
      }
      return { ctx, buffer: combined };
    }

    const allChunks = splitTextIntoChunks(trimmedText, 900);
    const targetChunks = sampleOnly && allChunks.length > 1 ? allChunks.slice(0, 1) : allChunks;

    if (
      sampleOnly &&
      allChunks.length > 1 &&
      cachedSampleKeyRef.current === cacheKey &&
      cachedSampleBufferRef.current
    ) {
      return { ctx, buffer: cachedSampleBufferRef.current };
    }

    const controller = new AbortController();
    synthAbortRef.current = controller;
    const buffers: AudioBuffer[] = [];

    for (let i = 0; i < targetChunks.length; i++) {
      if (!isMountedRef.current || controller.signal.aborted) return null;

      if (
        !sampleOnly &&
        i === 0 &&
        allChunks.length > 1 &&
        cachedSampleKeyRef.current === cacheKey &&
        cachedSampleBufferRef.current
      ) {
        buffers.push(cachedSampleBufferRef.current);
        continue;
      }

      if (targetChunks.length > 1) {
        setProgressLabel(`${i + 1}/${targetChunks.length}`);
      } else {
        setProgressLabel('');
      }

      const decoded = await synthesizeTextToBuffer(
        targetChunks[i],
        ctx,
        voiceToUse,
        controller.signal
      );

      buffers.push(decoded);

      if (i === 0 && allChunks.length > 1 && isMountedRef.current) {
        cachedSampleKeyRef.current = cacheKey;
        cachedSampleBufferRef.current = decoded;
        if (voiceToUse === selectedVoiceName) {
          setReadyMode((prev) => (prev === 'full' ? 'full' : 'sample'));
        }
      }
    }

    if (!isMountedRef.current || controller.signal.aborted) return null;
    const combined = concatenateAudioBuffers(ctx, buffers);

    if (sampleOnly && allChunks.length > 1) {
      cachedSampleKeyRef.current = cacheKey;
      cachedSampleBufferRef.current = combined;
      if (voiceToUse === selectedVoiceName) {
        setReadyMode((prev) => (prev === 'full' ? 'full' : 'sample'));
      }
    } else {
      cachedKeyRef.current = cacheKey;
      cachedRawBufferRef.current = combined;
      syncBufferMetrics(combined);
      if (pages && pages.length === 1) {
        perPageBuffersRef.current[0] = combined;
        pageRangesRef.current = [{ start: 0, end: Math.round(combined.duration * 100) / 100 }];
        setPageReadyMap({ 0: true });
      }
      if (voiceToUse === selectedVoiceName) {
        setReadyMode('full');
      }
      void persistCurrentAudioToVault();
    }

    return { ctx, buffer: combined };
  };

  const handlePlay = async (
    e?: React.MouseEvent,
    options?: { sampleOnly?: boolean; voiceOverride?: string }
  ) => {
    if (e) e.stopPropagation();
    if (isLoading || isExporting || isEditingPageAudio) return;

    if (isPlaying && !options?.voiceOverride) {
      stopAudio();
      return;
    }

    const voiceToUse = options?.voiceOverride || selectedVoiceName;
    if (!text.trim() || !voiceToUse) return;

    setError(null);
    setIsLoading(true);

    try {
      const result = await getOrSynthesizeRawBuffer(options);
      if (!result || !isMountedRef.current) return;
      startBufferPlayback(result.ctx, result.buffer, eqRef.current, 0);
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      console.error('TTS Error:', err);
      if (isMountedRef.current) {
        setError(err?.message || 'Failed to generate speech. Please try again.');
      }
    } finally {
      synthAbortRef.current = null;
      if (isMountedRef.current) {
        setIsLoading(false);
        setProgressLabel('');
      }
    }
  };

  const handleExportWav = async () => {
    if (isLoading || isExporting || isEditingPageAudio || !text.trim() || !selectedVoiceName) return;
    setError(null);
    setIsExporting(true);

    try {
      const result =
        cachedRawBufferRef.current && cachedKeyRef.current === currentFullKey
          ? { ctx: await ensureAudioContext(), buffer: cachedRawBufferRef.current }
          : await getOrSynthesizeRawBuffer({ sampleOnly: false });
      if (!result || !isMountedRef.current) return;

      const wavBlob = await renderTunedAudioToWavBlob(result.buffer, eqRef.current);
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement('a');
      const timestamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `${selectedVoiceName.toLowerCase()}-reading-${timestamp}.wav`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      console.error('Export WAV Error:', err);
      if (isMountedRef.current) {
        setError(err?.message || 'Failed to export WAV audio.');
      }
    } finally {
      synthAbortRef.current = null;
      if (isMountedRef.current) {
        setIsExporting(false);
        setProgressLabel('');
      }
    }
  };

  const handleExportProfile = () => {
    const profile = {
      version: 1,
      baseVoice: selectedVoiceName,
      styleDirection,
      eq,
    };
    const blob = new Blob([JSON.stringify(profile, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(selectedVoiceName || 'voice').toLowerCase()}-personal-voice.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImportProfile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || file.size > 64 * 1024) {
      setError('Invalid voice profile file.');
      return;
    }

    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);

      const targetVoice =
        typeof parsed?.baseVoice === 'string'
          ? parsed.baseVoice
          : typeof parsed?.voiceName === 'string'
          ? parsed.voiceName
          : '';
      if (targetVoice) {
        const match = voiceList.find((v) => v.name === targetVoice);
        if (match) {
          stopAudio();
          onSelectVoice(match.name);
        }
      }

      if (typeof parsed?.styleDirection === 'string') {
        onStyleDirectionChange?.(parsed.styleDirection.slice(0, 220));
      }

      if (parsed?.eq && typeof parsed.eq === 'object') {
        onEqChange({
          bass: clampVal(parsed.eq.bass, -12, 12, 0),
          warmth: clampVal(parsed.eq.warmth, -12, 12, 0),
          presence: clampVal(parsed.eq.presence, -12, 12, 0),
          clarity: clampVal(parsed.eq.clarity, -12, 12, 0),
          air: clampVal(parsed.eq.air, -12, 12, 0),
          pitchShift: clampVal(parsed.eq.pitchShift, -6, 6, 0),
          speed: clampVal(parsed.eq.speed, 0.75, 1.35, 1.0),
        });
      }
      setError(null);
    } catch {
      setError('Could not read voice profile JSON.');
    }
  };

  const updateEqField = (key: keyof VoiceEqSettings, value: number) => {
    onEqChange({ ...eq, [key]: value });
  };

  const isUsingAiPreset =
    suggestedEq &&
    EQ_BANDS.every((b) => Math.abs(eq[b.key] - suggestedEq[b.key]) < 0.05) &&
    Math.abs(eq.pitchShift - suggestedEq.pitchShift) < 0.05 &&
    Math.abs(eq.speed - suggestedEq.speed) < 0.01;

  const isFlat =
    EQ_BANDS.every((b) => Math.abs(eq[b.key]) < 0.05) &&
    Math.abs(eq.pitchShift) < 0.05 &&
    Math.abs(eq.speed - 1.0) < 0.01;

  const recommendedNames = new Set(voices.map((v) => v.name));
  const otherVoices = voiceList.filter((v) => !recommendedNames.has(v.name));

  return (
    <div className="w-full bg-zinc-50 dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-700 overflow-hidden">
      {/* Header / Google Voice Selector, Listen & Accept WAV */}
      <div className="p-3.5 space-y-2.5 bg-white dark:bg-zinc-800 border-b border-zinc-100 dark:border-zinc-700">
        <div className="flex flex-wrap gap-2.5 items-center justify-between">
          <div className="relative group w-full sm:w-auto flex-1 min-w-[160px]">
            <select
              value={selectedVoiceName}
              onChange={(e) => {
                const nextVoice = e.target.value;
                stopAudio();
                onSelectVoice(nextVoice);
                if (autoListenOnSwitch && text.trim()) {
                  window.setTimeout(() => {
                    handlePlay(undefined, {
                      sampleOnly: totalChunksCount > 1,
                      voiceOverride: nextVoice,
                    });
                  }, 50);
                }
              }}
              className="appearance-none w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 py-2 pl-3 pr-9 rounded-lg text-sm font-medium focus:outline-none focus:ring-2 focus:ring-zinc-200 dark:focus:ring-zinc-600 cursor-pointer transition-all hover:bg-zinc-100 dark:hover:bg-zinc-800"
              disabled={isLoading || isExporting}
              aria-label="Select Google voice"
            >
              {voices.length > 0 && otherVoices.length > 0 ? (
                <>
                  <optgroup label="Recommended Matches">
                    {voices.map((voice) => (
                      <option key={voice.name} value={voice.name}>
                        {voice.name} ({voice.analysis.gender})
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="All Google Library Voices">
                    {otherVoices.map((voice) => (
                      <option key={voice.name} value={voice.name}>
                        {voice.name} ({voice.analysis.gender})
                      </option>
                    ))}
                  </optgroup>
                </>
              ) : (
                voiceList.map((voice) => (
                  <option key={voice.name} value={voice.name}>
                    {voice.name} ({voice.analysis.gender})
                  </option>
                ))
              )}
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-zinc-400">
              <ChevronDown size={14} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {totalChunksCount > 1 && (
              <button
                type="button"
                onClick={(e) => handlePlay(e, { sampleOnly: true })}
                disabled={isLoading || isExporting || !text.trim()}
                className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border border-zinc-200 dark:border-zinc-600 bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                title="Listen to the opening section first to audition this Google voice"
              >
                <Play size={13} className="fill-current" />
                <span>Preview Voice</span>
              </button>
            )}

            <button
              type="button"
              onClick={(e) => handlePlay(e, { sampleOnly: false })}
              disabled={isLoading || isExporting || !text.trim()}
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 active:scale-95 ${
                isPlaying
                  ? 'bg-zinc-100 dark:bg-zinc-700 text-zinc-900 dark:text-white border border-zinc-200 dark:border-zinc-600 hover:bg-zinc-200 dark:hover:bg-zinc-600'
                  : 'bg-zinc-900 dark:bg-indigo-600 text-white hover:bg-zinc-800 dark:hover:bg-indigo-500 shadow-md'
              } ${isLoading || isExporting || !text.trim() ? 'cursor-not-allowed opacity-60' : ''}`}
            >
              {isLoading ? (
                <Loader2 size={15} className="animate-spin" />
              ) : isPlaying ? (
                <Square size={15} className="fill-current" />
              ) : (
                <Play size={15} className="fill-current" />
              )}
              <span>
                {isLoading
                  ? progressLabel
                    ? `Reading ${progressLabel}…`
                    : 'Generating…'
                  : isPlaying
                  ? 'Stop'
                  : totalChunksCount > 1
                  ? 'Read Full Doc'
                  : 'Listen'}
              </span>
            </button>

            {(isLoading || isExporting) && (
              <button
                type="button"
                onClick={cancelSynthesis}
                className="flex items-center justify-center gap-1 px-3 py-2 rounded-full text-xs font-semibold border border-zinc-200 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors"
                title="Cancel reading"
              >
                <X size={13} />
                <span>Cancel</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleExportWav}
              disabled={isLoading || isExporting || !text.trim()}
              className={`flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                readyMode !== 'none'
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm'
                  : 'border border-zinc-200 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700'
              }`}
              title="Download spoken WAV audio with your current EQ, pitch, and pace"
            >
              {isExporting ? (
                <Loader2 size={15} className="animate-spin" />
              ) : readyMode !== 'none' ? (
                <CheckCircle2 size={15} />
              ) : (
                <Download size={15} />
              )}
              <span>
                {isExporting
                  ? progressLabel
                    ? `Saving ${progressLabel}…`
                    : 'Saving WAV…'
                  : readyMode === 'full'
                  ? 'Accept & Download WAV'
                  : readyMode === 'sample'
                  ? 'Accept & Download Full WAV'
                  : 'Export WAV'}
              </span>
            </button>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={autoListenOnSwitch}
            onChange={(e) => setAutoListenOnSwitch(e.target.checked)}
            className="rounded border-zinc-300 dark:border-zinc-600 text-indigo-600 focus:ring-indigo-500"
          />
          <span>Auto-listen on its own when switching Google voices</span>
        </label>
      </div>

      {/* Visualizer Strip */}
      <div
        className={`h-16 relative flex items-center justify-center bg-zinc-50 dark:bg-zinc-900 overflow-hidden ${
          isLoading || isExporting ? 'cursor-not-allowed' : 'cursor-pointer'
        }`}
        onClick={(e) => handlePlay(e, { sampleOnly: readyMode === 'sample' && totalChunksCount > 1 })}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handlePlay(undefined, { sampleOnly: readyMode === 'sample' && totalChunksCount > 1 });
          }
        }}
        aria-label={isPlaying ? 'Stop audio preview' : 'Play audio preview'}
      >
        <div
          className="absolute inset-0 opacity-[0.05] dark:opacity-[0.1]"
          style={{
            backgroundImage: 'radial-gradient(currentColor 1px, transparent 1px)',
            backgroundSize: '8px 8px',
          }}
        ></div>

        <div className="w-full h-full absolute inset-0 flex items-center justify-center pointer-events-none">
          {isPlaying ? (
            <div className="w-full h-full opacity-80">
              <AudioVisualizer
                isPlaying={true}
                color={
                  document.documentElement.classList.contains('dark') ? '#a5b4fc' : '#18181b'
                }
              />
            </div>
          ) : (
            <div className="flex items-center gap-2 text-zinc-400 dark:text-zinc-500 px-3 text-center">
              <Volume2 size={16} className="shrink-0" />
              <span className="text-xs font-medium">
                {readyMode === 'full'
                  ? 'Preview ready — click here to replay or click Accept & Download WAV'
                  : readyMode === 'sample'
                  ? 'Voice sample ready — replay sample or click Accept & Download Full WAV'
                  : 'Pick a Google voice and click Listen to hear it before downloading WAV'}
              </span>
            </div>
          )}
        </div>

        {error && (
          <div className="absolute inset-0 bg-zinc-50 dark:bg-zinc-900 flex items-center justify-center text-red-500 dark:text-red-400 gap-2 text-xs px-4 z-20">
            <AlertCircle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Accept & Download Confirmation Bar once previewed */}
      {readyMode !== 'none' && !error && (
        <div className="px-4 py-2.5 bg-emerald-50/70 dark:bg-emerald-950/25 border-t border-emerald-200/70 dark:border-emerald-900/40 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-emerald-800 dark:text-emerald-200">
            {readyMode === 'full'
              ? 'Liked how that sounded? Click Accept to download the WAV file immediately.'
              : 'Liked this Google voice? Click Accept to finish reading all sections and download the WAV.'}
          </span>
          <button
            type="button"
            onClick={handleExportWav}
            disabled={isLoading || isExporting}
            className="px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm"
          >
            <CheckCircle2 size={13} />
            <span>
              {readyMode === 'full' ? 'Accept & Download WAV' : 'Accept & Download Full WAV'}
            </span>
          </button>
        </div>
      )}

      {/* Equalizer & Vocal Shaping Console */}
      <div className="p-4 bg-white dark:bg-zinc-800/70 border-t border-zinc-200/80 dark:border-zinc-700/80 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders size={14} className="text-indigo-500 dark:text-indigo-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-200">
              Voice Equalizer
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {suggestedEq && (
              <button
                type="button"
                onClick={() => onEqChange(suggestedEq)}
                disabled={Boolean(isUsingAiPreset)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                  isUsingAiPreset
                    ? 'bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-300'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 hover:text-indigo-600 dark:hover:text-indigo-300'
                }`}
              >
                <Sparkles size={11} />
                <span>AI Match</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onEqChange(FLAT_EQ_SETTINGS)}
              disabled={isFlat}
              className="px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <RotateCcw size={11} />
              <span>Flat</span>
            </button>

            <span className="w-px h-4 bg-zinc-200 dark:bg-zinc-700 mx-0.5" aria-hidden="true" />

            <button
              type="button"
              onClick={handleExportProfile}
              className="px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
              title="Export this tuned voice preset as a JSON file"
            >
              <FileDown size={11} />
              <span>Export Voice</span>
            </button>

            <input
              ref={profileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportProfile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => profileInputRef.current?.click()}
              className="px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors"
              title="Load a previously exported voice JSON file"
            >
              <FileUp size={11} />
              <span>Import Voice</span>
            </button>
          </div>
        </div>

        {/* 5-Band EQ Sliders */}
        <div className="grid grid-cols-5 gap-2">
          {EQ_BANDS.map((band) => {
            const val = eq[band.key];
            return (
              <div
                key={band.key}
                className="flex flex-col items-center gap-1.5 py-2 px-1 rounded-lg bg-zinc-50 dark:bg-zinc-900/60"
              >
                <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
                  {band.label}
                </span>
                <div className="h-24 flex items-center justify-center">
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={val}
                    onChange={(e) => updateEqField(band.key, parseFloat(e.target.value))}
                    aria-label={`${band.label} ${band.freqLabel}`}
                    className="w-20 -rotate-90 accent-indigo-600 dark:accent-indigo-400 cursor-pointer"
                  />
                </div>
                <span className="text-[10px] font-mono tabular-nums text-zinc-900 dark:text-zinc-100 font-medium">
                  {formatDb(val)}
                </span>
                <span className="text-[10px] text-zinc-400 dark:text-zinc-500">
                  {band.freqLabel}
                </span>
              </div>
            );
          })}
        </div>

        {/* Pitch & Speed Sliders */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="eq-pitch-slider"
                className="font-medium text-zinc-600 dark:text-zinc-300"
              >
                Pitch Shift
              </label>
              <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100 font-semibold">
                {formatSemitones(eq.pitchShift)}
              </span>
            </div>
            <input
              id="eq-pitch-slider"
              type="range"
              min={-6}
              max={6}
              step={0.5}
              value={eq.pitchShift}
              onChange={(e) => updateEqField('pitchShift', parseFloat(e.target.value))}
              className="w-full accent-indigo-600 dark:accent-indigo-400 cursor-pointer"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="eq-speed-slider"
                className="font-medium text-zinc-600 dark:text-zinc-300"
              >
                Speaking Pace
              </label>
              <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100 font-semibold">
                {eq.speed.toFixed(2)}x
              </span>
            </div>
            <input
              id="eq-speed-slider"
              type="range"
              min={0.75}
              max={1.35}
              step={0.05}
              value={eq.speed}
              onChange={(e) => updateEqField('speed', parseFloat(e.target.value))}
              className="w-full accent-indigo-600 dark:accent-indigo-400 cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* WAV Spot-Fix & Page Audio Editor (fix one specific spot in a previous WAV without re-recording the whole file) */}
      <div className="p-4 bg-zinc-50 dark:bg-zinc-900/90 border-t border-zinc-200 dark:border-zinc-700 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowPageAudioEditor((prev) => !prev)}
            className="flex items-center gap-2 text-left"
          >
            <Scissors size={14} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-800 dark:text-zinc-100">
                WAV Spot-Fix &amp; Audio Editor
              </span>
              <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                Load a previous WAV, mark the exact spot that needs fixing, and patch only that word or sentence.
              </span>
            </div>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={baseWavInputRef}
              type="file"
              accept="audio/*,.wav,.mp3,.m4a"
              onChange={handleLoadExistingWav}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => baseWavInputRef.current?.click()}
              disabled={isEditingPageAudio || isFixingSpot || isLoading}
              className="px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5"
            >
              <Upload size={11} />
              <span>Load Previous WAV</span>
            </button>
            {canUndoAudioEdit && (
              <button
                type="button"
                onClick={handleUndoAudioEdit}
                className="px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1"
              >
                <Undo2 size={11} />
                <span>Undo Edit</span>
              </button>
            )}
            {baseWavDuration > 0 && (
              <button
                type="button"
                onClick={handleDownloadPatchedWav}
                disabled={isExporting || isFixingSpot || isEditingPageAudio}
                className="px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-semibold inline-flex items-center gap-1.5"
              >
                {isExporting ? <Loader2 size={11} className="animate-spin" /> : <Download size={11} />}
                <span>Download Fixed WAV</span>
              </button>
            )}
          </div>
        </div>

        {showPageAudioEditor && (
          <div className="space-y-3 pt-1">
            {/* Spot-Fix Timeline Card */}
            <div className="rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-3">
              {baseWavDuration <= 0 ? (
                <div className="rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-900/50 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-100">
                      No WAV loaded in the spot editor yet
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Upload a previous WAV file to fix one specific spot, or generate Full Audio above to edit it here.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => baseWavInputRef.current?.click()}
                    disabled={isEditingPageAudio || isLoading}
                    className="px-3 py-1.5 rounded-md bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Upload size={12} />
                    <span>Load Previous WAV</span>
                  </button>
                </div>
              ) : (
                <>
                  {/* Timeline Header & Live Timestamp */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileAudio size={13} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {loadedWavName || 'Active Handout WAV'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums">
                      <span className="text-zinc-600 dark:text-zinc-300">
                        Cursor <strong className="text-zinc-900 dark:text-white">{formatTimestamp(playheadSec)}</strong> / {formatTimestamp(baseWavDuration)}
                      </span>
                      <span className="text-indigo-700 dark:text-indigo-300 font-semibold">
                        {cutEndSec > cutStartSec + 0.04
                          ? `Spot ${formatTimestamp(cutStartSec)} – ${formatTimestamp(cutEndSec)} (${(cutEndSec - cutStartSec).toFixed(1)}s)`
                          : `Insert at ${formatTimestamp(cutStartSec)}`}
                      </span>
                    </div>
                  </div>

                  {/* Auto-Find Spot in WAV */}
                  <div className="flex flex-col sm:flex-row gap-1.5">
                    <div className="relative flex-1">
                      <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                      <input
                        type="text"
                        value={spotFindQuery}
                        onChange={(e) => setSpotFindQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && spotFindQuery.trim()) {
                            e.preventDefault();
                            void handleAutoFindSpotInWav();
                          }
                        }}
                        placeholder="Auto-find a word or phrase in this WAV (e.g. '2026' or 'Tuesday')…"
                        aria-label="Auto-find word or phrase inside WAV"
                        className="w-full pl-8 pr-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleAutoFindSpotInWav()}
                      disabled={!spotFindQuery.trim() || isFixingSpot || isEditingPageAudio}
                      className="px-2.5 py-1.5 rounded-md border border-indigo-300 dark:border-indigo-700 bg-indigo-50/80 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 disabled:opacity-45 text-indigo-800 dark:text-indigo-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <Search size={11} />
                      <span>Auto-Find Spot</span>
                    </button>
                  </div>

                  {/* Interactive Waveform Scrubber */}
                  <div className="space-y-1">
                    <div
                      ref={waveformContainerRef}
                      onClick={handleWaveformClick}
                      role="slider"
                      tabIndex={0}
                      aria-label="Audio waveform timeline — click anywhere to play from that second"
                      aria-valuemin={0}
                      aria-valuemax={Math.round(baseWavDuration * 10) / 10}
                      aria-valuenow={Math.round(playheadSec * 10) / 10}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowRight') {
                          e.preventDefault();
                          void handleSeekWaveform(playheadSec + 1, false);
                        } else if (e.key === 'ArrowLeft') {
                          e.preventDefault();
                          void handleSeekWaveform(playheadSec - 1, false);
                        } else if (e.key === ' ') {
                          e.preventDefault();
                          if (isPlaying) stopAudio();
                          else void handleSeekWaveform(playheadSec, true);
                        }
                      }}
                      className="relative h-20 w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/90 overflow-hidden cursor-pointer select-none px-1.5 flex items-center"
                    >
                      {/* Selected Spot Highlight Band */}
                      {baseWavDuration > 0 && (
                        <div
                          className="pointer-events-none absolute inset-y-0 bg-indigo-500/18 dark:bg-indigo-400/20 border-x-2 border-indigo-600 dark:border-indigo-400"
                          style={{
                            left: `${Math.min(100, Math.max(0, (cutStartSec / baseWavDuration) * 100))}%`,
                            width: `${Math.max(
                              0.4,
                              Math.min(100, ((Math.max(cutStartSec, cutEndSec) - cutStartSec) / baseWavDuration) * 100)
                            )}%`,
                          }}
                        />
                      )}

                      {/* Waveform Peak Bars */}
                      <div className="relative z-10 w-full h-14 flex items-center gap-[2px]">
                        {waveformPeaks.map((peak, idx) => {
                          const barTime = ((idx + 0.5) / Math.max(1, waveformPeaks.length)) * baseWavDuration;
                          const inSpot = barTime >= cutStartSec && barTime <= cutEndSec && cutEndSec > cutStartSec;
                          const passed = barTime <= playheadSec;
                          return (
                            <div
                              key={idx}
                              className={`flex-1 rounded-full transition-colors ${
                                inSpot
                                  ? 'bg-indigo-600 dark:bg-indigo-400'
                                  : passed
                                  ? 'bg-zinc-700 dark:bg-zinc-300'
                                  : 'bg-zinc-300 dark:bg-zinc-700'
                              }`}
                              style={{ height: `${Math.max(10, Math.round(peak * 100))}%` }}
                            />
                          );
                        })}
                      </div>

                      {/* Moving Playhead Cursor */}
                      {baseWavDuration > 0 && (
                        <div
                          className="pointer-events-none absolute inset-y-0 z-20 w-[2px] bg-emerald-600 dark:bg-emerald-400"
                          style={{
                            left: `${Math.min(100, Math.max(0, (playheadSec / baseWavDuration) * 100))}%`,
                          }}
                        />
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500 px-0.5">
                      <span>0:00.0</span>
                      <span>Click anywhere on the waveform to listen, then mark Start &amp; End of the spot</span>
                      <span>{formatTimestamp(baseWavDuration)}</span>
                    </div>
                  </div>

                  {/* Playback & Spot-Marking Toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (isPlaying) stopAudio();
                          else void handleSeekWaveform(playheadSec, true);
                        }}
                        disabled={isFixingSpot || isEditingPageAudio}
                        className="px-2.5 py-1 rounded-md bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white text-white dark:text-zinc-900 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        {isPlaying ? <Square size={10} className="fill-current" /> : <Play size={10} className="fill-current" />}
                        <span>{isPlaying ? 'Stop' : 'Play Here'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleMarkSpotStart}
                        className="px-2.5 py-1 rounded-md border border-indigo-300 dark:border-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-indigo-800 dark:text-indigo-200 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Flag size={10} />
                        <span>Mark Start</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleMarkSpotEnd}
                        className="px-2.5 py-1 rounded-md border border-indigo-300 dark:border-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-indigo-800 dark:text-indigo-200 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Flag size={10} />
                        <span>Mark End</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handlePlaySelectedSpot()}
                        disabled={isFixingSpot || isEditingPageAudio}
                        className="px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1"
                      >
                        <Play size={10} />
                        <span>Play Spot</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handlePreviewSpotContext()}
                        disabled={isFixingSpot || isEditingPageAudio}
                        className="px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1"
                      >
                        <Volume2 size={10} />
                        <span>Preview Around Spot</span>
                      </button>
                    </div>

                    {/* Precision Numeric Fine-Tune */}
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <label htmlFor="spot-start-sec" className="text-zinc-500 dark:text-zinc-400">
                        Start
                      </label>
                      <input
                        id="spot-start-sec"
                        type="number"
                        step="0.1"
                        min={0}
                        max={roundTenth(baseWavDuration)}
                        value={cutStartSec}
                        onChange={(e) => {
                          const v = Math.min(baseWavDuration, Math.max(0, parseFloat(e.target.value) || 0));
                          setCutStartSec(roundTenth(v));
                        }}
                        className="w-16 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-1.5 py-1 font-mono tabular-nums text-zinc-900 dark:text-zinc-100"
                      />
                      <span className="text-zinc-400">–</span>
                      <label htmlFor="spot-end-sec" className="text-zinc-500 dark:text-zinc-400">
                        End
                      </label>
                      <input
                        id="spot-end-sec"
                        type="number"
                        step="0.1"
                        min={0}
                        max={roundTenth(baseWavDuration)}
                        value={cutEndSec}
                        onChange={(e) => {
                          const v = Math.min(baseWavDuration, Math.max(0, parseFloat(e.target.value) || 0));
                          setCutEndSec(roundTenth(v));
                        }}
                        className="w-16 rounded border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-1.5 py-1 font-mono tabular-nums text-zinc-900 dark:text-zinc-100"
                      />
                      <span className="text-zinc-400">s</span>
                    </div>
                  </div>

                  {/* Targeted Replacement / Cut Action Bar */}
                  <div className="pt-2.5 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                    <label
                      htmlFor="spot-replacement-text"
                      className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300"
                    >
                      Fix only this marked spot ({cutEndSec > cutStartSec + 0.04 ? `${formatTimestamp(cutStartSec)} – ${formatTimestamp(cutEndSec)}` : `insert at ${formatTimestamp(cutStartSec)}`})
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        id="spot-replacement-text"
                        type="text"
                        value={spotReplacementText}
                        onChange={(e) => setSpotReplacementText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && spotReplacementText.trim()) {
                            e.preventDefault();
                            void handleFixSpotWithAiVoice();
                          }
                        }}
                        placeholder="Type only the corrected word, date, or sentence for this spot…"
                        className="flex-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleFixSpotWithAiVoice()}
                          disabled={isFixingSpot || isEditingPageAudio || isLoading || !spotReplacementText.trim()}
                          className="px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          {isFixingSpot ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                          <span>
                            {cutEndSec > cutStartSec + 0.04 ? 'Fix This Spot' : 'Insert at Spot'}
                          </span>
                        </button>

                        <input
                          ref={spotClipInputRef}
                          type="file"
                          accept="audio/*,.wav,.mp3,.m4a"
                          onChange={handleReplaceSpotWithClip}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => spotClipInputRef.current?.click()}
                          disabled={isFixingSpot || isEditingPageAudio || isLoading}
                          className="px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1"
                        >
                          <FileAudio size={11} />
                          <span>Replace with Clip</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleCutTimeRangeFromAudio}
                          disabled={isFixingSpot || isEditingPageAudio || cutEndSec <= cutStartSec}
                          className="px-2.5 py-1.5 rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-900/50 disabled:opacity-40 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Scissors size={11} />
                          <span>Cut Spot</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {pageAudioNotice && (
                <p className="text-xs text-emerald-700 dark:text-emerald-400">
                  {pageAudioNotice}
                </p>
              )}
            </div>

            {/* Per-Page Audio Controls (when document has pages) */}
            {pages && pages.length > 0 && (
              <div className="space-y-3">
                {changedPageIndices.length > 0 && (
                  <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-amber-900 dark:text-amber-200">
                      <strong>
                        {changedPageIndices.length}{' '}
                        {changedPageIndices.length === 1 ? 'page changed' : 'pages changed'}
                      </strong>{' '}
                      ({changedPageIndices.map((i) => `Page ${i + 1}`).join(', ')}). Keep untouched pages&apos; saved audio and auto-regenerate only what changed:
                    </div>
                    <button
                      type="button"
                      onClick={handleAutoUpdateChangedPagesAudio}
                      disabled={isEditingPageAudio || isFixingSpot || isLoading || isExporting}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {isEditingPageAudio ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Sparkles size={12} />
                      )}
                      <span>
                        Auto-Update Changed {changedPageIndices.length === 1 ? 'Page' : 'Pages'} Only
                      </span>
                    </button>
                  </div>
                )}

                {/* Page Selector Chips */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mr-1">
                    Or Patch Whole Page:
                  </span>
                  {pages.map((_, idx) => {
                    const isUpdated = changedPageIndices.includes(idx);
                    const isActive = editorPageIdx === idx;
                    const isReady = Boolean(pageReadyMap[idx]);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setEditorPageIdx(idx)}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 ${
                          isActive
                            ? 'bg-zinc-900 dark:bg-indigo-600 border-zinc-900 dark:border-indigo-500 text-white'
                            : isUpdated
                            ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                            : 'bg-white dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100'
                        }`}
                      >
                        <span>Page {idx + 1}</span>
                        {isUpdated && (
                          <span className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-300">
                            Updated
                          </span>
                        )}
                        {isReady && !isActive && (
                          <span className="text-[10px] text-emerald-600 dark:text-emerald-400">●</span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Selected Page Controls */}
                <div className="rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-white">
                      Page {editorPageIdx + 1} of {pages.length}
                      {pageEndSec > pageStartSec && (
                        <span className="ml-2 font-mono font-normal text-[11px] text-zinc-500 dark:text-zinc-400">
                          ({formatTimestamp(pageStartSec)} – {formatTimestamp(pageEndSec)})
                        </span>
                      )}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handlePlaySinglePage(editorPageIdx)}
                        disabled={isEditingPageAudio || isFixingSpot || isLoading}
                        className="px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 text-xs font-medium text-zinc-800 dark:text-zinc-100 inline-flex items-center gap-1"
                      >
                        <Play size={11} />
                        <span>Play Page {editorPageIdx + 1}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRegenerateSinglePage(editorPageIdx)}
                        disabled={isEditingPageAudio || isFixingSpot || isLoading || !pages[editorPageIdx]?.trim()}
                        className="px-3 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1"
                      >
                        {isEditingPageAudio ? (
                          <Loader2 size={11} className="animate-spin" />
                        ) : (
                          <Sparkles size={11} />
                        )}
                        <span>
                          {cachedRawBufferRef.current
                            ? `Regenerate & Splice Page ${editorPageIdx + 1}`
                            : `Generate Page ${editorPageIdx + 1} Audio`}
                        </span>
                      </button>

                      <input
                        ref={pageClipInputRef}
                        type="file"
                        accept="audio/*,.wav,.mp3,.m4a"
                        onChange={handleUploadPageReplacementClip}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => pageClipInputRef.current?.click()}
                        disabled={isEditingPageAudio || isFixingSpot || isLoading}
                        className="px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1"
                      >
                        <FileAudio size={11} />
                        <span>Upload Clip for Page</span>
                      </button>

                      {perPageBuffersRef.current[editorPageIdx] && (
                        <button
                          type="button"
                          onClick={() => handleExportSinglePageWav(editorPageIdx)}
                          disabled={isExporting}
                          className="px-2.5 py-1 rounded-md border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Download size={11} />
                          <span>Page {editorPageIdx + 1} WAV</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {onUpdatePageText && (
                    <div className="space-y-1">
                      <label
                        htmlFor="page-audio-text-edit"
                        className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                      >
                        Page {editorPageIdx + 1} text (edit sentences here, then click Regenerate Page {editorPageIdx + 1})
                      </label>
                      <textarea
                        id="page-audio-text-edit"
                        value={pages[editorPageIdx] || ''}
                        onChange={(e) => onUpdatePageText(editorPageIdx, e.target.value)}
                        rows={3}
                        className="w-full rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 p-2.5 text-xs text-zinc-800 dark:text-zinc-200 leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default AiTtsPreview;