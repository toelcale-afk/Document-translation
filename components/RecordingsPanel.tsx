/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Loader2, Mic, Play, Square, Trash2, Upload } from 'lucide-react';
import { DocumentLanguage, TranslationCoachNote, VoiceEqSettings } from '../types';
import { analyzeTranslationAnomalies } from '../utils/offlineDictionary';
import { LANGUAGE_BY_CODE } from '../utils/languages';
import {
  PageRecording,
  RecordingLang,
  deleteRecording,
  googleVoiceSupports,
  needsSpeakerCheck,
  recordPageWithGoogleVoice,
  recordingFromUpload,
  saveRecording,
} from '../utils/recordings';

interface RecordingsPanelProps {
  handoutId: string;
  sourceLang: RecordingLang;
  /** Page text per language; null where that language is not translated yet. */
  pagesByLang: Array<{ lang: RecordingLang; pages: string[] | null }>;
  recordings: PageRecording[];
  onRecordingsChange: (update: (prev: PageRecording[]) => PageRecording[]) => void;
  onTranslate: (lang: RecordingLang) => Promise<string[] | null>;
  onEditTranslation: (lang: RecordingLang, page: number, text: string) => void;
  onCheckWithAi: (lang: RecordingLang) => Promise<TranslationCoachNote[]>;
  sourcePages: string[];
  checkedLangs: string[];
  onSetChecked: (lang: RecordingLang, checked: boolean) => void;
  voiceName: string;
  styleDirection: string;
  eq: VoiceEqSettings;
}

const buttonClass =
  'px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-100 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-50';

