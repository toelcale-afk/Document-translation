/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  AiRecommendation,
  DocumentLanguage,
  PersonalVoiceProfile,
  Voice,
  VoiceEqSettings,
} from '../types';
import { aiRequestHeaders } from '../utils/geminiKey';
import {
  Mic,
  Sparkles,
  FileText,
  BookmarkPlus,
  Trash2,
  UserCheck,
  Copy,
  Check,
  Eraser,
  Languages,
  Loader2,
  Info,
} from 'lucide-react';
import AiTtsPreview from './AiTtsPreview';
import ReactMarkdown from 'react-markdown';
import { FLAT_EQ_SETTINGS, splitTextIntoChunks } from '../utils/audioProcessing';
import { DOCUMENT_LANGUAGES, LANGUAGE_BY_CODE } from '../utils/languages';
import {
  ACCEPTED_DOCUMENT_TYPES,
  extractTextFromDocumentFile,
} from '../utils/documentExtractor';

interface PersonalVoiceStudioProps {
  allVoices: Voice[];
  activeRecommendation: AiRecommendation | null;
  personalVoices: PersonalVoiceProfile[];
  onSavePersonalVoice: (profile: PersonalVoiceProfile) => void;
  onDeletePersonalVoice: (id: string) => void;
  onOpenVoiceMatch: (mode: 'describe' | 'match') => void;
}

const MAX_DOC_CHARS = 150000; // ~50 pages
const CHARS_PER_PAGE = 3000;
const DRAFT_DOC_STORAGE_KEY = 'voice_studio_draft_doc_v1';

const PRIMARY_LANGUAGES = DOCUMENT_LANGUAGES.filter((l) => l.group === 'primary');
const COMMUNITY_LANGUAGES = DOCUMENT_LANGUAGES.filter((l) => l.group === 'community');
const INDIGENOUS_LANGUAGES = DOCUMENT_LANGUAGES.filter((l) => l.group === 'indigenous');

