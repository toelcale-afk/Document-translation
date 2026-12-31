/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  AiRecommendation,
  PersonalVoiceProfile,
  Voice,
  VoiceEqSettings,
} from '../types';
import {
  Sparkles,
  Copy,
  Check,
  X,
  FileText,
  BookmarkPlus,
  Trash2,
  UserCheck,
} from 'lucide-react';
import AiTtsPreview from './AiTtsPreview';
import ReactMarkdown from 'react-markdown';
import { FLAT_EQ_SETTINGS, splitTextIntoChunks } from '../utils/audioProcessing';

interface AiResultCardProps {
  result: AiRecommendation;
  voices: Voice[];
  allVoices: Voice[];
  personalVoices: PersonalVoiceProfile[];
  onSavePersonalVoice: (profile: PersonalVoiceProfile) => void;
  onDeletePersonalVoice: (id: string) => void;
  onClose: () => void;
}

const MAX_DOC_CHARS = 6000;

const AiResultCard: React.FC<AiResultCardProps> = ({
  result,
  voices,
  allVoices,
  personalVoices,
  onSavePersonalVoice,
  onDeletePersonalVoice,
  onClose,
}) => {
  const [copiedSection, setCopiedSection] = useState<string | null>(null);
  const [sampleText, setSampleText] = useState(result.sampleText || '');
  const [styleDirection, setStyleDirection] = useState(result.styleDirection || '');
  const [selectedVoiceName, setSelectedVoiceName] = useState(
    voices[0]?.name || allVoices[0]?.name || ''
  );
  const [eq, setEq] = useState<VoiceEqSettings>(result.suggestedEq || FLAT_EQ_SETTINGS);
  const [activePersonalId, setActivePersonalId] = useState<string | null>(null);
  const [newVoiceName, setNewVoiceName] = useState('');
  const [docError, setDocError] = useState<string | null>(null);

  const cardRef = useRef<HTMLDivElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSampleText(result.sampleText || '');
    setStyleDirection(result.styleDirection || '');
    setSelectedVoiceName(voices[0]?.name || allVoices[0]?.name || '');
    setEq(result.suggestedEq || FLAT_EQ_SETTINGS);
    setActivePersonalId(null);
  }, [result, voices, allVoices]);

  // Focus trap implementation
  useEffect(() => {
    cardRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }

      if (e.key !== 'Tab') return;
      if (!cardRef.current) return;

      const focusableElements = cardRef.current.querySelectorAll(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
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
  }, [onClose]);

  const handleCopy = (text: string, section: string) => {
    navigator.clipboard.writeText(text);
    setCopiedSection(section);
    setTimeout(() => setCopiedSection(null), 2000);
  };

  const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setDocError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 512 * 1024) {
      setDocError('Document file must be under 512 KB.');
      return;
    }

    try {
      const content = await file.text();
      const trimmed = content.trim();
      if (!trimmed) {
        setDocError('Uploaded document is empty.');
        return;
      }
      if (trimmed.length > MAX_DOC_CHARS) {
        setDocError(`Loaded first ${MAX_DOC_CHARS.toLocaleString()} characters.`);
      }
      setSampleText(trimmed.slice(0, MAX_DOC_CHARS));
    } catch {
      setDocError('Could not read document text.');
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
      notes: result.voiceAnalysis?.slice(0, 240),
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

  const formattedInstruction = useMemo(() => {
    if (!result.systemInstruction) return '';
    return result.systemInstruction.replace(/([^\n])\s*(##)/g, '$1\n\n$2');
  }, [result.systemInstruction]);

  const chunkCount = useMemo(
    () => splitTextIntoChunks(sampleText, 900).length,
    [sampleText]
  );

  return (
    <div
      ref={cardRef}
      tabIndex={-1}
      className="w-full bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xl border border-white/60 dark:border-zinc-800 shadow-2xl overflow-hidden relative group outline-none flex flex-col max-h-[90vh]"
    >
      {/* Close Button */}
      <button
        onClick={onClose}
        className="absolute top-3 right-3 p-2 text-zinc-400 hover:text-zinc-900 dark:hover:text-white rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors z-50"
        aria-label="Close dialog"
      >
        <X size={18} />
      </button>

      <div className="p-6 md:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 overflow-y-auto custom-scrollbar">
        {/* Left: AI Match, My Personal Voices & Director Notes */}
        <div className="lg:col-span-5 space-y-5 min-w-0 flex flex-col">
          <div className="flex items-center gap-3 flex-shrink-0">
            <div className="p-2 bg-zinc-900 dark:bg-indigo-600 rounded-lg text-white shadow-sm">
              <Sparkles size={18} />
            </div>
            <div>
              <h2
                id="ai-result-title"
                className="text-lg font-bold text-zinc-900 dark:text-white tracking-tight leading-tight"
              >
                Voice Studio &amp; Document Reader
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 font-medium">
                {voices.map((v) => v.name).join(' · ')}
              </p>
            </div>
          </div>

          {result.voiceAnalysis && (
            <div className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed pb-4 border-b border-zinc-200/70 dark:border-zinc-800">
              {result.voiceAnalysis}
            </div>
          )}

          {/* My Personal Voices */}
          <div className="space-y-3 pb-4 border-b border-zinc-200/70 dark:border-zinc-800">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest flex items-center gap-1.5">
                <UserCheck size={13} className="text-indigo-500" />
                My Personal Voices
              </span>
              <span className="text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                {personalVoices.length} saved
              </span>
            </div>

            <form onSubmit={handleSaveAsPersonalVoice} className="flex gap-2">
              <input
                type="text"
                value={newVoiceName}
                onChange={(e) => setNewVoiceName(e.target.value)}
                maxLength={48}
                placeholder={`Name preset (e.g. My ${selectedVoiceName} Voice)`}
                className="flex-1 min-w-0 bg-zinc-50 dark:bg-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-900 dark:text-white placeholder-zinc-400 border border-zinc-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-900"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors"
              >
                <BookmarkPlus size={13} />
                <span>Save Voice</span>
              </button>
            </form>

            {personalVoices.length > 0 ? (
              <div className="space-y-1.5 max-h-36 overflow-y-auto custom-scrollbar pr-1">
                {personalVoices.map((pv) => {
                  const isActive = activePersonalId === pv.id;
                  return (
                    <div
                      key={pv.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border transition-colors ${
                        isActive
                          ? 'bg-indigo-50/70 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800'
                          : 'bg-zinc-50/70 dark:bg-zinc-800/50 border-zinc-200/70 dark:border-zinc-700/60 hover:bg-zinc-100/80 dark:hover:bg-zinc-800'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectPersonalVoice(pv)}
                        className="flex-1 text-left min-w-0"
                      >
                        <div className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                          {pv.name}
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate tabular-nums">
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
                        className="p-1 text-zinc-400 hover:text-red-500 dark:hover:text-red-400 rounded transition-colors shrink-0"
                        aria-label={`Delete ${pv.name}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-zinc-400 dark:text-zinc-500">
                Save your AI-matched or EQ-tweaked voice here so you can reuse it on future documents.
              </p>
            )}
          </div>

          {formattedInstruction && (
            <div className="flex-1 flex flex-col min-h-[140px] max-h-[240px]">
              <div className="flex justify-between items-center pb-2 mb-2 border-b border-zinc-200/70 dark:border-zinc-800 flex-shrink-0">
                <span className="text-[11px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-widest">
                  Director System Prompt
                </span>
                <button
                  onClick={() => handleCopy(result.systemInstruction, 'sys')}
                  className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                  title="Copy System Prompt"
                  aria-label="Copy System Prompt"
                >
                  {copiedSection === 'sys' ? (
                    <Check size={14} className="text-green-600 dark:text-green-400" />
                  ) : (
                    <Copy size={14} />
                  )}
                </button>
              </div>

              <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
                <div className="prose prose-sm prose-zinc dark:prose-invert max-w-none prose-headings:text-zinc-800 dark:prose-headings:text-zinc-100 prose-headings:font-bold prose-headings:mb-2 prose-headings:mt-4 prose-p:text-zinc-600 dark:prose-p:text-zinc-300 prose-p:leading-relaxed prose-strong:text-zinc-900 dark:prose-strong:text-white text-sm">
                  <ReactMarkdown>{formattedInstruction}</ReactMarkdown>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right: Translated Document Reader, Style Cue & Live Equalizer Preview */}
        <div className="lg:col-span-7 flex flex-col space-y-4">
          <div className="space-y-3">
            <div>
              <label
                htmlFor="tts-style-cue"
                className="block text-[11px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-widest mb-1.5"
              >
                Delivery Style Cue
              </label>
              <input
                id="tts-style-cue"
                type="text"
                value={styleDirection}
                onChange={(e) => setStyleDirection(e.target.value)}
                maxLength={220}
                placeholder="e.g. with a clear, warm, unhurried documentary tone"
                className="w-full bg-zinc-50 dark:bg-zinc-800/80 rounded-lg px-3 py-2 text-xs text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-900"
              />
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="tts-sample-text"
                  className="text-[11px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-widest"
                >
                  Translated Document / Script
                </label>

                <div className="flex items-center gap-3">
                  <span className="text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                    {sampleText.length.toLocaleString()} / {MAX_DOC_CHARS.toLocaleString()} chars
                    {chunkCount > 1 ? ` · ${chunkCount} segments` : ''}
                  </span>
                  <input
                    ref={docInputRef}
                    type="file"
                    accept=".txt,.md,.text,.csv,.srt,text/plain,text/markdown"
                    onChange={handleDocumentUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => docInputRef.current?.click()}
                    className="px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5 transition-colors"
                  >
                    <FileText size={12} />
                    <span>Upload .txt / .md</span>
                  </button>
                </div>
              </div>

              <textarea
                id="tts-sample-text"
                value={sampleText}
                onChange={(e) => {
                  setDocError(null);
                  setSampleText(e.target.value);
                }}
                maxLength={MAX_DOC_CHARS}
                rows={4}
                placeholder="Paste your translated document here or upload a .txt / .md file to have your tuned voice read it aloud and export WAV audio…"
                className="w-full bg-zinc-50 dark:bg-zinc-800/80 rounded-lg px-3 py-2.5 text-sm text-zinc-800 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-100 dark:focus:ring-indigo-900 resize-y min-h-[96px]"
              />
              {docError && (
                <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">{docError}</p>
              )}
            </div>
          </div>

          <AiTtsPreview
            text={sampleText}
            voices={voices}
            allVoices={allVoices}
            selectedVoiceName={selectedVoiceName}
            onSelectVoice={setSelectedVoiceName}
            styleDirection={styleDirection}
            eq={eq}
            onEqChange={setEq}
            suggestedEq={result.suggestedEq}
            onStyleDirectionChange={setStyleDirection}
          />
        </div>
      </div>
    </div>
  );
};

export default AiResultCard;