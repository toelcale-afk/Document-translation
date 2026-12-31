/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { READER_TEXT } from './readerText';
import { DocumentLanguage } from '../types';
import { DOCUMENT_LANGUAGES } from './languages';
import { SpokenSpan } from './recordings';

export interface PageAudioRef {
  /** Audio file path relative to the web page */
  src: string;
  spans: SpokenSpan[];
}

export interface StandaloneHtmlInput {
  id: string;
  title: string;
  yearTag: string;
  sourceLink?: string;
  driveAudioLink?: string;
  language: DocumentLanguage;
  webappShowLangPicker: boolean;
  webappFeaturedLangs: Array<Exclude<DocumentLanguage, 'auto'>>;
  pages: string[];
  pageImages?: string[];
  /** Optional pre-translated page arrays keyed by language code (e.g. 'es', 'hmn-white') */
  bundledTranslations?: Record<string, string[]>;
  /** Optional base64 data URL (data:audio/wav;base64,...) of studio WAV audio */
  embeddedAudioDataUrl?: string | null;
  /** Optional per-page timestamp ranges in seconds for auto-turning pages with studio audio */
  pageRanges?: Array<{ start: number; end: number }>;
  /** Saved recordings keyed by language code, one entry per page (null where none exists) */
  recordings?: Record<string, Array<PageAudioRef | null>>;
  /** Optional caption shown in footer */
  caption?: string;
}

const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const SAFE_AUDIO_DATA_URL_RE = /^data:audio\/(wav|mpeg|ogg|webm);base64,[A-Za-z0-9+/=]+$/;

