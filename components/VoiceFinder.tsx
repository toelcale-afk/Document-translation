/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  Loader2,
  X,
  ArrowRight,
  Wand2,
  Mic,
  Square,
  Upload,
  RotateCcw,
  Volume2,
} from 'lucide-react';
import { Voice, AiRecommendation } from '../types';
import { aiRequestHeaders } from '../utils/geminiKey';

interface VoiceFinderProps {
  voices: Voice[];
  initialMode?: FinderMode;
  onRecommendation: (rec: AiRecommendation | null) => void;
  onClose: () => void;
}

type FinderMode = 'describe' | 'match';

const MAX_RECORD_SECONDS = 20;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      if (!base64) reject(new Error('Failed to encode audio'));
      else resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read audio'));
    reader.readAsDataURL(blob);
  });
}

function getSupportedRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

const VoiceFinder: React.FC<VoiceFinderProps> = ({
  initialMode = 'describe',
  onRecommendation,
  onClose,
}) => {
  const [mode, setMode] = useState<FinderMode>(initialMode);
  const [query, setQuery] = useState('');
  const [matchNotes, setMatchNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Audio recording / upload state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioMimeType, setAudioMimeType] = useState<string>('');
  const [audioLabel, setAudioLabel] = useState<string>('');
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);

  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);

  // Clean up media stream & preview URL on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    };
  }, [audioPreviewUrl]);

  // Focus trap implementation
  useEffect(() => {
    if (mode === 'describe') {
      textAreaRef.current?.focus();
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }

      if (e.key !== 'Tab') return;
      if (!modalRef.current) return;

      const focusableElements = modalRef.current.querySelectorAll(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), audio, [tabindex]:not([tabindex="-1"])'
      );
      if (focusableElements.length === 0) return;
      const firstElement = focusableElements[0] as HTMLElement;
      const lastElement = focusableElements[focusableElements.length - 1] as HTMLElement;

      if (e.shiftKey) {
        if (document.activeElement === firstElement) {
          lastElement.focus();
          e.preventDefault();
        }
      } else {
        if (document.activeElement === lastElement) {
          firstElement.focus();
          e.preventDefault();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, mode]);

  const examples = [
    { label: 'Irish male', text: 'A high pitch male with a strong Irish accent.' },
    { label: 'Singaporean female', text: 'An energetic Singaporean female with a strong Singlish accent.' },
  ];

  const clearAudioSample = () => {
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    setAudioBlob(null);
    setAudioMimeType('');
    setAudioLabel('');
    setAudioPreviewUrl(null);
    setRecordSeconds(0);
    setError(null);
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const startRecording = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Microphone recording is not supported in this browser. Try uploading an audio file instead.');
      return;
    }

    try {
      clearAudioSample();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = getSupportedRecorderMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;

        const finalType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalType });
        if (blob.size < 256) {
          setError('Recording was too short. Please speak for at least 2 seconds.');
          return;
        }
        if (blob.size > MAX_UPLOAD_BYTES) {
          setError('Recording exceeded 5 MB limit. Please record a shorter clip.');
          return;
        }
        setAudioBlob(blob);
        setAudioMimeType(finalType);
        setAudioLabel('Microphone recording');
        setAudioPreviewUrl(URL.createObjectURL(blob));
      };

      recorder.start(250);
      setIsRecording(true);
      setRecordSeconds(0);

      const startedAt = Date.now();
      timerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
        setRecordSeconds(elapsed);
        if (elapsed >= MAX_RECORD_SECONDS) {
          stopRecording();
        }
      }, 250);
    } catch (err: any) {
      console.warn('Mic access failed:', err);
      setError('Microphone access was blocked or unavailable. You can upload an audio file instead.');
      setIsRecording(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > MAX_UPLOAD_BYTES) {
      setError('Audio file must be 5 MB or smaller.');
      return;
    }

    const guessedType =
      file.type ||
      (file.name.endsWith('.wav')
        ? 'audio/wav'
        : file.name.endsWith('.mp3')
        ? 'audio/mpeg'
        : file.name.endsWith('.m4a')
        ? 'audio/mp4'
        : file.name.endsWith('.ogg')
        ? 'audio/ogg'
        : file.name.endsWith('.webm')
        ? 'audio/webm'
        : '');

    if (!guessedType.startsWith('audio/')) {
      setError('Please select a valid audio file (WAV, MP3, M4A, OGG, or WebM).');
      return;
    }

    clearAudioSample();
    setAudioBlob(file);
    setAudioMimeType(guessedType);
    setAudioLabel(file.name);
    setAudioPreviewUrl(URL.createObjectURL(file));
  };

  const handleAnalyzeDescription = async () => {
    const trimmedQuery = query.trim();
    if (!trimmedQuery) return;

    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/find-voices', {
        method: 'POST',
        headers: aiRequestHeaders(),
        body: JSON.stringify({ query: trimmedQuery.slice(0, 500) }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        const msg = typeof result?.error === 'string' ? result.error : 'Analysis failed. Please try again.';
        if (response.status >= 400 && response.status < 500) {
          setError(msg);
          return;
        }
        throw new Error(msg);
      }

      if (Array.isArray(result.voiceNames) && result.voiceNames.length > 0) {
        onRecommendation({
          voiceNames: result.voiceNames,
          voiceAnalysis: typeof result.voiceAnalysis === 'string' ? result.voiceAnalysis : undefined,
          styleDirection: typeof result.styleDirection === 'string' ? result.styleDirection : undefined,
          suggestedEq: result.suggestedEq,
          systemInstruction: typeof result.systemInstruction === 'string' ? result.systemInstruction : '',
          sampleText: typeof result.sampleText === 'string' ? result.sampleText : '',
        });
      } else {
        setError('No matching voices found.');
      }
    } catch (err) {
      console.error('AI Error:', err);
      setError('Analysis failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleAnalyzeVoiceSample = async () => {
    if (!audioBlob || !audioMimeType) return;

    setLoading(true);
    setError(null);

    try {
      const audioBase64 = await blobToBase64(audioBlob);
      const response = await fetch('/api/match-my-voice', {
        method: 'POST',
        headers: aiRequestHeaders(),
        body: JSON.stringify({
          audioBase64,
          mimeType: audioMimeType,
          notes: matchNotes.trim().slice(0, 500),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        const msg = typeof result?.error === 'string' ? result.error : 'Voice matching failed. Please try again.';
        if (response.status >= 400 && response.status < 500) {
          setError(msg);
          return;
        }
        throw new Error(msg);
      }

      if (Array.isArray(result.voiceNames) && result.voiceNames.length > 0) {
        onRecommendation({
          voiceNames: result.voiceNames,
          voiceAnalysis: typeof result.voiceAnalysis === 'string' ? result.voiceAnalysis : undefined,
          styleDirection: typeof result.styleDirection === 'string' ? result.styleDirection : undefined,
          suggestedEq: result.suggestedEq,
          systemInstruction: typeof result.systemInstruction === 'string' ? result.systemInstruction : '',
          sampleText: typeof result.sampleText === 'string' ? result.sampleText : '',
        });
      } else {
        setError('Could not match a voice from your sample.');
      }
    } catch (err) {
      console.error('Voice match error:', err);
      setError('Voice matching failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleModeSwitch = (nextMode: FinderMode) => {
    if (loading || isRecording) return;
    setError(null);
    setMode(nextMode);
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="casting-title"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-zinc-900/60 backdrop-blur-sm animate-fade-in"
        onClick={onClose}
      ></div>

      {/* Modal Content */}
      <div
        ref={modalRef}
        className="relative w-full max-w-2xl bg-white dark:bg-zinc-900 rounded-3xl shadow-2xl overflow-hidden animate-slide-up ring-1 ring-zinc-900/5 max-h-[92vh] overflow-y-auto"
      >
        <div className="relative p-7 sm:p-9">
          {/* Header */}
          <div className="flex justify-between items-start gap-4 mb-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400">
                <Wand2 size={18} />
                <span className="text-xs font-bold tracking-wider uppercase">AI Casting Director</span>
              </div>
              <h2
                id="casting-title"
                className="text-3xl sm:text-4xl font-serif font-medium tracking-tight text-zinc-900 dark:text-white"
              >
                {mode === 'describe' ? 'Describe your character.' : 'Match your own voice.'}
              </h2>
              <p className="text-base text-zinc-500 dark:text-zinc-400 font-light">
                {mode === 'describe'
                  ? 'Gemini will cast matching voices and tune the equalizer for the role.'
                  : 'Record or upload a 5–15 second clip. AI will pick the closest base voice, write delivery cues, and set the equalizer to sound closer to you.'}
              </p>
            </div>
            <button
              onClick={onClose}
              className="p-2 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors shrink-0"
              aria-label="Close"
            >
              <X size={20} />
            </button>
          </div>

          {/* Mode Switcher */}
          <div className="inline-flex items-center p-1 bg-zinc-100 dark:bg-zinc-800 rounded-xl mb-6">
            <button
              type="button"
              onClick={() => handleModeSwitch('describe')}
              disabled={loading || isRecording}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center gap-2 ${
                mode === 'describe'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <Sparkles size={14} />
              <span>Describe Voice</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('match')}
              disabled={loading || isRecording}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center gap-2 ${
                mode === 'match'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <Mic size={14} />
              <span>Match My Voice</span>
            </button>
          </div>

          {mode === 'describe' ? (
            <div className="relative group">
              <textarea
                ref={textAreaRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g. A friendly, energetic narrator for a children's book about space exploration..."
                className="w-full h-32 bg-zinc-50 dark:bg-zinc-800 rounded-xl p-4 text-lg font-sans text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-600 border border-zinc-200 dark:border-zinc-700 focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-900 focus:border-indigo-300 dark:focus:border-indigo-600 focus:bg-white dark:focus:bg-zinc-900 resize-none transition-all leading-relaxed"
                disabled={loading}
                maxLength={500}
              />

              <div className="flex flex-wrap items-center gap-2 mt-3 px-1">
                <span className="text-xs font-semibold text-zinc-400 dark:text-zinc-500 uppercase tracking-wide">
                  Try:
                </span>
                {examples.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => {
                      setQuery(ex.text);
                      textAreaRef.current?.focus();
                    }}
                    className="px-3 py-1 text-xs font-medium rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 hover:text-indigo-600 dark:hover:text-indigo-300 hover:border-indigo-200 dark:hover:border-indigo-800 transition-all"
                  >
                    {ex.label}
                  </button>
                ))}
              </div>

              <div className="flex justify-between items-center mt-6 gap-4">
                <span className="text-zinc-400 dark:text-zinc-500 text-sm font-medium flex items-center gap-2">
                  {error ? (
                    <span className="text-red-500 dark:text-red-400 flex items-center gap-1">
                      <X size={14} /> {error}
                    </span>
                  ) : (
                    <span>AI selects voices &amp; tunes equalizer</span>
                  )}
                </span>

                <button
                  type="button"
                  onClick={handleAnalyzeDescription}
                  disabled={loading || !query.trim()}
                  className="flex items-center gap-2 px-6 py-3 bg-zinc-900 dark:bg-indigo-600 hover:bg-indigo-600 dark:hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium rounded-full transition-all duration-300 transform active:scale-95 shadow-lg shrink-0"
                >
                  {loading ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
                  <span>Find Voices</span>
                  {!loading && <ArrowRight size={16} />}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Record / Upload Box */}
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-800/50 p-5">
                {!audioBlob ? (
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={isRecording ? stopRecording : startRecording}
                        disabled={loading}
                        className={`h-14 w-14 rounded-full flex items-center justify-center transition-all shadow-md shrink-0 ${
                          isRecording
                            ? 'bg-red-500 hover:bg-red-600 text-white animate-pulse'
                            : 'bg-zinc-900 dark:bg-indigo-600 hover:bg-indigo-600 dark:hover:bg-indigo-500 text-white'
                        }`}
                        aria-label={isRecording ? 'Stop recording' : 'Start microphone recording'}
                      >
                        {isRecording ? <Square size={20} fill="currentColor" /> : <Mic size={22} />}
                      </button>
                      <div>
                        <div className="text-sm font-semibold text-zinc-900 dark:text-white">
                          {isRecording
                            ? `Recording your voice… ${recordSeconds}s / ${MAX_RECORD_SECONDS}s`
                            : 'Record a quick voice sample'}
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                          {isRecording
                            ? 'Speak naturally for a few seconds, then click stop.'
                            : 'Read a sentence naturally so AI can hear your pitch, tone, and pace.'}
                        </p>
                      </div>
                    </div>

                    {!isRecording && (
                      <>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="audio/*"
                          onChange={handleFileUpload}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={loading}
                          className="px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors flex items-center gap-2 shrink-0"
                        >
                          <Upload size={14} />
                          <span>Upload Audio</span>
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-sm font-medium text-zinc-900 dark:text-white min-w-0">
                        <Volume2 size={16} className="text-indigo-500 shrink-0" />
                        <span className="truncate">{audioLabel}</span>
                      </div>
                      <button
                        type="button"
                        onClick={clearAudioSample}
                        disabled={loading}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-zinc-700 transition-colors flex items-center gap-1.5 shrink-0"
                      >
                        <RotateCcw size={13} />
                        <span>Replace</span>
                      </button>
                    </div>
                    {audioPreviewUrl && (
                      <audio controls src={audioPreviewUrl} className="w-full h-9" />
                    )}
                  </div>
                )}
              </div>

              {/* Optional Tweak Goal */}
              <div>
                <label
                  htmlFor="match-notes"
                  className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-2"
                >
                  Optional tweak goal
                </label>
                <input
                  id="match-notes"
                  type="text"
                  value={matchNotes}
                  onChange={(e) => setMatchNotes(e.target.value)}
                  disabled={loading || isRecording}
                  maxLength={500}
                  placeholder="e.g. Keep my accent and pace, or make it slightly warmer for narration"
                  className="w-full bg-zinc-50 dark:bg-zinc-800 rounded-xl px-4 py-2.5 text-sm text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-600 border border-zinc-200 dark:border-zinc-700 focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-900 focus:border-indigo-300 dark:focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <div className="flex justify-between items-center pt-1 gap-4">
                <span className="text-zinc-400 dark:text-zinc-500 text-sm font-medium flex items-center gap-2 min-w-0">
                  {error ? (
                    <span className="text-red-500 dark:text-red-400 flex items-center gap-1">
                      <X size={14} className="shrink-0" /> <span>{error}</span>
                    </span>
                  ) : (
                    <span>Auto-selects base voice, style prompt &amp; EQ</span>
                  )}
                </span>

                <button
                  type="button"
                  onClick={handleAnalyzeVoiceSample}
                  disabled={loading || isRecording || !audioBlob}
                  className="flex items-center gap-2 px-6 py-3 bg-zinc-900 dark:bg-indigo-600 hover:bg-indigo-600 dark:hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium rounded-full transition-all duration-300 transform active:scale-95 shadow-lg shrink-0"
                >
                  {loading ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
                  <span>{loading ? 'Matching…' : 'Match My Voice'}</span>
                  {!loading && <ArrowRight size={16} />}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Progress Bar */}
        {loading && (
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-zinc-100 dark:bg-zinc-800">
            <div className="h-full bg-indigo-600 dark:bg-indigo-500 animate-google-colors"></div>
          </div>
        )}
      </div>
    </div>
  );
};

export default VoiceFinder;