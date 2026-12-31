/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Volume2,
  Square,
  ChevronLeft,
  ChevronRight,
  Languages,
  Search,
  Loader2,
  BookOpen,
  ExternalLink,
  AlertCircle,
  Sparkles,
  FileText,
  Image as ImageIcon,
  List,
  Highlighter,
  X,
} from 'lucide-react';
import { DocumentLanguage } from '../types';
import { DOCUMENT_LANGUAGES, LANGUAGE_BY_CODE } from '../utils/languages';
import {
  PublishedLiveReaderData,
  fetchPublishedLiveReader,
} from '../utils/handoutStorage';

interface LiveHandoutReaderProps {
  handoutId?: string;
  previewData?: PublishedLiveReaderData | null;
  embedded?: boolean;
}

function decodeBase64ToUint8(base64: string): Uint8Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function wrapPcmAsWavBlob(pcmBytes: Uint8Array, sampleRate = 24000, channels = 1): Blob {
  const dataLen = pcmBytes.byteLength;
  const buffer = new ArrayBuffer(44 + dataLen);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataLen, true);
  new Uint8Array(buffer, 44).set(pcmBytes);
  return new Blob([buffer], { type: 'audio/wav' });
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

const SPEECH_BCP47_MAP: Record<string, string> = {
  en: 'en-US',
  es: 'es-ES',
  fr: 'fr-FR',
  de: 'de-DE',
  hi: 'hi-IN',
  ar: 'ar-SA',
  zh: 'zh-CN',
  ko: 'ko-KR',
  pl: 'pl-PL',
  ru: 'ru-RU',
  uk: 'uk-UA',
  vi: 'vi-VN',
  sw: 'sw-KE',
  ne: 'ne-NP',
  so: 'so-SO',
};

interface ReaderSentence {
  text: string;
  paraIdx: number;
}

interface ReaderTocEntry {
  pageIdx: number;
  heading: string;
  sentenceIdx: number;
  snippet: string;
}

function splitPageIntoSentences(pageText: string): ReaderSentence[] {
  const paras = String(pageText || '')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const out: ReaderSentence[] = [];
  paras.forEach((para, paraIdx) => {
    const matches = para.match(/[^.!?。！？]+[.!?。！？]+(?=\s|$)|[^.!?。！？]+$/g);
    if (!matches || matches.length === 0) {
      out.push({ text: para, paraIdx });
    } else {
      matches.forEach((m) => {
        const trimmed = m.trim();
        if (trimmed) out.push({ text: trimmed, paraIdx });
      });
    }
  });
  if (out.length === 0) out.push({ text: String(pageText || ''), paraIdx: 0 });
  return out;
}

function looksLikeHeadingLine(line: string): boolean {
  if (!line || line.length < 3 || line.length > 88) return false;
  if (/[,;]$/.test(line)) return false;
  if (/^(section|part|step|chapter|unit|page|\d+[.)])\s+/i.test(line)) return true;
  if (line === line.toUpperCase() && /[A-Z]/.test(line) && line.length <= 64) return true;
  if (!/[.!?]$/.test(line) && line.split(/\s+/).length <= 10) return true;
  return false;
}