function escapeHtmlText(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScriptTag(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function sanitizeHttpUrl(raw?: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Ignore invalid URLs
  }
  return '';
}

function sanitizeDriveAudioUrl(raw?: string): string {
  const safe = sanitizeHttpUrl(raw);
  if (!safe) return '';
  const match = safe.match(/\/file\/d\/([a-zA-Z0-9_-]{10,120})/) || safe.match(/[?&]id=([a-zA-Z0-9_-]{10,120})/);
  if (match?.[1]) {
    return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(match[1])}`;
  }
  return safe;
}

export function blobToBase64DataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      if (SAFE_AUDIO_DATA_URL_RE.test(res)) {
        resolve(res);
      } else {
        reject(new Error('Unsupported audio format'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read audio blob'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Generates a single, self-contained HTML web page for CP Center handouts.
 * Works directly when uploaded to any website (WordPress / Webfitters / static host)
 * or opened locally — with zero server or Google Apps Script setup required.
 */
export function generateStandaloneHandoutHtml(input: StandaloneHtmlInput): string {
  const cleanTitle = (input.title || 'CP Center Handout').trim().slice(0, 120) || 'CP Center Handout';
  const cleanYear = (input.yearTag || '').trim().slice(0, 24);
  // Blank pages are dropped, so translations, pictures and recordings must drop the same ones.
  const keptPages = (input.pages || [])
    .map((p, i) => ({ text: String(p || '').trim(), i }))
    .filter((p) => p.text)
    .slice(0, 60);
  const cleanPages = keptPages.map((p) => p.text);
  if (cleanPages.length === 0) {
    cleanPages.push('No handout content added yet.');
  }

  const safeImages = keptPages
    .slice(0, 20)
    .map((p) => input.pageImages?.[p.i])
    .map((img) => (typeof img === 'string' && SAFE_IMAGE_DATA_URL_RE.test(img) ? img : ''));

  const safeTranslations: Record<string, string[]> = {};
  if (input.bundledTranslations && typeof input.bundledTranslations === 'object') {
    for (const [code, arr] of Object.entries(input.bundledTranslations)) {
      if (Array.isArray(arr) && arr.length > 0 && /^[a-zA-Z0-9-]{2,24}$/.test(code)) {
        safeTranslations[code] = keptPages.map((p) => String(arr[p.i] || '').trim());
      }
    }
  }

  const safeRecordings: Record<string, Array<PageAudioRef | null>> = {};
  for (const [code, refs] of Object.entries(input.recordings || {})) {
    const kept = keptPages.map((p) => refs[p.i] || null);
    if (kept.some(Boolean)) safeRecordings[code] = kept;
  }

  const safeAudioDataUrl =
    input.embeddedAudioDataUrl && SAFE_AUDIO_DATA_URL_RE.test(input.embeddedAudioDataUrl)
      ? input.embeddedAudioDataUrl
      : '';

  const safePageRanges = Array.isArray(input.pageRanges)
    ? input.pageRanges
        .filter(
          (r) =>
            r &&
            typeof r.start === 'number' &&
            typeof r.end === 'number' &&
            Number.isFinite(r.start) &&
            Number.isFinite(r.end) &&
            r.end >= r.start
        )
        .map((r) => ({ start: Math.max(0, r.start), end: Math.max(0, r.end) }))
    : [];

  const BCP47_BY_CODE: Record<string, string> = {
    en: 'en-US',
    es: 'es-MX',
    'hmn-white': 'hmn',
    'hmn-green': 'hmn',
    sw: 'sw-KE',
    ar: 'ar-SA',
    my: 'my-MM',
    prs: 'fa-AF',
    fr: 'fr-FR',
    de: 'de-DE',
    hi: 'hi-IN',
    kar: 'kar',
    ko: 'ko-KR',
    lo: 'lo-LA',
    zh: 'zh-CN',
    ne: 'ne-NP',
    ps: 'ps-AF',
    pl: 'pl-PL',
    ru: 'ru-RU',
    so: 'so-SO',
    uk: 'uk-UA',
    vi: 'vi-VN',
    oj: 'oj',
    win: 'win',
    mez: 'mez',
    one: 'one',
    pot: 'pot',
  };

  const catalog = DOCUMENT_LANGUAGES.map((l) => ({
    code: l.value,
    label: l.label,
    shortLabel: l.label.split(' (')[0],
    bcp47: BCP47_BY_CODE[l.value] || 'en-US',
    googleCode: l.value.startsWith('hmn') ? 'hmn' : l.value === 'zh' ? 'zh-CN' : l.value.split('-')[0],
  }));

  const sourceLanguage = !input.language || input.language === 'auto' ? 'en' : input.language;
  const payload = {
    id: String(input.id || 'cp-handout').slice(0, 128),
    title: cleanTitle,
    yearTag: cleanYear,
    sourceLink: sanitizeHttpUrl(input.sourceLink),
    externalAudioUrl: sanitizeDriveAudioUrl(input.driveAudioLink),
    sourceLanguage: input.language || 'auto',
    showLangPicker: input.webappShowLangPicker !== false,
    // Buttons appear only for languages that are ready; the rest stay in the "More languages" list.
    featuredLangs: (
      input.webappFeaturedLangs && input.webappFeaturedLangs.length > 0
        ? input.webappFeaturedLangs
        : ['en', 'es', 'hmn-white', 'hmn-green']
    ).filter((code) => code === sourceLanguage || safeTranslations[code]),
    pages: cleanPages,
    pageImages: safeImages,
    translations: safeTranslations,
    recordings: safeRecordings,
    embeddedAudio: safeAudioDataUrl,
    pageRanges: safePageRanges,
    caption: (input.caption || 'CP Center Accessible Handout').trim().slice(0, 120),
    languages: catalog,
    uiText: READER_TEXT,
  };

  const escapedTitle = escapeHtmlText(cleanTitle);
  const escapedYear = cleanYear ? ` (${escapeHtmlText(cleanYear)})` : '';
  const serializedPayload = safeJsonForScriptTag(payload);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapedTitle}${escapedYear} — Audio &amp; Language Reader</title>
  <meta name="description" content="Accessible audio and multilingual reader for ${escapedTitle}." />
  <style>
    :root {
      --bg: #f8fafc;
      --card: #ffffff;
      --border: #e2e8f0;
      --text: #0f172a;
      --muted: #475569;
      --accent: #312e81;
      --accent-hover: #3730a3;
      --accent-soft: #eef2ff;
      --success-bg: #ecfdf5;
      --success-text: #065f46;
      --warn-bg: #fffbeb;
      --warn-text: #92400e;
      --radius: 14px;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.6;
      -webkit-font-smoothing: antialiased;
    }
    .wrap {
      max-width: 860px;
      margin: 0 auto;
      padding: 20px 16px 56px;
    }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 20px;
      margin-bottom: 16px;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
    }
    .header-row {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
    }
    h1 {
      margin: 0;
      font-size: 1.45rem;
      line-height: 1.25;
      letter-spacing: -0.02em;
    }
    .sub {
      margin: 4px 0 0;
      font-size: 0.875rem;
      color: var(--muted);
    }
    .badge {
      display: inline-block;
      font-size: 0.75rem;
      font-weight: 600;
      padding: 3px 10px;
      border-radius: 6px;
      background: var(--accent-soft);
      color: var(--accent);
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      padding: 10px 16px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: #fff;
      color: var(--text);
      font-size: 0.9rem;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.15s ease, border-color 0.15s ease;
      text-decoration: none;
    }
    .btn:hover:not(:disabled) { background: #f1f5f9; border-color: #cbd5e1; }
    .btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .btn-primary {
      background: var(--accent);
      border-color: var(--accent);
      color: #fff;
    }
    .btn-primary:hover:not(:disabled) { background: var(--accent-hover); border-color: var(--accent-hover); }
    .btn-stop {
      background: #dc2626;
      border-color: #dc2626;
      color: #fff;
    }
    .btn-stop:hover:not(:disabled) { background: #b91c1c; }
    .btn-sm { padding: 7px 12px; font-size: 0.82rem; border-radius: 8px; }
    .lang-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: 10px;
      margin: 16px 0;
    }
    .lang-btn {
      padding: 14px 12px;
      text-align: left;
      flex-direction: column;
      align-items: flex-start;
      gap: 3px;
    }
    .lang-btn-sub {
      font-size: 0.72rem;
      font-weight: 500;
      color: var(--muted);
    }
    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }
    select, input[type="search"] {
      font-family: inherit;
      font-size: 0.9rem;
      padding: 9px 12px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: #fff;
      color: var(--text);
    }
    input[type="search"] { flex: 1; min-width: 190px; }
    .status {
      margin-top: 10px;
      padding: 10px 12px;
      border-radius: 10px;
      font-size: 0.85rem;
      background: var(--accent-soft);
      color: var(--accent);
      display: none;
    }
    .status.show { display: block; }
    .status.warn { background: var(--warn-bg); color: var(--warn-text); }
    .status.ok { background: var(--success-bg); color: var(--success-text); }
    .page-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding-bottom: 14px;
      margin-bottom: 16px;
      border-bottom: 1px solid var(--border);
    }
    .page-indicator {
      font-weight: 700;
      font-size: 0.95rem;
      font-variant-numeric: tabular-nums;
    }
    .page-image-box {
      margin-bottom: 16px;
      text-align: center;
      background: #f1f5f9;
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 10px;
    }
    .page-image-box img {
      max-width: 100%;
      height: auto;
      border-radius: 6px;
      display: block;
      margin: 0 auto;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
    }
    .page-text {
      font-size: 1.06rem;
      line-height: 1.82;
      word-break: break-word;
      color: var(--text);
    }
    .page-text.reading {
      background: #f8faff;
      border-left: 3px solid var(--accent);
      padding: 12px 16px;
      border-radius: 8px;
    }
    .page-para {
      margin: 0 0 0.85em;
    }
    .page-para:last-child { margin-bottom: 0; }
    .spoken-sent {
      border-radius: 4px;
      padding: 1px 2px;
      cursor: pointer;
      transition: background 0.18s ease, color 0.18s ease;
    }
    .spoken-sent:hover {
      background: #eef2ff;
    }
    .spoken-sent.active-sent {
      background: #fef08a;
      color: #0f172a;
      box-shadow: 0 0 0 2px #fde047;
    }
    .spoken-sent.search-hit {
      background: #dbeafe;
      color: #0f172a;
    }
    .spoken-word-active {
      background: #f59e0b;
      color: #ffffff;
      border-radius: 3px;
      padding: 0 2px;
    }
    .btn-toggle-on {
      background: #fef9c3;
      border-color: #eab308;
      color: #713f12;
    }
    .btn-toggle-on:hover:not(:disabled) {
      background: #fef08a;
      border-color: #ca8a04;
    }
    .toc-panel {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 16px 18px;
      margin-bottom: 16px;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
    }
    .toc-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 10px;
    }
    .toc-title {
      font-size: 0.92rem;
      font-weight: 700;
      margin: 0;
      color: var(--text);
    }
    .toc-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-top: 10px;
      max-height: 290px;
      overflow-y: auto;
    }
    .toc-item {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
      width: 100%;
      text-align: left;
      padding: 9px 12px;
      border-radius: 9px;
      border: 1px solid var(--border);
      background: #f8fafc;
      color: var(--text);
      font-size: 0.87rem;
      cursor: pointer;
      transition: background 0.14s ease, border-color 0.14s ease;
    }
    .toc-item:hover {
      border-color: var(--accent);
      background: var(--accent-soft);
    }
    .toc-item.current {
      border-color: var(--accent);
      background: var(--accent-soft);
      font-weight: 700;
    }
    .toc-item-pg {
      font-size: 0.74rem;
      font-weight: 700;
      color: var(--accent);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .toc-section-label {
      font-size: 0.74rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
      margin: 12px 0 4px;
    }
    .search-result {
      padding: 10px 12px;
      border: 1px solid var(--border);
      border-radius: 10px;
      margin-top: 8px;
      background: #f8fafc;
      cursor: pointer;
    }
    .search-result:hover { border-color: var(--accent); background: var(--accent-soft); }
    .search-result-page { font-size: 0.78rem; font-weight: 700; color: var(--accent); margin-bottom: 3px; }
    .search-result-snippet { font-size: 0.88rem; color: var(--text); }
    .hidden { display: none !important; }
    .footer-note {
      text-align: center;
      font-size: 0.78rem;
      color: var(--muted);
      margin-top: 24px;
    }
    @media (max-width: 560px) {
      .wrap { padding: 12px 10px 44px; }
      .card { padding: 15px; }
      h1 { font-size: 1.22rem; }
      .page-text { font-size: 1rem; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <!-- Language Gate -->
    <section id="lang-gate" class="card hidden" aria-label="Choose your language">
      <div class="header-row">
        <div>
          <h1 id="gate-title"></h1>
          <p id="gate-prompt" class="sub">Choose the language you would like to read and listen in:</p>
        </div>
        <span id="gate-year" class="badge hidden"></span>
      </div>
      <div id="gate-featured" class="lang-grid"></div>
      <div class="controls" style="padding-top:8px;border-top:1px solid var(--border);">
        <label for="gate-more-select" style="font-size:0.85rem;font-weight:600;color:var(--muted);">More languages:</label>
        <select id="gate-more-select" style="flex:1;min-width:180px;"></select>
        <button id="gate-more-go" type="button" class="btn btn-primary btn-sm">Open Handout</button>
      </div>
    </section>

    <!-- Main Reader -->
    <main id="reader-app" class="hidden">
      <header class="card">
        <div class="header-row">
          <div>
            <h1 id="doc-title"></h1>
            <p id="doc-meta" class="sub"></p>
          </div>
          <div class="controls">
            <button data-t id="toggle-toc-btn" type="button" class="btn btn-sm" aria-expanded="false">Contents &amp; Search</button>
            <button data-t id="change-lang-btn" type="button" class="btn btn-sm">Change Language</button>
            <a data-t id="source-doc-link" class="btn btn-sm hidden" target="_blank" rel="noopener noreferrer">Original Doc</a>
          </div>
        </div>
      </header>

      <!-- Table of Contents & Search Panel -->
      <section id="toc-panel" class="toc-panel hidden" aria-label="Table of Contents and Search">
        <div class="toc-head">
          <h2 data-t class="toc-title">Table of Contents &amp; Search</h2>
          <button data-t id="toc-close-btn" type="button" class="btn btn-sm">Hide</button>
        </div>
        <div class="controls">
          <input id="toc-search-input" type="search" placeholder="Search sections or any word…" aria-label="Search the handout" />
          <button data-t id="toc-search-clear" type="button" class="btn btn-sm hidden">Clear</button>
        </div>
        <div id="toc-results" class="toc-list"></div>
      </section>

      <!-- Audio & Auto-Turn Controls -->
      <section class="card" aria-label="Audio playback controls">
        <div class="controls">
          <button data-t id="play-all-btn" type="button" class="btn btn-primary">Listen &amp; Auto-Turn Pages</button>
          <button data-t id="play-page-btn" type="button" class="btn">Read This Page</button>
          <button data-t id="stop-btn" type="button" class="btn btn-stop hidden">Stop</button>
          <button id="follow-along-btn" type="button" class="btn btn-sm btn-toggle-on" aria-pressed="true">Follow Along: On</button>
          <label data-t for="speed-select" style="font-size:0.84rem;font-weight:600;color:var(--muted);margin-left:auto;">Speed:</label>
          <select id="speed-select" aria-label="Reading speed">
            <option value="0.8">0.8x</option>
            <option value="0.9">0.9x</option>
            <option value="1" selected>1.0x</option>
            <option value="1.15">1.15x</option>
            <option value="1.3">1.3x</option>
          </select>
        </div>
        <p data-t id="no-audio-note" class="sub hidden" style="margin-top:12px;">There is no recording in this language yet. You can still read every page below, or ask CP Center staff to read it with you.</p>
        <audio id="studio-audio" class="hidden" controls style="width:100%;margin-top:12px;"></audio>
        <div id="status-banner" class="status" role="status" aria-live="polite"></div>
        <div id="translate-helper" class="controls hidden" style="margin-top:10px;">
          <a data-t id="google-translate-link" class="btn btn-sm" target="_blank" rel="noopener noreferrer">Open in Google Translate</a>
        </div>
      </section>

      <!-- Document Page Display -->
      <section class="card" aria-label="Handout page viewer">
        <div class="page-bar">
          <div class="controls">
            <button data-t id="prev-page-btn" type="button" class="btn btn-sm">&larr; Previous</button>
            <span id="page-indicator" class="page-indicator"></span>
            <button data-t id="next-page-btn" type="button" class="btn btn-sm">Next &rarr;</button>
          </div>
          <div id="view-toggle-wrap" class="controls hidden">
            <button data-t id="view-both-btn" type="button" class="btn btn-sm">Page + Text</button>
            <button data-t id="view-text-btn" type="button" class="btn btn-sm">Text Only</button>
          </div>
        </div>
        <div id="page-image-box" class="page-image-box hidden">
          <img id="page-image" alt="Document page visual" />
        </div>
        <div id="page-text" class="page-text"></div>
        <p data-t id="tap-tip" class="sub" style="margin-top:12px;font-size:0.78rem;">Tip: Tap any sentence above to start listening and following along from that spot.</p>
      </section>

      <p id="footer-caption" class="footer-note"></p>
    </main>
  </div>

  <script id="cp-handout-data" type="application/json">${serializedPayload}</script>
  <script>
    (function () {
      var dataEl = document.getElementById('cp-handout-data');
      var DATA = JSON.parse(dataEl ? dataEl.textContent || '{}' : '{}');
      var pagesOriginal = Array.isArray(DATA.pages) && DATA.pages.length ? DATA.pages : [''];
      var pageImages = Array.isArray(DATA.pageImages) ? DATA.pageImages : [];
      var translations = DATA.translations && typeof DATA.translations === 'object' ? DATA.translations : {};
      var languages = Array.isArray(DATA.languages) ? DATA.languages : [];
      var langByCode = {};
      languages.forEach(function (l) { langByCode[l.code] = l; });

      var sourceLang = DATA.sourceLanguage && DATA.sourceLanguage !== 'auto' ? DATA.sourceLanguage : 'en';
      var activeLang = sourceLang;
      var activePages = pagesOriginal.slice();
      var currentPage = 0;
      var isReading = false;
      var recordings = DATA.recordings && typeof DATA.recordings === 'object' ? DATA.recordings : {};
      var readMode = 'none'; // 'recorded' | 'studio' | 'none'
      var showImage = true;
      var playSession = 0;
      var playAutoTurn = true;
      var followAlongEnabled = true;
      var activeSentenceIdx = -1;
      var activeWordRange = null; // { sentIdx, start, end }
      var searchHighlightSentIdx = -1;
      var currentPageSentences = []; // [{ text, paraIdx }]
      var tocEntries = []; // [{ pageIdx, heading, sentenceIdx, snippet }]

      var gateEl = document.getElementById('lang-gate');
      var appEl = document.getElementById('reader-app');
      var gateTitleEl = document.getElementById('gate-title');
      var gateYearEl = document.getElementById('gate-year');
      var gateFeaturedEl = document.getElementById('gate-featured');
      var gateMoreSelect = document.getElementById('gate-more-select');
      var gateMoreGo = document.getElementById('gate-more-go');

      var docTitleEl = document.getElementById('doc-title');
      var docMetaEl = document.getElementById('doc-meta');
      var sourceDocLink = document.getElementById('source-doc-link');
      var toggleTocBtn = document.getElementById('toggle-toc-btn');
      var tocPanel = document.getElementById('toc-panel');
      var tocCloseBtn = document.getElementById('toc-close-btn');
      var tocSearchInput = document.getElementById('toc-search-input');
      var tocSearchClear = document.getElementById('toc-search-clear');
      var tocResultsEl = document.getElementById('toc-results');

      var changeLangBtn = document.getElementById('change-lang-btn');
      var playAllBtn = document.getElementById('play-all-btn');
      var playPageBtn = document.getElementById('play-page-btn');
      var stopBtn = document.getElementById('stop-btn');
      var followAlongBtn = document.getElementById('follow-along-btn');
      var speedSelect = document.getElementById('speed-select');
      var studioAudio = document.getElementById('studio-audio');
      var noAudioNote = document.getElementById('no-audio-note');
      var tapTip = document.getElementById('tap-tip');
      var statusBanner = document.getElementById('status-banner');
      var translateHelper = document.getElementById('translate-helper');
      var googleTranslateLink = document.getElementById('google-translate-link');

      var prevBtn = document.getElementById('prev-page-btn');
      var nextBtn = document.getElementById('next-page-btn');
      var pageIndicator = document.getElementById('page-indicator');
      var viewToggleWrap = document.getElementById('view-toggle-wrap');
      var viewBothBtn = document.getElementById('view-both-btn');
      var viewTextBtn = document.getElementById('view-text-btn');
      var pageImageBox = document.getElementById('page-image-box');
      var pageImage = document.getElementById('page-image');
      var pageTextEl = document.getElementById('page-text');
      var footerCaption = document.getElementById('footer-caption');

      // Visitor wording: looks up the English line in the chosen language, then fills in {values}.
      function translate(code, text, values) {
        var table = (DATA.uiText && DATA.uiText[code]) || {};
        return (table[text] || text).replace(/\\{(\\w+)\\}/g, function (whole, name) {
          return values && name in values ? String(values[name]) : whole;
        });
      }
      function t(text, values) { return translate(activeLang, text, values); }
      function nativeName(code) {
        var label = (langByCode[code] && langByCode[code].label) || code;
        var native = label.match(/\\(([^)]+)\\)/);
        return native ? native[1] : label;
      }

      function applyInterfaceLanguage() {
        appEl.querySelectorAll('[data-t]').forEach(function (el) {
          if (!el.dataset.en) el.dataset.en = el.textContent;
          el.textContent = t(el.dataset.en);
        });
        ['aria-label', 'placeholder'].forEach(function (attr) {
          appEl.querySelectorAll('[' + attr + ']').forEach(function (el) {
            var key = 'data-en-' + attr;
            if (!el.hasAttribute(key)) el.setAttribute(key, el.getAttribute(attr));
            el.setAttribute(attr, t(el.getAttribute(key)));
          });
        });
        updateFollowAlongButton();
        document.documentElement.lang = DATA.uiText && DATA.uiText[activeLang] ? activeLang : 'en';
      }

      function updateFollowAlongButton() {
        followAlongBtn.textContent = t(followAlongEnabled ? 'Follow Along: On' : 'Follow Along: Off');
      }

      function setStatus(msg, kind) {
        if (!msg) {
          statusBanner.textContent = '';
          statusBanner.className = 'status';
          return;
        }
        statusBanner.textContent = msg;
        statusBanner.className = 'status show' + (kind ? ' ' + kind : '');
      }

      function hasStudioAudio() {
        return Boolean(DATA.embeddedAudio || DATA.externalAudioUrl);
      }

      function getStudioAudioSrc() {
        return DATA.embeddedAudio || DATA.externalAudioUrl || '';
      }

      function splitPageIntoSentences(pageText) {
        var paras = String(pageText || '').split(/\\n+/).map(function (l) { return l.trim(); }).filter(Boolean);
        var out = [];
        paras.forEach(function (para, pIdx) {
          var matches = para.match(/[^.!?。！？]+[.!?。！？]+(?=\\s|$)|[^.!?。！？]+$/g);
          if (!matches || !matches.length) {
            out.push({ text: para, paraIdx: pIdx });
          } else {
            matches.forEach(function (m) {
              var t = m.trim();
              if (t) out.push({ text: t, paraIdx: pIdx });
            });
          }
        });
        if (!out.length) out.push({ text: String(pageText || ''), paraIdx: 0 });
        return out;
      }

      function looksLikeHeading(line) {
        if (!line || line.length < 3 || line.length > 88) return false;
        if (/[,;]$/.test(line)) return false;
        if (/^(section|part|step|chapter|unit|page|\\d+[\\.\\)])\\s+/i.test(line)) return true;
        if (line === line.toUpperCase() && /[A-Z]/.test(line) && line.length <= 64) return true;
        if (!/[.!?]$/.test(line) && line.split(/\\s+/).length <= 10) return true;
        return false;
      }

      function rebuildTableOfContents() {
        var items = [];
        var seenKey = {};
        function addEntry(pageIdx, heading, sentenceIdx, snippet) {
          var clean = String(heading || '').replace(/[\\.\\s·•_-]{3,}\\d+\\s*$/, '').trim();
          if (!clean) return;
          if (clean.length > 76) clean = clean.slice(0, 73).trim() + '…';
          var key = pageIdx + '|' + clean.toLowerCase();
          if (seenKey[key]) return;
          seenKey[key] = true;
          items.push({
            pageIdx: pageIdx,
            heading: clean,
            sentenceIdx: sentenceIdx || 0,
            snippet: snippet || '',
          });
        }

        // First scan for explicit printed Table of Contents lines (e.g., "Eligibility ........ 3")
        activePages.forEach(function (txt) {
          var lines = String(txt || '').split(/\\n+/).map(function (l) { return l.trim(); }).filter(Boolean);
          lines.forEach(function (line) {
            var tocMatch = line.match(/^(.{3,72}?)\\s*(?:[\\.·•_\\-]{2,}|\\s{2,})(?:page\\s*)?(\\d{1,3})\\s*$/i);
            if (tocMatch) {
              var targetPg = parseInt(tocMatch[2], 10) - 1;
              if (targetPg >= 0 && targetPg < activePages.length) {
                addEntry(targetPg, tocMatch[1], 0, '');
              }
            }
          });
        });

        // Also automatically extract headings & section starts from every page
        activePages.forEach(function (txt, pageIdx) {
          var lines = String(txt || '').split(/\\n+/).map(function (l) { return l.trim(); }).filter(Boolean);
          var sents = splitPageIntoSentences(txt);
          var foundOnPage = 0;
          lines.forEach(function (line, lineIdx) {
            if (/^table of contents$/i.test(line)) return;
            if (lineIdx === 0 || (looksLikeHeading(line) && foundOnPage < 5)) {
              var sentIdx = 0;
              for (var s = 0; s < sents.length; s++) {
                if (sents[s].text.indexOf(line.slice(0, 24)) !== -1) {
                  sentIdx = s;
                  break;
                }
              }
              addEntry(
                pageIdx,
                line,
                sentIdx,
                lines.slice(lineIdx + 1, lineIdx + 2).join(' ').slice(0, 90)
              );
              foundOnPage++;
            }
          });
          if (foundOnPage === 0) {
            addEntry(pageIdx, t('Page {n}', { n: pageIdx + 1 }), 0, '');
          }
        });

        items.sort(function (a, b) {
          if (a.pageIdx !== b.pageIdx) return a.pageIdx - b.pageIdx;
          return a.sentenceIdx - b.sentenceIdx;
        });
        tocEntries = items;
        toggleTocBtn.textContent = t('Contents ({n})', { n: tocEntries.length });
        renderTocAndSearch();
      }

      function renderTocAndSearch() {
        var q = (tocSearchInput.value || '').trim().toLowerCase();
        while (tocResultsEl.firstChild) tocResultsEl.removeChild(tocResultsEl.firstChild);
        if (q) {
          tocSearchClear.classList.remove('hidden');
        } else {
          tocSearchClear.classList.add('hidden');
        }

        // 1. Table of Contents entries (filtered if query exists)
        var matchingToc = tocEntries.filter(function (entry) {
          if (!q) return true;
          return entry.heading.toLowerCase().indexOf(q) !== -1 || entry.snippet.toLowerCase().indexOf(q) !== -1;
        });

        if (matchingToc.length > 0) {
          var secLabel = document.createElement('div');
          secLabel.className = 'toc-section-label';
          secLabel.textContent = t(q ? 'Matching Sections ({n})' : 'Sections & Pages ({n})', { n: matchingToc.length });
          tocResultsEl.appendChild(secLabel);

          matchingToc.forEach(function (entry) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'toc-item' + (!q && entry.pageIdx === currentPage ? ' current' : '');
            var titleSpan = document.createElement('span');
            titleSpan.textContent = entry.heading;
            var pgSpan = document.createElement('span');
            pgSpan.className = 'toc-item-pg';
            pgSpan.textContent = t('Page {n}', { n: entry.pageIdx + 1 });
            btn.appendChild(titleSpan);
            btn.appendChild(pgSpan);
            btn.addEventListener('click', function () {
              jumpToPageAndSentence(entry.pageIdx, entry.sentenceIdx, false);
            });
            tocResultsEl.appendChild(btn);
          });
        }

        // 2. Full-text search hits across all pages when user types a query
        if (q) {
          var textHits = [];
          activePages.forEach(function (txt, pageIdx) {
            var sents = splitPageIntoSentences(txt);
            sents.forEach(function (sObj, sIdx) {
              if (sObj.text.toLowerCase().indexOf(q) !== -1) {
                textHits.push({ pageIdx: pageIdx, sentenceIdx: sIdx, text: sObj.text });
              }
            });
          });

          if (textHits.length > 0) {
            var hitLabel = document.createElement('div');
            hitLabel.className = 'toc-section-label';
            hitLabel.textContent = t('Matching Text Passages ({n})', { n: textHits.length });
            tocResultsEl.appendChild(hitLabel);

            textHits.slice(0, 20).forEach(function (hit) {
              var item = document.createElement('div');
              item.className = 'search-result';
              item.setAttribute('role', 'button');
              item.setAttribute('tabindex', '0');
              var pageTag = document.createElement('div');
              pageTag.className = 'search-result-page';
              pageTag.textContent = t('Jump to Page {n}', { n: hit.pageIdx + 1 });
              var snipEl = document.createElement('div');
              snipEl.className = 'search-result-snippet';
              snipEl.textContent = hit.text.length > 160 ? hit.text.slice(0, 157) + '…' : hit.text;
              item.appendChild(pageTag);
              item.appendChild(snipEl);
              item.addEventListener('click', function () {
                jumpToPageAndSentence(hit.pageIdx, hit.sentenceIdx, true);
              });
              tocResultsEl.appendChild(item);
            });
          } else if (matchingToc.length === 0) {
            var none = document.createElement('p');
            none.className = 'sub';
            none.style.marginTop = '8px';
            none.textContent = t('No sections or passages match "{q}".', { q: tocSearchInput.value.trim() });
            tocResultsEl.appendChild(none);
          }
        }
      }

      function jumpToPageAndSentence(pageIdx, sentenceIdx, markSearchHit) {
        currentPage = pageIdx;
        searchHighlightSentIdx = markSearchHit ? sentenceIdx : -1;
        renderPage();
        followPageWithAudio(sentenceIdx);
        var targetSpan = pageTextEl.querySelector('[data-sent-idx="' + sentenceIdx + '"]');
        if (targetSpan) {
          targetSpan.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else {
          pageTextEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }

      function followPageWithAudio(sentIdx) {
        if (readMode === 'recorded') {
          playRecordedPage(currentPage, playAutoTurn, sentIdx);
        } else if (readMode === 'studio' && studioAudio.duration) {
          var ranges = computePageRanges(studioAudio.duration);
          if (ranges[currentPage]) studioAudio.currentTime = ranges[currentPage].start;
        }
      }

      function computePageRanges(duration) {
        if (Array.isArray(DATA.pageRanges) && DATA.pageRanges.length === pagesOriginal.length) {
          return DATA.pageRanges;
        }
        var totalChars = pagesOriginal.reduce(function (sum, p) { return sum + Math.max(20, p.length); }, 0);
        var cursor = 0;
        return pagesOriginal.map(function (p) {
          var slice = (Math.max(20, p.length) / totalChars) * duration;
          var r = { start: cursor, end: cursor + slice };
          cursor += slice;
          return r;
        });
      }

      function updateFollowAlongHighlight(sentIdx, wordRange) {
        activeSentenceIdx = sentIdx;
        activeWordRange = wordRange || null;
        var spans = pageTextEl.querySelectorAll('.spoken-sent');
        spans.forEach(function (el) {
          var idx = parseInt(el.getAttribute('data-sent-idx') || '-1', 10);
          var rawText = (currentPageSentences[idx] && currentPageSentences[idx].text) || '';
          el.classList.remove('active-sent');
          if (followAlongEnabled && idx === sentIdx) {
            el.classList.add('active-sent');
            if (wordRange && wordRange.sentIdx === idx && wordRange.end > wordRange.start && wordRange.end <= rawText.length) {
              while (el.firstChild) el.removeChild(el.firstChild);
              if (wordRange.start > 0) el.appendChild(document.createTextNode(rawText.slice(0, wordRange.start)));
              var wSpan = document.createElement('span');
              wSpan.className = 'spoken-word-active';
              wSpan.textContent = rawText.slice(wordRange.start, wordRange.end);
              el.appendChild(wSpan);
              if (wordRange.end < rawText.length) el.appendChild(document.createTextNode(rawText.slice(wordRange.end)));
            } else if (el.textContent !== rawText || el.querySelector('.spoken-word-active')) {
              el.textContent = rawText;
            }
            if (isReading) {
              try { el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
            }
          } else if (el.querySelector('.spoken-word-active')) {
            el.textContent = rawText;
          }
        });
      }

      function stopReading() {
        playSession++;
        isReading = false;
        readMode = 'none';
        if (studioAudio && !studioAudio.paused) {
          try { studioAudio.pause(); } catch (e) {}
        }
        stopBtn.classList.add('hidden');
        pageTextEl.classList.remove('reading');
        updateFollowAlongHighlight(-1, null);
      }

      function renderPage() {
        if (currentPage < 0) currentPage = 0;
        if (currentPage >= activePages.length) currentPage = activePages.length - 1;
        pageIndicator.textContent = t('Page {n} of {total}', { n: currentPage + 1, total: activePages.length });
        prevBtn.disabled = currentPage === 0;
        nextBtn.disabled = currentPage >= activePages.length - 1;

        var imgSrc = pageImages[currentPage] || '';
        if (imgSrc) {
          viewToggleWrap.classList.remove('hidden');
          if (showImage) {
            pageImage.src = imgSrc;
            pageImage.alt = (DATA.title || 'Handout') + ' — ' + t('Page {n}', { n: currentPage + 1 });
            pageImageBox.classList.remove('hidden');
          } else {
            pageImageBox.classList.add('hidden');
          }
        } else {
          viewToggleWrap.classList.add('hidden');
          pageImageBox.classList.add('hidden');
        }

        // Render structured clickable sentences for Follow-Along highlighting
        currentPageSentences = splitPageIntoSentences(activePages[currentPage] || '');
        while (pageTextEl.firstChild) pageTextEl.removeChild(pageTextEl.firstChild);

        var paraMap = {};
        currentPageSentences.forEach(function (item, idx) {
          if (!paraMap[item.paraIdx]) {
            var pEl = document.createElement('p');
            pEl.className = 'page-para';
            paraMap[item.paraIdx] = pEl;
            pageTextEl.appendChild(pEl);
          }
          var span = document.createElement('span');
          span.className = 'spoken-sent' + (idx === searchHighlightSentIdx ? ' search-hit' : '');
          span.setAttribute('data-sent-idx', String(idx));
          span.textContent = item.text;
          span.addEventListener('click', function () {
            searchHighlightSentIdx = -1;
            startReading(true, idx);
          });
          paraMap[item.paraIdx].appendChild(span);
          paraMap[item.paraIdx].appendChild(document.createTextNode(' '));
        });

        if (activeSentenceIdx >= 0 && isReading) {
          updateFollowAlongHighlight(activeSentenceIdx, activeWordRange);
        }

        var yearPart = DATA.yearTag ? DATA.yearTag + ' · ' : '';
        docMetaEl.textContent = yearPart + t(activePages.length === 1 ? '{n} page' : '{n} pages', { n: activePages.length }) + ' · ' + t('Language: {name}', { name: nativeName(activeLang) });
        updateAudioControls();
        renderTocAndSearch();
      }

      function hasAudioFor(code) {
        return Boolean(recordings[code]) || (code === sourceLang && hasStudioAudio());
      }

      function updateAudioControls() {
        var can = hasAudioFor(activeLang);
        [playAllBtn, playPageBtn, followAlongBtn, speedSelect.parentNode.querySelector('label'), speedSelect, tapTip]
          .forEach(function (el) { el.classList.toggle('hidden', !can); });
        noAudioNote.classList.toggle('hidden', can);
        if (recordings[activeLang]) studioAudio.classList.add('hidden');
      }

      async function tryBrowserOnDeviceTranslate(targetCode) {
        try {
          var gTarget = (langByCode[targetCode] && langByCode[targetCode].googleCode) || targetCode.split('-')[0];
          var gSource = (langByCode[sourceLang] && langByCode[sourceLang].googleCode) || 'en';
          if (gTarget === gSource) return null;
          var TranslatorCtor = window.Translator || (window.ai && window.ai.translator);
          if (!TranslatorCtor || typeof TranslatorCtor.create !== 'function') return null;
          if (typeof TranslatorCtor.availability === 'function') {
            var avail = await TranslatorCtor.availability({ sourceLanguage: gSource, targetLanguage: gTarget });
            if (avail === 'unavailable') return null;
          }
          var translator = await TranslatorCtor.create({ sourceLanguage: gSource, targetLanguage: gTarget });
          var translated = [];
          for (var i = 0; i < pagesOriginal.length; i++) {
            translated.push(await translator.translate(pagesOriginal[i]));
          }
          return translated;
        } catch (e) {
          return null;
        }
      }

      async function applyLanguage(code) {
        stopReading();
        activeLang = code || sourceLang;
        applyInterfaceLanguage();
        tocSearchInput.value = '';
        searchHighlightSentIdx = -1;
        translateHelper.classList.add('hidden');
        setStatus('', '');

        if (activeLang === sourceLang || (DATA.sourceLanguage === 'auto' && activeLang === 'en' && !translations[activeLang])) {
          activePages = pagesOriginal.slice();
          if (hasStudioAudio() && !recordings[activeLang]) {
            studioAudio.src = getStudioAudioSrc();
            studioAudio.classList.remove('hidden');
          }
          rebuildTableOfContents();
          renderPage();
          return;
        }

        studioAudio.classList.add('hidden');

        if (Array.isArray(translations[activeLang]) && translations[activeLang].length === pagesOriginal.length) {
          activePages = translations[activeLang].slice();
          rebuildTableOfContents();
          renderPage();
          return;
        }

        setStatus(t('Checking built-in browser translation…'), '');
        var browserTranslated = await tryBrowserOnDeviceTranslate(activeLang);
        if (browserTranslated && browserTranslated.length === pagesOriginal.length) {
          translations[activeLang] = browserTranslated;
          activePages = browserTranslated.slice();
          setStatus(t('Translated on this device.'), 'ok');
          rebuildTableOfContents();
          renderPage();
          return;
        }

        activePages = pagesOriginal.slice();
        setStatus(t('This handout is not ready in {name} yet, so the original is shown.', { name: nativeName(activeLang) }), 'warn');
        if (window.location.protocol === 'https:' || window.location.protocol === 'http:') {
          var gCode = (langByCode[activeLang] && langByCode[activeLang].googleCode) || 'es';
          googleTranslateLink.href = 'https://translate.google.com/translate?sl=auto&tl=' + encodeURIComponent(gCode) + '&u=' + encodeURIComponent(window.location.href);
          translateHelper.classList.remove('hidden');
        }
        rebuildTableOfContents();
        renderPage();
      }

      function sentenceWeights(from, to) {
        return currentPageSentences.slice(from, to).map(function (x) { return Math.max(8, x.text.length); });
      }

      function spansFor(rec, duration) {
        return rec.spans && rec.spans.length
          ? rec.spans
          : [{ from: 0, to: currentPageSentences.length, start: 0, end: duration }];
      }

      function timeOfSentence(rec, sentIdx, duration) {
        var spans = spansFor(rec, duration);
        for (var i = 0; i < spans.length; i++) {
          if (sentIdx < spans[i].to) {
            var w = sentenceWeights(spans[i].from, spans[i].to);
            var total = w.reduce(function (a, b) { return a + b; }, 0) || 1;
            var before = w.slice(0, sentIdx - spans[i].from).reduce(function (a, b) { return a + b; }, 0);
            return spans[i].start + (before / total) * (spans[i].end - spans[i].start);
          }
        }
        return 0;
      }

      function sentenceAtTime(rec, t, duration) {
        var spans = spansFor(rec, duration);
        for (var i = 0; i < spans.length; i++) {
          if (t < spans[i].end || i === spans.length - 1) {
            var w = sentenceWeights(spans[i].from, spans[i].to);
            var total = w.reduce(function (a, b) { return a + b; }, 0) || 1;
            var target = ((t - spans[i].start) / Math.max(0.05, spans[i].end - spans[i].start)) * total;
            var acc = 0;
            for (var j = 0; j < w.length; j++) {
              acc += w[j];
              if (target < acc) return spans[i].from + j;
            }
            return spans[i].to - 1;
          }
        }
        return 0;
      }

      function playRecordedPage(pageIdx, autoTurn, sentIdx) {
        stopReading();
        var pages = recordings[activeLang];
        while (autoTurn && pageIdx < activePages.length && !String(activePages[pageIdx] || '').trim()) pageIdx++;
        if (pageIdx >= activePages.length) {
          setStatus(t('Finished playing all pages.'), 'ok');
          return;
        }
        currentPage = pageIdx;
        renderPage();
        var rec = pages[pageIdx];
        if (!rec) {
          setStatus(t('Page {n} has not been recorded yet. You can still read it below.', { n: pageIdx + 1 }), 'warn');
          return;
        }
        var mySession = playSession;
        playAutoTurn = autoTurn;
        isReading = true;
        readMode = 'recorded';
        stopBtn.classList.remove('hidden');
        pageTextEl.classList.add('reading');
        setStatus(t('Playing page {n} of {total}…', { n: pageIdx + 1, total: activePages.length }), 'ok');
        if (sentIdx) {
          studioAudio.addEventListener('loadedmetadata', function () {
            if (mySession === playSession) studioAudio.currentTime = timeOfSentence(rec, sentIdx, studioAudio.duration);
          }, { once: true });
        }
        studioAudio.src = rec.src;
        studioAudio.playbackRate = parseFloat(speedSelect.value || '1') || 1;
        updateFollowAlongHighlight(sentIdx || 0, null);
        studioAudio.play().catch(function () { reportAudioProblem(mySession); });
      }

      function reportAudioProblem(session) {
        if (session !== playSession) return;
        stopReading();
        setStatus(t('The recording could not be loaded. Check your connection, then tap Listen to try again.'), 'warn');
      }

      function startReading(autoTurn, sentIdx) {
        if (recordings[activeLang]) {
          playRecordedPage(currentPage, autoTurn, sentIdx);
        } else {
          playStudioAudioFromCurrentPage(autoTurn, sentIdx);
        }
      }

      function syncStudioSentenceHighlight(t, pageRange) {
        if (!followAlongEnabled || !pageRange || !currentPageSentences.length) return;
        var span = Math.max(0.1, pageRange.end - pageRange.start);
        var pct = Math.max(0, Math.min(0.999, (t - pageRange.start) / span));
        var weights = currentPageSentences.map(function (s) { return Math.max(8, s.text.length); });
        var total = weights.reduce(function (a, b) { return a + b; }, 0) || 1;
        var acc = 0;
        var chosen = 0;
        for (var i = 0; i < weights.length; i++) {
          acc += weights[i] / total;
          if (pct <= acc) {
            chosen = i;
            break;
          }
        }
        if (chosen !== activeSentenceIdx) {
          updateFollowAlongHighlight(chosen, null);
        }
      }

      function playStudioAudioFromCurrentPage(autoTurn, sentIdx) {
        if (!hasStudioAudio()) return false;
        if (activeLang !== sourceLang) return false;
        stopReading();
        studioAudio.src = getStudioAudioSrc();
        studioAudio.classList.remove('hidden');
        studioAudio.playbackRate = parseFloat(speedSelect.value || '1') || 1;
        var mySession = playSession;
        playAutoTurn = autoTurn;
        isReading = true;
        readMode = 'studio';
        stopBtn.classList.remove('hidden');
        pageTextEl.classList.add('reading');

        var startPlayback = function () {
          var dur = studioAudio.duration && isFinite(studioAudio.duration) ? studioAudio.duration : 0;
          var range = dur > 0 ? computePageRanges(dur)[currentPage] : null;
          if (range && (currentPage > 0 || sentIdx)) {
            studioAudio.currentTime = timeOfSentence(
              { spans: [{ from: 0, to: currentPageSentences.length, start: range.start, end: range.end }] },
              sentIdx || 0,
              dur
            );
          }
          studioAudio.play().catch(function () { reportAudioProblem(mySession); });
          setStatus(t('Playing the recording…'), 'ok');
        };

        if (studioAudio.readyState >= 1) {
          startPlayback();
        } else {
          studioAudio.addEventListener('loadedmetadata', startPlayback, { once: true });
        }
        return true;
      }

      studioAudio.addEventListener('timeupdate', function () {
        if (readMode === 'none' || studioAudio.paused) return;
        var dur = studioAudio.duration;
        if (!dur || !isFinite(dur)) return;
        if (readMode === 'recorded') {
          var rec = recordings[activeLang][currentPage];
          var sent = sentenceAtTime(rec, studioAudio.currentTime, dur);
          if (sent !== activeSentenceIdx) updateFollowAlongHighlight(sent, null);
          return;
        }
        var ranges = computePageRanges(dur);
        var t = studioAudio.currentTime;
        for (var i = 0; i < ranges.length; i++) {
          if (t >= ranges[i].start && t < ranges[i].end) {
            if (currentPage !== i && !playAutoTurn) {
              stopReading();
              return;
            }
            if (currentPage !== i) {
              currentPage = i;
              activeSentenceIdx = -1;
              renderPage();
              pageTextEl.classList.add('reading');
            }
            syncStudioSentenceHighlight(t, ranges[i]);
            break;
          }
        }
      });

      studioAudio.addEventListener('ended', function () {
        if (readMode === 'recorded') {
          if (playAutoTurn) {
            playRecordedPage(currentPage + 1, true, 0);
          } else {
            stopReading();
            setStatus(t('Finished this page.'), 'ok');
          }
          return;
        }
        stopReading();
        setStatus(t('Finished playing all pages.'), 'ok');
      });

      playAllBtn.addEventListener('click', function () {
        startReading(true, 0);
      });

      playPageBtn.addEventListener('click', function () {
        startReading(false, 0);
      });

      stopBtn.addEventListener('click', function () {
        stopReading();
        setStatus(t('Stopped reading.'), '');
      });

      followAlongBtn.addEventListener('click', function () {
        followAlongEnabled = !followAlongEnabled;
        updateFollowAlongButton();
        followAlongBtn.setAttribute('aria-pressed', followAlongEnabled ? 'true' : 'false');
        followAlongBtn.className = followAlongEnabled ? 'btn btn-sm btn-toggle-on' : 'btn btn-sm';
        if (!followAlongEnabled) {
          updateFollowAlongHighlight(-1, null);
        } else if (isReading && activeSentenceIdx >= 0) {
          updateFollowAlongHighlight(activeSentenceIdx, activeWordRange);
        }
      });

      toggleTocBtn.addEventListener('click', function () {
        var isHidden = tocPanel.classList.contains('hidden');
        tocPanel.classList.toggle('hidden');
        toggleTocBtn.setAttribute('aria-expanded', isHidden ? 'true' : 'false');
        if (isHidden) {
          renderTocAndSearch();
          tocSearchInput.focus();
        }
      });

      tocCloseBtn.addEventListener('click', function () {
        tocPanel.classList.add('hidden');
        toggleTocBtn.setAttribute('aria-expanded', 'false');
      });

      tocSearchInput.addEventListener('input', renderTocAndSearch);
      tocSearchClear.addEventListener('click', function () {
        tocSearchInput.value = '';
        renderTocAndSearch();
      });

      speedSelect.addEventListener('change', function () {
        if (studioAudio) {
          studioAudio.playbackRate = parseFloat(speedSelect.value || '1') || 1;
        }
      });

      prevBtn.addEventListener('click', function () {
        if (currentPage > 0) {
          currentPage--;
          searchHighlightSentIdx = -1;
          renderPage();
          followPageWithAudio(0);
        }
      });

      nextBtn.addEventListener('click', function () {
        if (currentPage < activePages.length - 1) {
          currentPage++;
          searchHighlightSentIdx = -1;
          renderPage();
          followPageWithAudio(0);
        }
      });

      viewBothBtn.addEventListener('click', function () { showImage = true; renderPage(); });
      viewTextBtn.addEventListener('click', function () { showImage = false; renderPage(); });

      changeLangBtn.addEventListener('click', function () {
        stopReading();
        appEl.classList.add('hidden');
        gateEl.classList.remove('hidden');
      });

      function openReaderWithLang(code) {
        gateEl.classList.add('hidden');
        appEl.classList.remove('hidden');
        applyLanguage(code);
      }

      // Initialize UI safely using textContent
      gateTitleEl.textContent = DATA.title || 'CP Center Handout';
      docTitleEl.textContent = DATA.title || 'CP Center Handout';
      footerCaption.textContent = DATA.caption || 'CP Center Accessible Handout';
      if (DATA.yearTag) {
        gateYearEl.textContent = DATA.yearTag;
        gateYearEl.classList.remove('hidden');
      }
      if (DATA.sourceLink) {
        sourceDocLink.href = DATA.sourceLink;
        sourceDocLink.classList.remove('hidden');
      }

      // Populate featured quick-pick buttons
      var featuredCodes = Array.isArray(DATA.featuredLangs) && DATA.featuredLangs.length
        ? DATA.featuredLangs
        : ['en', 'es'];
      featuredCodes.forEach(function (code) {
        var lang = langByCode[code];
        if (!lang) return;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn lang-btn';
        var mainSpan = document.createElement('span');
        mainSpan.textContent = nativeName(code);
        var subSpan = document.createElement('span');
        subSpan.className = 'lang-btn-sub';
        var isBundled = code === sourceLang || Boolean(translations[code]);
        var action = hasAudioFor(code) ? 'Read & listen' : isBundled ? 'Read' : 'Read (browser translation)';
        subSpan.textContent = (nativeName(code) === lang.shortLabel ? '' : lang.shortLabel + ' · ') + translate(code, action);
        btn.appendChild(mainSpan);
        btn.appendChild(subSpan);
        btn.addEventListener('click', function () { openReaderWithLang(code); });
        gateFeaturedEl.appendChild(btn);
      });

      // Nobody has chosen a language yet, so the question is asked in each ready language.
      var gatePrompt = document.getElementById('gate-prompt');
      var promptEn = gatePrompt.textContent;
      var prompts = [promptEn];
      featuredCodes.forEach(function (code) {
        var line = translate(code, promptEn);
        if (prompts.indexOf(line) === -1) prompts.push(line);
      });
      gatePrompt.textContent = '';
      prompts.forEach(function (line) {
        var row = document.createElement('span');
        row.style.display = 'block';
        row.textContent = line;
        gatePrompt.appendChild(row);
      });

      // Populate all 27 languages dropdown
      languages.forEach(function (lang) {
        var opt = document.createElement('option');
        opt.value = lang.code;
        opt.textContent = lang.label + (lang.code === sourceLang || translations[lang.code] ? ' ★' : '');
        gateMoreSelect.appendChild(opt);
      });
      gateMoreGo.addEventListener('click', function () {
        openReaderWithLang(gateMoreSelect.value || sourceLang);
      });

      // Check URL ?lang= parameter
      var urlLang = '';
      try {
        urlLang = new URLSearchParams(window.location.search).get('lang') || '';
      } catch (e) {}

      if (urlLang && langByCode[urlLang]) {
        openReaderWithLang(urlLang);
      } else if (DATA.showLangPicker) {
        gateEl.classList.remove('hidden');
      } else {
        openReaderWithLang(sourceLang);
      }
    })();
  </script>
</body>
</html>`;
}