function formatLength(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const RecordingsPanel: React.FC<RecordingsPanelProps> = ({
  handoutId,
  sourceLang,
  pagesByLang,
  recordings,
  onRecordingsChange,
  onTranslate,
  onEditTranslation,
  onCheckWithAi,
  sourcePages,
  checkedLangs,
  onSetChecked,
  voiceName,
  styleDirection,
  eq,
}) => {
  const [openLang, setOpenLang] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [aiNotes, setAiNotes] = useState<Record<string, TranslationCoachNote[]>>({});
  const abortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      URL.revokeObjectURL(audioRef.current.src);
      audioRef.current = null;
    }
    setPlayingKey(null);
  };

  useEffect(
    () => () => {
      abortRef.current?.abort();
      stopPreview();
    },
    [handoutId]
  );

  const labelFor = (lang: RecordingLang) =>
    LANGUAGE_BY_CODE.get(lang)?.label.split(' (')[0] || lang;

  const find = (lang: string, page: number) =>
    recordings.find((r) => r.lang === lang && r.page === page);

  const store = async (rec: PageRecording) => {
    await saveRecording(rec);
    onRecordingsChange((prev) => [
      ...prev.filter((r) => !(r.lang === rec.lang && r.page === rec.page)),
      rec,
    ]);
  };

  const recordLanguages = async (langs: RecordingLang[]) => {
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    try {
      for (const lang of langs) {
        const label = labelFor(lang);
        setProgress(`Preparing ${label}…`);
        const pages =
          pagesByLang.find((l) => l.lang === lang)?.pages || (await onTranslate(lang));
        if (!pages) return;
        for (let page = 0; page < pages.length; page++) {
          if (controller.signal.aborted) return;
          const text = pages[page].trim();
          if (!text || find(lang, page)?.text === text) continue;
          setProgress(`Recording ${label}, page ${page + 1} of ${pages.length}…`);
          await store(
            await recordPageWithGoogleVoice({
              handoutId,
              lang,
              page,
              text,
              voiceName,
              styleDirection,
              eq,
              signal: controller.signal,
            })
          );
        }
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setError(
          `${err?.message || 'Recording failed.'} Finished pages are saved. Press Record again to continue.`
        );
      }
    } finally {
      abortRef.current = null;
      setProgress(null);
    }
  };

  const checkWithAi = async (lang: RecordingLang) => {
    setError(null);
    setProgress(`Checking the ${labelFor(lang)} translation…`);
    try {
      const notes = await onCheckWithAi(lang);
      setAiNotes((prev) => ({ ...prev, [lang]: notes }));
      setOpenLang(lang);
    } catch (err: any) {
      setError(err?.message || 'The check did not finish. Please try again.');
    } finally {
      setProgress(null);
    }
  };

  const uploadPage = async (lang: RecordingLang, page: number, text: string, file: File) => {
    setError(null);
    setProgress(`Saving your recording of page ${page + 1}…`);
    try {
      await store(await recordingFromUpload({ handoutId, lang, page, text, file }));
    } catch (err: any) {
      setError(err?.message || 'Could not save that recording.');
    } finally {
      setProgress(null);
    }
  };

  const togglePreview = (rec: PageRecording) => {
    const key = `${rec.lang}-${rec.page}`;
    const wasPlaying = playingKey === key;
    stopPreview();
    if (wasPlaying) return;
    const audio = new Audio(URL.createObjectURL(rec.wav));
    audio.onended = stopPreview;
    audioRef.current = audio;
    setPlayingKey(key);
    audio.play().catch(stopPreview);
  };

  const removePage = async (rec: PageRecording) => {
    stopPreview();
    await deleteRecording(handoutId, rec.lang, rec.page);
    onRecordingsChange((prev) =>
      prev.filter((r) => !(r.lang === rec.lang && r.page === rec.page))
    );
  };

  const busy = progress !== null;
  const googleLangs = pagesByLang.map((l) => l.lang).filter(googleVoiceSupports);

  return (
    <section
      aria-label="Recordings"
      className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5 max-w-xl">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">2. Check and record</h3>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Each page is recorded once and saved in this browser. Visitors play the saved recording, so
            nothing is generated while they listen. After an edit, only the changed pages need recording again.
          </p>
        </div>
        {busy ? (
          <button type="button" className={buttonClass} onClick={() => abortRef.current?.abort()}>
            <Square size={12} />
            <span>Stop</span>
          </button>
        ) : (
          <button
            type="button"
            className={buttonClass}
            onClick={() => void recordLanguages(googleLangs)}
          >
            <Mic size={12} />
            <span>Record all with {voiceName}</span>
          </button>
        )}
      </div>

      <div role="status" aria-live="polite">
        {progress && (
          <p className="text-xs font-medium text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
            <Loader2 size={12} className="animate-spin" />
            {progress}
          </p>
        )}
        {error && <p className="text-xs font-medium text-red-700 dark:text-red-300">{error}</p>}
      </div>

      <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {pagesByLang.map(({ lang, pages }) => {
          const spoken = (pages || []).map((p) => p.trim());
          const total = spoken.filter(Boolean).length;
          const current = spoken.filter((t, i) => t && find(lang, i)?.text === t).length;
          const outdated = spoken.filter((t, i) => t && find(lang, i) && find(lang, i)!.text !== t).length;
          const isOpen = openLang === lang;
          const flags =
            lang === sourceLang
              ? []
              : spoken.map((t, i) =>
                  t
                    ? analyzeTranslationAnomalies(
                        sourcePages[i] || '',
                        t,
                        lang as Exclude<DocumentLanguage, 'auto'>
                      )
                    : []
                );
          const flagCount = flags.flat().length;
          return (
            <li key={lang} className="py-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-zinc-900 dark:text-white">{labelFor(lang)}</p>
                  <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                    {!pages
                      ? 'Not translated yet'
                      : `${current} of ${total} ${total === 1 ? 'page' : 'pages'} recorded${
                          outdated > 0 ? `, ${outdated} out of date` : ''
                        }`}
                    {flagCount > 0 &&
                      `. Built-in check: ${flagCount} ${flagCount === 1 ? 'spot' : 'spots'} worth a look under Pages`}
                  </p>
                  {lang !== sourceLang && needsSpeakerCheck(lang) && (
                    <>
                      <p className="text-[11px] text-zinc-600 dark:text-zinc-400 max-w-md">
                        Google does not list a voice for this language. Ask a fluent speaker to check the words and the sound under Pages, or upload their own recording.
                      </p>
                      {pages && (
                        <label className="mt-1 flex items-center gap-2 text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checkedLangs.includes(lang)}
                            onChange={(e) => onSetChecked(lang, e.target.checked)}
                          />
                          <span>A fluent speaker has checked this. Put it on the website.</span>
                        </label>
                      )}
                    </>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className={buttonClass}
                    disabled={busy || (Boolean(pages) && current === total)}
                    onClick={() => void recordLanguages([lang])}
                  >
                    <Mic size={12} />
                    <span>{googleVoiceSupports(lang) ? 'Record' : 'Try Google voice'}</span>
                  </button>
                  {pages && lang !== sourceLang && (
                    <button
                      type="button"
                      className={buttonClass}
                      disabled={busy}
                      onClick={() => void checkWithAi(lang)}
                    >
                      Check with AI
                    </button>
                  )}
                  {pages && (
                    <button
                      type="button"
                      className={buttonClass}
                      aria-expanded={isOpen}
                      onClick={() => setOpenLang(isOpen ? null : lang)}
                    >
                      <span>Pages</span>
                      {isOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                    </button>
                  )}
                </div>
              </div>

              {isOpen && pages && (
                <ul className="space-y-1.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 p-2.5">
                  {aiNotes[lang] && (
                    <li className="text-xs text-zinc-700 dark:text-zinc-300">
                      {aiNotes[lang].length === 0 ? (
                        'The AI check found nothing to note.'
                      ) : (
                        <>
                          <p className="font-semibold">AI check notes</p>
                          <ul className="list-disc pl-4">
                            {aiNotes[lang].map((note, i) => (
                              <li key={i}>
                                {note.status === 'auto-fixed' ? 'Fixed: ' : 'Please check: '}
                                {note.originalOrDraft && `“${note.originalOrDraft}”. `}
                                {note.reason || note.suggestedFix}
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                    </li>
                  )}
                  {spoken.map((text, page) => {
                    if (!text && lang === sourceLang) return null;
                    const rec = find(lang, page);
                    const name = `${labelFor(lang)} page ${page + 1}`;
                    return (
                      <li key={page} className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-zinc-700 dark:text-zinc-300">
                          Page {page + 1}:{' '}
                          {!rec
                            ? 'not recorded'
                            : rec.text !== text
                            ? 'out of date, the text has changed'
                            : `${formatLength(rec.durationSec)}, ${
                                rec.source === 'uploaded' ? 'your recording' : 'Google voice'
                              }`}
                        </span>
                        <span className="flex items-center gap-1.5">
                          {rec && (
                            <>
                              <button
                                type="button"
                                className={buttonClass}
                                aria-label={`${playingKey === `${lang}-${page}` ? 'Stop' : 'Play'} ${name}`}
                                onClick={() => togglePreview(rec)}
                              >
                                {playingKey === `${lang}-${page}` ? <Square size={12} /> : <Play size={12} />}
                              </button>
                              <button
                                type="button"
                                className={buttonClass}
                                disabled={busy}
                                aria-label={`Delete recording of ${name}`}
                                onClick={() => void removePage(rec)}
                              >
                                <Trash2 size={12} />
                              </button>
                            </>
                          )}
                          <label className={`${buttonClass} cursor-pointer focus-within:ring-2 focus-within:ring-indigo-500`}>
                            <Upload size={12} />
                            <span>Upload</span>
                            <input
                              type="file"
                              accept="audio/*,.wav,.mp3,.m4a"
                              className="sr-only"
                              disabled={busy}
                              aria-label={`Upload recording for ${name}`}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (file) void uploadPage(lang, page, text, file);
                              }}
                            />
                          </label>
                        </span>
                        {flags[page]?.length > 0 && (
                          <ul className="w-full list-disc pl-4 text-xs text-amber-800 dark:text-amber-300">
                            {flags[page].map((note, i) => (
                              <li key={i}>
                                “{note.originalOrDraft}”: {note.suggestedFix}
                              </li>
                            ))}
                          </ul>
                        )}
                        {lang !== sourceLang && (
                          <textarea
                            value={pages[page]}
                            onChange={(e) => onEditTranslation(lang, page, e.target.value)}
                            disabled={busy}
                            rows={4}
                            aria-label={`Translation of ${name}`}
                            className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-2 text-xs leading-relaxed text-zinc-900 dark:text-white"
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default RecordingsPanel;