function extractAutoTableOfContents(pages: string[]): ReaderTocEntry[] {
  const items: ReaderTocEntry[] = [];
  const seen = new Set<string>();

  const addEntry = (pageIdx: number, heading: string, sentenceIdx: number, snippet: string) => {
    let clean = String(heading || '')
      .replace(/[.\s·•_-]{3,}\d+\s*$/, '')
      .trim();
    if (!clean) return;
    if (clean.length > 76) clean = `${clean.slice(0, 73).trim()}…`;
    const key = `${pageIdx}|${clean.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    items.push({ pageIdx, heading: clean, sentenceIdx, snippet });
  };

  // 1. Detect explicit printed Table of Contents rows (e.g. "Hours & Location ..... 2")
  pages.forEach((txt) => {
    const lines = String(txt || '')
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);
    lines.forEach((line) => {
      const m = line.match(/^(.{3,72}?)\s*(?:[.·•_-]{2,}|\s{2,})(?:page\s*)?(\d{1,3})\s*$/i);
      if (m) {
        const targetPg = parseInt(m[2], 10) - 1;
        if (targetPg >= 0 && targetPg < pages.length) {
          addEntry(targetPg, m[1], 0, '');
        }
      }
    });
  });

  // 2. Auto-detect headings and first lines on every page
  pages.forEach((txt, pageIdx) => {
    const lines = String(txt || '')
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);
    const sents = splitPageIntoSentences(txt);
    let foundOnPage = 0;
    lines.forEach((line, lineIdx) => {
      if (/^table of contents$/i.test(line)) return;
      if (lineIdx === 0 || (looksLikeHeadingLine(line) && foundOnPage < 5)) {
        const needle = line.slice(0, 24);
        const sentIdx = Math.max(
          0,
          sents.findIndex((s) => s.text.includes(needle))
        );
        addEntry(
          pageIdx,
          line,
          sentIdx,
          lines.slice(lineIdx + 1, lineIdx + 2).join(' ').slice(0, 90)
        );
        foundOnPage += 1;
      }
    });
    if (foundOnPage === 0) {
      addEntry(pageIdx, `Page ${pageIdx + 1}`, 0, '');
    }
  });

  return items.sort((a, b) => (a.pageIdx !== b.pageIdx ? a.pageIdx - b.pageIdx : a.sentenceIdx - b.sentenceIdx));
}

const LiveHandoutReader: React.FC<LiveHandoutReaderProps> = ({
  handoutId,
  previewData = null,
  embedded = false,
}) => {
  const [loadedData, setLoadedData] = useState<PublishedLiveReaderData | null>(previewData);
  const [isLoadingDoc, setIsLoadingDoc] = useState<boolean>(!previewData && Boolean(handoutId));
  const [loadError, setLoadError] = useState<string | null>(null);

  const data = previewData || loadedData;

  const [selectedLang, setSelectedLang] = useState<Exclude<DocumentLanguage, 'auto'> | null>(null);
  const [showLangGate, setShowLangGate] = useState<boolean>(true);
  const [currentPageIdx, setCurrentPageIdx] = useState<number>(0);
  const [viewMode, setViewMode] = useState<'both' | 'text' | 'visual'>('both');
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);

  // Translation cache per language -> pageIndex -> translated text
  const [translatedPagesByLang, setTranslatedPagesByLang] = useState<
    Record<string, Record<number, string>>
  >({});
  const [isTranslatingPage, setIsTranslatingPage] = useState<boolean>(false);

  // Audio & Follow-Along playback state
  const [isReading, setIsReading] = useState<boolean>(false);
  const [isPreparingAudio, setIsPreparingAudio] = useState<boolean>(false);
  const [audioStatus, setAudioStatus] = useState<string>('');
  const [audioError, setAudioError] = useState<string | null>(null);
  const [followAlongEnabled, setFollowAlongEnabled] = useState<boolean>(true);
  const [activeSentenceIdx, setActiveSentenceIdx] = useState<number>(-1);
  const [activeWordSpan, setActiveWordSpan] = useState<{ sentIdx: number; start: number; end: number } | null>(null);

  // Auto-detected Table of Contents & Search state
  const [showTocPanel, setShowTocPanel] = useState<boolean>(false);
  const [tocSearchQuery, setTocSearchQuery] = useState<string>('');
  const [searchHighlightSentIdx, setSearchHighlightSentIdx] = useState<number>(-1);

  // Phrasing / Question search state
  const [askQuery, setAskQuery] = useState<string>('');
  const [isAsking, setIsAsking] = useState<boolean>(false);
  const [askAnswer, setAskAnswer] = useState<string | null>(null);
  const [askError, setAskError] = useState<string | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);
  const readRunIdRef = useRef<number>(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeSentenceElRef = useRef<HTMLSpanElement | null>(null);
  const followAlongRef = useRef<boolean>(followAlongEnabled);
  followAlongRef.current = followAlongEnabled;

  // Load published handout when rendered standalone via /?reader=<id>
  useEffect(() => {
    if (previewData) {
      setLoadedData(previewData);
      setIsLoadingDoc(false);
      setLoadError(null);
      return;
    }
    if (!handoutId) return;

    let cancelled = false;
    setIsLoadingDoc(true);
    setLoadError(null);

    void fetchPublishedLiveReader(handoutId)
      .then((res) => {
        if (cancelled) return;
        if (!res || res.pages.length === 0) {
          setLoadError(
            'This handout reader link could not be found. Please ask CP Center staff for the latest QR code.'
          );
          return;
        }
        setLoadedData(res);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError('Could not load this handout right now. Please try again.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingDoc(false);
      });

    return () => {
      cancelled = true;
    };
  }, [handoutId, previewData]);

  // Initialize language chooser behavior whenever handout loads
  useEffect(() => {
    if (!data) return;
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const urlLang = params?.get('lang');
    if (urlLang && LANGUAGE_BY_CODE.has(urlLang as Exclude<DocumentLanguage, 'auto'>)) {
      setSelectedLang(urlLang as Exclude<DocumentLanguage, 'auto'>);
      setShowLangGate(false);
      return;
    }
    if (!data.webappShowLangPicker) {
      const defaultLang =
        data.language && data.language !== 'auto'
          ? (data.language as Exclude<DocumentLanguage, 'auto'>)
          : 'en';
      setSelectedLang(defaultLang);
      setShowLangGate(false);
    } else if (!selectedLang) {
      setShowLangGate(true);
    }
  }, [data?.id, data?.webappShowLangPicker]);

  // Clamp page index when pages change
  useEffect(() => {
    if (!data) return;
    if (currentPageIdx >= data.pages.length) {
      setCurrentPageIdx(0);
    }
  }, [data?.pages.length, currentPageIdx]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      readRunIdRef.current += 1;
      abortControllerRef.current?.abort();
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current.src = '';
      }
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stopReading = () => {
    readRunIdRef.current += 1;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    if (audioElRef.current) {
      audioElRef.current.onended = null;
      audioElRef.current.ontimeupdate = null;
      audioElRef.current.pause();
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsReading(false);
    setIsPreparingAudio(false);
    setAudioStatus('');
    setActiveSentenceIdx(-1);
    setActiveWordSpan(null);
  };

  const sourceDocLang: Exclude<DocumentLanguage, 'auto'> =
    data?.language && data.language !== 'auto'
      ? (data.language as Exclude<DocumentLanguage, 'auto'>)
      : 'en';

  const activeLang: Exclude<DocumentLanguage, 'auto'> = selectedLang || sourceDocLang;

  const currentPageRawText = data?.pages[currentPageIdx] || '';
  const currentPageImage = data?.pageImages?.[currentPageIdx] || '';
  const hasAnyPageImages = Boolean(data?.pageImages && data.pageImages.some(Boolean));

  const displayedAllPages = useMemo(() => {
    if (!data) return [];
    return data.pages.map((raw, idx) =>
      activeLang === sourceDocLang ? raw : translatedPagesByLang[activeLang]?.[idx] || raw
    );
  }, [data, activeLang, sourceDocLang, translatedPagesByLang]);

  const displayedPageText = displayedAllPages[currentPageIdx] || currentPageRawText;

  const currentPageSentences = useMemo(
    () => splitPageIntoSentences(displayedPageText),
    [displayedPageText]
  );

  const autoTocEntries = useMemo(
    () => extractAutoTableOfContents(displayedAllPages),
    [displayedAllPages]
  );

  const filteredTocAndHits = useMemo(() => {
    const q = tocSearchQuery.trim().toLowerCase();
    const sections = autoTocEntries.filter(
      (entry) =>
        !q ||
        entry.heading.toLowerCase().includes(q) ||
        entry.snippet.toLowerCase().includes(q)
    );
    const passages: Array<{ pageIdx: number; sentenceIdx: number; text: string }> = [];
    if (q) {
      displayedAllPages.forEach((txt, pageIdx) => {
        const sents = splitPageIntoSentences(txt);
        sents.forEach((s, sIdx) => {
          if (s.text.toLowerCase().includes(q)) {
            passages.push({ pageIdx, sentenceIdx: sIdx, text: s.text });
          }
        });
      });
    }
    return { sections, passages: passages.slice(0, 20) };
  }, [autoTocEntries, displayedAllPages, tocSearchQuery]);

  // Smoothly scroll highlighted sentence into view during Follow Along
  useEffect(() => {
    if (followAlongEnabled && isReading && activeSentenceIdx >= 0 && activeSentenceElRef.current) {
      try {
        activeSentenceElRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } catch {
        // Ignore smooth scroll fallback issues
      }
    }
  }, [followAlongEnabled, isReading, activeSentenceIdx, currentPageIdx]);

  const translatePageIfNeeded = async (
    pageIdx: number,
    targetLang: Exclude<DocumentLanguage, 'auto'>,
    signal?: AbortSignal
  ): Promise<string> => {
    if (!data) return '';
    const original = data.pages[pageIdx] || '';
    if (!original.trim() || targetLang === sourceDocLang) return original;

    const cached = translatedPagesByLang[targetLang]?.[pageIdx];
    if (cached) return cached;

    try {
      const res = await fetch('/api/translate-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          text: original.slice(0, 9500),
          targetLanguage: targetLang,
        }),
      });
      if (!res.ok) return original;
      const json = await res.json();
      const translated = typeof json?.translatedText === 'string' && json.translatedText.trim()
        ? json.translatedText.trim()
        : original;

      setTranslatedPagesByLang((prev) => ({
        ...prev,
        [targetLang]: {
          ...(prev[targetLang] || {}),
          [pageIdx]: translated,
        },
      }));
      return translated;
    } catch {
      return original;
    }
  };

  // Automatically translate the currently visible page whenever language or page changes
  useEffect(() => {
    if (!data || showLangGate || activeLang === sourceDocLang) return;
    if (translatedPagesByLang[activeLang]?.[currentPageIdx]) return;

    const controller = new AbortController();
    setIsTranslatingPage(true);
    void translatePageIfNeeded(currentPageIdx, activeLang, controller.signal).finally(() => {
      if (!controller.signal.aborted) {
        setIsTranslatingPage(false);
      }
    });

    return () => {
      controller.abort();
    };
  }, [data?.id, showLangGate, activeLang, sourceDocLang, currentPageIdx]);

  const playBlobOnAudioEl = (
    blob: Blob,
    runId: number,
    onProgress?: (fraction: number) => void
  ): Promise<boolean> => {
    return new Promise((resolve) => {
      if (readRunIdRef.current !== runId) {
        resolve(false);
        return;
      }
      if (!audioElRef.current) {
        audioElRef.current = new Audio();
      }
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
      }
      const url = URL.createObjectURL(blob);
      activeObjectUrlRef.current = url;
      const audio = audioElRef.current;
      audio.src = url;
      audio.playbackRate = playbackSpeed;
      audio.ontimeupdate = () => {
        if (readRunIdRef.current !== runId || !audio.duration || !Number.isFinite(audio.duration)) return;
        onProgress?.(Math.max(0, Math.min(0.999, audio.currentTime / audio.duration)));
      };
      audio.onended = () => {
        audio.ontimeupdate = null;
        resolve(readRunIdRef.current === runId);
      };
      audio.onerror = () => {
        audio.ontimeupdate = null;
        resolve(false);
      };
      audio.play().catch(() => resolve(false));
    });
  };

  const speakSentencesWithDeviceFallback = async (
    sentences: ReaderSentence[],
    startSentenceIdx: number,
    langCode: Exclude<DocumentLanguage, 'auto'>,
    runId: number
  ): Promise<boolean> => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
    window.speechSynthesis.cancel();

    for (let sIdx = startSentenceIdx; sIdx < sentences.length; sIdx++) {
      if (readRunIdRef.current !== runId) return false;
      const textToSpeak = sentences[sIdx].text;
      setActiveSentenceIdx(sIdx);
      setActiveWordSpan(null);

      const ok = await new Promise<boolean>((resolve) => {
        const utter = new SpeechSynthesisUtterance(textToSpeak);
        utter.lang = SPEECH_BCP47_MAP[langCode] || 'en-US';
        utter.rate = playbackSpeed;
        utter.onboundary = (ev) => {
          if (readRunIdRef.current !== runId || !followAlongRef.current) return;
          if (ev.name === 'word' || typeof ev.charIndex === 'number') {
            const start = ev.charIndex || 0;
            let len = (ev as SpeechSynthesisEvent & { charLength?: number }).charLength || 0;
            if (!len) {
              const m = textToSpeak.slice(start).match(/^\S+/);
              len = m ? m[0].length : 0;
            }
            if (len > 0) {
              setActiveWordSpan({
                sentIdx: sIdx,
                start,
                end: Math.min(textToSpeak.length, start + len),
              });
            }
          }
        };
        utter.onend = () => resolve(readRunIdRef.current === runId);
        utter.onerror = () => resolve(false);
        window.speechSynthesis.speak(utter);
      });
      if (!ok) return false;
    }
    return true;
  };

  const pickSentenceIndexByFraction = (
    sentences: ReaderSentence[],
    startIdx: number,
    endIdx: number,
    fraction: number
  ): number => {
    const slice = sentences.slice(startIdx, endIdx);
    if (slice.length === 0) return startIdx;
    const weights = slice.map((s) => Math.max(8, s.text.length));
    const total = weights.reduce((a, b) => a + b, 0) || 1;
    let acc = 0;
    for (let i = 0; i < weights.length; i++) {
      acc += weights[i] / total;
      if (fraction <= acc) return startIdx + i;
    }
    return endIdx - 1;
  };

  const handleListenAndTurnPages = async (fromPageIdx = currentPageIdx, fromSentenceIdx = 0) => {
    if (!data || data.pages.length === 0) return;
    if (isReading && fromSentenceIdx === 0) {
      stopReading();
      return;
    }

    stopReading();
    const runId = readRunIdRef.current + 1;
    readRunIdRef.current = runId;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setAudioError(null);
    setSearchHighlightSentIdx(-1);
    setIsReading(true);

    // Fast path: if playing original document language from start AND a pre-rendered studio WAV is published, play it with automatic page turning & sentence follow-along!
    if (
      activeLang === sourceDocLang &&
      data.hasAudio &&
      data.audioUrl &&
      fromPageIdx === 0 &&
      fromSentenceIdx === 0
    ) {
      try {
        setIsPreparingAudio(true);
        setAudioStatus('Playing recorded studio audio with Follow Along…');
        if (!audioElRef.current) {
          audioElRef.current = new Audio();
        }
        const audio = audioElRef.current;
        audio.src = `${data.audioUrl}?t=${data.updatedAtMs || Date.now()}`;
        audio.playbackRate = playbackSpeed;

        const weights = data.pages.map((p) => Math.max(40, p.trim().length));
        const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
        const pageBounds: Array<{ start: number; end: number }> = [];
        let acc = 0;
        for (let i = 0; i < weights.length; i++) {
          const next = acc + weights[i] / totalWeight;
          pageBounds.push({ start: acc, end: next });
          acc = next;
        }
        const allPageSents = data.pages.map((p) => splitPageIntoSentences(p));

        audio.ontimeupdate = () => {
          if (readRunIdRef.current !== runId || !audio.duration || !Number.isFinite(audio.duration)) return;
          const pct = Math.max(0, Math.min(0.999, audio.currentTime / audio.duration));
          const idx = pageBounds.findIndex((b) => pct >= b.start && pct <= b.end);
          if (idx >= 0) {
            setCurrentPageIdx(idx);
            const b = pageBounds[idx];
            const localFrac = Math.max(0, Math.min(0.999, (pct - b.start) / Math.max(0.001, b.end - b.start)));
            const sents = allPageSents[idx] || [];
            setActiveSentenceIdx(pickSentenceIndexByFraction(sents, 0, sents.length, localFrac));
            setActiveWordSpan(null);
          }
        };
        audio.onended = () => {
          if (readRunIdRef.current === runId) {
            setIsReading(false);
            setIsPreparingAudio(false);
            setAudioStatus('');
            setActiveSentenceIdx(-1);
            setActiveWordSpan(null);
          }
        };

        await audio.play();
        if (readRunIdRef.current === runId) {
          setIsPreparingAudio(false);
          return;
        }
      } catch {
        // Fall through to per-page Gemini / device speech
      }
    }

    // Per-page studio Gemini TTS with live Follow-Along highlighting & automatic page turning
    try {
      for (let p = fromPageIdx; p < data.pages.length; p++) {
        if (readRunIdRef.current !== runId || controller.signal.aborted) break;
        setCurrentPageIdx(p);
        setIsPreparingAudio(true);
        setAudioStatus(`Preparing Page ${p + 1} of ${data.pages.length}…`);

        const pageText = await translatePageIfNeeded(p, activeLang, controller.signal);
        if (readRunIdRef.current !== runId || controller.signal.aborted) break;
        if (!pageText.trim()) continue;

        const pageSents = splitPageIntoSentences(pageText);
        const startSent = p === fromPageIdx ? Math.min(fromSentenceIdx, Math.max(0, pageSents.length - 1)) : 0;

        // Group sentences into chunks (~900 chars) while preserving exact sentence index ranges
        const sentChunks: Array<{ text: string; startIdx: number; endIdx: number }> = [];
        let curText = '';
        let curStart = startSent;
        for (let s = startSent; s < pageSents.length; s++) {
          const piece = pageSents[s].text;
          if (curText && curText.length + piece.length + 1 > 900) {
            sentChunks.push({ text: curText, startIdx: curStart, endIdx: s });
            curText = piece;
            curStart = s;
          } else {
            curText = curText ? `${curText} ${piece}` : piece;
          }
        }
        if (curText) {
          sentChunks.push({ text: curText, startIdx: curStart, endIdx: pageSents.length });
        }

        for (let c = 0; c < sentChunks.length; c++) {
          if (readRunIdRef.current !== runId || controller.signal.aborted) break;
          const chunk = sentChunks[c];
          setIsPreparingAudio(true);
          setActiveSentenceIdx(chunk.startIdx);
          setActiveWordSpan(null);
          setAudioStatus(
            sentChunks.length > 1
              ? `Reading Page ${p + 1}/${data.pages.length} (part ${c + 1}/${sentChunks.length})…`
              : `Reading Page ${p + 1} of ${data.pages.length}…`
          );

          let playedViaStudio = false;
          try {
            const resp = await fetch('/api/tts-preview', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                voiceName: data.voiceName || 'Zephyr',
                text: chunk.text,
                styleDirection: data.styleDirection || undefined,
                language: activeLang,
                hmongPhoneticAssist: true,
              }),
            });
            if (resp.ok) {
              const payload = await resp.json();
              if (typeof payload?.audioData === 'string' && payload.audioData.length > 0) {
                const rawBytes = decodeBase64ToUint8(payload.audioData);
                const blob = hasRiffWaveHeader(rawBytes)
                  ? new Blob([rawBytes as unknown as BlobPart], { type: 'audio/wav' })
                  : wrapPcmAsWavBlob(rawBytes, 24000, 1);
                setIsPreparingAudio(false);
                playedViaStudio = await playBlobOnAudioEl(blob, runId, (frac) => {
                  setActiveSentenceIdx(
                    pickSentenceIndexByFraction(pageSents, chunk.startIdx, chunk.endIdx, frac)
                  );
                  setActiveWordSpan(null);
                });
              }
            }
          } catch {
            playedViaStudio = false;
          }

          if (!playedViaStudio && readRunIdRef.current === runId && !controller.signal.aborted) {
            setIsPreparingAudio(false);
            await speakSentencesWithDeviceFallback(
              pageSents.slice(0, chunk.endIdx),
              chunk.startIdx,
              activeLang,
              runId
            );
          }
        }
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setAudioError('Audio playback could not finish. Tap Listen to try again.');
      }
    } finally {
      if (readRunIdRef.current === runId) {
        setIsReading(false);
        setIsPreparingAudio(false);
        setAudioStatus('');
        setActiveSentenceIdx(-1);
        setActiveWordSpan(null);
      }
    }
  };

  useEffect(() => {
    if (audioElRef.current) {
      audioElRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed]);

  const handleSelectLanguage = (code: Exclude<DocumentLanguage, 'auto'>) => {
    stopReading();
    setSelectedLang(code);
    setShowLangGate(false);
    setAskAnswer(null);
  };

  const handleAskQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !askQuery.trim() || isAsking) return;

    setAskError(null);
    setIsAsking(true);
    try {
      const res = await fetch('/api/reader-ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: askQuery.trim(),
          documentText: data.pages.join('\n\n'),
          targetLanguage: activeLang,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAskError(typeof json?.error === 'string' ? json.error : 'Could not answer right now.');
        return;
      }
      setAskAnswer(typeof json?.answer === 'string' ? json.answer : null);
    } catch {
      setAskError('Could not reach handout helper right now.');
    } finally {
      setIsAsking(false);
    }
  };

  const activeLangMeta = LANGUAGE_BY_CODE.get(activeLang);

  if (isLoadingDoc) {
    return (
      <div className="min-h-screen bg-[#FAFAFB] dark:bg-zinc-950 flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-zinc-600 dark:text-zinc-300">
          <Loader2 size={24} className="animate-spin text-indigo-600" />
          <p className="text-sm font-medium">Loading your handout…</p>
        </div>
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div className={`${embedded ? 'p-6' : 'min-h-screen'} bg-[#FAFAFB] dark:bg-zinc-950 flex items-center justify-center p-6`}>
        <div className="max-w-md w-full rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 text-center space-y-3">
          <AlertCircle size={26} className="mx-auto text-amber-500" />
          <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
            Handout Not Available Yet
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
            {loadError || 'Add document text in Step 1 to generate the live reader page automatically.'}
          </p>
        </div>
      </div>
    );
  }

  const featuredLangOptions = (data.webappFeaturedLangs || ['en', 'es'])
    .map((code) => LANGUAGE_BY_CODE.get(code))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  return (
    <div
      className={
        embedded
          ? 'rounded-xl border border-zinc-200 dark:border-zinc-800 bg-[#FAFAFB] dark:bg-zinc-950 overflow-hidden'
          : 'min-h-screen w-full overflow-y-auto bg-[#FAFAFB] dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100'
      }
    >
      <div className={embedded ? 'p-4 space-y-4' : 'max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5'}>
        {/* Reader Header */}
        <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                CP Center Live Reader
              </span>
              {data.yearTag && (
                <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                  · {data.yearTag}
                </span>
              )}
            </div>
            <h1 className="text-lg sm:text-xl font-semibold text-zinc-900 dark:text-white truncate mt-0.5">
              {data.title}
            </h1>
          </div>

          {!showLangGate && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowTocPanel((prev) => !prev)}
                aria-expanded={showTocPanel}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  showTocPanel
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200'
                    : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-100'
                }`}
              >
                <List size={13} className="text-indigo-600 dark:text-indigo-400" />
                <span>Contents ({autoTocEntries.length})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopReading();
                  setShowLangGate(true);
                }}
                className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-100 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Languages size={13} className="text-indigo-600 dark:text-indigo-400" />
                <span>{activeLangMeta ? activeLangMeta.label.split(' (')[0] : 'Language'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Step 1: Client Language Chooser Gate */}
        {showLangGate ? (
          <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6 space-y-5 shadow-sm">
            <div className="space-y-1">
              <h2 className="text-base sm:text-lg font-semibold text-zinc-900 dark:text-white">
                Choose your language to read &amp; listen
              </h2>
              <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
                Select a language below. Pages will translate and turn automatically as the handout reads aloud.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {featuredLangOptions.map((lang) => (
                <button
                  key={lang.value}
                  type="button"
                  onClick={() => handleSelectLanguage(lang.value)}
                  className="text-left px-4 py-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50/80 dark:bg-zinc-950 hover:border-indigo-500 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30 transition-colors flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                      {lang.label.split(' (')[0]}
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Read &amp; listen in {lang.ttsPromptName}
                    </p>
                  </div>
                  <ChevronRight size={16} className="text-zinc-400 shrink-0" />
                </button>
              ))}
            </div>

            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800">
              <label
                htmlFor={`more-langs-${data.id}`}
                className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5"
              >
                More languages (27 total)
              </label>
              <select
                id={`more-langs-${data.id}`}
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) {
                    handleSelectLanguage(e.target.value as Exclude<DocumentLanguage, 'auto'>);
                  }
                }}
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-900 dark:text-white"
              >
                <option value="">Choose another language…</option>
                {DOCUMENT_LANGUAGES.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          <>
            {/* Auto-Detected Table of Contents & Search Panel */}
            {showTocPanel && (
              <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <List size={14} className="text-indigo-600 dark:text-indigo-400" />
                    <h2 className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-white">
                      Table of Contents &amp; Search
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowTocPanel(false)}
                    className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                    aria-label="Close Table of Contents"
                  >
                    <X size={14} />
                  </button>
                </div>

                <div className="relative">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="search"
                    value={tocSearchQuery}
                    onChange={(e) => setTocSearchQuery(e.target.value)}
                    placeholder="Search sections, headings, or any word in this handout…"
                    aria-label="Search table of contents and handout text"
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs sm:text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>

                <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                  {filteredTocAndHits.sections.length > 0 && (
                    <>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 pt-1">
                        {tocSearchQuery.trim()
                          ? `Matching Sections (${filteredTocAndHits.sections.length})`
                          : `Auto-Detected Sections (${filteredTocAndHits.sections.length})`}
                      </p>
                      {filteredTocAndHits.sections.map((entry, idx) => (
                        <button
                          key={`${entry.pageIdx}-${entry.sentenceIdx}-${idx}`}
                          type="button"
                          onClick={() => {
                            setCurrentPageIdx(entry.pageIdx);
                            setSearchHighlightSentIdx(entry.sentenceIdx);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-lg border text-xs flex items-baseline justify-between gap-3 transition-colors ${
                            !tocSearchQuery.trim() && entry.pageIdx === currentPageIdx
                              ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 font-semibold text-zinc-900 dark:text-white'
                              : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950 hover:border-indigo-400 text-zinc-800 dark:text-zinc-200'
                          }`}
                        >
                          <span className="truncate">{entry.heading}</span>
                          <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 shrink-0 tabular-nums">
                            Page {entry.pageIdx + 1}
                          </span>
                        </button>
                      ))}
                    </>
                  )}

                  {tocSearchQuery.trim() && filteredTocAndHits.passages.length > 0 && (
                    <>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 pt-2">
                        Matching Passages ({filteredTocAndHits.passages.length})
                      </p>
                      {filteredTocAndHits.passages.map((hit, idx) => (
                        <button
                          key={`hit-${hit.pageIdx}-${hit.sentenceIdx}-${idx}`}
                          type="button"
                          onClick={() => {
                            setCurrentPageIdx(hit.pageIdx);
                            setSearchHighlightSentIdx(hit.sentenceIdx);
                          }}
                          className="w-full text-left px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950 hover:border-indigo-400 space-y-0.5 transition-colors"
                        >
                          <span className="block font-mono text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                            Jump to Page {hit.pageIdx + 1}
                          </span>
                          <span className="block text-xs text-zinc-700 dark:text-zinc-200 line-clamp-2">
                            {hit.text}
                          </span>
                        </button>
                      ))}
                    </>
                  )}

                  {tocSearchQuery.trim() &&
                    filteredTocAndHits.sections.length === 0 &&
                    filteredTocAndHits.passages.length === 0 && (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 py-2">
                        No sections or passages match &ldquo;{tocSearchQuery.trim()}&rdquo;.
                      </p>
                    )}
                </div>
              </div>
            )}

            {/* Audio & Page Controls Bar */}
            <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleListenAndTurnPages(currentPageIdx, 0)}
                    className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                      isReading
                        ? 'bg-red-600 hover:bg-red-500 text-white'
                        : 'bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white'
                    }`}
                  >
                    {isPreparingAudio ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : isReading ? (
                      <Square size={14} />
                    ) : (
                      <Volume2 size={14} />
                    )}
                    <span>
                      {isReading
                        ? 'Stop Reading'
                        : data.pages.length > 1
                        ? `Listen & Turn Pages (from Pg ${currentPageIdx + 1})`
                        : 'Listen Aloud'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFollowAlongEnabled((prev) => !prev)}
                    aria-pressed={followAlongEnabled}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      followAlongEnabled
                        ? 'border-amber-400 bg-amber-100/80 dark:bg-amber-900/40 dark:border-amber-600 text-amber-950 dark:text-amber-200'
                        : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    <Highlighter size={12} />
                    <span>Follow Along: {followAlongEnabled ? 'On' : 'Off'}</span>
                  </button>

                  <div className="inline-flex items-center rounded-lg border border-zinc-200 dark:border-zinc-700 p-0.5 bg-zinc-50 dark:bg-zinc-950">
                    {[0.85, 1, 1.15].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => setPlaybackSpeed(spd)}
                        className={`px-2 py-1 rounded-md text-[11px] font-mono font-semibold transition-colors ${
                          playbackSpeed === spd
                            ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                </div>

                {hasAnyPageImages && (
                  <div className="inline-flex items-center rounded-lg border border-zinc-200 dark:border-zinc-700 p-0.5 bg-zinc-50 dark:bg-zinc-950 text-[11px]">
                    {(
                      [
                        { id: 'both', label: 'Page + Text', icon: BookOpen },
                        { id: 'visual', label: 'Page Image', icon: ImageIcon },
                        { id: 'text', label: 'Large Text', icon: FileText },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setViewMode(m.id)}
                        className={`px-2.5 py-1 rounded-md font-semibold inline-flex items-center gap-1 transition-colors ${
                          viewMode === m.id
                            ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        <m.icon size={11} />
                        <span>{m.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {(audioStatus || isTranslatingPage || audioError) && (
                <p
                  className={`text-xs flex items-center gap-1.5 ${
                    audioError
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-indigo-700 dark:text-indigo-300'
                  }`}
                >
                  {(isPreparingAudio || isTranslatingPage) && (
                    <Loader2 size={12} className="animate-spin shrink-0" />
                  )}
                  <span>
                    {audioError ||
                      (isTranslatingPage
                        ? `Translating Page ${currentPageIdx + 1} into ${activeLangMeta?.label.split(' (')[0] || activeLang}…`
                        : audioStatus)}
                  </span>
                </p>
              )}
            </div>

            {/* Active Document Page Viewer */}
            <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden shadow-sm">
              {/* Page Turning Header */}
              <div className="px-4 py-3 bg-zinc-50 dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={currentPageIdx === 0}
                  onClick={() => setCurrentPageIdx((i) => Math.max(0, i - 1))}
                  className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 disabled:opacity-40 text-xs font-semibold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1"
                >
                  <ChevronLeft size={14} />
                  <span>Previous</span>
                </button>

                <div className="flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-300">
                  <span className="tabular-nums font-semibold">
                    Page {currentPageIdx + 1} of {data.pages.length}
                  </span>
                  {data.pages.length > 1 && (
                    <select
                      aria-label="Jump to page"
                      value={currentPageIdx}
                      onChange={(e) => setCurrentPageIdx(Number(e.target.value))}
                      className="rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1 text-xs"
                    >
                      {data.pages.map((_, idx) => (
                        <option key={idx} value={idx}>
                          Page {idx + 1}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <button
                  type="button"
                  disabled={currentPageIdx >= data.pages.length - 1}
                  onClick={() => setCurrentPageIdx((i) => Math.min(data.pages.length - 1, i + 1))}
                  className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 disabled:opacity-40 text-xs font-semibold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1"
                >
                  <span>Next</span>
                  <ChevronRight size={14} />
                </button>
              </div>

              {/* Page Progress Bar */}
              <div className="h-1 bg-zinc-100 dark:bg-zinc-800">
                <div
                  className="h-full bg-indigo-600 transition-all duration-300"
                  style={{
                    width: `${Math.round(((currentPageIdx + 1) / Math.max(1, data.pages.length)) * 100)}%`,
                  }}
                />
              </div>

              {/* Page Body (Visual PDF Page + Readable Text) */}
              <div className="p-4 sm:p-6 space-y-5">
                {currentPageImage && viewMode !== 'text' && (
                  <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-950 p-2 flex justify-center">
                    <img
                      src={currentPageImage}
                      alt={`${data.title} — Page ${currentPageIdx + 1}`}
                      className="max-h-[460px] w-auto object-contain rounded shadow-sm"
                    />
                  </div>
                )}

                {(viewMode !== 'visual' || !currentPageImage) && (
                  <div className="space-y-3">
                    <div className="text-sm sm:text-base leading-relaxed text-zinc-800 dark:text-zinc-100 space-y-3">
                      {Array.from(
                        currentPageSentences.reduce((map, sent, idx) => {
                          const list = map.get(sent.paraIdx) || [];
                          list.push({ sent, idx });
                          map.set(sent.paraIdx, list);
                          return map;
                        }, new Map<number, Array<{ sent: ReaderSentence; idx: number }>>())
                      ).map(([paraIdx, items]) => (
                        <p key={paraIdx} className="leading-relaxed">
                          {items.map(({ sent, idx }) => {
                            const isSpoken = followAlongEnabled && isReading && idx === activeSentenceIdx;
                            const isSearchHit = !isSpoken && idx === searchHighlightSentIdx;
                            const hasWordSpan =
                              isSpoken &&
                              activeWordSpan &&
                              activeWordSpan.sentIdx === idx &&
                              activeWordSpan.end > activeWordSpan.start &&
                              activeWordSpan.end <= sent.text.length;

                            return (
                              <React.Fragment key={idx}>
                                <span
                                  ref={isSpoken ? activeSentenceElRef : undefined}
                                  onClick={() => void handleListenAndTurnPages(currentPageIdx, idx)}
                                  title="Click to start reading from this sentence"
                                  className={`rounded px-0.5 cursor-pointer transition-colors ${
                                    isSpoken
                                      ? 'bg-amber-200 dark:bg-amber-500/35 text-zinc-950 dark:text-amber-50 ring-2 ring-amber-300 dark:ring-amber-500/60'
                                      : isSearchHit
                                      ? 'bg-sky-100 dark:bg-sky-900/50 text-zinc-950 dark:text-sky-100'
                                      : 'hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
                                  }`}
                                >
                                  {hasWordSpan && activeWordSpan ? (
                                    <>
                                      {sent.text.slice(0, activeWordSpan.start)}
                                      <span className="bg-amber-500 text-white rounded px-0.5">
                                        {sent.text.slice(activeWordSpan.start, activeWordSpan.end)}
                                      </span>
                                      {sent.text.slice(activeWordSpan.end)}
                                    </>
                                  ) : (
                                    sent.text
                                  )}
                                </span>{' '}
                              </React.Fragment>
                            );
                          })}
                        </p>
                      ))}
                    </div>
                    <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
                      Tip: Tap any sentence above to start listening and following along from that spot.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Phrasing & Question Lookup Bar */}
            <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
              <form onSubmit={handleAskQuestion} className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
                  />
                  <input
                    type="text"
                    value={askQuery}
                    onChange={(e) => setAskQuery(e.target.value)}
                    placeholder="Ask a question or look up any word/phrase in this handout…"
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs sm:text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isAsking || !askQuery.trim()}
                  className="px-4 py-2 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 disabled:opacity-45 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  {isAsking ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                  <span>{isAsking ? 'Checking…' : 'Explain'}</span>
                </button>
              </form>

              {askError && (
                <p className="text-xs text-red-600 dark:text-red-400">{askError}</p>
              )}

              {askAnswer && (
                <div className="rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900/60 p-3 text-xs sm:text-sm text-zinc-800 dark:text-zinc-100 leading-relaxed">
                  {askAnswer}
                </div>
              )}

              {data.sourceLink && /^https?:\/\//i.test(data.sourceLink) && (
                <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex justify-end">
                  <a
                    href={data.sourceLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
                  >
                    <span>Open original document</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default LiveHandoutReader;
