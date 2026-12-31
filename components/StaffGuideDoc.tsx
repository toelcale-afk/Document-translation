/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Download,
  ExternalLink,
  Printer,
  RotateCcw,
} from 'lucide-react';
import { APPS_SCRIPT_NOTE, APPS_SCRIPT_STEPS, COPY_PASTE_GUIDE } from '../utils/copyPasteGuide';

interface StaffGuideDocProps {
  onNavigateTab: (tab: 'qr' | 'studio' | 'library' | 'guide') => void;
}

interface GuideSectionMeta {
  id: string;
  num: string;
  title: string;
}

const GUIDE_SECTIONS: GuideSectionMeta[] = [
  { id: 'overview', num: '01', title: 'How Everything Fits Together' },
  { id: 'api-key-setup', num: '02', title: 'Free Google AI Studio & API Key' },
  { id: 'step-1', num: '03', title: 'Step 1: Add & Translate Documents' },
  { id: 'step-2', num: '04', title: 'Step 2: Voices & WAV Spot-Fix Editor' },
  { id: 'step-3', num: '05', title: 'Step 3: Standalone HTML Web Page' },
  { id: 'step-4', num: '06', title: 'Step 4: wearecp.org, Webfitters & Canva' },
  { id: 'annual-updates', num: '07', title: 'Next-Year Updates (Same QR Code)' },
  { id: 'client-view', num: '08', title: 'What Clients See on Phone or Computer' },
  { id: 'checklist', num: '09', title: 'Publish Checklist & Quick Answers' },
  { id: 'copy-paste', num: '10', title: 'What to Copy & Where to Paste It' },
];

const PUBLISH_CHECKLIST_ITEMS: Array<{ id: string; label: string; detail: string }> = [
  {
    id: 'doc-loaded',
    label: 'Document pages reviewed in Step 1',
    detail: 'Confirm page breaks look clean and any flagged translation spots have been checked.',
  },
  {
    id: 'saved-library',
    label: 'Saved to the Handout Library',
    detail: 'Sign in with Google and click Save so next year’s team can reopen and diff changes.',
  },
  {
    id: 'langs-bundled',
    label: 'Languages translated and recorded in Step 3',
    detail: 'Translate and record each language, and look at the spots the check marked.',
  },
  {
    id: 'html-previewed',
    label: 'Tested the live HTML preview in Step 3',
    detail: 'Pick a language, test Listen & Auto-Turn Pages, and confirm visual pages turn properly.',
  },
  {
    id: 'url-confirmed',
    label: 'Verified wearecp.org URL matches the web page name',
    detail: 'Confirm Step 4 points to the exact path where Webfitters will host the page.',
  },
  {
    id: 'qr-scanned',
    label: 'Scanned the QR code with a phone before printing flyers',
    detail: 'After Webfitters uploads the website files, scan the QR PNG once to verify end-to-end.',
  },
];

function buildPrintableGuideHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>CP Center Studio — Staff Walkthrough Guide</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #18181b; background: #ffffff; max-width: 780px; margin: 0 auto; padding: 40px 24px 72px; line-height: 1.65; }
    h1 { font-size: 2rem; margin: 0 0 8px; letter-spacing: -0.02em; }
    .meta { font-size: 0.85rem; color: #52525b; margin-bottom: 28px; }
    h2 { font-size: 1.25rem; margin: 36px 0 10px; padding-top: 20px; border-top: 1px solid #e4e4e7; }
    h3 { font-size: 1rem; margin: 20px 0 6px; }
    p { margin: 0 0 12px; color: #27272a; }
    ul, ol { margin: 0 0 14px; padding-left: 22px; color: #27272a; }
    li { margin-bottom: 6px; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.9em; background: #f4f4f5; padding: 2px 5px; border-radius: 4px; }
    .box { background: #fafafa; border: 1px solid #e4e4e7; border-radius: 10px; padding: 16px 18px; margin: 16px 0; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <h1>CP Center Studio — Staff Walkthrough Guide</h1>
  <p class="meta">Accessible Handouts · Audio &amp; Multilingual HTML Pages · Website: https://www.wearecp.org/</p>

  <h2>01. How Everything Fits Together</h2>
  <p>CP Center Studio turns any staff handout (PDF, Word document, Google Doc, or pasted text) into a self-contained, mobile-friendly <code>.html</code> web page paired with a printable QR code for <strong>wearecp.org</strong>, Canva flyers, and paper handouts.</p>
  <p>When a visitor scans the QR code or clicks the link from their phone or computer, they choose their preferred language, see the document page-by-page, hear it read aloud as pages turn automatically, and search for specific words or topics—with zero login required.</p>

  <h2>02. Free Google AI Studio Account &amp; API Key Setup</h2>
  <p>Attaching a free Gemini API key unlocks the full studio experience: studio-quality AI narration &amp; WAV spot-fixing, AI Translation Coach across all 27 languages, and AI Voice Match. (Document uploads, offline translation, standalone <code>.html</code> export, and QR codes still work without a key.)</p>
  <ol>
    <li><strong>Sign in to Google AI Studio:</strong> Go to <code>https://aistudio.google.com/</code> and sign in with a Google or CP staff Google account. No credit card is required for the free tier.</li>
    <li><strong>Accept the terms:</strong> Review and accept the Google AI Studio Terms of Service on first sign-in.</li>
    <li><strong>Generate your API key:</strong> Click <strong>Get API key</strong> in the left sidebar, then click <strong>Create API key</strong>. Choose an existing Google Cloud project or let AI Studio create a new free project automatically.</li>
    <li><strong>Copy and attach the key:</strong> Copy the key (starts with <code>AIza...</code>) then click <strong>Add key</strong> at the top of the Handout Pipeline, paste it, and click <strong>Test and save</strong>.</li>
  </ol>
  <div class="box">
    <strong>Keep your key private:</strong> Never paste your API key into a public handout, email, or downloaded <code>.html</code> file. Visitors scanning QR codes on <code>wearecp.org</code> never need an account or API key.
  </div>

  <h2>03. Step 1: Add &amp; Translate Documents</h2>
  <ol>
    <li><strong>See a finished one first (optional):</strong> Click <strong>Open sample page</strong> at the top of the Handout Pipeline. It opens a finished English and Spanish handout and needs no key. Step 4 shows it on an example website.</li>
    <li><strong>Add your handout:</strong> Upload a PDF (keeps visual page images so visitors see the real flyer), upload a Word/TXT file, paste a public Google Doc link and click Import, or paste text directly.</li>
    <li><strong>Set Title &amp; Year:</strong> Enter a clear Handout Title and Year Tag (shown in your library and on the downloads you keep).</li>
    <li><strong>Optional Translation Coach:</strong> Choose Offline Dictionary/Browser or AI Translation Coach, pick a target language (27 languages including Spanish, White Hmong, Green Hmong, Swahili, and Wisconsin Indigenous languages), and click <strong>Run All Checks</strong> to review any flagged spots before applying the translation.</li>
    <li><strong>Save to Library:</strong> Sign in with Google at the top of the Handout Pipeline and click <strong>Save Handout</strong> so your work is backed up in your library for future updates.</li>
  </ol>

  <h2>04. Step 2: Voice Profiles, Audio &amp; WAV Spot-Fix Editor</h2>
  <ol>
    <li><strong>Choose a voice:</strong> Select one of the studio voices or a reusable custom voice created in the <strong>Voice Profiles</strong> tab (you can also use <strong>AI Voice Match</strong> in the top bar to find a warm, natural match).</li>
    <li><strong>Generate &amp; tune audio:</strong> Click <strong>Generate Full Audio</strong> to create a studio WAV narration. Adjust speed, pitch, or EQ if needed.</li>
    <li><strong>Fix one specific spot in a previous WAV:</strong> Click <strong>Load Previous WAV</strong> in the WAV Spot-Fix Editor, click the waveform to listen and mark <strong>Start</strong> and <strong>End</strong> around the exact word or sentence, type only the corrected phrase, and click <strong>Fix This Spot</strong> (or upload a replacement clip / cut the spot). The rest of your previous WAV stays 100% untouched. Click <strong>Download Fixed WAV</strong> anytime.</li>
    <li><strong>Other languages:</strong> Step 2 records the original document. Record every other language in Step 3.</li>
  </ol>

  <h2>05. Step 3: Standalone HTML Web Page</h2>
  <ol>
    <li><strong>Translate:</strong> Click <strong>Translate featured languages</strong>. New handouts start with English and Spanish. Choose more languages at the top of Step 3. Paragraphs already translated in an earlier handout on this computer are reused, so only new wording is sent to Google.</li>
    <li><strong>Check:</strong> The built-in dictionary check marks spots worth a look. With a key, click <strong>Check with AI</strong> to have the translation compared with the original and corrected.</li>
    <li><strong>Record:</strong> Click <strong>Record all</strong>. Each page is recorded once and saved. To use a person instead, open <strong>Pages</strong> and upload their recording.</li>
    <li><strong>If you add Hmong:</strong> Google does not list a Hmong voice. Ask a fluent speaker to read and listen under <strong>Pages</strong>, correct the wording there, and record the changed pages again. Hmong stays off the website until you tick that a fluent speaker has checked it.</li>
    <li><strong>Set the web page name:</strong> The QR code opens this name. Once a QR code is printed, never change it.</li>
    <li><strong>Download website files:</strong> Test the preview, then click <strong>Download website files</strong>. The zip holds the small web page, its compressed recordings, and a note for Webfitters.</li>
    <li><strong>Keep the originals:</strong> Click <strong>Download WAV files</strong> and <strong>Save staff copy</strong>, and keep both in the center&apos;s own files. Never put the staff copy on the website.</li>
  </ol>

  <h2>06. Step 4: wearecp.org, Webfitters &amp; Canva</h2>
  <div class="box">
    <h3>Two ways to publish on wearecp.org</h3>
    <ol>
      <li><strong>Dedicated /handouts/ folder (recommended):</strong> Ask Webfitters once to enable a <code>https://www.wearecp.org/handouts/</code> folder. Unzip the website files and upload everything inside there, keeping the folder of recordings next to the <code>.html</code> file, and add the matching QR PNG/SVG to the website page and printed handout.</li>
      <li><strong>WordPress Custom HTML page/tab:</strong> Create a new page or tab on wearecp.org, click <strong>Copy HTML</strong> in Step 3, paste into a Custom HTML block, publish, and paste that page URL into Step 4’s exact URL override box. Use this for reading only: the pasted page has no recordings.</li>
    </ol>
  </div>
  <ul>
    <li><strong>Webfitters Handoff Note:</strong> Open the Webfitters tab in Step 4 and copy the pre-filled email note—attach your website files zip and QR PNG/SVG.</li>
    <li><strong>Canva Flyers:</strong> Download the HD PNG or SVG QR card from the right panel, upload it to Canva Uploads, place it on your flyer, and optionally link the QR image to the same URL for digital PDFs.</li>
  </ul>

  <h2>07. Next-Year Updates (Keep the Same QR Code!)</h2>
  <ol>
    <li>Open <strong>Saved Handouts</strong> in Step 1 (or click <strong>Open staff copy</strong> there if it was made on another computer).</li>
    <li>Use quick Find &amp; Replace (for example, <code>2026</code> &rarr; <code>2027</code>) or paste the revised document to see every removed, added, and modified sentence highlighted per page.</li>
    <li>Choose which sentence cuts or additions to accept, then apply updates—only changed pages are marked for audio updates.</li>
    <li>In Step 3, translate again and click <strong>Record all</strong>. Only changed pages are recorded again.</li>
    <li>In Step 3, download the website files again and replace last year’s copies on <code>wearecp.org</code>. The web page name stays the same from year to year, so printed QR codes keep working.</li>
    <li>Save a new staff copy and the WAV files in the center’s own files. Any staff member can open the staff copy from Saved Handouts and continue from there.</li>
  </ol>

  <h2>08. What Clients See on Phone or Computer</h2>
  <ol>
    <li>Scan the QR code on a paper handout or click the link on <code>wearecp.org</code>.</li>
    <li>Tap their language. Only languages that are ready appear.</li>
    <li>Open the auto-detected <strong>Contents &amp; Search</strong> menu to browse sections or jump straight to any heading, topic, or word in the handout.</li>
    <li>Tap <strong>Listen &amp; Auto-Turn Pages</strong> (or tap any sentence) with <strong>Follow Along</strong> enabled to watch each sentence and word highlight live as pages turn automatically.</li>
  </ol>

  <h2>10. What to Copy &amp; Where to Paste It</h2>
  ${COPY_PASTE_GUIDE.map((g) => `<h3>${g.what}</h3><p>${g.copy} ${g.paste}</p>`).join('\n  ')}
  <h3>Google Apps Script: Code.gs and Index.html (optional)</h3>
  <p>${APPS_SCRIPT_NOTE}</p>
  <ol>${APPS_SCRIPT_STEPS.map((step) => `<li>${step}</li>`).join('')}</ol>
</body>
</html>`;
}

const StaffGuideDoc: React.FC<StaffGuideDocProps> = ({ onNavigateTab }) => {
  const [activeSectionId, setActiveSectionId] = useState<string>('overview');
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});

  const completedCount = Object.values(checkedIds).filter(Boolean).length;

  const scrollToSection = (id: string) => {
    setActiveSectionId(id);
    const el = document.getElementById(`guide-section-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const toggleChecklistItem = (id: string) => {
    setCheckedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleDownloadGuide = () => {
    const html = buildPrintableGuideHtml();
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cp-center-studio-staff-guide.html';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handlePrintGuide = () => {
    window.print();
  };

  return (
    <div className="flex-1 overflow-y-auto custom-scrollbar bg-[#FAFAFB] dark:bg-[#09090b]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12">
        {/* Document Header */}
        <header className="pb-8 border-b border-zinc-200 dark:border-zinc-800 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span>CP Center Staff Handbook</span>
              <span aria-hidden="true">·</span>
              <span>wearecp.org Workflow</span>
              <span aria-hidden="true">·</span>
              <span>4-Step Publishing &amp; Annual Updates</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-900 dark:text-white text-balance">
              Guided Walkthrough: Accessible Audio &amp; QR Handouts
            </h1>
            <p className="text-base text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-2xl">
              Everything staff need to turn a PDF, Word file, or Google Doc into a multilingual, read-aloud standalone web page and QR code for{' '}
              <a
                href="https://www.wearecp.org/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-zinc-900 dark:text-zinc-200 underline decoration-zinc-300 dark:decoration-zinc-700 underline-offset-4 hover:decoration-indigo-500"
              >
                wearecp.org
              </a>{' '}
              and printed flyers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0 print:hidden">
            <button
              type="button"
              onClick={handlePrintGuide}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs sm:text-sm font-medium text-zinc-800 dark:text-zinc-200 transition-colors whitespace-nowrap"
            >
              <Printer size={14} />
              <span>Print / PDF</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadGuide}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs sm:text-sm font-medium text-zinc-800 dark:text-zinc-200 transition-colors whitespace-nowrap"
            >
              <Download size={14} />
              <span>Download Guide</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('qr')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white text-xs sm:text-sm font-medium transition-colors whitespace-nowrap"
            >
              <span>Open Handout Pipeline</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </header>

        {/* Asymmetric 2-Column Editorial Layout: Sticky Contents Rail + Reading Column */}
        <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Left Sticky Table of Contents */}
          <aside className="lg:col-span-3 lg:sticky lg:top-8 space-y-6 print:hidden">
            <nav aria-label="Walkthrough chapters" className="space-y-1">
              <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 pb-2">
                Contents
              </p>
              {GUIDE_SECTIONS.map((sec) => {
                const isActive = activeSectionId === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => scrollToSection(sec.id)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors flex items-baseline gap-2.5 ${
                      isActive
                        ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white font-semibold border border-zinc-200 dark:border-zinc-800'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100/70 dark:hover:bg-zinc-900/50 border border-transparent'
                    }`}
                  >
                    <span className="font-mono text-xs text-zinc-400 dark:text-zinc-500 tabular-nums shrink-0">
                      {sec.num}
                    </span>
                    <span className="truncate">{sec.title}</span>
                  </button>
                );
              })}
            </nav>

            <div className="pt-6 border-t border-zinc-200 dark:border-zinc-800 space-y-2.5">
              <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                Jump to workspace
              </p>
              <div className="flex flex-col gap-1.5 text-sm">
                <button
                  type="button"
                  onClick={() => onNavigateTab('qr')}
                  className="text-left text-zinc-700 dark:text-zinc-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors py-1"
                >
                  Handout Pipeline (Steps 1–4) →
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('studio')}
                  className="text-left text-zinc-700 dark:text-zinc-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors py-1"
                >
                  Voice Profiles &amp; EQ Studio →
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('library')}
                  className="text-left text-zinc-700 dark:text-zinc-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors py-1"
                >
                  Full Voice Catalog →
                </button>
              </div>
            </div>
          </aside>

          {/* Main Long-Form Walkthrough Document */}
          <article className="lg:col-span-9 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-6 sm:p-10 lg:p-12 space-y-12">
            {/* 01. Overview */}
            <section id="guide-section-overview" className="scroll-mt-8 space-y-5 max-w-3xl">
              <div className="space-y-1.5">
                <p className="text-xs font-mono text-zinc-400 dark:text-zinc-500 tabular-nums">
                  01 · Big Picture
                </p>
                <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                  01. How Everything Fits Together
                </h2>
              </div>
              <p className="text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300">
                CP Center Studio turns any staff handout into a self-contained web page (a single{' '}
                <code className="font-mono text-xs bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded">
                  .html
                </code>{' '}
                file) and a matching QR code. Once uploaded to{' '}
                <span className="font-mono text-xs text-zinc-900 dark:text-zinc-100">
                  https://www.wearecp.org/handouts/
                </span>
                , anyone can scan the printed QR code or tap the link from their phone or computer with no Google login, app install, or external script required.
              </p>

              {/* Clean Unboxed 4-Stage Summary Definition List */}
              <dl className="divide-y divide-zinc-200 dark:divide-zinc-800 border-y border-zinc-200 dark:border-zinc-800 text-sm">
                <div className="py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <dt className="sm:col-span-4 font-semibold text-zinc-900 dark:text-white tabular-nums">
                    Step 1 · Document &amp; Translation
                  </dt>
                  <dd className="sm:col-span-8 text-zinc-600 dark:text-zinc-400">
                    Upload a PDF, Word file, or Google Doc, review translations with Translation Coach, and save to your cloud library.
                  </dd>
                </div>
                <div className="py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <dt className="sm:col-span-4 font-semibold text-zinc-900 dark:text-white tabular-nums">
                    Step 2 · Voice &amp; Audio
                  </dt>
                  <dd className="sm:col-span-8 text-zinc-600 dark:text-zinc-400">
                    Pick a natural voice or saved Personal Voice, generate studio WAV audio, and trim or replace individual pages anytime.
                  </dd>
                </div>
                <div className="py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <dt className="sm:col-span-4 font-semibold text-zinc-900 dark:text-white tabular-nums">
                    Step 3 · Standalone HTML Page
                  </dt>
                  <dd className="sm:col-span-8 text-zinc-600 dark:text-zinc-400">
                    Auto-built as soon as you add a document. Pick featured languages, optionally bundle translations and WAV audio, test live, and download one{' '}
                    <code className="font-mono text-xs">.html</code> file.
                  </dd>
                </div>
                <div className="py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <dt className="sm:col-span-4 font-semibold text-zinc-900 dark:text-white tabular-nums">
                    Step 4 · Website, Canva &amp; QR
                  </dt>
                  <dd className="sm:col-span-8 text-zinc-600 dark:text-zinc-400">
                    Download the high-res QR code (already linked to{' '}
                    <code className="font-mono text-xs">wearecp.org/handouts/</code>) for print or Canva, and send the ready-made note to Webfitters.
                  </dd>
                </div>
              </dl>
            </section>

            {/* 02. Free Google AI Studio Account & API Key Setup */}
            <section
              id="guide-section-api-key-setup"
              className="scroll-mt-8 pt-10 border-t border-zinc-200 dark:border-zinc-800 space-y-5 max-w-3xl"
            >
              <div className="space-y-1.5">
                <p className="text-xs font-mono text-zinc-400 dark:text-zinc-500 tabular-nums">
                  02 · One-Time Account Setup
                </p>
                <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                  02. Free Google AI Studio Account &amp; API Key Setup
                </h2>
              </div>
              <p className="text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300">
                Connecting a free Gemini API key from Google AI Studio unlocks the full studio experience—natural AI voice narration, single-spot WAV audio fixes, AI Translation Coach across all 27 languages, and AI Voice Match. Creating an account takes about two minutes and does not require a credit card.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div className="p-4 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 space-y-1.5">
                  <h3 className="font-semibold text-zinc-900 dark:text-white">
                    Unlocked with a Free API Key
                  </h3>
                  <ul className="text-xs text-zinc-600 dark:text-zinc-400 space-y-1 list-disc pl-4 leading-relaxed">
                    <li>Studio-quality Gemini AI narration &amp; WAV downloads</li>
                    <li>One-spot AI voice patching in the WAV Spot-Fix Editor</li>
                    <li>AI Translation Coach &amp; flagged-phrase quality review</li>
                    <li>AI Voice Match recommendations</li>
                  </ul>
                </div>
                <div className="p-4 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 space-y-1.5">
                  <h3 className="font-semibold text-zinc-900 dark:text-white">
                    Works Even Without an API Key
                  </h3>
                  <ul className="text-xs text-zinc-600 dark:text-zinc-400 space-y-1 list-disc pl-4 leading-relaxed">
                    <li>PDF, Word, and Google Doc uploads &amp; sentence diff</li>
                    <li>Offline dictionary / browser translation</li>
                    <li>Cutting or replacing WAV spots with recorded clips</li>
                    <li>Web pages, saved recordings &amp; QR codes</li>
                  </ul>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
                  Part A · Create Your Free Google AI Studio Account &amp; Key
                </h3>
                <ol className="space-y-3 text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300 list-decimal pl-5">
                  <li>
                    <strong className="text-zinc-900 dark:text-white">Open Google AI Studio:</strong>{' '}
                    Visit{' '}
                    <a
                      href="https://aistudio.google.com/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 font-medium"
                    >
                      <span>aistudio.google.com</span>
                      <ExternalLink size={12} />
                    </a>{' '}
                    and click <strong>Sign in</strong> using a CP staff Google account (or any standard Gmail account).
                  </li>
                  <li>
                    <strong className="text-zinc-900 dark:text-white">Accept the Terms of Service:</strong>{' '}
                    On your first login, review and accept Google AI Studio&apos;s terms to activate your free-tier workspace—skip any optional billing prompts unless you later need higher volume.
                  </li>
                  <li>
                    <strong className="text-zinc-900 dark:text-white">Create your free API key:</strong>{' '}
                    In the left navigation bar, click <strong>Get API key</strong>, then click{' '}
                    <strong>Create API key</strong>. Select an existing Google Cloud project or let AI Studio create a new free project automatically.
                  </li>
                  <li>
                    <strong className="text-zinc-900 dark:text-white">Copy the key:</strong>{' '}
                    Click <strong>Copy</strong> to copy your new key (it starts with{' '}
                    <code className="font-mono text-xs bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded">
                      AIza...
                    </code>
                    ). Store it in a staff password manager—you will paste it in Part B below.
                  </li>
                </ol>
              </div>

              <div className="space-y-3">
                <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
                  Part B · Attach the API Key to CP Center Studio
                </h3>
                <dl className="divide-y divide-zinc-200 dark:divide-zinc-800 border-y border-zinc-200 dark:border-zinc-800 text-sm">
                  <div className="py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <dt className="sm:col-span-4 font-semibold text-zinc-900 dark:text-white">
                      In the App
                    </dt>
                    <dd className="sm:col-span-8 text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      At the top of the Handout Pipeline, click <strong>Add key</strong>, paste the key, and click <strong>Test and save</strong>. The key is saved only in that browser, so each staff computer needs it once.
                    </dd>
                  </div>
                  <div className="py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <dt className="sm:col-span-4 font-semibold text-zinc-900 dark:text-white">
                      One Key for Everyone (optional)
                    </dt>
                    <dd className="sm:col-span-8 text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      Whoever hosts the app can set <code className="font-mono text-xs">GEMINI_API_KEY</code> on the server instead. Then staff do not need to add one.
                    </dd>
                  </div>
                  <div className="py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <dt className="sm:col-span-4 font-semibold text-zinc-900 dark:text-white">
                      Privacy &amp; Visitor Access
                    </dt>
                    <dd className="sm:col-span-8 text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      The API key is never part of a handout or its downloads. Never paste it into a flyer, email, or downloaded{' '}
                      <code className="font-mono text-xs">.html</code> page. Clients scanning QR codes on{' '}
                      <code className="font-mono text-xs">wearecp.org</code> never need a Google account or API key.
                    </dd>
                  </div>
                </dl>
              </div>
            </section>

            {/* 03. Step 1 */}
            <section
              id="guide-section-step-1"
              className="scroll-mt-8 pt-10 border-t border-zinc-200 dark:border-zinc-800 space-y-4 max-w-3xl"
            >
              <div className="space-y-1.5">
                <p className="text-xs font-mono text-zinc-400 dark:text-zinc-500 tabular-nums">
                  03 · Handout Pipeline · Step 1
                </p>
                <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                  03. Step 1: Add &amp; Translate Documents
                </h2>
              </div>
              <ol className="space-y-3 text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300 list-decimal pl-5">
                <li>
                  <strong className="text-zinc-900 dark:text-white">Sign in with Google (top bar of Handout Pipeline):</strong>{' '}
                  Signing in saves every handout and revision history to your Firebase cloud library so any team member can reopen and update it next year. Even without signing in, drafts auto-save in your browser.
                </li>
                <li>
                  <strong className="text-zinc-900 dark:text-white">See a finished one first (optional):</strong>{' '}
                  Click <strong>Open sample page</strong> at the top of the Handout Pipeline. It opens a finished English and Spanish handout and needs no key. Step 4 shows it on an example website.
                </li>
                <li>
                  <strong className="text-zinc-900 dark:text-white">Load your handout:</strong>{' '}
                  Upload a <strong>PDF</strong> (recommended whenever you want clients to see the actual designed pages turning as it reads aloud), upload a <strong>Word (.docx)</strong> or text file, paste a shared <strong>Google Docs</strong> link and click <strong>Import</strong>, or paste text directly.
                </li>
                <li>
                  <strong className="text-zinc-900 dark:text-white">Name it clearly:</strong>{' '}
                  Fill in the <strong>Handout Title</strong> and <strong>Year Tag</strong> (for example, <code className="font-mono text-xs">Welcome Guide</code> and <code className="font-mono text-xs">2026</code>). The web page name in Step 3 leaves the year out, so the same QR code works every year.
                </li>
                <li>
                  <strong className="text-zinc-900 dark:text-white">Check translations with Translation Coach:</strong>{' '}
                  Choose your target language (27 options including Spanish, White Hmong, Green Hmong, Swahili, and Wisconsin Indigenous languages). Use either the free Offline Dictionary/Browser engine or AI Translation Coach. If any words or phrases are flagged for review, click{' '}
                  <strong>Run All Checks</strong> to verify them in one batch, then click{' '}
                  <strong>Apply to Handout</strong>.
                </li>
                <li>
                  <strong className="text-zinc-900 dark:text-white">Save your handout:</strong>{' '}
                  Click <strong>Save Handout</strong> so your pages, PDF visuals, and version history are stored safely.
                </li>
              </ol>
            </section>

            {/* 04. Step 2 */}
            <section
              id="guide-section-step-2"
              className="scroll-mt-8 pt-10 border-t border-zinc-200 dark:border-zinc-800 space-y-4 max-w-3xl"
            >
              <div className="space-y-1.5">
                <p className="text-xs font-mono text-zinc-400 dark:text-zinc-500 tabular-nums">
                  04 · Handout Pipeline · Step 2
                </p>
                <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                  04. Step 2: Voice Profiles, Audio &amp; WAV Spot-Fix Editor
                </h2>
              </div>
              <p className="text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300">
                Step 2 records the original document in a warm, consistent voice. You can also patch one specific spot in a previous WAV file without re-recording the whole handout. Record every other language in Step 3.
              </p>
              <ol className="space-y-3 text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300 list-decimal pl-5">
                <li>
                  <strong className="text-zinc-900 dark:text-white">Pick or create a signature CP voice:</strong>{' '}
                  Choose any studio voice in Step 2, or open the{' '}
                  <button
                    type="button"
                    onClick={() => onNavigateTab('studio')}
                    className="font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    Voice Profiles
                  </button>{' '}
                  tab to fine-tune tone, pacing, and EQ once and reuse that exact voice across every handout.
                </li>
                <li>
                  <strong className="text-zinc-900 dark:text-white">Generate full narration:</strong>{' '}
                  Click <strong>Generate Full Audio</strong> to create a studio WAV reading with automatic per-page timing ranges. Those page timings allow the standalone web page to flip pages at the exact moment each page begins.
                </li>
                <li>
                  <strong className="text-zinc-900 dark:text-white">Fix just one specific spot in a previous WAV:</strong>{' '}
                  In the <strong>WAV Spot-Fix &amp; Audio Editor</strong>, click <strong>Load Previous WAV</strong> (or use your current audio), click anywhere on the waveform to listen, press <strong>Mark Start</strong> and <strong>Mark End</strong> around the word or sentence that needs fixing, type only the corrected phrase, and click <strong>Fix This Spot</strong> (or upload a replacement clip / click <strong>Cut Spot</strong>). The rest of your previous WAV stays 100% untouched, and you can immediately preview around the seam or click <strong>Download Fixed WAV</strong>.
                </li>
              </ol>
            </section>

            {/* 05. Step 3 */}
            <section
              id="guide-section-step-3"
              className="scroll-mt-8 pt-10 border-t border-zinc-200 dark:border-zinc-800 space-y-4 max-w-3xl"
            >
              <div className="space-y-1.5">
                <p className="text-xs font-mono text-zinc-400 dark:text-zinc-500 tabular-nums">
                  05 · Handout Pipeline · Step 3
                </p>
                <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                  05. Step 3: Standalone HTML Web Page
                </h2>
              </div>
              <p className="text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300">
                Step 3 turns the document into a small web page with saved recordings. Visitors play those recordings, so nothing is generated while they listen and listening costs the center nothing.
              </p>
              <ol className="space-y-3 text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300 list-decimal pl-5">
                <li>
                  <strong className="text-zinc-900 dark:text-white">Translate:</strong>{' '}
                  Click <strong>Translate featured languages</strong>. New handouts start with English and Spanish. Choose more languages at the top of Step 3. Paragraphs already translated in an earlier handout on this computer are reused, so only new wording is sent to Google.
                </li>
                <li>
                  <strong className="text-zinc-900 dark:text-white">Check:</strong>{' '}
                  The built-in dictionary check marks spots worth a look. With a key, click <strong>Check with AI</strong> to have the translation compared with the original and corrected.
                </li>
                <li>
                  <strong className="text-zinc-900 dark:text-white">Record:</strong>{' '}
                  Click <strong>Record all</strong>. Each page is recorded once and saved. To use a person instead, open <strong>Pages</strong> and upload their recording.
                </li>
                <li>
                  <strong className="text-zinc-900 dark:text-white">If you add Hmong:</strong>{' '}
                  Google does not list a Hmong voice. Ask a fluent speaker to read and listen under <strong>Pages</strong>, correct the wording there, and record the changed pages again. Hmong stays off the website until you tick that a fluent speaker has checked it.
                </li>
                <li>
                  <strong className="text-zinc-900 dark:text-white">Set the web page name:</strong>{' '}
                  The QR code opens this name. Once a QR code is printed, never change it.
                </li>
                <li>
                  <strong className="text-zinc-900 dark:text-white">Download website files:</strong>{' '}
                  Test the preview, then click <strong>Download website files</strong>. The zip holds the small web page, its compressed recordings, and a note for Webfitters.
                </li>
                <li>
                  <strong className="text-zinc-900 dark:text-white">Keep the originals:</strong>{' '}
                  Click <strong>Download WAV files</strong> and <strong>Save staff copy</strong>, and keep both in the center&apos;s own files. Never put the staff copy on the website.
                </li>
              </ol>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Note: Step 3 also keeps <strong>App Live Link</strong> (for quick internal sharing) and{' '}
                <strong>Apps Script</strong> (if your team ever wants a separate Google Drive copy) as secondary tabs.
              </p>
            </section>

            {/* 06. Step 4 */}
            <section
              id="guide-section-step-4"
              className="scroll-mt-8 pt-10 border-t border-zinc-200 dark:border-zinc-800 space-y-5 max-w-3xl"
            >
              <div className="space-y-1.5">
                <p className="text-xs font-mono text-zinc-400 dark:text-zinc-500 tabular-nums">
                  06 · Handout Pipeline · Step 4
                </p>
                <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                  06. Step 4: Publishing to wearecp.org, Webfitters &amp; Canva
                </h2>
              </div>
              <p className="text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300">
                Step 4 is pre-configured for{' '}
                <code className="font-mono text-xs bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded">
                  https://www.wearecp.org/handouts/
                </code>
                . The QR card on the right updates automatically to match your downloaded{' '}
                <code className="font-mono text-xs">.html</code> filename.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-1">
                <div className="p-5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 space-y-2.5">
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                    Option A · Dedicated /handouts/ Folder (Recommended)
                  </h3>
                  <ol className="text-sm text-zinc-600 dark:text-zinc-400 space-y-1.5 list-decimal pl-4 leading-relaxed">
                    <li>Ask Webfitters once to create a <code className="font-mono text-xs">/handouts/</code> folder on wearecp.org.</li>
                    <li>Unzip the website files and upload everything inside there, keeping the recordings folder next to the <code className="font-mono text-xs">.html</code> file (or email the zip using Step 4&apos;s ready-made Webfitters note).</li>
                    <li>Download the QR <strong>PNG</strong> or <strong>SVG</strong> and add it to the website page and printed handout.</li>
                  </ol>
                </div>

                <div className="p-5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 space-y-2.5">
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                    Option B · WordPress Custom HTML Page / Tab
                  </h3>
                  <ol className="text-sm text-zinc-600 dark:text-zinc-400 space-y-1.5 list-decimal pl-4 leading-relaxed">
                    <li>Create a new page or tab on wearecp.org and add a <strong>Custom HTML</strong> block.</li>
                    <li>Click <strong>Copy HTML</strong> in Step 3, paste it into the block, and publish the page. The pasted page has no recordings, so use Option A when visitors should be able to listen.</li>
                    <li>Paste the published page link into Step 4&apos;s <strong>exact uploaded page URL</strong> box so the QR code points right to it.</li>
                  </ol>
                </div>
              </div>

              <div className="space-y-2 text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300">
                <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
                  Using the QR Code in Canva &amp; Print Flyers
                </h3>
                <p>
                  Download the <strong>1024 px PNG</strong> (for print) or <strong>SVG</strong> (for crisp vector scaling in Canva) from the right panel. Upload it under <strong>Uploads</strong> in Canva, drop it into a corner of your flyer, and if you also export a digital PDF from Canva, attach the same{' '}
                  <code className="font-mono text-xs">wearecp.org</code> link directly to the QR image so readers on computers can click it too.
                </p>
              </div>
            </section>

            {/* 07. Next-Year Updates */}
            <section
              id="guide-section-annual-updates"
              className="scroll-mt-8 pt-10 border-t border-zinc-200 dark:border-zinc-800 space-y-4 max-w-3xl"
            >
              <div className="space-y-1.5">
                <p className="text-xs font-mono text-zinc-400 dark:text-zinc-500 tabular-nums">
                  07 · Yearly Maintenance
                </p>
                <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                  07. Next-Year Updates (Keep Existing QR Codes Working)
                </h2>
              </div>
              <p className="text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300">
                You never have to rebuild a handout or re-record every page from scratch when dates, phone numbers, or program policies change next year.
              </p>
              <ol className="space-y-3 text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300 list-decimal pl-5">
                <li>
                  <strong className="text-zinc-900 dark:text-white">Reload last year&apos;s handout:</strong>{' '}
                  Open <strong>Saved Handouts</strong> in Step 1. If it was made on another computer, click <strong>Open staff copy</strong> there and choose the file.
                </li>
                <li>
                  <strong className="text-zinc-900 dark:text-white">Review sentence-by-sentence changes:</strong>{' '}
                  Use quick Find &amp; Replace (for example, <code className="font-mono text-xs">2026</code> → <code className="font-mono text-xs">2027</code>) or paste the new document text. The diff tool highlights every removed, added, and modified sentence per page so you can cut or accept each change cleanly.
                </li>
                <li>
                  <strong className="text-zinc-900 dark:text-white">Record only what changed:</strong>{' '}
                  In Step 3, translate again and click <strong>Record all</strong>. Unchanged pages keep their translation and recording, so only the changed ones cost anything.
                </li>
                <li>
                  <strong className="text-zinc-900 dark:text-white">Replace the file at the same URL:</strong>{' '}
                  In Step 3, download the website files again and replace last year&apos;s copies on{' '}
                  <code className="font-mono text-xs">wearecp.org</code>. The web page name stays the same from year to year, so printed QR codes keep working.
                </li>
                <li>
                  <strong className="text-zinc-900 dark:text-white">Keep a staff copy:</strong>{' '}
                  Save a new staff copy and the WAV files in the center&apos;s own files. Any staff member can open the staff copy from Saved Handouts and continue from there.
                </li>
              </ol>
            </section>

            {/* 08. Client View */}
            <section
              id="guide-section-client-view"
              className="scroll-mt-8 pt-10 border-t border-zinc-200 dark:border-zinc-800 space-y-4 max-w-3xl"
            >
              <div className="space-y-1.5">
                <p className="text-xs font-mono text-zinc-400 dark:text-zinc-500 tabular-nums">
                  08 · Visitor Experience
                </p>
                <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                  08. What Clients See on Their Phone or Computer
                </h2>
              </div>
              <dl className="divide-y divide-zinc-200 dark:divide-zinc-800 border-y border-zinc-200 dark:border-zinc-800 text-sm">
                <div className="py-3 grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <dt className="sm:col-span-4 font-semibold text-zinc-900 dark:text-white">
                    1. Language Chooser
                  </dt>
                  <dd className="sm:col-span-8 text-zinc-600 dark:text-zinc-400">
                    Large, tap-friendly buttons show each language that is ready. Clients can switch again anytime.
                  </dd>
                </div>
                <div className="py-3 grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <dt className="sm:col-span-4 font-semibold text-zinc-900 dark:text-white">
                    2. Follow-Along Highlighting &amp; Auto-Turn
                  </dt>
                  <dd className="sm:col-span-8 text-zinc-600 dark:text-zinc-400">
                    With <strong>Follow Along</strong> enabled, tapping <strong>Listen &amp; Auto-Turn Pages</strong> (or tapping any sentence directly) highlights what is currently being spoken in real time and flips visual pages automatically.
                  </dd>
                </div>
                <div className="py-3 grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <dt className="sm:col-span-4 font-semibold text-zinc-900 dark:text-white">
                    3. Speed &amp; View Controls
                  </dt>
                  <dd className="sm:col-span-8 text-zinc-600 dark:text-zinc-400">
                    Visitors can slow down or speed up playback (0.8x to 1.3x), switch between Page + Text or Text Only, or listen to just the current page.
                  </dd>
                </div>
                <div className="py-3 grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <dt className="sm:col-span-4 font-semibold text-zinc-900 dark:text-white">
                    4. Auto-Detected Table of Contents &amp; Search
                  </dt>
                  <dd className="sm:col-span-8 text-zinc-600 dark:text-zinc-400">
                    The reader automatically builds a clickable <strong>Table of Contents</strong> from the document&apos;s sections and printed TOC lines. Typing any topic or word (like &ldquo;hours&rdquo;, &ldquo;parking&rdquo;, or &ldquo;eligibility&rdquo;) filters both sections and matching passages and jumps straight to that page.
                  </dd>
                </div>
              </dl>
            </section>

            {/* 09. Interactive Pre-Publish Checklist & Quick Answers */}
            <section
              id="guide-section-checklist"
              className="scroll-mt-8 pt-10 border-t border-zinc-200 dark:border-zinc-800 space-y-6 max-w-3xl"
            >
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="space-y-1.5">
                  <p className="text-xs font-mono text-zinc-400 dark:text-zinc-500 tabular-nums">
                    09 · Ready to Publish
                  </p>
                  <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                    09. Pre-Publish Checklist &amp; Quick Answers
                  </h2>
                </div>
                <div className="flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400 print:hidden">
                  <span className="font-mono tabular-nums">
                    {completedCount} / {PUBLISH_CHECKLIST_ITEMS.length} checked
                  </span>
                  {completedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setCheckedIds({})}
                      className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white transition-colors"
                    >
                      <RotateCcw size={12} />
                      <span>Reset</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
                {PUBLISH_CHECKLIST_ITEMS.map((item) => {
                  const isChecked = Boolean(checkedIds[item.id]);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleChecklistItem(item.id)}
                      aria-pressed={isChecked}
                      className={`w-full text-left p-4 flex items-start gap-3.5 transition-colors ${
                        isChecked
                          ? 'bg-zinc-50/90 dark:bg-zinc-950/60'
                          : 'bg-white dark:bg-zinc-900 hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                          isChecked
                            ? 'bg-zinc-900 dark:bg-indigo-600 border-zinc-900 dark:border-indigo-600 text-white'
                            : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900'
                        }`}
                      >
                        {isChecked && <Check size={12} strokeWidth={3} />}
                      </span>
                      <span className="space-y-0.5">
                        <span
                          className={`block text-sm font-medium ${
                            isChecked
                              ? 'line-through text-zinc-400 dark:text-zinc-500'
                              : 'text-zinc-900 dark:text-white'
                          }`}
                        >
                          {item.label}
                        </span>
                        <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                          {item.detail}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-4 pt-2">
                <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
                  Common Questions
                </h3>
                <dl className="space-y-4 text-sm">
                  <div className="space-y-1">
                    <dt className="font-semibold text-zinc-900 dark:text-white">
                      Why didn&apos;t WordPress Media Library accept my .html file?
                    </dt>
                    <dd className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      WordPress blocks raw HTML files in the standard Media Library by default. Ask Webfitters once to create a <code className="font-mono text-xs">/handouts/</code> folder on wearecp.org, or paste the copied HTML into a Custom HTML block on a new WordPress page.
                    </dd>
                  </div>
                  <div className="space-y-1">
                    <dt className="font-semibold text-zinc-900 dark:text-white">
                      What if my standalone .html file feels too large to upload?
                    </dt>
                    <dd className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      Turn off <strong>Include audio on the website</strong> in Step 3. Visitors can then read every language but not listen.
                    </dd>
                  </div>
                  <div className="space-y-1">
                    <dt className="font-semibold text-zinc-900 dark:text-white">
                      Can clients open the QR code without a Google account?
                    </dt>
                    <dd className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      Yes. Once the <code className="font-mono text-xs">.html</code> file is hosted on{' '}
                      <a
                        href="https://www.wearecp.org/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-0.5"
                      >
                        <span>wearecp.org</span>
                        <ExternalLink size={11} />
                      </a>
                      , any visitor on iPhone, Android, Mac, or Windows can scan and use it immediately with zero sign-in.
                    </dd>
                  </div>
                </dl>
              </div>
            </section>

            {/* 10. Copy and paste */}
            <section
              id="guide-section-copy-paste"
              className="scroll-mt-8 pt-10 border-t border-zinc-200 dark:border-zinc-800 space-y-5 max-w-3xl"
            >
              <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                10. What to Copy &amp; Where to Paste It
              </h2>
              <dl className="divide-y divide-zinc-200 dark:divide-zinc-800 border-y border-zinc-200 dark:border-zinc-800 text-sm">
                {COPY_PASTE_GUIDE.map((g) => (
                  <div key={g.what} className="py-3 grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <dt className="sm:col-span-4 font-semibold text-zinc-900 dark:text-white">{g.what}</dt>
                    <dd className="sm:col-span-8 text-zinc-600 dark:text-zinc-400 space-y-1">
                      <p>
                        <strong>Copy:</strong> {g.copy}
                      </p>
                      <p>
                        <strong>Paste:</strong> {g.paste}
                      </p>
                    </dd>
                  </div>
                ))}
              </dl>
              <h3 className="text-base font-semibold text-zinc-900 dark:text-white">
                Google Apps Script: Code.gs and Index.html (optional)
              </h3>
              <p className="text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300">{APPS_SCRIPT_NOTE}</p>
              <ol className="space-y-2 text-[15px] leading-relaxed text-zinc-700 dark:text-zinc-300 list-decimal pl-5">
                {APPS_SCRIPT_STEPS.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </section>
          </article>
        </div>
      </div>
    </div>
  );
};

export default StaffGuideDoc;