const PersonalVoiceStudio: React.FC<PersonalVoiceStudioProps> = ({
  allVoices,
  activeRecommendation,
  personalVoices,
  onSavePersonalVoice,
  onDeletePersonalVoice,
  onOpenVoiceMatch,
}) => {
  const initialSaved = personalVoices[0] || null;

  const [selectedVoiceName, setSelectedVoiceName] = useState<string>(() => {
    if (activeRecommendation?.voiceNames?.[0]) return activeRecommendation.voiceNames[0];
    if (initialSaved?.baseVoice) return initialSaved.baseVoice;
    return allVoices[0]?.name || '';
  });

  const [styleDirection, setStyleDirection] = useState<string>(() => {
    if (activeRecommendation?.styleDirection) return activeRecommendation.styleDirection;
    if (initialSaved?.styleDirection) return initialSaved.styleDirection;
    return 'in a natural, warm, expressive human voice with relaxed conversational pacing';
  });

  const [eq, setEq] = useState<VoiceEqSettings>(() => {
    if (activeRecommendation?.suggestedEq) return activeRecommendation.suggestedEq;
    if (initialSaved?.eq) return initialSaved.eq;
    return FLAT_EQ_SETTINGS;
  });

  const [documentText, setDocumentText] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(DRAFT_DOC_STORAGE_KEY);
      if (saved && saved.trim()) return saved.slice(0, MAX_DOC_CHARS);
    } catch {}
    return activeRecommendation?.sampleText || '';
  });

  const [language, setLanguage] = useState<DocumentLanguage>('auto');
  const [hmongPhoneticAssist, setHmongPhoneticAssist] = useState(true);
  const [translateTarget, setTranslateTarget] =
    useState<Exclude<DocumentLanguage, 'auto'>>('hmn-white');
  const [isTranslating, setIsTranslating] = useState(false);

  const [activePersonalId, setActivePersonalId] = useState<string | null>(() =>
    !activeRecommendation && initialSaved ? initialSaved.id : null
  );
  const [newVoiceName, setNewVoiceName] = useState('');
  const [docError, setDocError] = useState<string | null>(null);
  const [isReadingUpload, setIsReadingUpload] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const docInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_DOC_STORAGE_KEY, documentText);
    } catch {}
  }, [documentText]);

  useEffect(() => {
    if (!activeRecommendation) return;
    if (activeRecommendation.voiceNames?.[0]) {
      setSelectedVoiceName(activeRecommendation.voiceNames[0]);
    }
    if (typeof activeRecommendation.styleDirection === 'string') {
      setStyleDirection(activeRecommendation.styleDirection);
    }
    if (activeRecommendation.suggestedEq) {
      setEq(activeRecommendation.suggestedEq);
    }
    if (activeRecommendation.sampleText && !documentText.trim()) {
      setDocumentText(activeRecommendation.sampleText);
    }
    setActivePersonalId(null);
  }, [activeRecommendation]);

  const recommendedVoices = useMemo(() => {
    if (!activeRecommendation?.voiceNames?.length) return allVoices;
    const matched = activeRecommendation.voiceNames
      .map((name) => allVoices.find((v) => v.name === name))
      .filter((v): v is Voice => Boolean(v));
    return matched.length > 0 ? matched : allVoices;
  }, [activeRecommendation, allVoices]);

  const formattedInstruction = useMemo(() => {
    if (!activeRecommendation?.systemInstruction) return '';
    return activeRecommendation.systemInstruction.replace(/([^\n])\s*(##)/g, '$1\n\n$2');
  }, [activeRecommendation?.systemInstruction]);

  const chunkCount = useMemo(
    () => splitTextIntoChunks(documentText, 900).length,
    [documentText]
  );

  const isHmongMode = language === 'hmn-white' || language === 'hmn-green';
  const selectedLangMeta = language !== 'auto' ? LANGUAGE_BY_CODE.get(language) : undefined;
  const isOtherExperimental = Boolean(!isHmongMode && selectedLangMeta?.experimentalTts);

  const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setDocError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsReadingUpload(true);
    try {
      const result = await extractTextFromDocumentFile(file, MAX_DOC_CHARS, 50);
      if (result.truncated) {
        setDocError(result.statusMessage);
      }
      setDocumentText(result.text);
    } catch (err) {
      setDocError(
        err instanceof Error ? err.message : 'Could not read document text.'
      );
    } finally {
      setIsReadingUpload(false);
    }
  };

  const handleTranslateDocument = async () => {
    const trimmed = documentText.trim().slice(0, MAX_DOC_CHARS);
    if (!trimmed || isTranslating) return;

    setDocError(null);
    setIsTranslating(true);

    try {
      const sections = splitTextIntoChunks(trimmed, 8500);
      const translatedSections: string[] = [];

      for (let i = 0; i < sections.length; i++) {
        let response: Response | null = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          response = await fetch('/api/translate-document', {
            method: 'POST',
            headers: aiRequestHeaders(),
            body: JSON.stringify({
              text: sections[i],
              targetLanguage: translateTarget,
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
              : 'Translation failed. Please try again.';
          setDocError(msg);
          return;
        }

        if (typeof payload?.translatedText === 'string' && payload.translatedText.trim()) {
          translatedSections.push(payload.translatedText.trim());
        } else {
          setDocError('No translation returned.');
          return;
        }
      }

      setDocumentText(translatedSections.join('\n\n').slice(0, MAX_DOC_CHARS));
      setLanguage(translateTarget);
    } catch {
      setDocError('Translation failed. Please try again.');
    } finally {
      setIsTranslating(false);
    }
  };

  const handleSaveAsPersonalVoice = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newVoiceName.trim() || `${selectedVoiceName} Custom`;
    const profile: PersonalVoiceProfile = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: label.slice(0, 48),
      baseVoice: selectedVoiceName,
      styleDirection: styleDirection.trim().slice(0, 220),
      eq: { ...eq },
      notes: activeRecommendation?.voiceAnalysis?.slice(0, 240),
      createdAt: new Date().toISOString(),
    };
    onSavePersonalVoice(profile);
    setActivePersonalId(profile.id);
    setNewVoiceName('');
  };

  const handleSelectPersonalVoice = (profile: PersonalVoiceProfile) => {
    setSelectedVoiceName(profile.baseVoice);
    setStyleDirection(profile.styleDirection);
    setEq({ ...profile.eq });
    setActivePersonalId(profile.id);
  };

  const handleCopyPrompt = () => {
    if (!activeRecommendation?.systemInstruction) return;
    navigator.clipboard.writeText(activeRecommendation.systemInstruction);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 2000);
  };

  return (
    <div className="flex-1 overflow-y-auto custom-scrollbar px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Studio Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-200/80 dark:border-zinc-800">
          <div>
            <h2 className="text-2xl sm:text-3xl font-serif font-medium tracking-tight text-zinc-900 dark:text-white">
              My Voice Studio &amp; Document Reader
            </h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
              Match your voice, translate or read documents across Swahili, Hmong, Spanish, and Wisconsin community languages, tune the equalizer, and export WAV audio.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenVoiceMatch('match')}
              className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white text-sm font-medium shadow-md transition-all active:scale-95"
            >
              <Mic size={15} />
              <span>Match My Voice</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenVoiceMatch('describe')}
              className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700 text-sm font-medium transition-colors"
            >
              <Sparkles size={15} className="text-indigo-500 dark:text-indigo-400" />
              <span>Describe Voice</span>
            </button>
          </div>
        </div>

        {/* Main 2-Column Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: My Personal Voices & AI Match Notes */}
          <div className="lg:col-span-5 space-y-6">
            <section className="bg-white dark:bg-zinc-900/90 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <UserCheck size={16} className="text-indigo-500 dark:text-indigo-400" />
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-white tracking-tight">
                    My Personal Voices
                  </h3>
                </div>
                <span className="text-xs text-zinc-400 dark:text-zinc-500 tabular-nums">
                  {personalVoices.length} saved
                </span>
              </div>

              <form onSubmit={handleSaveAsPersonalVoice} className="flex gap-2">
                <input
                  type="text"
                  value={newVoiceName}
                  onChange={(e) => setNewVoiceName(e.target.value)}
                  maxLength={48}
                  placeholder={`Save as (e.g. My ${selectedVoiceName} Voice)`}
                  className="flex-1 min-w-0 bg-zinc-50 dark:bg-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-900 dark:text-white placeholder-zinc-400 border border-zinc-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-900"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors"
                >
                  <BookmarkPlus size={14} />
                  <span>Save</span>
                </button>
              </form>

              {personalVoices.length > 0 ? (
                <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar pr-1">
                  {personalVoices.map((pv) => {
                    const isActive = activePersonalId === pv.id;
                    return (
                      <div
                        key={pv.id}
                        className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border transition-colors ${
                          isActive
                            ? 'bg-indigo-50/70 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800'
                            : 'bg-zinc-50/70 dark:bg-zinc-800/40 border-zinc-200/70 dark:border-zinc-700/60 hover:bg-zinc-100/80 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectPersonalVoice(pv)}
                          className="flex-1 text-left min-w-0"
                        >
                          <div className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
                            {pv.name}
                          </div>
                          <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate tabular-nums mt-0.5">
                            {pv.baseVoice} · {pv.eq.pitchShift >= 0 ? '+' : ''}
                            {pv.eq.pitchShift.toFixed(1)} st · {pv.eq.speed.toFixed(2)}x
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (activePersonalId === pv.id) setActivePersonalId(null);
                            onDeletePersonalVoice(pv.id);
                          }}
                          className="p-1.5 text-zinc-400 hover:text-red-500 dark:hover:text-red-400 rounded-lg transition-colors shrink-0"
                          aria-label={`Delete ${pv.name}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Click <strong>Match My Voice</strong> above to record yourself, or dial in the equalizer on the right and click <strong>Save</strong> to build your personal voice library.
                </p>
              )}
            </section>

            {/* AI Match Analysis & System Prompt */}
            {(activeRecommendation?.voiceAnalysis || formattedInstruction) && (
              <section className="bg-white dark:bg-zinc-900/90 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    AI Voice Analysis
                  </span>
                  {formattedInstruction && (
                    <button
                      type="button"
                      onClick={handleCopyPrompt}
                      className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                      title="Copy Director System Prompt"
                      aria-label="Copy Director System Prompt"
                    >
                      {copiedPrompt ? (
                        <Check size={14} className="text-green-600 dark:text-green-400" />
                      ) : (
                        <Copy size={14} />
                      )}
                    </button>
                  )}
                </div>

                {activeRecommendation?.voiceAnalysis && (
                  <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    {activeRecommendation.voiceAnalysis}
                  </p>
                )}

                {formattedInstruction && (
                  <div className="pt-3 border-t border-zinc-200/70 dark:border-zinc-800 max-h-56 overflow-y-auto pr-1 custom-scrollbar">
                    <div className="prose prose-sm prose-zinc dark:prose-invert max-w-none prose-headings:text-zinc-800 dark:prose-headings:text-zinc-100 prose-headings:font-bold prose-headings:mb-1.5 prose-headings:mt-3 prose-p:text-zinc-600 dark:prose-p:text-zinc-300 text-xs">
                      <ReactMarkdown>{formattedInstruction}</ReactMarkdown>
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Right Column: Translated Document Reader + Language/Translate + Equalizer + WAV Export */}
          <div className="lg:col-span-7 space-y-5">
            <section className="bg-white dark:bg-zinc-900/90 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 shadow-sm space-y-4">
              {/* Language & Quick Translation Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-4 border-b border-zinc-200/70 dark:border-zinc-800">
                <div>
                  <label
                    htmlFor="studio-reading-lang"
                    className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-1.5"
                  >
                    Reading Language
                  </label>
                  <select
                    id="studio-reading-lang"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as DocumentLanguage)}
                    className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-900"
                  >
                    <option value="auto">Auto-Detect</option>
                    <optgroup label="Core &amp; Requested">
                      {PRIMARY_LANGUAGES.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Wisconsin Community Languages">
                      {COMMUNITY_LANGUAGES.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Wisconsin Indigenous Languages">
                      {INDIGENOUS_LANGUAGES.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="studio-translate-target"
                    className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-1.5"
                  >
                    Quick Translate Document
                  </label>
                  <div className="flex gap-2">
                    <select
                      id="studio-translate-target"
                      value={translateTarget}
                      onChange={(e) =>
                        setTranslateTarget(e.target.value as Exclude<DocumentLanguage, 'auto'>)
                      }
                      disabled={isTranslating}
                      className="flex-1 min-w-0 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 rounded-lg px-2.5 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-900"
                    >
                      <optgroup label="Core &amp; Requested">
                        {PRIMARY_LANGUAGES.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            To {opt.label}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Wisconsin Community Languages">
                        {COMMUNITY_LANGUAGES.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            To {opt.label}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Wisconsin Indigenous Languages">
                        {INDIGENOUS_LANGUAGES.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            To {opt.label}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                    <button
                      type="button"
                      onClick={handleTranslateDocument}
                      disabled={isTranslating || !documentText.trim()}
                      className="px-3 py-2 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors"
                    >
                      {isTranslating ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Languages size={13} />
                      )}
                      <span>{isTranslating ? 'Translating…' : 'Translate'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Hmong Phonetic Bridge Option & Notice */}
              {isHmongMode && (
                <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hmongPhoneticAssist}
                        onChange={(e) => setHmongPhoneticAssist(e.target.checked)}
                        className="rounded accent-indigo-600"
                      />
                      <span>Hmong Phonetic Bridge (Beta)</span>
                    </label>
                    <span className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                      Experimental TTS mode
                    </span>
                  </div>
                  <p className="text-xs text-amber-800/90 dark:text-amber-200/80 leading-relaxed flex items-start gap-1.5">
                    <Info size={13} className="shrink-0 mt-0.5" />
                    <span>
                      Gemini TTS does not natively support Hmong yet. Phonetic Bridge converts silent RPA tone letters and Hmong consonant clusters into speakable syllables so it sounds closer, though tones may still vary—please have a Hmong speaker review exported audio before community distribution.
                    </span>
                  </p>
                </div>
              )}

              {isOtherExperimental && selectedLangMeta && (
                <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 p-3 text-xs text-amber-800/90 dark:text-amber-200/80 leading-relaxed flex items-start gap-2">
                  <Info size={14} className="shrink-0 mt-0.5" />
                  <span>
                    Speech pronunciation for <strong>{selectedLangMeta.label}</strong> is experimental in Gemini TTS. Please preview the audio and verify key phrasing with a fluent speaker before sharing.
                  </span>
                </div>
              )}

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <label
                    htmlFor="studio-doc-text"
                    className="text-xs font-bold text-zinc-700 dark:text-zinc-200 uppercase tracking-wider"
                  >
                    Translated Document / Text to Read
                  </label>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-zinc-400 dark:text-zinc-500 tabular-nums">
                      ~{Math.max(documentText.trim() ? 1 : 0, Math.ceil(documentText.length / CHARS_PER_PAGE))} / 50 pages ({documentText.length.toLocaleString()} / {MAX_DOC_CHARS.toLocaleString()})
                      {chunkCount > 1 ? ` · ${chunkCount} segments` : ''}
                    </span>

                    <input
                      ref={docInputRef}
                      type="file"
                      accept={ACCEPTED_DOCUMENT_TYPES}
                      onChange={handleDocumentUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => docInputRef.current?.click()}
                      disabled={isReadingUpload}
                      className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-50 text-xs font-semibold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5 transition-colors"
                    >
                      {isReadingUpload ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <FileText size={13} />
                      )}
                      <span>{isReadingUpload ? 'Reading file…' : 'Upload PDF / Word / .txt'}</span>
                    </button>

                    {documentText && (
                      <button
                        type="button"
                        onClick={() => {
                          setDocError(null);
                          setDocumentText('');
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 transition-colors"
                      >
                        <Eraser size={13} />
                        <span>Clear</span>
                      </button>
                    )}
                  </div>
                </div>

                <textarea
                  id="studio-doc-text"
                  value={documentText}
                  onChange={(e) => {
                    setDocError(null);
                    setDocumentText(e.target.value);
                  }}
                  maxLength={MAX_DOC_CHARS}
                  rows={6}
                  placeholder="Paste your English, Spanish, or Hmong document here (or upload .txt / .md), then click Listen or Export WAV below…"
                  className="w-full bg-zinc-50 dark:bg-zinc-800/80 rounded-xl px-4 py-3 text-sm text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-900 resize-y min-h-[140px] leading-relaxed"
                />
                {docError && (
                  <p className="text-xs text-amber-600 dark:text-amber-400 mt-1.5">{docError}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="studio-style-cue"
                  className="block text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-1.5"
                >
                  Delivery Style Cue
                </label>
                <input
                  id="studio-style-cue"
                  type="text"
                  value={styleDirection}
                  onChange={(e) => setStyleDirection(e.target.value)}
                  maxLength={220}
                  placeholder="e.g. in a natural, warm, expressive human voice with relaxed pacing"
                  className="w-full bg-zinc-50 dark:bg-zinc-800/80 rounded-lg px-3 py-2 text-xs text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-900"
                />
              </div>

              <AiTtsPreview
                text={documentText}
                voices={recommendedVoices}
                allVoices={allVoices}
                selectedVoiceName={selectedVoiceName}
                onSelectVoice={setSelectedVoiceName}
                styleDirection={styleDirection}
                language={language}
                hmongPhoneticAssist={hmongPhoneticAssist}
                eq={eq}
                onEqChange={setEq}
                suggestedEq={activeRecommendation?.suggestedEq}
                onStyleDirectionChange={setStyleDirection}
              />
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PersonalVoiceStudio;
