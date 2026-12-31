/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import QRCode from 'qrcode';
import {
  QrCode,
  Download,
  Copy,
  Check,
  FileText,
  ExternalLink,
  AlertCircle,
  Loader2,
  Link2,
  Code2,
  Sparkles,
  Volume2,
  CheckCircle2,
  Languages,
  ChevronDown,
  ChevronUp,
  Info,
  BookOpen,
  Search,
  Trash2,
  AlertTriangle,
  Wrench,
  Pencil,
  Globe,
  ArrowRight,
  ArrowLeft,
  Scissors,
  Plus,
  RefreshCw,
  Upload,
  Save,
  FolderOpen,
  History,
  LogIn,
  LogOut,
  Cloud,
  Tag,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  DocumentLanguage,
  PersonalVoiceProfile,
  TranslationCoachNote,
  TranslationCoachResult,
  Voice,
  VoiceEqSettings,
} from '../types';
import { NO_KEY_CODE, aiRequestHeaders } from '../utils/geminiKey';
import { DOCUMENT_LANGUAGES } from '../utils/languages';
import { FLAT_EQ_SETTINGS, splitTextIntoChunks } from '../utils/audioProcessing';
import {
  CustomGlossaryEntry,
  getBrowserTranslatorApi,
  getGlossaryTranslationForLang,
  dictionaryTermsIn,
  parseCustomGlossaryFile,
  runOfflineLocalTranslator,
  searchOfflineGlossary,
  supportsBrowserOnDeviceLanguage,
} from '../utils/offlineDictionary';
import {
  ACCEPTED_DOCUMENT_TYPES,
  extractTextFromDocumentFile,
  paginateTextIntoPages,
} from '../utils/documentExtractor';
import {
  DiffDecision,
  SENTENCE_TAG_CATEGORIES,
  SentenceTagCategory,
  TaggedSentenceChange,
  buildUpdatedPageFromOps,
  computePageByPageDiff,
  computeWordDiffHighlights,
  extractPagesFromExportedHandoff,
  extractTaggedSentenceChanges,
  threadTranslatedSentencesIntoPage,
} from '../utils/documentDiff';
import {
  PublishedLiveReaderData,
  SavedHandoutRecord,
  SavedHandoutRevision,
  deleteCloudHandout,
  deleteLocalHandout,
  generateSafeDocId,
  listCloudHandouts,
  listCloudRevisions,
  loadLocalHandouts,
  loadLocalRevisions,
  publishLiveReaderAudio,
  publishLiveReaderHandout,
  saveHandoutLocally,
  saveHandoutToCloud,
  saveLocalHandouts,
  unpublishLiveReaderHandout,
} from '../utils/handoutStorage';
import {
  deleteHandoutMediaFromVault,
  loadHandoutMediaFromVault,
  saveHandoutMediaToVault,
} from '../utils/localAudioVault';
import {
  blobToBase64DataUrl,
  generateStandaloneHandoutHtml,
} from '../utils/standaloneHtmlBuilder';
import {
  PageRecording,
  RecordingLang,
  deleteRecordingsForHandout,
  loadRecordings,
  loadTranslations,
  needsSpeakerCheck,
  saveRecording,
  saveTranslation,
  wavToMp3,
} from '../utils/recordings';
import {
  HandoutSettings,
  defaultPageName,
  deleteHandoutSettings,
  getHandoutSettings,
  toPageName,
  updateHandoutSettings,
} from '../utils/handoutSettings';
import {
  buildStaffCopy,
  buildWavArchive,
  buildWebsitePackage,
  readStaffCopy,
  recordingPath,
  websiteAudioFolder,
} from '../utils/handoutPackage';
import { loadTranslationMemory, translateWithMemory } from '../utils/translationMemory';
import AiTtsPreview from './AiTtsPreview';
import { APPS_SCRIPT_STEPS, buildCanvaCodePrompt } from '../utils/copyPasteGuide';
import { buildWebsitePreviewHtml } from '../utils/websitePreview';
import { SAMPLE_HANDOUT } from '../utils/sampleHandout';
import GeminiKeySettings from './GeminiKeySettings';
import RecordingsPanel from './RecordingsPanel';
import LiveHandoutReader from './LiveHandoutReader';

interface CpHandoffPipelineProps {
  allVoices: Voice[];
  personalVoices: PersonalVoiceProfile[];
  authUser?: User | null;
  authReady?: boolean;
  authError?: string | null;
  onClearAuthError?: () => void;
  onSignIn?: () => void;
  onSignOut?: () => void;
}

type ErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';
type QrTargetMode = 'html' | 'live' | 'script' | 'doc' | 'audio' | 'custom';

const DEFAULT_SCRIPT_ID = '1UJsLBIunEEOi3ar8RgAJwT6TUyNpdt9GkaQa3X_nWtsnmOO1hWme7XJh';
const SCRIPT_ID_STORAGE_KEY = 'cp_handoff_script_id_v1';
const WEBAPP_URL_STORAGE_KEY = 'cp_handoff_webapp_url_v1';
const HOSTED_BASE_URL_STORAGE_KEY = 'cp_handoff_hosted_base_url_v1';
const DRAFT_DOC_STORAGE_KEY = 'voice_studio_draft_doc_v1';
const ACTIVE_DRAFT_STORAGE_KEY = 'cp_active_draft_v1';

interface ActiveDraft {
  id: string;
  title: string;
  yearTag: string;
  language: DocumentLanguage;
  text: string;
  pages: string[];
}

/** Restores the handout that was open, so its recordings still belong to it after a reload. */
function loadActiveDraft(): ActiveDraft | null {
  try {
    const draft = JSON.parse(localStorage.getItem(ACTIVE_DRAFT_STORAGE_KEY) || 'null');
    return draft && typeof draft.id === 'string' && Array.isArray(draft.pages) ? draft : null;
  } catch {
    return null;
  }
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function formatMb(bytes: number): string {
  return bytes < 100_000 ? 'under 0.1 MB' : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
const CUSTOM_GLOSSARY_STORAGE_KEY = 'cp_handoff_custom_glossary_v1';
const MAX_DOC_CHARS = 150000; // ~50 pages (approx. 3,000 chars/page)
const CHARS_PER_PAGE = 3000;
const COACH_SECTION_CHARS = 8500;
const MAX_QR_CHARS = 1500;

const PRIMARY_LANGUAGES = DOCUMENT_LANGUAGES.filter((l) => l.group === 'primary');
const COMMUNITY_LANGUAGES = DOCUMENT_LANGUAGES.filter((l) => l.group === 'community');
const INDIGENOUS_LANGUAGES = DOCUMENT_LANGUAGES.filter((l) => l.group === 'indigenous');

const WEBAPP_LANG_META: Record<
  Exclude<DocumentLanguage, 'auto'>,
  { nativePrompt: string; googleCode: string; bcp47: string; rtl?: boolean }
> = {
  en: { nativePrompt: 'Read & listen in English', googleCode: 'en', bcp47: 'en-US' },
  es: { nativePrompt: 'Leer y escuchar en Español', googleCode: 'es', bcp47: 'es-US' },
  'hmn-white': { nativePrompt: 'Nyeem thiab mloog ua Hmoob Dawb', googleCode: 'hmn', bcp47: 'hmn' },
  'hmn-green': { nativePrompt: 'Nyeem thiab mloog ua Hmoob Ntsuab', googleCode: 'hmn', bcp47: 'hmn' },
  sw: { nativePrompt: 'Soma na usikilize kwa Kiswahili', googleCode: 'sw', bcp47: 'sw-KE' },
  ar: { nativePrompt: 'اقرأ واستمع بالعربية', googleCode: 'ar', bcp47: 'ar-SA', rtl: true },
  my: { nativePrompt: 'မြန်မာဘာသာဖြင့် ဖတ်ပြီး နားထောင်ပါ', googleCode: 'my', bcp47: 'my-MM' },
  prs: { nativePrompt: 'به زبان دری بخوانید و بشنوید', googleCode: 'fa', bcp47: 'fa-AF', rtl: true },
  fr: { nativePrompt: 'Lire et écouter en Français', googleCode: 'fr', bcp47: 'fr-FR' },
  de: { nativePrompt: 'Auf Deutsch lesen & anhören', googleCode: 'de', bcp47: 'de-DE' },
  hi: { nativePrompt: 'हिन्दी में पढ़ें और सुनें', googleCode: 'hi', bcp47: 'hi-IN' },
  kar: { nativePrompt: "Read & listen in S'gaw Karen", googleCode: '', bcp47: 'en-US' },
  ko: { nativePrompt: '한국어로 읽고 듣기', googleCode: 'ko', bcp47: 'ko-KR' },
  lo: { nativePrompt: 'ອ່ານ ແລະ ຟັງເປັນພາສາລາວ', googleCode: 'lo', bcp47: 'lo-LA' },
  zh: { nativePrompt: '使用中文阅读和收听', googleCode: 'zh-CN', bcp47: 'zh-CN' },
  ne: { nativePrompt: 'नेपालीमा पढ्नुहोस् र सुन्नुहोस्', googleCode: 'ne', bcp47: 'ne-NP' },
  ps: { nativePrompt: 'په پښتو کې ولولئ او واورئ', googleCode: 'ps', bcp47: 'ps-AF', rtl: true },
  pl: { nativePrompt: 'Czytaj i słuchaj po polsku', googleCode: 'pl', bcp47: 'pl-PL' },
  ru: { nativePrompt: 'Читать и слушать на русском', googleCode: 'ru', bcp47: 'ru-RU' },
  so: { nativePrompt: 'Akhri oo ku dhegeyso Af-Soomaali', googleCode: 'so', bcp47: 'so-SO' },
  uk: { nativePrompt: 'Читати та слухати українською', googleCode: 'uk', bcp47: 'uk-UA' },
  vi: { nativePrompt: 'Đọc và nghe bằng Tiếng Việt', googleCode: 'vi', bcp47: 'vi-VN' },
  oj: { nativePrompt: 'Read & listen in Ojibwe', googleCode: '', bcp47: 'en-US' },
  win: { nativePrompt: 'Read & listen in Ho-Chunk', googleCode: '', bcp47: 'en-US' },
  mez: { nativePrompt: 'Read & listen in Menominee', googleCode: '', bcp47: 'en-US' },
  one: { nativePrompt: 'Read & listen in Oneida', googleCode: '', bcp47: 'en-US' },
  pot: { nativePrompt: 'Read & listen in Potawatomi', googleCode: '', bcp47: 'en-US' },
};

const WEBAPP_QUICK_TOGGLE_LANGS: Exclude<DocumentLanguage, 'auto'>[] = [
  'en',
  'es',
  'hmn-white',
  'hmn-green',
  'sw',
  'ar',
  'so',
  'fr',
  'kar',
  'vi',
  'oj',
  'win',
];

function detectLinkSource(
  url: string
): 'google-docs' | 'microsoft-onedrive' | 'canva' | 'other' | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host === 'docs.google.com') return 'google-docs';
    if (
      host === 'onedrive.live.com' ||
      host === '1drv.ms' ||
      host.endsWith('.sharepoint.com') ||
      host === 'office.com' ||
      host.endsWith('.officeapps.live.com')
    ) {
      return 'microsoft-onedrive';
    }
    if (
      host === 'canva.com' ||
      host === 'www.canva.com' ||
      host.endsWith('.canva.com') ||
      host.endsWith('.canva.site')
    ) {
      return 'canva';
    }
    return 'other';
  } catch {
    return null;
  }
}

function extractGoogleDocId(url: string): string {
  try {
    const parsed = new URL(url.trim());
    if (parsed.hostname.toLowerCase() !== 'docs.google.com') return '';
    const match = parsed.pathname.match(/^\/document\/d\/([a-zA-Z0-9_-]{10,120})/);
    return match ? match[1] : '';
  } catch {
    return '';
  }
}

function extractDriveFileId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z0-9_-]{15,120}$/.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const dMatch = parsed.pathname.match(/\/(?:file\/)?d\/([a-zA-Z0-9_-]{15,120})/);
    if (dMatch) return dMatch[1];
    const idParam = parsed.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]{15,120}$/.test(idParam)) return idParam;
  } catch {}
  return '';
}

function extractDrivePdfIdFromSourceUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname.toLowerCase() !== 'drive.google.com') return '';
    return extractDriveFileId(trimmed);
  } catch {
    return '';
  }
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const COLOR_PRESETS = [
  { label: 'Classic', fg: '#18181b', bg: '#ffffff' },
  { label: 'Indigo', fg: '#3730a3', bg: '#ffffff' },
  { label: 'Navy', fg: '#0f172a', bg: '#f8fafc' },
];

async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for sandboxed iframe contexts where Clipboard API is blocked
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

const CpHandoffPipeline: React.FC<CpHandoffPipelineProps> = ({
  allVoices,
  personalVoices,
  authUser = null,
  authReady = false,
  authError = null,
  onClearAuthError,
  onSignIn,
  onSignOut,
}) => {
  // Saved Handout Library & Auto-Save state
  const [initialDraft] = useState(loadActiveDraft);
  const [activeHandoutId, setActiveHandoutId] = useState<string>(
    () => initialDraft?.id || generateSafeDocId('handout')
  );
  const [handoutSettings, setHandoutSettings] = useState<HandoutSettings | null>(null);
  const [recordings, setRecordings] = useState<PageRecording[]>([]);
  const [includeWebsiteAudio, setIncludeWebsiteAudio] = useState(true);
  const [packageProgress, setPackageProgress] = useState<string | null>(null);
  const [packageError, setPackageError] = useState<string | null>(null);
  const staffCopyInputRef = useRef<HTMLInputElement>(null);
  const [activeHandoutVersion, setActiveHandoutVersion] = useState<number>(1);
  const [yearTag, setYearTag] = useState<string>(
    initialDraft?.yearTag || String(new Date().getFullYear())
  );
  const [savedHandouts, setSavedHandouts] = useState<SavedHandoutRecord[]>(() =>
    loadLocalHandouts()
  );
  const [cloudHandoutIds, setCloudHandoutIds] = useState<Set<string>>(new Set());
  const [activeRevisions, setActiveRevisions] = useState<SavedHandoutRevision[]>([]);
  const [showSavedLibrary, setShowSavedLibrary] = useState<boolean>(false);
  const [isSavingHandout, setIsSavingHandout] = useState<boolean>(false);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState<boolean>(false);
  const [libraryNotice, setLibraryNotice] = useState<string | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);

  // Step 1: Document Source
  const [docTitle, setDocTitle] = useState<string>(
    initialDraft?.title || 'CP Center Handout'
  );
  const [sourceLink, setSourceLink] = useState<string>('');
  const [docText, setDocText] = useState<string>(() => {
    try {
      return (localStorage.getItem(DRAFT_DOC_STORAGE_KEY) || '').slice(0, MAX_DOC_CHARS);
    } catch {
      return '';
    }
  });
  const [docPages, setDocPages] = useState<string[]>(() =>
    initialDraft && initialDraft.text === docText ? initialDraft.pages : []
  );
  const [docPageImages, setDocPageImages] = useState<string[]>([]);
  const [isImportingDoc, setIsImportingDoc] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  // Step 2: Voice & Language
  const initialPersonal = personalVoices[0] || null;
  const [selectedPersonalId, setSelectedPersonalId] = useState<string>(
    initialPersonal?.id || ''
  );
  const [selectedVoiceName, setSelectedVoiceName] = useState<string>(
    initialPersonal?.baseVoice || allVoices[0]?.name || ''
  );
  const [styleDirection, setStyleDirection] = useState<string>(
    initialPersonal?.styleDirection ||
      'in a natural, warm, expressive human voice with relaxed conversational pacing'
  );
  const [eq, setEq] = useState<VoiceEqSettings>(initialPersonal?.eq || FLAT_EQ_SETTINGS);
  const [language, setLanguage] = useState<DocumentLanguage>(initialDraft?.language || 'auto');

  // Step 3: Apps Script & QR Code
  const [scriptId, setScriptId] = useState<string>(() => {
    try {
      return localStorage.getItem(SCRIPT_ID_STORAGE_KEY) || DEFAULT_SCRIPT_ID;
    } catch {
      return DEFAULT_SCRIPT_ID;
    }
  });
  const [webAppUrl, setWebAppUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(WEBAPP_URL_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [driveAudioLink, setDriveAudioLink] = useState<string>('');
  const [hostedBaseUrl, setHostedBaseUrl] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(HOSTED_BASE_URL_STORAGE_KEY);
      return saved !== null ? saved : 'https://www.wearecp.org/handouts/';
    } catch {
      return 'https://www.wearecp.org/handouts/';
    }
  });
  const [hostedExactHtmlUrl, setHostedExactHtmlUrl] = useState<string>('');
  const [qrTargetMode, setQrTargetMode] = useState<QrTargetMode>('html');
  const [step3Mode, setStep3Mode] = useState<'html' | 'live' | 'gas'>('html');
  const [embedAudioInHtml, setEmbedAudioInHtml] = useState<boolean>(true);
  const [embeddedAudioDataUrl, setEmbeddedAudioDataUrl] = useState<string | null>(null);
  const [embeddedAudioSizeMb, setEmbeddedAudioSizeMb] = useState<number>(0);
  const [embeddedPageRanges, setEmbeddedPageRanges] = useState<Array<{ start: number; end: number }>>([]);
  const [bundledTranslations, setBundledTranslations] = useState<Record<string, string[]>>({});
  const [isBundlingTranslations, setIsBundlingTranslations] = useState(false);
  const [bundleProgress, setBundleProgress] = useState<string>('');
  const [bundleError, setBundleError] = useState<string | null>(null);
  const [copiedStandaloneHtml, setCopiedStandaloneHtml] = useState(false);
  const [isPublishingLive, setIsPublishingLive] = useState(false);
  const [studioAudioUrl, setStudioAudioUrl] = useState<string | null>(null);
  const [liveAudioReady, setLiveAudioReady] = useState(false);
  const [copiedLiveUrl, setCopiedLiveUrl] = useState(false);
  const [customQrValue, setCustomQrValue] = useState<string>('');
  const [caption, setCaption] = useState<string>('Scan to listen & read — CP Center');
  const [ecLevel, setEcLevel] = useState<ErrorCorrectionLevel>('M');
  const [size, setSize] = useState<number>(512);
  const [fgColor, setFgColor] = useState<string>('#18181b');
  const [bgColor, setBgColor] = useState<string>('#ffffff');
  const [activeScriptTab, setActiveScriptTab] = useState<'code' | 'html'>('code');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [hasCopiedCodeGs, setHasCopiedCodeGs] = useState(false);
  const [hasCopiedIndexHtml, setHasCopiedIndexHtml] = useState(false);
  const [includeTitleOnCard, setIncludeTitleOnCard] = useState(true);

  // Translation Coach (Offline Browser/Dictionary OR Gemini AI Coach)
  const [showCoach, setShowCoach] = useState(true);
  const [coachEngine, setCoachEngine] = useState<'offline' | 'gemini'>('offline');
  const [coachTargetLang, setCoachTargetLang] = useState<Exclude<DocumentLanguage, 'auto'>>('es');
  const [coachDocType, setCoachDocType] = useState<string>('Employee Handbook');
  const [existingDraftText, setExistingDraftText] = useState<string>('');
  const [isCoaching, setIsCoaching] = useState(false);
  const [coachProgress, setCoachProgress] = useState<string>('');
  const [coachError, setCoachError] = useState<string | null>(null);
  const [coachResult, setCoachResult] = useState<TranslationCoachResult | null>(null);
  const [copiedCoachText, setCopiedCoachText] = useState(false);
  const [appliedCoachNotice, setAppliedCoachNotice] = useState(false);
  const [isEditingCoachOutput, setIsEditingCoachOutput] = useState(false);
  const [checkingNoteIndex, setCheckingNoteIndex] = useState<number | null>(null);
  const [isCheckingAllNotes, setIsCheckingAllNotes] = useState(false);
  const [checkAllProgress, setCheckAllProgress] = useState<string>('');

  // Embedded Offline Dictionary & Custom Glossary
  const [showOfflineDict, setShowOfflineDict] = useState(false);
  const [dictSearch, setDictSearch] = useState('');
  const [customGlossary, setCustomGlossary] = useState<CustomGlossaryEntry[]>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_GLOSSARY_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  // QR rendering
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrSvg, setQrSvg] = useState<string>('');
  const [qrError, setQrError] = useState<string | null>(null);
  const [copiedQr, setCopiedQr] = useState(false);
  const [showWebsiteGuide, setShowWebsiteGuide] = useState(true);
  const [publishGuideTab, setPublishGuideTab] = useState<
    'webfitters' | 'canva' | 'website' | 'html'
  >('webfitters');
  const [copiedWebsiteHtml, setCopiedWebsiteHtml] = useState(false);
  const [copiedIframeHtml, setCopiedIframeHtml] = useState(false);
  const [copiedWebfittersNote, setCopiedWebfittersNote] = useState(false);
  const [copiedTargetUrl, setCopiedTargetUrl] = useState(false);
  const [copiedCanvaPrompt, setCopiedCanvaPrompt] = useState(false);
  const [copiedDocForCanva, setCopiedDocForCanva] = useState<string | null>(null);
  const [isParsingPdf, setIsParsingPdf] = useState(false);
  const [activeStage, setActiveStage] = useState<1 | 2 | 3 | 4>(1);
  const [webappShowLangPicker, setWebappShowLangPicker] = useState(true);
  const [webappFeaturedLangs, setWebappFeaturedLangs] = useState<
    Exclude<DocumentLanguage, 'auto'>[]
  >(['en', 'es']);

  // Annual Update & Sentence Diff Finder (next-year updates + changed-page tracking for audio editing)
  const [showAnnualUpdater, setShowAnnualUpdater] = useState(false);
  const [baselinePages, setBaselinePages] = useState<string[]>([]);
  const [baselineInputText, setBaselineInputText] = useState('');
  const [diffDecisions, setDiffDecisions] = useState<Record<string, DiffDecision>>({});
  const [diffChangedOnly, setDiffChangedOnly] = useState(true);
  const [changedPageIndices, setChangedPageIndices] = useState<number[]>([]);
  const [findTerm, setFindTerm] = useState('2026');
  const [replaceTerm, setReplaceTerm] = useState('2027');
  const [updaterStatus, setUpdaterStatus] = useState<string | null>(null);
  const [updaterError, setUpdaterError] = useState<string | null>(null);

  // Tagged Changed English Sentences -> Targeted Translation -> Thread into Updated Document (Steps 3 & 4)
  const [baselineBundledTranslations, setBaselineBundledTranslations] = useState<
    Record<string, string[]>
  >({});
  const [sentenceTagMeta, setSentenceTagMeta] = useState<
    Record<string, { tagged: boolean; category: SentenceTagCategory }>
  >({});
  const [taggedTranslationsByLang, setTaggedTranslationsByLang] = useState<
    Record<string, Record<string, string>>
  >({});
  const [threadedLangCodes, setThreadedLangCodes] = useState<string[]>([]);
  const [isThreadingTranslations, setIsThreadingTranslations] = useState(false);
  const [threadProgress, setThreadProgress] = useState('');
  const [threadError, setThreadError] = useState<string | null>(null);
  const [activeTagLangFilter, setActiveTagLangFilter] = useState<
    'all' | Exclude<DocumentLanguage, 'auto'>
  >('all');

  const toggleWebappFeaturedLang = (code: Exclude<DocumentLanguage, 'auto'>) => {
    setWebappFeaturedLangs((prev) => {
      if (prev.includes(code)) {
        return prev.length > 1 ? prev.filter((c) => c !== code) : prev;
      }
      return [...prev, code];
    });
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const baselineFileInputRef = useRef<HTMLInputElement>(null);
  const draftFileInputRef = useRef<HTMLInputElement>(null);
  const glossaryFileInputRef = useRef<HTMLInputElement>(null);
  const coachAbortRef = useRef<AbortController | null>(null);
  const checkAllAbortRef = useRef<AbortController | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(SCRIPT_ID_STORAGE_KEY, scriptId);
    } catch {}
  }, [scriptId]);

  useEffect(() => {
    try {
      localStorage.setItem(WEBAPP_URL_STORAGE_KEY, webAppUrl);
    } catch {}
  }, [webAppUrl]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_GLOSSARY_STORAGE_KEY, JSON.stringify(customGlossary));
    } catch {}
  }, [customGlossary]);

  // Load saved handouts from Cloud Firestore whenever user signs in (merging with local drafts)
  useEffect(() => {
    if (!authReady) return;
    if (!authUser?.uid) {
      setCloudHandoutIds(new Set());
      setSavedHandouts(loadLocalHandouts());
      return;
    }

    let cancelled = false;
    setIsLoadingLibrary(true);
    setLibraryError(null);

    void listCloudHandouts(authUser.uid)
      .then((cloudList) => {
        if (cancelled) return;
        const cloudIds = new Set(cloudList.map((h) => h.id));
        setCloudHandoutIds(cloudIds);
        const localOnly = loadLocalHandouts().filter((h) => !cloudIds.has(h.id));
        setSavedHandouts(
          [...cloudList, ...localOnly].sort((a, b) => b.updatedAtMs - a.updatedAtMs)
        );
      })
      .catch((err) => {
        if (cancelled) return;
        setLibraryError(
          err instanceof Error ? 'Could not load cloud handouts. Showing browser-saved handouts.' : null
        );
        setSavedHandouts(loadLocalHandouts());
      })
      .finally(() => {
        if (!cancelled) setIsLoadingLibrary(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, authUser?.uid]);

  const detectedSource = useMemo(() => detectLinkSource(sourceLink), [sourceLink]);
  const googleDocId = useMemo(() => extractGoogleDocId(sourceLink), [sourceLink]);
  const driveSourceFileId = useMemo(
    () => extractDrivePdfIdFromSourceUrl(sourceLink),
    [sourceLink]
  );
  const driveAudioFileId = useMemo(() => extractDriveFileId(driveAudioLink), [driveAudioLink]);
  const effectiveDocPages = useMemo(
    () => (docPages.length > 0 ? docPages : paginateTextIntoPages(docText)),
    [docPages, docText]
  );

  const pageDiffSummaries = useMemo(() => {
    if (baselinePages.length === 0) return [];
    return computePageByPageDiff(baselinePages, effectiveDocPages);
  }, [baselinePages, effectiveDocPages]);

  const taggedSentenceChanges = useMemo(
    () => extractTaggedSentenceChanges(pageDiffSummaries, diffDecisions),
    [pageDiffSummaries, diffDecisions]
  );

  const isChangeTagged = (change: TaggedSentenceChange): boolean => {
    const meta = sentenceTagMeta[change.key];
    return meta ? meta.tagged : true;
  };

  const getChangeCategory = (change: TaggedSentenceChange): SentenceTagCategory => {
    return sentenceTagMeta[change.key]?.category || change.suggestedCategory;
  };

  const selectedTaggedChanges = useMemo(
    () => taggedSentenceChanges.filter((c) => (sentenceTagMeta[c.key]?.tagged ?? true)),
    [taggedSentenceChanges, sentenceTagMeta]
  );

  const targetThreadingLangs = useMemo(() => {
    const sourceCode = language === 'auto' ? 'en' : language;
    return webappFeaturedLangs.filter((code) => code !== sourceCode);
  }, [webappFeaturedLangs, language]);

  const autoDetectChangesAgainstBaseline = (
    incomingPages: string[],
    sourceLabel: string
  ) => {
    const priorPages =
      baselinePages.length > 0
        ? baselinePages
        : effectiveDocPages.filter((p) => p.trim().length > 0);
    if (priorPages.length === 0 || incomingPages.length === 0) return;

    if (baselinePages.length === 0) {
      setBaselinePages(priorPages);
      setBaselineInputText(priorPages.join('\n\n'));
    }

    const diffs = computePageByPageDiff(priorPages, incomingPages);
    const changed = diffs.filter((d) => d.hasChanges);
    const changedIndices = changed.map((d) => d.pageIndex);
    setChangedPageIndices(changedIndices);
    setDiffDecisions({});

    if (changed.length > 0) {
      const removed = changed.reduce((sum, d) => sum + d.removedCount, 0);
      const added = changed.reduce((sum, d) => sum + d.addedCount, 0);
      const modified = changed.reduce((sum, d) => sum + d.modifiedCount, 0);
      setShowAnnualUpdater(true);
      setUpdaterError(null);
      setUpdaterStatus(
        `Auto-detected changes from ${sourceLabel} on ${changed
          .map((d) => `Page ${d.pageIndex + 1}`)
          .join(', ')} (${modified} modified, ${added} added, ${removed} removed). Review cuts/additions below, or go straight to Step 2 to update audio only on those pages.`
      );
    } else {
      setUpdaterStatus(`Compared ${sourceLabel} against saved version — no sentence changes detected.`);
    }
  };

  const handleSaveCurrentHandout = async (
    options?: { silent?: boolean; summary?: string; overridePages?: string[]; overrideChanged?: number[] }
  ) => {
    const pagesToSave = options?.overridePages || effectiveDocPages;
    if (pagesToSave.length === 0 && !docText.trim()) {
      if (!options?.silent) {
        setLibraryError('Add document text before saving a handout.');
      }
      return;
    }

    setIsSavingHandout(true);
    setLibraryError(null);

    try {
      const currentRecord = savedHandouts.find((h) => h.id === activeHandoutId);
      const nextVersion = currentRecord ? currentRecord.versionNumber + 1 : activeHandoutVersion;
      const prevPagesToStore =
        baselinePages.length > 0
          ? baselinePages
          : currentRecord?.pages && currentRecord.pages.length > 0
          ? currentRecord.pages
          : pagesToSave;

      const payload = {
        id: activeHandoutId,
        title: docTitle.trim() || 'CP Center Handout',
        yearTag: yearTag.trim() || String(new Date().getFullYear()),
        sourceLink,
        scriptId,
        webAppUrl,
        driveAudioLink,
        voiceName: selectedVoiceName || 'Zephyr',
        styleDirection,
        language,
        caption,
        webappShowLangPicker,
        webappFeaturedLangs,
        eq,
        pages: pagesToSave,
        previousPages: prevPagesToStore,
        changedPageIndices: options?.overrideChanged ?? changedPageIndices,
        versionNumber: nextVersion,
        revisionSummary:
          options?.summary ||
          (changedPageIndices.length > 0
            ? `Updated ${changedPageIndices.map((i) => `Page ${i + 1}`).join(', ')} (${yearTag})`
            : `Saved ${yearTag} edition`),
      };

      // Always mirror locally + persist PDF visual page images to IndexedDB vault
      const localSaved = saveHandoutLocally(payload);
      await saveHandoutMediaToVault(activeHandoutId, {
        pageImages: docPageImages,
      });

      let finalRecord = localSaved;
      if (authUser?.uid && authUser.emailVerified) {
        const existsInCloud = cloudHandoutIds.has(activeHandoutId);
        finalRecord = await saveHandoutToCloud(authUser.uid, payload, existsInCloud);
        setCloudHandoutIds((prev) => new Set(prev).add(finalRecord.id));
        const revs = await listCloudRevisions(authUser.uid, finalRecord.id).catch(() => []);
        setActiveRevisions(revs);
      } else {
        setActiveRevisions(loadLocalRevisions(finalRecord.id));
      }

      setActiveHandoutId(finalRecord.id);
      setActiveHandoutVersion(finalRecord.versionNumber);
      setBaselinePages(pagesToSave);
      setBaselineInputText(pagesToSave.join('\n\n'));
      setSavedHandouts((prev) =>
        [finalRecord, ...prev.filter((h) => h.id !== finalRecord.id)].sort(
          (a, b) => b.updatedAtMs - a.updatedAtMs
        )
      );

      if (!options?.silent) {
        setLibraryNotice(
          finalRecord.storageSource === 'cloud'
            ? `Saved "${finalRecord.title}" (${finalRecord.yearTag} · v${finalRecord.versionNumber}) to Cloud + audio vault.`
            : `Saved "${finalRecord.title}" (${finalRecord.yearTag} · v${finalRecord.versionNumber}) in this browser. Sign in with Google to cloud-sync across devices.`
        );
      }
    } catch (err) {
      if (!options?.silent) {
        setLibraryError(
          err instanceof Error ? 'Saved locally, but cloud sync failed. Please try again.' : 'Could not save handout.'
        );
      }
    } finally {
      setIsSavingHandout(false);
    }
  };

  const handleLoadSavedHandout = async (record: SavedHandoutRecord) => {
    setLibraryError(null);
    setImportError(null);
    setUpdaterError(null);

    setActiveHandoutId(record.id);
    setActiveHandoutVersion(record.versionNumber);
    setDocTitle(record.title);
    setYearTag(record.yearTag || String(new Date().getFullYear()));
    setSourceLink(record.sourceLink || '');
    setDocPages(record.pages);
    setDocText(record.pages.join('\n\n').slice(0, MAX_DOC_CHARS));
    setScriptId(record.scriptId || DEFAULT_SCRIPT_ID);
    setWebAppUrl(record.webAppUrl || '');
    setDriveAudioLink(record.driveAudioLink || '');
    setSelectedVoiceName(record.voiceName || allVoices[0]?.name || 'Zephyr');
    setStyleDirection(record.styleDirection || '');
    setLanguage(record.language || 'auto');
    setEq(record.eq || FLAT_EQ_SETTINGS);
    setCaption(record.caption || 'Scan to listen & read — CP Center');
    setWebappShowLangPicker(record.webappShowLangPicker);
    if (record.webappFeaturedLangs.length > 0) {
      setWebappFeaturedLangs(record.webappFeaturedLangs);
    }
    setChangedPageIndices(record.changedPageIndices || []);
    // Set loaded handout pages as automatic baseline for next-year updates
    setBaselinePages(record.pages);
    setBaselineInputText(record.pages.join('\n\n'));
    setDiffDecisions({});

    // Restore visual PDF page images from IndexedDB vault (audio restores automatically in AiTtsPreview)
    const vault = await loadHandoutMediaFromVault(record.id);
    setDocPageImages(vault?.pageImages || []);

    if (authUser?.uid && record.storageSource === 'cloud') {
      const revs = await listCloudRevisions(authUser.uid, record.id).catch(() => []);
      setActiveRevisions(revs);
    } else {
      setActiveRevisions(loadLocalRevisions(record.id));
    }

    setShowSavedLibrary(false);
    setLibraryNotice(
      `Loaded "${record.title}" (${record.yearTag || 'Saved'} · v${record.versionNumber}) with ${record.pages.length} ${record.pages.length === 1 ? 'page' : 'pages'}${vault?.fullWavBlob ? ' + saved WAV audio' : ''}. Upload next year's file or edit text to auto-detect changes.`
    );
  };

  /** Opens a complete copy saved by another staff member. */
  const handleOpenStaffCopy = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLibraryError(null);
    try {
      const copy = await readStaffCopy(file);
      const mine = loadLocalHandouts().find((h) => h.id === copy.record.id);
      if (
        mine &&
        !window.confirm(
          `"${mine.title}" is already saved in this browser. Replace it with the version from this file?`
        )
      ) {
        return;
      }
      await deleteRecordingsForHandout(copy.record.id);
      for (const rec of copy.recordings) await saveRecording(rec);
      for (const t of copy.translations) await saveTranslation(t);
      await saveHandoutMediaToVault(copy.record.id, { pageImages: copy.pageImages });
      updateHandoutSettings(copy.record.id, copy.settings);
      saveLocalHandouts([
        copy.record,
        ...loadLocalHandouts().filter((h) => h.id !== copy.record.id),
      ]);
      setSavedHandouts((prev) => [copy.record, ...prev.filter((h) => h.id !== copy.record.id)]);
      setHandoutSettings(copy.settings);
      setRecordings(copy.recordings);
      await handleLoadSavedHandout(copy.record);
      setLibraryNotice(`Opened "${copy.record.title}" with ${copy.recordings.length} recorded pages.`);
    } catch (err) {
      setLibraryError(err instanceof Error ? err.message : 'Could not open that staff copy.');
    }
  };

  const handleStartNewHandout = () => {
    const freshId = generateSafeDocId('handout');
    setActiveHandoutId(freshId);
    setActiveHandoutVersion(1);
    setDocTitle('CP Center Handout');
    setYearTag(String(new Date().getFullYear()));
    setSourceLink('');
    setDocText('');
    setDocPages([]);
    setDocPageImages([]);
    setBaselinePages([]);
    setBaselineInputText('');
    setChangedPageIndices([]);
    setDiffDecisions({});
    setActiveRevisions([]);
    setLibraryNotice('Started a fresh handout. Save anytime or copy your Apps Script to auto-save.');
  };

  const handleDeleteSavedHandout = async (record: SavedHandoutRecord) => {
    const settings = await getHandoutSettings(record.id);
    if (settings.isLive) {
      try {
        await unpublishLiveReaderHandout(settings.liveId, settings.editKey, authUser?.uid);
      } catch {
        setLibraryError(
          `"${record.title}" was not deleted because its live page could not be taken offline. Please try again.`
        );
        return;
      }
    }
    deleteLocalHandout(record.id);
    await deleteHandoutMediaFromVault(record.id);
    await deleteRecordingsForHandout(record.id);
    deleteHandoutSettings(record.id);
    if (authUser?.uid && cloudHandoutIds.has(record.id)) {
      await deleteCloudHandout(authUser.uid, record.id).catch(() => {});
      setCloudHandoutIds((prev) => {
        const next = new Set(prev);
        next.delete(record.id);
        return next;
      });
    }
    setSavedHandouts((prev) => prev.filter((h) => h.id !== record.id));
    if (activeHandoutId === record.id) {
      handleStartNewHandout();
    }
    setLibraryNotice(`Removed saved handout "${record.title}".`);
  };

  const handleRestoreRevisionAsBaseline = (rev: SavedHandoutRevision, mode: 'compare' | 'restore') => {
    if (mode === 'compare') {
      setBaselinePages(rev.pages);
      setBaselineInputText(rev.pages.join('\n\n'));
      setShowAnnualUpdater(true);
      const diffs = computePageByPageDiff(rev.pages, effectiveDocPages);
      setChangedPageIndices(diffs.filter((d) => d.hasChanges).map((d) => d.pageIndex));
      setUpdaterStatus(`Comparing current draft against saved ${rev.yearTag} (v${rev.versionNumber}) revision.`);
    } else {
      setDocPages(rev.pages);
      setDocText(rev.pages.join('\n\n').slice(0, MAX_DOC_CHARS));
      setYearTag(rev.yearTag || yearTag);
      setLibraryNotice(`Restored text from saved ${rev.yearTag} (v${rev.versionNumber}) revision.`);
    }
  };

  const handleSnapshotBaseline = () => {
    const snap = effectiveDocPages.filter((p) => p.trim().length > 0);
    if (snap.length === 0) {
      setUpdaterError('Add or upload your current document first before snapshotting a baseline.');
      return;
    }
    setUpdaterError(null);
    setBaselinePages(snap);
    setBaselineInputText(snap.join('\n\n'));
    if (Object.keys(bundledTranslations).length > 0) {
      setBaselineBundledTranslations({ ...bundledTranslations });
    }
    setDiffDecisions({});
    setUpdaterStatus(
      `Saved ${snap.length} ${snap.length === 1 ? 'page' : 'pages'} as Last Year's Baseline. Now edit text, upload next year's file, or run Find & Replace to see exact sentence changes.`
    );
  };

  const handleLoadBaselineTextOrHtml = (raw: string) => {
    setUpdaterError(null);
    setBaselineInputText(raw);
    const extracted = extractPagesFromExportedHandoff(raw);
    if (extracted && extracted.pages.length > 0) {
      setBaselinePages(extracted.pages);
      if (extracted.translations && Object.keys(extracted.translations).length > 0) {
        setBaselineBundledTranslations(extracted.translations);
      }
      setDiffDecisions({});
      setThreadedLangCodes([]);
      const savedLangCount = extracted.translations
        ? Object.keys(extracted.translations).length
        : 0;
      setUpdaterStatus(
        `Extracted ${extracted.pages.length} ${extracted.pages.length === 1 ? 'page' : 'pages'} from exported HTML / Code.gs as Previous Version${
          savedLangCount > 0
            ? ` (plus ${savedLangCount} existing ${
                savedLangCount === 1 ? 'translation' : 'translations'
              } ready to thread)`
            : ''
        }.`
      );
      return;
    }
    const trimmed = raw.trim();
    if (!trimmed) {
      setBaselinePages([]);
      return;
    }
    const pages = paginateTextIntoPages(trimmed);
    setBaselinePages(pages);
    setDiffDecisions({});
    setUpdaterStatus(`Loaded ${pages.length} ${pages.length === 1 ? 'page' : 'pages'} as Previous Version.`);
  };

  const handleUploadBaselineFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUpdaterError(null);
    setUpdaterStatus(null);
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.html') || lower.endsWith('.htm') || lower.endsWith('.gs') || lower.endsWith('.json')) {
        const raw = await file.text();
        const extracted = extractPagesFromExportedHandoff(raw);
        if (extracted && extracted.pages.length > 0) {
          setBaselinePages(extracted.pages);
          setBaselineInputText(extracted.pages.join('\n\n'));
          if (extracted.translations && Object.keys(extracted.translations).length > 0) {
            setBaselineBundledTranslations(extracted.translations);
          }
          setDiffDecisions({});
          setThreadedLangCodes([]);
          const savedLangCount = extracted.translations
            ? Object.keys(extracted.translations).length
            : 0;
          setUpdaterStatus(
            `Imported ${extracted.pages.length} pages from "${file.name}" as Previous Version${
              savedLangCount > 0
                ? ` — preserved ${savedLangCount} saved ${
                    savedLangCount === 1 ? 'translation' : 'translations'
                  } so Step 3 threads only the updated sentences!`
                : '.'
            }`
          );
          return;
        }
      }
      const res = await extractTextFromDocumentFile(file, MAX_DOC_CHARS, 50);
      setBaselinePages(res.pages);
      setBaselineInputText(res.pages.join('\n\n'));
      setDiffDecisions({});
      setThreadedLangCodes([]);
      setUpdaterStatus(
        `Loaded ${res.pages.length} pages from "${file.name}" as Previous Version.`
      );
    } catch (err) {
      setUpdaterError(
        err instanceof Error ? err.message : 'Could not read that previous file.'
      );
    }
  };

  const handleQuickFindReplaceUpdate = () => {
    const findStr = findTerm.trim();
    if (!findStr) return;
    setUpdaterError(null);
    if (baselinePages.length === 0) {
      setBaselinePages(effectiveDocPages);
      setBaselineInputText(effectiveDocPages.join('\n\n'));
    }
    const escaped = findStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'g');
    const nextPages: string[] = [];
    const touched: number[] = [];
    effectiveDocPages.forEach((pageText, idx) => {
      const replaced = pageText.replace(regex, replaceTerm);
      if (replaced !== pageText) touched.push(idx);
      nextPages.push(replaced);
    });
    if (touched.length === 0) {
      setUpdaterStatus(`No occurrences of "${findStr}" found across the pages.`);
      return;
    }
    setDocPages(nextPages);
    setDocText(nextPages.join('\n\n').slice(0, MAX_DOC_CHARS));
    setChangedPageIndices((prev) => Array.from(new Set([...prev, ...touched])).sort((a, b) => a - b));
    if (/^20\d{2}$/.test(replaceTerm.trim())) {
      setYearTag(replaceTerm.trim());
    }
    setUpdaterStatus(
      `Updated "${findStr}" → "${replaceTerm}" on ${touched.map((i) => `Page ${i + 1}`).join(', ')}. Review diffs below or go to Step 2 to auto-update audio only on those pages.`
    );
  };

  const handleApplyDiffUpdates = () => {
    if (pageDiffSummaries.length === 0) return;
    const nextPages: string[] = [];
    const touched: number[] = [];
    pageDiffSummaries.forEach((summary) => {
      const scopedDecisions: Record<string, DiffDecision> = {};
      summary.ops.forEach((op) => {
        scopedDecisions[op.id] = diffDecisions[`${summary.pageIndex}:${op.id}`] || 'accept';
      });
      const built = buildUpdatedPageFromOps(summary.ops, scopedDecisions);
      if (built.trim() !== summary.oldPageText.trim()) {
        touched.push(summary.pageIndex);
      }
      if (built.trim()) {
        nextPages.push(built);
      }
    });
    if (nextPages.length === 0) return;
    setDocPages(nextPages);
    setDocText(nextPages.join('\n\n').slice(0, MAX_DOC_CHARS));
    setChangedPageIndices(touched);
    setUpdaterStatus(
      touched.length > 0
        ? `Applied sentence cuts & additions to ${touched.map((i) => `Page ${i + 1}`).join(', ')}. Step 2 will highlight only those pages for audio updates.`
        : 'All pages already match your chosen sentence updates.'
    );
  };

  const handleUpdateSinglePageText = (pageIndex: number, nextText: string) => {
    const nextPages = [...effectiveDocPages];
    nextPages[pageIndex] = nextText;
    setDocPages(nextPages);
    setDocText(nextPages.join('\n\n').slice(0, MAX_DOC_CHARS));
    setChangedPageIndices((prev) =>
      prev.includes(pageIndex) ? prev : [...prev, pageIndex].sort((a, b) => a - b)
    );
  };

  const handleSelectPersonalVoice = (id: string) => {
    setSelectedPersonalId(id);
    const found = personalVoices.find((p) => p.id === id);
    if (found) {
      setSelectedVoiceName(found.baseVoice);
      setStyleDirection(found.styleDirection);
      setEq({ ...found.eq });
    }
  };

  const handleImportFromGoogleDoc = async () => {
    setImportError(null);
    setImportStatus(null);
    if (!sourceLink.trim()) return;

    setIsImportingDoc(true);
    try {
      const response = await fetch('/api/fetch-google-doc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: sourceLink.trim() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setImportError(
          typeof payload?.error === 'string'
            ? payload.error
            : 'Could not import that Google Doc.'
        );
        return;
      }
      if (typeof payload?.text === 'string') {
        const nextPages = paginateTextIntoPages(payload.text);
        autoDetectChangesAgainstBaseline(nextPages, 'Google Doc');
        setDocText(payload.text);
        setDocPages(nextPages);
        setDocPageImages([]);
        setImportStatus(
          payload.truncated
            ? 'Imported first ~50 pages (150,000 characters) from Google Doc.'
            : 'Imported document text from Google Docs.'
        );
      }
    } catch {
      setImportError('Failed to import Google Doc. Please paste the text below.');
    } finally {
      setIsImportingDoc(false);
    }
  };

  const handleUploadTextFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    setImportStatus(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsParsingPdf(true);
    try {
      const result = await extractTextFromDocumentFile(file, MAX_DOC_CHARS, 50);
      autoDetectChangesAgainstBaseline(result.pages, `"${file.name}"`);
      setDocText(result.text);
      setDocPages(result.pages);
      setDocPageImages(result.pageImages);
      if (result.pageImages.length > 0) {
        void saveHandoutMediaToVault(activeHandoutId, { pageImages: result.pageImages });
      }
      if ((!docTitle.trim() || docTitle === 'CP Center Handout') && result.suggestedTitle) {
        setDocTitle(result.suggestedTitle);
      }
      setImportStatus(result.statusMessage);
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : 'Could not read that document. Try saving as .docx, .pdf, or .txt, or paste the text below.'
      );
    } finally {
      setIsParsingPdf(false);
    }
  };

  const handleUploadDraftFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setCoachError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const result = await extractTextFromDocumentFile(file, MAX_DOC_CHARS, 50);
      setExistingDraftText(result.text);
    } catch (err) {
      setCoachError(
        err instanceof Error ? err.message : 'Could not read draft document.'
      );
    }
  };

  const handleUploadGlossaryFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setCoachError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 512 * 1024) {
      setCoachError('Dictionary file must be under 512 KB.');
      return;
    }
    try {
      const raw = await file.text();
      const parsed = parseCustomGlossaryFile(raw);
      if (parsed.length === 0) {
        setCoachError('Could not find "source,target" pairs in that CSV/TSV/JSON file.');
        return;
      }
      setCustomGlossary((prev) => [...parsed, ...prev].slice(0, 500));
      setShowOfflineDict(true);
    } catch {
      setCoachError('Could not read dictionary file.');
    }
  };

  const handleStopCoaching = () => {
    coachAbortRef.current?.abort();
  };

  const handleRunTranslationCoach = async () => {
    setCoachError(null);
    setAppliedCoachNotice(false);
    setIsEditingCoachOutput(false);
    const source = docText.trim();
    if (!source) {
      setCoachError('First paste or fetch your original document text above.');
      return;
    }

    const controller = new AbortController();
    coachAbortRef.current = controller;
    setIsCoaching(true);

    try {
      if (coachEngine === 'offline') {
        const offlineRes = await runOfflineLocalTranslator({
          sourceText: source,
          existingTranslation: existingDraftText.trim(),
          targetLanguage: coachTargetLang,
          customEntries: customGlossary,
          onProgress: (label) => setCoachProgress(label),
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setCoachResult(offlineRes);
        }
        return;
      }

      const sections = splitTextIntoChunks(source, COACH_SECTION_CHARS);
      const draft = existingDraftText.trim();
      const draftTargetSize = draft
        ? Math.max(1200, Math.min(COACH_SECTION_CHARS, Math.ceil(draft.length / Math.max(1, sections.length))))
        : 0;
      const draftSections = draft ? splitTextIntoChunks(draft, draftTargetSize) : [];

      const translatedSections: string[] = [];
      const aggregatedNotes: TranslationCoachResult['changeNotes'] = [];
      const sectionSummaries: string[] = [];
      let detectedLang = 'Unknown';
      let voiceTip = '';

      for (let i = 0; i < sections.length; i++) {
        if (controller.signal.aborted) break;
        setCoachProgress(
          sections.length > 1
            ? `Reviewing section ${i + 1} of ${sections.length} (~${Math.max(1, Math.round(source.length / CHARS_PER_PAGE))} pages)…`
            : 'Coaching document…'
        );

        const matchedDraft =
          draftSections.length > 0
            ? i === sections.length - 1
              ? draftSections.slice(i).join('\n\n').slice(0, COACH_SECTION_CHARS)
              : (draftSections[i] || '')
            : '';

        let res: Response | null = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          res = await fetch('/api/translation-coach', {
            method: 'POST',
            headers: aiRequestHeaders(),
            signal: controller.signal,
            body: JSON.stringify({
              sourceText: sections[i],
              existingTranslation: matchedDraft,
              targetLanguage: coachTargetLang,
              docContext:
                sections.length > 1
                  ? `${coachDocType} (Section ${i + 1} of ${sections.length})`
                  : coachDocType,
            }),
          });
          if (res.status !== 429) break;
          await new Promise((r) => window.setTimeout(r, 2000));
        }

        const data = await res!.json().catch(() => ({}));
        if (!res!.ok) {
          setCoachError(
            typeof data?.error === 'string'
              ? data.error
              : `Translation Coach could not review section ${i + 1}.`
          );
          return;
        }

        const secResult = data as TranslationCoachResult;
        if (detectedLang === 'Unknown' && secResult.detectedSourceLanguage) {
          detectedLang = secResult.detectedSourceLanguage;
        }
        if (!voiceTip && secResult.ttsReadabilityTip) {
          voiceTip = secResult.ttsReadabilityTip;
        }
        if (secResult.improvedTranslation) {
          translatedSections.push(secResult.improvedTranslation.trim());
        }
        if (secResult.overallSummary) {
          sectionSummaries.push(secResult.overallSummary.trim());
        }
        if (Array.isArray(secResult.changeNotes)) {
          const perSectionLimit = sections.length > 1 ? 4 : 12;
          for (const note of secResult.changeNotes.slice(0, perSectionLimit)) {
            if (aggregatedNotes.length >= 24) break;
            aggregatedNotes.push({
              ...note,
              status: note.status === 'auto-fixed' ? 'auto-fixed' : 'needs-check',
              issueType:
                sections.length > 1 ? `Sec ${i + 1} • ${note.issueType}` : note.issueType,
            });
          }
        }
      }

      if (controller.signal.aborted) {
        setCoachError('Coaching stopped before finishing all sections.');
        return;
      }

      setCoachResult({
        detectedSourceLanguage: detectedLang,
        improvedTranslation: translatedSections.join('\n\n'),
        overallSummary:
          sections.length > 1
            ? `Reviewed ${sections.length} sections (~${Math.max(1, Math.round(source.length / CHARS_PER_PAGE))} pages). ${sectionSummaries[0] || ''}`
            : sectionSummaries[0] || 'Translation review complete.',
        changeNotes: aggregatedNotes,
        ttsReadabilityTip: voiceTip,
      });
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setCoachError('Coaching stopped.');
      } else {
        setCoachError('Network error reaching Translation Coach. Please try again.');
      }
    } finally {
      coachAbortRef.current = null;
      setCoachProgress('');
      setIsCoaching(false);
    }
  };

  const handleApplyCoachTranslation = () => {
    if (!coachResult?.improvedTranslation) return;
    const nextText = coachResult.improvedTranslation.slice(0, MAX_DOC_CHARS);
    const nextPages = paginateTextIntoPages(nextText);
    autoDetectChangesAgainstBaseline(nextPages, 'Translation Coach');
    setDocText(nextText);
    setDocPages(nextPages);
    setLanguage(coachTargetLang);
    setAppliedCoachNotice(true);
    setImportStatus('Applied coached translation to Document Text & Voice Language.');
    window.setTimeout(() => setAppliedCoachNotice(false), 3000);
  };

  const handleCopyCoachTranslation = async () => {
    if (!coachResult?.improvedTranslation) return;
    const copied = await copyTextSafely(coachResult.improvedTranslation);
    if (copied) {
      setCopiedCoachText(true);
      window.setTimeout(() => setCopiedCoachText(false), 2000);
    } else {
      setCoachError('Could not copy automatically. Select and copy the text below.');
    }
  };

  const executeSpotCheckForNote = async (
    noteIndex: number,
    note: TranslationCoachNote,
    currentOutput: string,
    signal?: AbortSignal
  ): Promise<{ ok: boolean; nextTranslation: string; error?: string; aborted?: boolean }> => {
    const outParagraphs = currentOutput.split(/\n{2,}/);
    const needle = (note.originalOrDraft || '').trim();
    const matchedParaIdx = needle
      ? outParagraphs.findIndex((p) => p.toLowerCase().includes(needle.toLowerCase()))
      : -1;

    const draftExcerpt =
      matchedParaIdx >= 0
        ? outParagraphs[matchedParaIdx]
        : needle || currentOutput.slice(0, 2000);

    const srcParagraphs = docText.trim().split(/\n{2,}/);
    const sourceExcerpt =
      matchedParaIdx >= 0 && srcParagraphs[matchedParaIdx]
        ? srcParagraphs[matchedParaIdx]
        : docText.trim().slice(0, 3500);

    let res: Response | null = null;
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        res = await fetch('/api/translation-coach', {
          method: 'POST',
          headers: aiRequestHeaders(),
          signal,
          body: JSON.stringify({
            sourceText: sourceExcerpt,
            existingTranslation: draftExcerpt,
            targetLanguage: coachTargetLang,
            docContext: `${coachDocType} — Spot Check (${note.issueType})`,
          }),
        });
        if (res.status !== 429) break;
        await new Promise((r) => window.setTimeout(r, 2000));
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal?.aborted) {
        return { ok: false, nextTranslation: currentOutput, aborted: true };
      }
      return {
        ok: false,
        nextTranslation: currentOutput,
        error: 'Network error running targeted spot check. Please try again.',
      };
    }

    const data = await res!.json().catch(() => ({}));
    if (!res!.ok) {
      return {
        ok: false,
        nextTranslation: currentOutput,
        error:
          typeof data?.error === 'string'
            ? data.error
            : 'Could not run spot check on that excerpt.',
      };
    }

    const checked = data as TranslationCoachResult;
    const replacement = (checked.improvedTranslation || '').trim();

    let updatedTranslation = currentOutput;
    if (replacement) {
      if (matchedParaIdx >= 0) {
        const paras = currentOutput.split(/\n{2,}/);
        paras[matchedParaIdx] = replacement;
        updatedTranslation = paras.join('\n\n');
      } else if (needle && currentOutput.toLowerCase().includes(needle.toLowerCase())) {
        const idx = currentOutput.toLowerCase().indexOf(needle.toLowerCase());
        updatedTranslation =
          currentOutput.slice(0, idx) +
          replacement +
          currentOutput.slice(idx + needle.length);
      }
    }

    setCoachResult((prev) => {
      if (!prev) return prev;
      let nextTranslation = prev.improvedTranslation;
      if (replacement) {
        const prevParas = prev.improvedTranslation.split(/\n{2,}/);
        const prevMatchedIdx = needle
          ? prevParas.findIndex((p) => p.toLowerCase().includes(needle.toLowerCase()))
          : -1;
        if (prevMatchedIdx >= 0) {
          prevParas[prevMatchedIdx] = replacement;
          nextTranslation = prevParas.join('\n\n');
        } else if (matchedParaIdx >= 0 && prevParas[matchedParaIdx] !== undefined) {
          prevParas[matchedParaIdx] = replacement;
          nextTranslation = prevParas.join('\n\n');
        } else if (needle && prev.improvedTranslation.toLowerCase().includes(needle.toLowerCase())) {
          const idx = prev.improvedTranslation.toLowerCase().indexOf(needle.toLowerCase());
          nextTranslation =
            prev.improvedTranslation.slice(0, idx) +
            replacement +
            prev.improvedTranslation.slice(idx + needle.length);
        }
      }

      const nextNotes = prev.changeNotes.map((n, idx) =>
        idx === noteIndex
          ? {
              ...n,
              status: 'auto-fixed' as const,
              issueType: `Checked & Verified (${n.issueType})`,
              suggestedFix: replacement ? replacement.slice(0, 140) : n.suggestedFix,
              reason: checked.overallSummary || 'Verified and updated via targeted spot check.',
            }
          : n
      );

      return {
        ...prev,
        improvedTranslation: nextTranslation,
        changeNotes: nextNotes,
      };
    });

    return { ok: true, nextTranslation: updatedTranslation };
  };

  const handleRunSpotCheck = async (noteIndex: number) => {
    if (!coachResult || isCheckingAllNotes || checkingNoteIndex !== null) return;
    const note = coachResult.changeNotes[noteIndex];
    if (!note) return;

    setCoachError(null);
    setCheckingNoteIndex(noteIndex);

    try {
      const outcome = await executeSpotCheckForNote(
        noteIndex,
        note,
        coachResult.improvedTranslation
      );
      if (!outcome.ok && outcome.error) {
        setCoachError(outcome.error);
      }
    } finally {
      setCheckingNoteIndex(null);
    }
  };

  const handleStopAllSpotChecks = () => {
    checkAllAbortRef.current?.abort();
  };

  const handleRunAllSpotChecks = async () => {
    if (!coachResult || isCheckingAllNotes || checkingNoteIndex !== null) return;
    const flagged = coachResult.changeNotes
      .map((note, index) => ({ note, index }))
      .filter((entry) => entry.note.status !== 'auto-fixed');
    if (flagged.length === 0) return;

    const controller = new AbortController();
    checkAllAbortRef.current = controller;
    setCoachError(null);
    setIsCheckingAllNotes(true);

    let runningTranslation = coachResult.improvedTranslation;
    let failedCount = 0;

    try {
      for (let i = 0; i < flagged.length; i++) {
        if (controller.signal.aborted) break;
        const { note, index } = flagged[i];
        setCheckingNoteIndex(index);
        setCheckAllProgress(`Checking ${i + 1}/${flagged.length}…`);

        const outcome = await executeSpotCheckForNote(
          index,
          note,
          runningTranslation,
          controller.signal
        );
        if (outcome.aborted) break;
        if (outcome.ok) {
          runningTranslation = outcome.nextTranslation;
        } else {
          failedCount += 1;
          if (outcome.error) {
            setCoachError(outcome.error);
          }
        }
      }

      if (failedCount > 0 && !controller.signal.aborted) {
        setCoachError(
          `Completed batch check with ${failedCount} ${failedCount === 1 ? 'spot' : 'spots'} unable to finish. You can retry remaining flagged spots.`
        );
      }
    } finally {
      checkAllAbortRef.current = null;
      setCheckingNoteIndex(null);
      setIsCheckingAllNotes(false);
      setCheckAllProgress('');
    }
  };

  const renderHighlightedTranslation = (
    text: string,
    flaggedNotes: TranslationCoachNote[]
  ): React.ReactNode => {
    const needles = Array.from(
      new Set(
        flaggedNotes
          .map((n) => (n.originalOrDraft || '').trim())
          .filter((s) => s.length >= 3)
      )
    ).sort((a, b) => b.length - a.length);

    if (needles.length === 0) return text;

    const lowerText = text.toLowerCase();
    const ranges: Array<{ start: number; end: number }> = [];

    for (const needle of needles) {
      const lowerNeedle = needle.toLowerCase();
      let searchFrom = 0;
      while (searchFrom < lowerText.length) {
        const foundAt = lowerText.indexOf(lowerNeedle, searchFrom);
        if (foundAt === -1) break;
        const foundEnd = foundAt + needle.length;
        const overlaps = ranges.some(
          (r) => !(foundEnd <= r.start || foundAt >= r.end)
        );
        if (!overlaps) {
          ranges.push({ start: foundAt, end: foundEnd });
        }
        searchFrom = foundEnd;
      }
    }

    if (ranges.length === 0) return text;
    ranges.sort((a, b) => a.start - b.start);

    const nodes: React.ReactNode[] = [];
    let cursor = 0;
    ranges.forEach((range, i) => {
      if (range.start > cursor) {
        nodes.push(text.slice(cursor, range.start));
      }
      nodes.push(
        <mark
          key={`hl-${i}-${range.start}`}
          title="Looks off — please run a check"
          className="bg-amber-200/80 dark:bg-amber-500/30 text-amber-950 dark:text-amber-100 rounded px-1 py-0.5 ring-1 ring-amber-400/70 dark:ring-amber-500/60 font-medium"
        >
          {text.slice(range.start, range.end)}
        </mark>
      );
      cursor = range.end;
    });
    if (cursor < text.length) {
      nodes.push(text.slice(cursor));
    }
    return nodes;
  };

  // Live page address, derived from this handout's private edit key
  useEffect(() => {
    let cancelled = false;
    setHandoutSettings(null);
    setRecordings([]);
    void getHandoutSettings(activeHandoutId).then((settings) => {
      if (!cancelled) setHandoutSettings(settings);
    });
    void loadRecordings(activeHandoutId)
      .then((list) => {
        if (!cancelled) setRecordings(list);
      })
      .catch(() => {
        if (!cancelled) setPackageError('Saved recordings could not be opened in this browser.');
      });
    return () => {
      cancelled = true;
    };
  }, [activeHandoutId]);

  useEffect(() => {
    try {
      const draft: ActiveDraft = {
        id: activeHandoutId,
        title: docTitle,
        yearTag,
        language,
        text: docText,
        pages: docPages,
      };
      localStorage.setItem(ACTIVE_DRAFT_STORAGE_KEY, JSON.stringify(draft));
      localStorage.setItem(DRAFT_DOC_STORAGE_KEY, docText);
    } catch {}
  }, [activeHandoutId, docTitle, yearTag, language, docText, docPages]);

  const isLive = Boolean(handoutSettings?.isLive);
  const liveReaderUrl = useMemo(() => {
    if (!handoutSettings) return '';
    return `${window.location.origin}/?reader=${encodeURIComponent(handoutSettings.liveId)}`;
  }, [handoutSettings]);

  const livePreviewData = useMemo<PublishedLiveReaderData | null>(() => {
    if (!docText.trim() || effectiveDocPages.length === 0) return null;
    return {
      id: activeHandoutId,
      title: docTitle.trim() || 'CP Center Handout',
      yearTag: yearTag.trim() || String(new Date().getFullYear()),
      sourceLink: sourceLink.trim(),
      driveAudioLink: driveAudioLink.trim(),
      voiceName: selectedVoiceName || 'Zephyr',
      styleDirection: styleDirection.trim(),
      language,
      webappShowLangPicker,
      webappFeaturedLangs,
      eq,
      pages: effectiveDocPages,
      pageImages: docPageImages,
      versionNumber: activeHandoutVersion,
      updatedAtMs: Date.now(),
      hasAudio: Boolean(studioAudioUrl),
      audioUrl: studioAudioUrl,
    };
  }, [
    activeHandoutId,
    docTitle,
    yearTag,
    sourceLink,
    driveAudioLink,
    selectedVoiceName,
    styleDirection,
    language,
    webappShowLangPicker,
    webappFeaturedLangs,
    eq,
    effectiveDocPages,
    docPageImages,
    activeHandoutVersion,
    studioAudioUrl,
    docText,
  ]);

  useEffect(() => {
    setLiveAudioReady(false);
  }, [activeHandoutId]);

  // Nothing goes online until staff ask for it. Later edits stay private until published again.
  const [publishedSnapshot, setPublishedSnapshot] = useState<PublishedLiveReaderData | null>(null);
  const liveSyncLabel = !isLive
    ? 'Not online'
    : publishedSnapshot && publishedSnapshot === livePreviewData
    ? 'Online and up to date'
    : 'Online, may not include your latest edits';

  const handlePublishLive = async () => {
    if (!livePreviewData || !handoutSettings) return;
    setIsPublishingLive(true);
    setLibraryError(null);
    try {
      const { liveId, editKey } = handoutSettings;
      const res = await publishLiveReaderHandout(
        { ...livePreviewData, id: liveId },
        { editKey, uid: authUser?.uid, emailVerified: authUser?.emailVerified }
      );
      if (!res.ok) throw new Error();
      setHandoutSettings(updateHandoutSettings(activeHandoutId, { isLive: true }));
      const media = await loadHandoutMediaFromVault(activeHandoutId);
      if (media?.fullWavBlob && !(await publishLiveReaderAudio(liveId, media.fullWavBlob, editKey))) {
        setLibraryError('The live page is online, but its recording could not be uploaded.');
      }
      setPublishedSnapshot(livePreviewData);
    } catch {
      setLibraryError('The live page could not be put online. Please try again.');
    } finally {
      setIsPublishingLive(false);
    }
  };

  const handleTakeOffline = async () => {
    if (!handoutSettings) return;
    setIsPublishingLive(true);
    setLibraryError(null);
    try {
      await unpublishLiveReaderHandout(handoutSettings.liveId, handoutSettings.editKey, authUser?.uid);
      setHandoutSettings(updateHandoutSettings(activeHandoutId, { isLive: false }));
    } catch {
      setLibraryError('The live page could not be taken offline. Please try again.');
    } finally {
      setIsPublishingLive(false);
    }
  };

  // Persist CP website folder URL so staff only enter it once
  useEffect(() => {
    try {
      localStorage.setItem(HOSTED_BASE_URL_STORAGE_KEY, hostedBaseUrl);
    } catch {}
  }, [hostedBaseUrl]);

  // Preserve previous bundled translations as baseline when core document pages change,
  // and mark threaded languages as needing a fresh thread into the updated document.
  const bundledTranslationsRef = useRef<Record<string, string[]>>({});
  bundledTranslationsRef.current = bundledTranslations;
  const docPagesSignature = useMemo(() => effectiveDocPages.join('\n<<<PAGE>>>\n'), [effectiveDocPages]);
  useEffect(() => {
    if (Object.keys(bundledTranslationsRef.current).length > 0) {
      setBaselineBundledTranslations((prev) =>
        Object.keys(prev).length > 0 ? prev : { ...bundledTranslationsRef.current }
      );
    }
    setBundledTranslations({});
    setThreadedLangCodes([]);
    setTaggedTranslationsByLang({});
    setThreadProgress('');
    setThreadError(null);
    setBundleError(null);
    setBundleProgress('');

    // Bring back saved translations whose every page still matches the document.
    let cancelled = false;
    void loadTranslations(activeHandoutId)
      .then((stored) => {
        if (cancelled) return;
        const intact = stored.filter(
          (t) =>
            t.pages.length === effectiveDocPages.length &&
            t.pages.every((p, i) => p.source === effectiveDocPages[i])
        );
        if (intact.length > 0) {
          setBundledTranslations((prev) => ({
            ...Object.fromEntries(intact.map((t) => [t.lang, t.pages.map((p) => p.text)])),
            ...prev,
          }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [docPagesSignature, activeHandoutId]);

  // Runs only when translations change: the pages they belong to are the ones on screen then.
  useEffect(() => {
    for (const [lang, pages] of Object.entries(bundledTranslations)) {
      if (pages.length !== effectiveDocPages.length) continue;
      void saveTranslation({
        handoutId: activeHandoutId,
        lang,
        pages: pages.map((text, i) => ({ source: effectiveDocPages[i], text })),
      }).catch(() => {});
    }
  }, [bundledTranslations]);

  // Load studio WAV blob + pageRanges from IndexedDB vault to embed inside standalone .html
  useEffect(() => {
    let cancelled = false;
    let studioUrl = '';
    setStudioAudioUrl(null);
    void loadHandoutMediaFromVault(activeHandoutId)
      .then(async (saved) => {
        if (cancelled) return;
        setEmbeddedPageRanges(saved?.pageRanges || []);
        if (saved?.fullWavBlob) {
          studioUrl = URL.createObjectURL(saved.fullWavBlob);
          setStudioAudioUrl(studioUrl);
        }
        const mp3 = saved?.fullWavBlob ? await wavToMp3(saved.fullWavBlob) : null;
        if (cancelled) return;
        if (mp3 && mp3.size <= 8.5 * 1024 * 1024) {
          const dataUrl = await blobToBase64DataUrl(mp3);
          if (!cancelled) {
            setEmbeddedAudioDataUrl(dataUrl);
            setEmbeddedAudioSizeMb(Math.round((mp3.size / (1024 * 1024)) * 10) / 10);
          }
        } else {
          setEmbeddedAudioDataUrl(null);
          setEmbeddedAudioSizeMb(0);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setEmbeddedAudioDataUrl(null);
          setEmbeddedAudioSizeMb(0);
          setEmbeddedPageRanges([]);
        }
      });
    return () => {
      cancelled = true;
      if (studioUrl) URL.revokeObjectURL(studioUrl);
    };
  }, [activeHandoutId, liveAudioReady]);

  // The QR code points at this name, so it leaves out the year and is fixed after the first download.
  const pageName = handoutSettings?.pageName || defaultPageName(docTitle);
  const standaloneFilename = `${pageName}.html`;
  const [pageNameDraft, setPageNameDraft] = useState<string | null>(null);

  const commitPageName = () => {
    const next = toPageName(pageNameDraft || '');
    setPageNameDraft(null);
    if (next && next !== pageName) {
      setHandoutSettings(updateHandoutSettings(activeHandoutId, { pageName: next }));
    }
  };

  const sourceLang: RecordingLang = language === 'auto' ? 'en' : language;
  const pagesByLang = useMemo(
    () =>
      [sourceLang, ...webappFeaturedLangs.filter((l) => l !== sourceLang)].map((lang) => ({
        lang,
        pages: lang === sourceLang ? effectiveDocPages : bundledTranslations[lang] || null,
      })),
    [sourceLang, webappFeaturedLangs, effectiveDocPages, bundledTranslations]
  );

  // Languages Google lists no voice for stay off the website until a speaker has checked them.
  const checkedLangs = handoutSettings?.checkedLangs || [];
  const isOnWebsite = (lang: string) =>
    lang === sourceLang || !needsSpeakerCheck(lang) || checkedLangs.includes(lang);
  const websiteTranslations = useMemo(
    () => Object.fromEntries(Object.entries(bundledTranslations).filter(([lang]) => isOnWebsite(lang))),
    [bundledTranslations, sourceLang, handoutSettings]
  );

  const setLangChecked = (lang: RecordingLang, checked: boolean) => {
    const next = checkedLangs.filter((l) => l !== lang);
    setHandoutSettings(
      updateHandoutSettings(activeHandoutId, { checkedLangs: checked ? [...next, lang] : next })
    );
  };

  const handleEditTranslation = (lang: RecordingLang, page: number, text: string) => {
    setBundledTranslations((prev) => ({
      ...prev,
      [lang]: prev[lang].map((t, i) => (i === page ? text : t)),
    }));
  };

  // Only recordings that still match the words on the page are given to visitors.
  const currentRecordings = useMemo(
    () =>
      recordings.filter(
        (rec) =>
          pagesByLang.find((l) => l.lang === rec.lang)?.pages?.[rec.page]?.trim() === rec.text
      ),
    [recordings, pagesByLang]
  );
  const websiteReadyRecordings = currentRecordings.filter((rec) => isOnWebsite(rec.lang));
  const missingRecordings = pagesByLang
    .filter(({ lang, pages }) => pages && isOnWebsite(lang))
    .map(({ lang, pages }) => ({
      lang,
      total: (pages || effectiveDocPages).filter((p) => p.trim()).length,
      done: currentRecordings.filter((rec) => rec.lang === lang).length,
    }))
    .filter((l) => l.done < l.total);

  const websiteRecordings = useMemo(() => {
    if (!includeWebsiteAudio) return {};
    const byLang: Record<string, Array<{ src: string; spans: PageRecording['spans'] } | null>> = {};
    for (const rec of websiteReadyRecordings) {
      byLang[rec.lang] ||= effectiveDocPages.map(() => null);
      byLang[rec.lang][rec.page] = {
        src: recordingPath(websiteAudioFolder(pageName), rec.lang, rec.page, 'mp3'),
        spans: rec.spans,
      };
    }
    return byLang;
  }, [includeWebsiteAudio, currentRecordings, effectiveDocPages, pageName, handoutSettings]);
  const sourceIsRecorded = currentRecordings.some((rec) => rec.lang === sourceLang);

  const computedHostedHtmlUrl = useMemo(() => {
    const exact = hostedExactHtmlUrl.trim();
    if (/^https?:\/\//i.test(exact)) return exact;
    const base = hostedBaseUrl.trim();
    if (/^https?:\/\//i.test(base)) {
      return `${base.replace(/\/+$/, '')}/${standaloneFilename}`;
    }
    return '';
  }, [hostedExactHtmlUrl, hostedBaseUrl, standaloneFilename]);

  const standaloneHtml = useMemo(() => {
    if (!docText.trim() || effectiveDocPages.length === 0) return '';
    return generateStandaloneHandoutHtml({
      id: activeHandoutId,
      title: docTitle.trim() || 'CP Center Handout',
      yearTag: yearTag.trim() || String(new Date().getFullYear()),
      sourceLink: sourceLink.trim(),
      driveAudioLink: driveAudioLink.trim(),
      language,
      webappShowLangPicker,
      webappFeaturedLangs,
      pages: effectiveDocPages,
      pageImages: docPageImages,
      bundledTranslations: websiteTranslations,
      recordings: websiteRecordings,
      embeddedAudioDataUrl:
        includeWebsiteAudio && embedAudioInHtml && !sourceIsRecorded ? embeddedAudioDataUrl : null,
      pageRanges: embeddedPageRanges,
      caption,
    });
  }, [
    activeHandoutId,
    docTitle,
    yearTag,
    sourceLink,
    driveAudioLink,
    language,
    webappShowLangPicker,
    webappFeaturedLangs,
    effectiveDocPages,
    docPageImages,
    websiteTranslations,
    websiteRecordings,
    includeWebsiteAudio,
    sourceIsRecorded,
    embedAudioInHtml,
    embeddedAudioDataUrl,
    embeddedPageRanges,
    caption,
    docText,
  ]);

  const websitePreviewHtml = useMemo(
    () =>
      standaloneHtml
        ? buildWebsitePreviewHtml(docTitle.trim() || 'CP Center Handout', pageName, standaloneHtml)
        : '',
    [standaloneHtml, docTitle, pageName]
  );

  const standaloneHtmlSizeLabel = useMemo(() => {
    if (!standaloneHtml) return '';
    const bytes = new Blob([standaloneHtml]).size;
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }, [standaloneHtml]);

  const runPackaging = async (label: string, work: () => Promise<void>) => {
    setPackageError(null);
    setPackageProgress(label);
    try {
      await work();
    } catch {
      setPackageError('That file could not be prepared. Please try again.');
    } finally {
      setPackageProgress(null);
    }
  };

  const handleDownloadWebsiteFiles = () =>
    runPackaging('Preparing website files…', async () => {
      if (!standaloneHtml) return;
      const zip = await buildWebsitePackage(
        pageName,
        standaloneHtml,
        includeWebsiteAudio ? websiteReadyRecordings : [],
        (done, total) => setPackageProgress(`Compressing recording ${done + 1} of ${total}…`)
      );
      downloadBlob(zip, `${pageName}-website.zip`);
      setHandoutSettings(updateHandoutSettings(activeHandoutId, { pageName }));
      await handleSaveCurrentHandout({
        silent: true,
        summary: `Downloaded website files for ${standaloneFilename} (${yearTag})`,
      });
    });

  const handleDownloadWavs = () =>
    runPackaging('Preparing WAV files…', async () => {
      downloadBlob(await buildWavArchive(pageName, currentRecordings), `${pageName}-wav-files.zip`);
    });

  const handleSaveStaffCopy = () =>
    runPackaging('Preparing staff copy…', async () => {
      await handleSaveCurrentHandout({ silent: true, summary: `Saved staff copy (${yearTag})` });
      const record = loadLocalHandouts().find((h) => h.id === activeHandoutId);
      if (!record) throw new Error('Handout was not saved');
      const settings = updateHandoutSettings(activeHandoutId, { pageName });
      setHandoutSettings(settings);
      const copy = await buildStaffCopy({
        record,
        settings,
        pageImages: docPageImages,
        recordings: currentRecordings,
        translations: await loadTranslations(activeHandoutId),
      });
      downloadBlob(copy, `${pageName}-staff-copy.zip`);
    });

  const handleCopyStandaloneHtml = async () => {
    if (!standaloneHtml) return;
    const copied = await copyTextSafely(standaloneHtml);
    if (copied) {
      setCopiedStandaloneHtml(true);
      window.setTimeout(() => setCopiedStandaloneHtml(false), 2000);
    } else {
      setLibraryError('Clipboard access was blocked. Use Download website files instead.');
    }
  };

  const requestTranslation = async (text: string, langCode: RecordingLang): Promise<string> => {
    const res = await fetch('/api/translate-document', {
      method: 'POST',
      headers: aiRequestHeaders(),
      body: JSON.stringify({
        text,
        targetLanguage: langCode,
        terms: dictionaryTermsIn(text, langCode, customGlossary),
      }),
    });
    const payload = await res.json().catch(() => ({}));
    if (payload?.code === NO_KEY_CODE && sourceLang === 'en') {
      // Chrome can translate on the computer itself. Dictionary-only output is not a translation.
      const local = await runOfflineLocalTranslator({
        sourceText: text,
        existingTranslation: '',
        targetLanguage: langCode,
        customEntries: customGlossary,
        onProgress: setBundleProgress,
      });
      if (local.engineUsed === 'chrome-on-device') return local.improvedTranslation;
    }
    if (!res.ok || typeof payload?.translatedText !== 'string') {
      throw new Error(payload?.error || 'Translation did not finish. Please try again.');
    }
    return payload.translatedText.trim();
  };

  /** Translates into one language, paying only for paragraphs that no saved handout already has. */
  const translateLanguage = async (langCode: RecordingLang): Promise<string[]> => {
    const label = DOCUMENT_LANGUAGES.find((l) => l.value === langCode)?.label.split(' (')[0] || langCode;
    const memory = await loadTranslationMemory(langCode, activeHandoutId).catch(
      () => new Map<string, string>()
    );
    const translated: string[] = [];
    let usedAi = false;
    for (const [i, page] of effectiveDocPages.entries()) {
      const result = await translateWithMemory(page, memory, (text) => {
        usedAi = true;
        setBundleProgress(`Translating ${label}, page ${i + 1} of ${effectiveDocPages.length}…`);
        return requestTranslation(text, langCode);
      });
      translated.push(result);
    }
    setBundledTranslations((prev) => ({ ...prev, [langCode]: translated }));
    // New machine wording has not been seen by the speaker who approved the old version.
    if (usedAi && checkedLangs.includes(langCode)) setLangChecked(langCode, false);
    return translated;
  };

  /** Asks Gemini to compare a finished translation with the original and correct it, page by page. */
  const checkTranslationWithAi = async (lang: RecordingLang): Promise<TranslationCoachNote[]> => {
    const pages = [...(bundledTranslations[lang] || [])];
    const notes: TranslationCoachNote[] = [];
    let changed = false;
    try {
      for (const [i, source] of effectiveDocPages.entries()) {
        if (!source.trim() || !pages[i]?.trim()) continue;
        setBundleProgress(`Checking page ${i + 1} of ${effectiveDocPages.length}…`);
        const res = await fetch('/api/translation-coach', {
          method: 'POST',
          headers: aiRequestHeaders(),
          body: JSON.stringify({
            sourceText: source,
            existingTranslation: pages[i],
            targetLanguage: lang,
            docContext: coachDocType,
          }),
        });
        const checked = await res.json().catch(() => ({}));
        if (!res.ok || !checked?.improvedTranslation) {
          throw new Error(checked?.error || 'The check did not finish. Please try again.');
        }
        if (checked.improvedTranslation !== pages[i].trim()) {
          pages[i] = checked.improvedTranslation;
          changed = true;
        }
        notes.push(...checked.changeNotes);
      }
      return notes;
    } finally {
      setBundleProgress('');
      if (changed) {
        setBundledTranslations((prev) => ({ ...prev, [lang]: pages }));
        if (checkedLangs.includes(lang)) setLangChecked(lang, false);
      }
    }
  };

  const translateLanguages = async (langs: RecordingLang[]): Promise<string[] | null> => {
    setIsBundlingTranslations(true);
    setBundleError(null);
    let last: string[] | null = null;
    try {
      for (const lang of langs) last = await translateLanguage(lang);
      setBundleProgress('Translations are ready. Have a fluent speaker check them before you publish.');
      return last;
    } catch (err) {
      setBundleProgress('');
      setBundleError(err instanceof Error ? err.message : 'Translation did not finish. Please try again.');
      return null;
    } finally {
      setIsBundlingTranslations(false);
    }
  };

  const handleBundleFeaturedLanguages = () =>
    translateLanguages(
      webappFeaturedLangs.filter((code) => code !== sourceLang && !bundledTranslations[code])
    );

  const toggleSentenceTag = (change: TaggedSentenceChange) => {
    setSentenceTagMeta((prev) => {
      const current = prev[change.key];
      const nextTagged = current ? !current.tagged : false;
      return {
        ...prev,
        [change.key]: {
          tagged: nextTagged,
          category: current?.category || change.suggestedCategory,
        },
      };
    });
  };

  const updateSentenceTagCategory = (
    change: TaggedSentenceChange,
    category: SentenceTagCategory
  ) => {
    setSentenceTagMeta((prev) => ({
      ...prev,
      [change.key]: {
        tagged: prev[change.key]?.tagged ?? true,
        category,
      },
    }));
  };

  const translateSingleTextWithFallback = async (
    sourceText: string,
    targetLangCode: Exclude<DocumentLanguage, 'auto'>
  ): Promise<{ text: string; usedOfflineFallback: boolean }> => {
    try {
      const res = await fetch('/api/translate-document', {
        method: 'POST',
        headers: aiRequestHeaders(),
        body: JSON.stringify({
          text: sourceText,
          targetLanguage: targetLangCode,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (res.ok && typeof payload?.translatedText === 'string' && payload.translatedText.trim()) {
        return { text: payload.translatedText.trim(), usedOfflineFallback: false };
      }
    } catch {
      // Fall through to local offline translator
    }
    const offline = await runOfflineLocalTranslator({
      sourceText,
      existingTranslation: '',
      targetLanguage: targetLangCode,
      customEntries: customGlossary,
    });
    return {
      text: (offline.improvedTranslation || '').trim() || sourceText,
      usedOfflineFallback: true,
    };
  };

  const handleTranslateAndThreadTaggedChanges = async (
    specificLangs?: Array<Exclude<DocumentLanguage, 'auto'>>
  ) => {
    if (isThreadingTranslations || effectiveDocPages.length === 0) return;
    const activeChanges = selectedTaggedChanges;
    if (activeChanges.length === 0) {
      setThreadError('Tag at least one changed English sentence before translating and threading.');
      return;
    }

    const langsToRun = (specificLangs && specificLangs.length > 0
      ? specificLangs
      : targetThreadingLangs
    ).filter((code) => code !== (language === 'auto' ? 'en' : language));

    if (langsToRun.length === 0) {
      setThreadError('Select at least one non-English featured language in Step 3 first.');
      return;
    }

    setIsThreadingTranslations(true);
    setThreadError(null);
    setThreadProgress('');

    const nextTaggedByLang: Record<string, Record<string, string>> = {
      ...taggedTranslationsByLang,
    };
    const nextBundled: Record<string, string[]> = { ...bundledTranslations };
    const nextThreaded = new Set<string>(threadedLangCodes);
    let anyOfflineFallback = false;

    try {
      const changesNeedingText = activeChanges.filter(
        (c) => (c.type === 'modified' || c.type === 'added') && (c.newSentence || '').trim()
      );
      const changedPageSet = new Set<number>(activeChanges.map((c) => c.pageIndex));

      for (let lIdx = 0; lIdx < langsToRun.length; lIdx++) {
        const langCode = langsToRun[lIdx];
        const langLabel =
          DOCUMENT_LANGUAGES.find((l) => l.value === langCode)?.label.split(' (')[0] || langCode;

        const langTranslatedMap: Record<string, string> = {
          ...(nextTaggedByLang[langCode] || {}),
        };

        // 1. Translate ONLY the tagged different English sentences
        for (let cIdx = 0; cIdx < changesNeedingText.length; cIdx++) {
          const ch = changesNeedingText[cIdx];
          setThreadProgress(
            `Translating [${ch.tagId}] into ${langLabel} (${cIdx + 1}/${changesNeedingText.length})…`
          );
          const result = await translateSingleTextWithFallback(ch.newSentence!, langCode);
          if (result.usedOfflineFallback) anyOfflineFallback = true;
          langTranslatedMap[ch.key] = result.text;
        }

        nextTaggedByLang[langCode] = langTranslatedMap;
        setTaggedTranslationsByLang({ ...nextTaggedByLang });

        // 2. Thread the newly translated tagged sentences directly into the updated document pages
        const priorLangPages =
          baselineBundledTranslations[langCode] || nextBundled[langCode] || [];
        const threadedPages: string[] = [];

        for (let pIdx = 0; pIdx < effectiveDocPages.length; pIdx++) {
          const summary = pageDiffSummaries[pIdx];
          const existingTransPage = priorLangPages[pIdx];
          const pageHasTaggedChanges = changedPageSet.has(pIdx);

          if (!pageHasTaggedChanges && existingTransPage && existingTransPage.trim()) {
            // Untouched page from previous year — reuse as-is!
            threadedPages.push(existingTransPage);
            continue;
          }

          if (pageHasTaggedChanges && summary && existingTransPage && existingTransPage.trim()) {
            setThreadProgress(
              `Threading ${langLabel} updates into Page ${pIdx + 1}/${effectiveDocPages.length}…`
            );
            const threaded = threadTranslatedSentencesIntoPage(
              summary.ops,
              diffDecisions,
              langTranslatedMap,
              pIdx,
              existingTransPage
            );
            threadedPages.push(threaded);
            continue;
          }

          // No prior translation saved for this language/page yet: translate base page once
          // and weave our exact tagged sentence translations into their positions.
          setThreadProgress(
            `Building & threading ${langLabel} Page ${pIdx + 1}/${effectiveDocPages.length}…`
          );
          const baseRes = await translateSingleTextWithFallback(effectiveDocPages[pIdx], langCode);
          if (baseRes.usedOfflineFallback) anyOfflineFallback = true;
          if (pageHasTaggedChanges && summary) {
            const threaded = threadTranslatedSentencesIntoPage(
              summary.ops,
              diffDecisions,
              langTranslatedMap,
              pIdx,
              undefined,
              baseRes.text
            );
            threadedPages.push(threaded);
          } else {
            threadedPages.push(baseRes.text);
          }
        }

        nextBundled[langCode] = threadedPages;
        nextThreaded.add(langCode);
        setBundledTranslations({ ...nextBundled });
        setThreadedLangCodes(Array.from(nextThreaded));
      }

      setThreadProgress(
        `Translated ${activeChanges.length} tagged ${
          activeChanges.length === 1 ? 'sentence' : 'sentences'
        } and threaded ${langsToRun.length} ${
          langsToRun.length === 1 ? 'language' : 'languages'
        } directly into ${standaloneFilename}.${
          anyOfflineFallback
            ? ' (Used offline dictionary fallback where AI translation was unavailable — review highlighted translations below.)'
            : ''
        }`
      );
    } catch (err) {
      setThreadError(
        err instanceof Error ? err.message : 'Could not translate and thread tagged sentences right now.'
      );
    } finally {
      setIsThreadingTranslations(false);
    }
  };

  const handleUpdateAndReThreadSentence = (
    langCode: string,
    change: TaggedSentenceChange,
    nextTranslatedSentence: string
  ) => {
    const nextMapForLang: Record<string, string> = {
      ...(taggedTranslationsByLang[langCode] || {}),
      [change.key]: nextTranslatedSentence,
    };
    setTaggedTranslationsByLang((prev) => ({
      ...prev,
      [langCode]: nextMapForLang,
    }));

    const summary = pageDiffSummaries[change.pageIndex];
    const currentPages = bundledTranslations[langCode];
    if (!summary || !currentPages || !currentPages[change.pageIndex]) return;

    const priorBase = baselineBundledTranslations[langCode]?.[change.pageIndex];
    const rethreadedPage = threadTranslatedSentencesIntoPage(
      summary.ops,
      diffDecisions,
      nextMapForLang,
      change.pageIndex,
      priorBase,
      currentPages[change.pageIndex]
    );

    const updatedPages = [...currentPages];
    updatedPages[change.pageIndex] = rethreadedPage;
    setBundledTranslations((prev) => ({
      ...prev,
      [langCode]: updatedPages,
    }));
  };

  const renderHighlightedEnglishSentence = (change: TaggedSentenceChange) => {
    if (change.type === 'removed') {
      return (
        <div className="rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 px-2.5 py-1.5 text-xs text-rose-800 dark:text-rose-200 line-through">
          {change.oldSentence}
        </div>
      );
    }

    const segments = computeWordDiffHighlights(change.oldSentence, change.newSentence || '');
    return (
      <div className="space-y-1">
        {change.oldSentence && (
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-through leading-relaxed">
            Previous: {change.oldSentence}
          </p>
        )}
        <div className="rounded-md border border-amber-300/90 dark:border-amber-700/70 bg-amber-50/90 dark:bg-amber-950/35 px-2.5 py-1.5 text-xs text-zinc-900 dark:text-amber-50 leading-relaxed">
          {segments.map((seg, idx) => (
            <React.Fragment key={idx}>
              {idx > 0 ? ' ' : ''}
              {seg.changed ? (
                <mark className="rounded px-1 py-0.5 bg-amber-300/80 dark:bg-amber-500/40 text-zinc-950 dark:text-amber-50 font-semibold">
                  {seg.text}
                </mark>
              ) : (
                <span>{seg.text}</span>
              )}
            </React.Fragment>
          ))}
        </div>
      </div>
    );
  };

  // Compute QR target string based on selected mode
  const effectiveQrContent = useMemo(() => {
    if (qrTargetMode === 'html') return computedHostedHtmlUrl;
    if (qrTargetMode === 'live') return docText.trim() ? liveReaderUrl : '';
    if (qrTargetMode === 'script') return webAppUrl.trim();
    if (qrTargetMode === 'doc') return sourceLink.trim();
    if (qrTargetMode === 'audio') return driveAudioLink.trim();
    return customQrValue.trim();
  }, [
    qrTargetMode,
    computedHostedHtmlUrl,
    docText,
    liveReaderUrl,
    webAppUrl,
    sourceLink,
    driveAudioLink,
    customQrValue,
  ]);

  const safeWebsiteHref = useMemo(() => {
    const trimmed = effectiveQrContent.trim();
    return /^https?:\/\//i.test(trimmed) ? trimmed : '';
  }, [effectiveQrContent]);

  const websiteEmbedHtml = useMemo(() => {
    const hrefAttr = escapeHtmlAttr(safeWebsiteHref || computedHostedHtmlUrl || liveReaderUrl);
    const labelText = `${docTitle.trim() || 'CP Center Handout'} — Click or scan to listen & read`;
    const escapedAlt = escapeHtmlAttr(labelText);
    return `<a href="${hrefAttr}" target="_blank" rel="noopener noreferrer" aria-label="${escapedAlt}">\n  <img src="cp-handoff-qr.png" alt="${escapedAlt}" width="240" height="240" />\n</a>`;
  }, [safeWebsiteHref, computedHostedHtmlUrl, liveReaderUrl, docTitle]);

  const webfittersIframeHtml = useMemo(() => {
    const srcAttr = escapeHtmlAttr(safeWebsiteHref || computedHostedHtmlUrl || liveReaderUrl);
    const titleText = `${docTitle.trim() || 'CP Center Handout'} — Audio & Search Reader`;
    const escapedTitle = escapeHtmlAttr(titleText);
    return `<div style="max-width:960px;margin:0 auto;">\n  <iframe\n    src="${srcAttr}"\n    title="${escapedTitle}"\n    width="100%"\n    height="760"\n    loading="lazy"\n    style="border:1px solid #e4e4e7;border-radius:12px;width:100%;min-height:680px;background:#ffffff;"\n    allow="autoplay"\n  ></iframe>\n  <p style="margin-top:8px;font-size:14px;">\n    Having trouble viewing? <a href="${srcAttr}" target="_blank" rel="noopener noreferrer">Open ${escapedTitle} in a new tab</a>.\n  </p>\n</div>`;
  }, [safeWebsiteHref, computedHostedHtmlUrl, liveReaderUrl, docTitle]);

  const webfittersHandoffNote = useMemo(() => {
    const title = docTitle.trim() || 'CP Center Handout';
    const langLabel = language === 'auto' ? 'Auto-detected' : language.toUpperCase();
    const targetLine =
      safeWebsiteHref ||
      computedHostedHtmlUrl ||
      `https://www.wearecp.org/handouts/${standaloneFilename}`;
    const trimmedSource = sourceLink.trim();
    const safeSource = /^https?:\/\//i.test(trimmedSource) ? trimmedSource : '';

    const changeLines =
      selectedTaggedChanges.length > 0
        ? [
            '',
            `Updated Sentences Threaded Into ${standaloneFilename}:`,
            ...selectedTaggedChanges.slice(0, 12).map((ch) => {
              const cat = getChangeCategory(ch);
              const snippet = (ch.newSentence || ch.oldSentence || '').slice(0, 120);
              return `  • [${ch.tagId} · Page ${ch.pageIndex + 1} · ${cat}] ${snippet}${
                (ch.newSentence || ch.oldSentence || '').length > 120 ? '…' : ''
              }`;
            }),
            ...(threadedLangCodes.length > 0
              ? [
                  `  Threaded languages bundled: ${threadedLangCodes
                    .map(
                      (code) =>
                        DOCUMENT_LANGUAGES.find((l) => l.value === code)?.label.split(' (')[0] ||
                        code.toUpperCase()
                    )
                    .join(', ')}`,
                ]
              : []),
          ]
        : [];

    return [
      `Subject: Website Update Request — Add Standalone HTML Audio Handout & QR Code (${title})`,
      '',
      'Hi Webfitters Team,',
      '',
      `Could you please publish our self-contained accessible handout ("${title}", Language: ${langLabel}) to our website?`,
      '',
      `1. Unzip the attached ${pageName}-website.zip and upload what is inside, keeping the names and the folder as they are: ${standaloneFilename}${
        Object.keys(websiteRecordings).length > 0 ? ` and the folder ${websiteAudioFolder(pageName)}` : ''
      }`,
      `   Target URL: ${targetLine}`,
      ...(safeSource ? [`   Source Document URL: ${safeSource}`] : []),
      ...changeLines,
      '',
      '2. Add the attached printable QR code image (PNG/SVG) to our page using whichever option fits best:',
      '',
      '--- OPTION 1: Clickable QR Code Image (WordPress Image Block or HTML) ---',
      websiteEmbedHtml,
      '',
      '--- OPTION 2: Embedded Handout Reader (WordPress Custom HTML Block) ---',
      webfittersIframeHtml,
      '',
      'Note: If a copy of this handout is already on the site, please replace it and keep the same file name so printed QR codes keep working.',
      '',
      'Thank you!',
    ].join('\n');
  }, [
    docTitle,
    language,
    safeWebsiteHref,
    computedHostedHtmlUrl,
    standaloneFilename,
    sourceLink,
    websiteEmbedHtml,
    webfittersIframeHtml,
    pageName,
    websiteRecordings,
    selectedTaggedChanges,
    threadedLangCodes,
    sentenceTagMeta,
  ]);

  useEffect(() => {
    let cancelled = false;
    const trimmed = effectiveQrContent.trim();

    if (!trimmed) {
      setQrDataUrl('');
      setQrSvg('');
      setQrError(null);
      return;
    }

    if (trimmed.length > MAX_QR_CHARS) {
      setQrDataUrl('');
      setQrSvg('');
      setQrError(
        `Content exceeds ${MAX_QR_CHARS.toLocaleString()} characters. Use a link for reliable scanning.`
      );
      return;
    }

    const generate = async () => {
      try {
        const [dataUrl, svgString] = await Promise.all([
          QRCode.toDataURL(trimmed, {
            errorCorrectionLevel: ecLevel,
            width: size,
            margin: 2,
            color: { dark: fgColor, light: bgColor },
          }),
          QRCode.toString(trimmed, {
            type: 'svg',
            errorCorrectionLevel: ecLevel,
            width: size,
            margin: 2,
            color: { dark: fgColor, light: bgColor },
          }),
        ]);
        if (!cancelled) {
          setQrDataUrl(dataUrl);
          setQrSvg(svgString);
          setQrError(null);
        }
      } catch {
        if (!cancelled) {
          setQrDataUrl('');
          setQrSvg('');
          setQrError('Could not generate QR code for this input.');
        }
      }
    };

    generate();
    return () => {
      cancelled = true;
    };
  }, [effectiveQrContent, ecLevel, size, fgColor, bgColor]);

  const generatedCodeGs = useMemo(() => {
    const clientLanguages = DOCUMENT_LANGUAGES.map((opt) => {
      const meta = WEBAPP_LANG_META[opt.value];
      return {
        code: opt.value,
        label: opt.label,
        ttsName: opt.ttsPromptName,
        nativePrompt: meta.nativePrompt,
        googleCode: meta.googleCode,
        bcp47: meta.bcp47,
        rtl: Boolean(meta.rtl),
        group: opt.group,
        featured: webappFeaturedLangs.includes(opt.value),
      };
    });

    const cfg = {
      docTitle: docTitle.trim() || 'CP Center Handout',
      sourceUrl: sourceLink.trim(),
      googleDocId,
      driveSourceFileId,
      driveAudioFileId,
      voiceName: selectedVoiceName || 'Zephyr',
      styleCue: styleDirection.trim(),
      language,
      showLanguagePicker: webappShowLangPicker,
      clientLanguages,
      pages: effectiveDocPages.slice(0, 50),
      pageImages: docPageImages,
      fallbackText: docText.trim().slice(0, MAX_DOC_CHARS),
    };

    return `/**
 * CP Center Voice & Document Handoff Web App (Google Apps Script)
 * Script ID: ${scriptId.trim() || DEFAULT_SCRIPT_ID}
 *
 * Features:
 * - Client Language Chooser: lets clients pick the language they want to read & listen in.
 * - Actual Document Page Viewer & Auto Page-Turn: displays real PDF/document pages and flips
 *   automatically as the narration reads through each paragraph and page.
 * - Free built-in Google Translate (LanguageApp) + Browser Voice fallback out of the box.
 * - Optional GEMINI_API_KEY (Project Settings > Script Properties) enables dialect-accurate
 *   AI translation (including White/Green Hmong & Wisconsin Indigenous languages), studio TTS
 *   voices in the chosen language, and Google Search-grounded phrasing clarity.
 *
 * Setup:
 * 1. Optional: Add GEMINI_API_KEY in Project Settings > Script Properties.
 * 2. Optional: Upload your exported WAV to Google Drive and set driveAudioFileId below.
 * 3. Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).
 */
const HANDOFF_CONFIG = ${JSON.stringify(cfg, null, 2)};

function doGet(e) {
  const tpl = HtmlService.createTemplateFromFile('Index');
  const safeSource = /^https?:\\/\\//i.test(String(HANDOFF_CONFIG.sourceUrl || '').trim())
    ? String(HANDOFF_CONFIG.sourceUrl).trim()
    : '';
  const requestedLang =
    e && e.parameter && typeof e.parameter.lang === 'string'
      ? e.parameter.lang.trim().slice(0, 24)
      : '';

  const override = loadLiveOverride_();
  const baselinePages = Array.isArray(HANDOFF_CONFIG.pages) && HANDOFF_CONFIG.pages.length
    ? HANDOFF_CONFIG.pages
    : paginateText_(HANDOFF_CONFIG.fallbackText || 'No document text provided.', 1800);
  const pages = override && Array.isArray(override.pages) && override.pages.length
    ? override.pages
    : getDocumentPages_();
  const liveGoogleDocPages = getLiveGoogleDocPages_();
  const pageAudioOverrides = override && override.pageAudioOverrides && typeof override.pageAudioOverrides === 'object'
    ? override.pageAudioOverrides
    : {};
  const pageImages = Array.isArray(HANDOFF_CONFIG.pageImages) ? HANDOFF_CONFIG.pageImages : [];

  tpl.docTitle = HANDOFF_CONFIG.docTitle;
  tpl.sourceUrl = safeSource;
  tpl.docText = pages.join('\\n\\n');
  tpl.docPagesJson = JSON.stringify(pages);
  tpl.baselinePagesJson = JSON.stringify(baselinePages);
  tpl.liveDocPagesJson = JSON.stringify(liveGoogleDocPages || []);
  tpl.pageAudioOverridesJson = JSON.stringify(pageAudioOverrides);
  tpl.pageImagesJson = JSON.stringify(pageImages);
  tpl.hasRemotePdf =
    !pageImages.length && (HANDOFF_CONFIG.driveSourceFileId || HANDOFF_CONFIG.googleDocId)
      ? 'true'
      : 'false';
  tpl.hasDriveAudio = Boolean(HANDOFF_CONFIG.driveAudioFileId);
  tpl.defaultLang = HANDOFF_CONFIG.language || 'auto';
  tpl.showLanguagePicker = HANDOFF_CONFIG.showLanguagePicker !== false ? 'true' : 'false';
  tpl.initialLangParam = requestedLang;
  tpl.clientLanguagesJson = JSON.stringify(HANDOFF_CONFIG.clientLanguages || []);

  return tpl
    .evaluate()
    .setTitle(HANDOFF_CONFIG.docTitle + ' — Audio & Document')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function loadLiveOverride_() {
  try {
    var raw = PropertiesService.getScriptProperties().getProperty('CP_LIVE_OVERRIDE_JSON');
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function getLiveGoogleDocPages_() {
  if (!HANDOFF_CONFIG.googleDocId) return null;
  try {
    var doc = DocumentApp.openById(HANDOFF_CONFIG.googleDocId);
    var bodyText = doc.getBody().getText().trim();
    if (bodyText) return paginateText_(bodyText, 1800);
  } catch (e) {}
  return null;
}

function publishStaffUpdate(pagesJson, pageAudioOverridesJson, staffPin) {
  var expectedPin = PropertiesService.getScriptProperties().getProperty('STAFF_UPDATE_PIN');
  if (!expectedPin) {
    return {
      ok: false,
      message: 'Live publishing requires STAFF_UPDATE_PIN in Project Settings > Script Properties. You can still download the updated HTML or copy the updated pages right away.',
    };
  }
  if (String(staffPin || '').trim() !== String(expectedPin).trim()) {
    return { ok: false, message: 'Incorrect Staff Update PIN.' };
  }
  var parsedPages = JSON.parse(pagesJson || '[]');
  var parsedAudio = JSON.parse(pageAudioOverridesJson || '{}');
  if (!Array.isArray(parsedPages) || parsedPages.length === 0) {
    return { ok: false, message: 'Pages list cannot be empty.' };
  }
  var payload = {
    pages: parsedPages.map(function (p) { return String(p || ''); }),
    pageAudioOverrides: parsedAudio,
    updatedAt: new Date().toISOString(),
  };
  var serialized = JSON.stringify(payload);
  if (serialized.length > 480000) {
    return {
      ok: false,
      message: 'Update payload exceeds Script Properties limit (480 KB). Use Download Updated HTML or store larger audio clips on Google Drive.',
    };
  }
  PropertiesService.getScriptProperties().setProperty('CP_LIVE_OVERRIDE_JSON', serialized);
  return { ok: true, message: 'Saved live update for all visitors!' };
}

function getDocumentText_() {
  var override = loadLiveOverride_();
  if (override && Array.isArray(override.pages) && override.pages.length) {
    return override.pages.join('\\n\\n');
  }
  if (HANDOFF_CONFIG.googleDocId) {
    try {
      const doc = DocumentApp.openById(HANDOFF_CONFIG.googleDocId);
      const bodyText = doc.getBody().getText().trim();
      if (bodyText) return bodyText;
    } catch (e) {
      Logger.log('Falling back to stored text: ' + e);
    }
  }
  return HANDOFF_CONFIG.fallbackText || 'No document text provided.';
}

function paginateText_(rawText, maxCharsPerPage) {
  var limit = maxCharsPerPage || 1800;
  var clean = String(rawText || '').replace(/\\r\\n?/g, '\\n').trim();
  if (!clean) return ['No document text provided.'];

  if (clean.indexOf('\\f') !== -1) {
    var explicit = clean
      .split(/\\f+/)
      .map(function (p) { return p.trim(); })
      .filter(function (p) { return Boolean(p); });
    if (explicit.length > 0) return explicit;
  }

  var paras = clean.split(/\\n{2,}/);
  var pages = [];
  var current = '';
  for (var i = 0; i < paras.length; i++) {
    var p = paras[i].trim();
    if (!p) continue;
    var next = current ? current + '\\n\\n' + p : p;
    if (next.length > limit && current) {
      pages.push(current);
      current = p;
    } else {
      current = next;
    }
  }
  if (current) pages.push(current);
  return pages.length ? pages : [clean];
}

function getDocumentPages_() {
  var override = loadLiveOverride_();
  if (override && Array.isArray(override.pages) && override.pages.length > 0) {
    return override.pages;
  }
  var liveText = '';
  if (HANDOFF_CONFIG.googleDocId) {
    try {
      var doc = DocumentApp.openById(HANDOFF_CONFIG.googleDocId);
      liveText = doc.getBody().getText().trim();
    } catch (e) {}
  }

  if (liveText && liveText !== String(HANDOFF_CONFIG.fallbackText || '').trim()) {
    return paginateText_(liveText, 1800);
  }

  if (Array.isArray(HANDOFF_CONFIG.pages) && HANDOFF_CONFIG.pages.length > 0) {
    return HANDOFF_CONFIG.pages;
  }
  return paginateText_(getDocumentText_(), 1800);
}

function getOriginalPdfBase64() {
  var fileId = HANDOFF_CONFIG.driveSourceFileId || HANDOFF_CONFIG.googleDocId;
  if (!fileId) return { base64: '', mimeType: '' };
  try {
    var file = DriveApp.getFileById(fileId);
    var blob = HANDOFF_CONFIG.driveSourceFileId
      ? file.getBlob()
      : file.getAs('application/pdf');
    var contentType = String(blob.getContentType() || '');
    if (contentType.indexOf('pdf') === -1) {
      blob = file.getAs('application/pdf');
    }
    var bytes = blob.getBytes();
    if (bytes.length > 12 * 1024 * 1024) {
      return { base64: '', mimeType: '' };
    }
    return {
      base64: Utilities.base64Encode(bytes),
      mimeType: 'application/pdf',
    };
  } catch (e) {
    Logger.log('PDF load skipped: ' + e);
    return { base64: '', mimeType: '' };
  }
}

function findLanguageMeta_(langCode) {
  var list = HANDOFF_CONFIG.clientLanguages || [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].code === langCode) return list[i];
  }
  return null;
}

function splitIntoChunks_(text, maxChars) {
  var paragraphs = String(text || '').split(/\\n+/);
  var chunks = [];
  var current = '';
  for (var i = 0; i < paragraphs.length; i++) {
    var para = paragraphs[i].trim();
    if (!para) continue;
    if (para.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      for (var start = 0; start < para.length; start += maxChars) {
        chunks.push(para.slice(start, start + maxChars));
      }
      continue;
    }
    var next = current ? current + '\\n\\n' + para : para;
    if (next.length > maxChars) {
      if (current) chunks.push(current);
      current = para;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function mapTranslatedTextToPageCount_(translatedText, originalPages) {
  var pageCount = originalPages.length;
  if (pageCount <= 1) return [String(translatedText || '').trim()];

  var parts = String(translatedText || '').split(/\\[\\[\\s*CPPAGE_\\d+\\s*\\]\\]/i);
  var cleaned = [];
  for (var i = 0; i < parts.length; i++) {
    var t = parts[i].trim();
    if (t || parts.length === pageCount) cleaned.push(t);
  }
  if (cleaned.length === pageCount) return cleaned;

  var fallbackClean = String(translatedText || '')
    .replace(/\\[\\[\\s*CPPAGE_\\d+\\s*\\]\\]/gi, '\\n\\n')
    .trim();
  var totalOrigChars = 0;
  for (var o = 0; o < originalPages.length; o++) {
    totalOrigChars += Math.max(1, String(originalPages[o] || '').length);
  }
  var result = [];
  var cursor = 0;
  for (var p = 0; p < pageCount; p++) {
    if (p === pageCount - 1) {
      result.push(fallbackClean.slice(cursor).trim());
      break;
    }
    var ratio = Math.max(1, String(originalPages[p] || '').length) / totalOrigChars;
    var targetEnd = cursor + Math.round(fallbackClean.length * ratio);
    var breakIdx = fallbackClean.indexOf('\\n', Math.max(cursor, targetEnd - 80));
    if (breakIdx === -1 || breakIdx > targetEnd + 160) {
      breakIdx = fallbackClean.indexOf(' ', targetEnd);
    }
    var sliceEnd = breakIdx > cursor ? breakIdx : Math.min(fallbackClean.length, targetEnd);
    result.push(fallbackClean.slice(cursor, sliceEnd).trim());
    cursor = sliceEnd;
  }
  return result;
}

function translateDocument(targetLangCode) {
  var code = typeof targetLangCode === 'string' ? targetLangCode.trim() : 'original';
  var originalPages = getDocumentPages_();
  var originalText = originalPages.join('\\n\\n');

  if (!code || code === 'original') {
    return { text: originalText, pages: originalPages, mode: 'original', notice: '' };
  }
  if (HANDOFF_CONFIG.language && HANDOFF_CONFIG.language !== 'auto' && code === HANDOFF_CONFIG.language) {
    return { text: originalText, pages: originalPages, mode: 'original', notice: '' };
  }

  var langMeta = findLanguageMeta_(code);
  if (!langMeta) {
    return {
      text: originalText,
      pages: originalPages,
      mode: 'original',
      notice: 'Showing original document.',
    };
  }

  var cache = CacheService.getScriptCache();
  var digestBytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.MD5,
    'v2::' + code + '::' + originalPages.length + '::' + originalText.slice(0, 4000)
  );
  var cacheKey =
    'cp_tr2_' +
    Utilities.base64EncodeWebSafe(digestBytes).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);

  try {
    var cached = cache.get(cacheKey);
    if (cached) {
      var parsedCache = JSON.parse(cached);
      if (parsedCache && Array.isArray(parsedCache.pages) && parsedCache.pages.length > 0) {
        return parsedCache;
      }
    }
  } catch (eCache) {}

  var markedPages = [];
  for (var m = 0; m < originalPages.length; m++) {
    markedPages.push('[[CPPAGE_' + m + ']]\\n' + (originalPages[m] || ''));
  }

  function buildBatches_(items, maxBatchChars) {
    var batches = [];
    var buf = '';
    for (var i = 0; i < items.length; i++) {
      var next = buf ? buf + '\\n\\n' + items[i] : items[i];
      if (next.length > maxBatchChars && buf) {
        batches.push(buf);
        buf = items[i];
      } else {
        buf = next;
      }
    }
    if (buf) batches.push(buf);
    return batches;
  }

  var apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (apiKey) {
    try {
      var aiBatches = buildBatches_(markedPages, 8500);
      var translatedAiParts = [];
      var geminiUrl =
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent?key=' +
        encodeURIComponent(apiKey);

      for (var c = 0; c < aiBatches.length; c++) {
        var trPrompt = [
          'Translate the following Wisconsin community center document faithfully into ' + langMeta.ttsName + '.',
          'CRITICAL: Keep every [[CPPAGE_N]] marker line exact and untouched on its own line so each page stays aligned.',
          'Use warm plain everyday wording, keep paragraph breaks intact, and keep phone numbers, dates, addresses, and proper names accurate.',
          'Return ONLY the translated text with the exact [[CPPAGE_N]] markers.',
          '',
          aiBatches[c],
        ].join('\\n');

        var aiRes = UrlFetchApp.fetch(geminiUrl, {
          method: 'post',
          contentType: 'application/json',
          muteHttpExceptions: true,
          payload: JSON.stringify({
            contents: [{ parts: [{ text: trPrompt }] }],
            generationConfig: { temperature: 0.15 },
          }),
        });

        if (aiRes.getResponseCode() < 200 || aiRes.getResponseCode() >= 300) {
          throw new Error('Gemini HTTP ' + aiRes.getResponseCode());
        }

        var aiJson = JSON.parse(aiRes.getContentText());
        var piece =
          aiJson &&
          aiJson.candidates &&
          aiJson.candidates[0] &&
          aiJson.candidates[0].content &&
          aiJson.candidates[0].content.parts
            ? aiJson.candidates[0].content.parts
                .map(function (p) { return p.text || ''; })
                .join('')
                .trim()
            : '';
        if (!piece) throw new Error('Empty translation batch');
        translatedAiParts.push(piece);
      }

      var mappedAiPages = mapTranslatedTextToPageCount_(
        translatedAiParts.join('\\n\\n'),
        originalPages
      );
      var aiResult = {
        text: mappedAiPages.join('\\n\\n'),
        pages: mappedAiPages,
        mode: 'ai',
        notice: 'Translated into ' + langMeta.label + '. Tap Listen to follow along with automatic page turns.',
      };
      try {
        var serializedAi = JSON.stringify(aiResult);
        if (serializedAi.length < 90000) cache.put(cacheKey, serializedAi, 21600);
      } catch (ePut) {}
      return aiResult;
    } catch (aiErr) {
      Logger.log('Gemini translate fallback: ' + aiErr);
    }
  }

  if (langMeta.googleCode) {
    try {
      var gtPages = [];
      for (var pIdx = 0; pIdx < originalPages.length; pIdx++) {
        var pageBody = String(originalPages[pIdx] || '').trim();
        if (!pageBody) {
          gtPages.push('');
          continue;
        }
        if (pageBody.length <= 3800) {
          gtPages.push(LanguageApp.translate(pageBody, '', langMeta.googleCode));
        } else {
          var subChunks = splitIntoChunks_(pageBody, 3500);
          var subOut = [];
          for (var s = 0; s < subChunks.length; s++) {
            subOut.push(LanguageApp.translate(subChunks[s], '', langMeta.googleCode));
          }
          gtPages.push(subOut.join('\\n\\n'));
        }
      }
      var dialectNote =
        code === 'hmn-white' || code === 'hmn-green'
          ? ' (Standard Hmong via Google Translate — add GEMINI_API_KEY for White/Green dialect specificity.)'
          : '';
      var gtResult = {
        text: gtPages.join('\\n\\n'),
        pages: gtPages,
        mode: 'google-translate',
        notice: 'Translated into ' + langMeta.label + ' with Google Translate.' + dialectNote,
      };
      try {
        var serializedGt = JSON.stringify(gtResult);
        if (serializedGt.length < 90000) cache.put(cacheKey, serializedGt, 21600);
      } catch (ePut2) {}
      return gtResult;
    } catch (gtErr) {
      Logger.log('LanguageApp translate error: ' + gtErr);
    }
  }

  return {
    text: originalText,
    pages: originalPages,
    mode: 'unavailable',
    notice:
      'Automatic translation into ' +
      langMeta.label +
      ' requires GEMINI_API_KEY in Script Properties. Showing the original document below.',
  };
}

function findKeywordMatches_(docText, query) {
  var terms = String(query || '')
    .toLowerCase()
    .split(/[^a-z0-9\\u00c0-\\u024f]+/)
    .filter(function (w) { return w.length >= 3; });
  if (!terms.length) return [];

  var paragraphs = docText.split('\\n');
  var scored = [];
  for (var i = 0; i < paragraphs.length; i++) {
    var line = paragraphs[i].trim();
    if (!line) continue;
    var lower = line.toLowerCase();
    var hits = 0;
    for (var j = 0; j < terms.length; j++) {
      if (lower.indexOf(terms[j]) !== -1) hits++;
    }
    if (hits > 0) {
      scored.push({ hits: hits, text: line });
    }
  }
  scored.sort(function (a, b) { return b.hits - a.hits; });
  return scored.slice(0, 4).map(function (item) {
    return item.text.slice(0, 220);
  });
}

function askDocumentAi(question, selectedPassage, targetLangCode) {
  var q = typeof question === 'string' ? question.trim().slice(0, 400) : '';
  var focus = typeof selectedPassage === 'string' ? selectedPassage.trim().slice(0, 1500) : '';
  var langMeta = targetLangCode ? findLanguageMeta_(targetLangCode) : null;
  if (!q) {
    throw new Error('Please type a question or tap a quick-help button.');
  }

  var fullText =
    targetLangCode && targetLangCode !== 'original'
      ? translateDocument(targetLangCode).text
      : getDocumentText_();
  var docExcerpt = fullText.slice(0, 120000);
  var keywordSnippets = findKeywordMatches_(docExcerpt, focus ? focus + ' ' + q : q);

  var apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!apiKey) {
    return {
      mode: 'keyword',
      answer: keywordSnippets.length
        ? 'Keyword matches found in the document below (add GEMINI_API_KEY in Script Properties to enable Google AI phrasing help):'
        : 'No exact keyword matches found. Add GEMINI_API_KEY in Project Settings > Script Properties for Google AI phrasing clarity.',
      matchedQuote: keywordSnippets[0] ? keywordSnippets[0].slice(0, 90) : '',
      snippets: keywordSnippets,
    };
  }

  var replyLanguageInstruction = langMeta
    ? 'Respond clearly in ' + langMeta.ttsName + ' using warm, everyday plain language.'
    : 'Respond in the same language the client asked in (or match the document language).';

  var prompt = [
    'You are a friendly, clear community center translator and document guide.',
    'A client reading this document wants clarity on confusing phrasing, idioms, legal terms, or what they actually need to do.',
    'Answer using ONLY facts from the document text below.',
    'Explain any legal, formal, or confusing wording in simple, everyday plain language—without legal jargon.',
    replyLanguageInstruction,
    'If they selected a specific passage, focus on explaining what that passage means in plain words and whether anything is required vs optional.',
    'If the document does not state the answer, say so honestly and do not guess.',
    'Return valid JSON with two fields:',
    '- "answer": warm, plain-language explanation (2-5 short sentences).',
    '- "matchedQuote": an exact verbatim short excerpt (25-90 characters) from the document that supports the explanation, or empty string.',
    '',
    'Document Title: ' + HANDOFF_CONFIG.docTitle,
    'Client Question: ' + q,
    focus ? 'Passage Client Selected for Clarity:\\n' + focus : '',
    '',
    'Document Text:',
    docExcerpt,
  ].join('\\n');

  var url =
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent?key=' +
    encodeURIComponent(apiKey);

  var res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    payload: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (res.getResponseCode() < 200 || res.getResponseCode() >= 300) {
    return {
      mode: 'keyword',
      answer: keywordSnippets.length
        ? 'AI search is temporarily busy — showing matching sections from the document:'
        : 'AI search is temporarily busy. Please try a shorter keyword or try again in a moment.',
      matchedQuote: keywordSnippets[0] ? keywordSnippets[0].slice(0, 90) : '',
      snippets: keywordSnippets,
    };
  }

  var payload = JSON.parse(res.getContentText());
  var rawText = '';
  try {
    rawText = payload.candidates[0].content.parts[0].text || '';
  } catch (e) {}

  var parsed = null;
  try {
    parsed = JSON.parse(rawText);
  } catch (e2) {}

  var answerText =
    parsed && typeof parsed.answer === 'string' && parsed.answer.trim()
      ? parsed.answer.trim()
      : rawText.trim() || 'Unable to generate an answer from the document.';
  var quote =
    parsed && typeof parsed.matchedQuote === 'string'
      ? parsed.matchedQuote.trim().slice(0, 120)
      : '';
  if (!quote && keywordSnippets[0]) {
    quote = keywordSnippets[0].slice(0, 90);
  }

  return {
    mode: 'ai',
    answer: answerText,
    matchedQuote: quote,
    snippets: keywordSnippets,
  };
}

function askGoogleGroundedAi(question, selectedPassage, targetLangCode) {
  var q = typeof question === 'string' ? question.trim().slice(0, 400) : '';
  var focus = typeof selectedPassage === 'string' ? selectedPassage.trim().slice(0, 1500) : '';
  var langMeta = targetLangCode ? findLanguageMeta_(targetLangCode) : null;
  if (!q && !focus) {
    throw new Error('Please type a question or select a paragraph first.');
  }
  var effectiveQ = q || 'Explain what this wording means in simple everyday words.';

  var apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!apiKey) {
    return {
      mode: 'no-key',
      answer:
        'Live Google-grounded AI answers inside the widget require GEMINI_API_KEY in Script Properties. Click "Ask Google (Browser)" above to search Google directly for free.',
      sources: [],
    };
  }

  var docSnippet = (focus || getDocumentText_().slice(0, 6000)).trim();
  var langInstruction = langMeta
    ? 'Reply clearly in ' + langMeta.ttsName + '. Keep it concise (2-5 short sentences).'
    : 'Reply in the same language as the question (or match the passage). Keep it concise (2-5 short sentences).';

  var prompt = [
    'You are a clear, helpful community center guide.',
    'Use Google Search when needed to explain legal terms, Wisconsin community programs, idioms, or confusing phrasing in simple everyday words.',
    langInstruction,
    '',
    'Question: ' + effectiveQ,
    docSnippet ? 'Passage / Context:\\n' + docSnippet : '',
  ].join('\\n');

  var url =
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent?key=' +
    encodeURIComponent(apiKey);

  var res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    payload: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      tools: [{ google_search: {} }],
      generationConfig: {
        temperature: 0.2,
      },
    }),
  });

  if (res.getResponseCode() < 200 || res.getResponseCode() >= 300) {
    return {
      mode: 'error',
      answer:
        'Unable to pull a Google-grounded answer right now. Use "Ask Google (Browser)" above to open Google directly.',
      sources: [],
    };
  }

  var payload = JSON.parse(res.getContentText());
  var candidate = payload && payload.candidates && payload.candidates[0] ? payload.candidates[0] : {};
  var answerText = '';
  try {
    answerText = candidate.content.parts
      .map(function (p) { return p.text || ''; })
      .join('')
      .trim();
  } catch (e) {}

  var sources = [];
  try {
    var chunks = candidate.groundingMetadata && candidate.groundingMetadata.groundingChunks;
    if (Array.isArray(chunks)) {
      for (var i = 0; i < chunks.length && sources.length < 5; i++) {
        var web = chunks[i] && chunks[i].web;
        if (web && typeof web.uri === 'string' && /^https?:\\/\\//i.test(web.uri)) {
          sources.push({
            title: typeof web.title === 'string' && web.title.trim() ? web.title.trim() : web.uri,
            url: web.uri,
          });
        }
      }
    }
  } catch (e2) {}

  return {
    mode: 'web-ai',
    answer: answerText || 'No grounded answer returned.',
    sources: sources,
  };
}

function getAudioPayload(customText, targetLangCode) {
  var override = typeof customText === 'string' ? customText.trim() : '';
  var langCode = typeof targetLangCode === 'string' ? targetLangCode.trim() : '';
  var langMeta = langCode && langCode !== 'original' ? findLanguageMeta_(langCode) : null;
  var isOriginalLang =
    !langCode ||
    langCode === 'original' ||
    (HANDOFF_CONFIG.language &&
      HANDOFF_CONFIG.language !== 'auto' &&
      langCode === HANDOFF_CONFIG.language);

  if (!override && isOriginalLang && HANDOFF_CONFIG.driveAudioFileId) {
    const file = DriveApp.getFileById(HANDOFF_CONFIG.driveAudioFileId);
    const blob = file.getBlob();
    return {
      audioBase64: Utilities.base64Encode(blob.getBytes()),
      mimeType: blob.getContentType() || 'audio/wav',
      isFullRecording: true,
    };
  }

  const apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!apiKey) {
    throw new Error('NO_GEMINI_KEY');
  }

  const text = (override || getDocumentText_()).slice(0, 1400);
  var directions = [];
  if (langMeta && langMeta.ttsName) {
    directions.push('in ' + langMeta.ttsName);
  }
  if (HANDOFF_CONFIG.styleCue) {
    directions.push(HANDOFF_CONFIG.styleCue);
  }
  const spokenPart = { text: text };
  if (directions.length) spokenPart.speech_metadata = { style: directions.join(', ') };

  const url =
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-tts:generateContent?key=' +
    encodeURIComponent(apiKey);

  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      contents: [{ role: 'user', parts: [spokenPart] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: HANDOFF_CONFIG.voiceName },
          },
        },
      },
    }),
  });

  const data = JSON.parse(res.getContentText());
  const part = data.candidates[0].content.parts.find(function (p) {
    return p.inlineData && p.inlineData.data;
  });

  return {
    audioBase64: part.inlineData.data,
    mimeType: part.inlineData.mimeType || 'audio/wav',
    isFullRecording: false,
  };
}`;
  }, [
    docTitle,
    sourceLink,
    googleDocId,
    driveSourceFileId,
    driveAudioFileId,
    selectedVoiceName,
    styleDirection,
    language,
    webappShowLangPicker,
    webappFeaturedLangs,
    effectiveDocPages,
    docPageImages,
    docText,
    scriptId,
  ]);

  const generatedIndexHtml = useMemo(() => {
    return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title><?= docTitle ?></title>
    <style>
      * { box-sizing: border-box; }
      body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 0; padding: 20px 14px 40px; background: #f4f4f5; color: #18181b; }
      .card { max-width: 1080px; margin: 0 auto; background: #fff; border: 1px solid #e4e4e7; border-radius: 16px; padding: 22px; box-shadow: 0 4px 20px rgba(0,0,0,0.04); }
      h1 { font-size: 22px; margin: 0 0 8px; line-height: 1.3; }
      .gate-sub { font-size: 14px; color: #52525b; margin: 0 0 18px; line-height: 1.5; }
      .lang-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; margin-bottom: 16px; }
      .lang-choice-btn { text-align: left; background: #fff; color: #18181b; border: 1.5px solid #d4d4d8; border-radius: 12px; padding: 14px 16px; cursor: pointer; transition: border-color 0.15s ease, background 0.15s ease; display: flex; flex-direction: column; gap: 4px; }
      .lang-choice-btn:hover, .lang-choice-btn:focus-visible { border-color: #4f46e5; background: #eef2ff; outline: none; }
      .lang-choice-title { font-size: 15px; font-weight: 700; color: #18181b; }
      .lang-choice-native { font-size: 13px; font-weight: 500; color: #4338ca; }
      .more-langs-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding-top: 14px; border-top: 1px solid #e4e4e7; }
      .more-langs-row select, .lang-bar select, .page-select { border: 1px solid #d4d4d8; border-radius: 10px; padding: 8px 12px; font-size: 14px; background: #fff; color: #18181b; }
      .more-langs-row select, .lang-bar select { flex: 1; min-width: 180px; }
      .lang-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; background: #f4f4f5; border: 1px solid #e4e4e7; border-radius: 12px; padding: 10px 12px; margin-bottom: 14px; }
      .lang-bar-label { font-size: 12px; font-weight: 700; color: #3f3f46; }
      .lang-bar-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; flex: 1; justify-content: flex-end; }
      .lang-status { font-size: 13px; color: #3730a3; background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 10px; padding: 9px 12px; margin-bottom: 14px; display: none; line-height: 1.45; }
      .actions { display: flex; flex-wrap: wrap; gap: 10px; margin: 12px 0 14px; align-items: center; }
      button { background: #18181b; color: #fff; border: 0; border-radius: 10px; padding: 10px 16px; font-size: 14px; font-weight: 600; cursor: pointer; }
      button.secondary { background: #fff; color: #18181b; border: 1px solid #d4d4d8; }
      button.secondary:hover { background: #f4f4f5; }
      button:disabled { opacity: 0.55; cursor: not-allowed; }
      a.doc-link { display: inline-flex; align-items: center; border: 1px solid #d4d4d8; color: #18181b; text-decoration: none; border-radius: 10px; padding: 9px 14px; font-size: 14px; font-weight: 600; }
      a.google-btn { display: inline-flex; align-items: center; justify-content: center; background: #1a73e8; color: #fff; text-decoration: none; border-radius: 10px; padding: 10px 16px; font-size: 14px; font-weight: 600; }
      a.google-btn:hover { background: #1557b0; }
      a.google-btn-sm { display: inline-flex; align-items: center; justify-content: center; background: #1a73e8; color: #fff; text-decoration: none; border-radius: 8px; padding: 6px 12px; font-size: 12px; font-weight: 600; }
      audio { width: 100%; margin-bottom: 12px; display: none; }
      .ai-search { background: #f4f4f5; border: 1px solid #e4e4e7; border-radius: 14px; padding: 14px; margin: 10px 0 18px; }
      .ai-search-label { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #52525b; margin-bottom: 6px; display: block; }
      .ai-search-hint { font-size: 12px; color: #71717a; margin: 0 0 8px; }
      .ai-search-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .ai-search-row input { flex: 1; min-width: 190px; border: 1px solid #d4d4d8; border-radius: 10px; padding: 10px 14px; font-size: 14px; background: #fff; color: #18181b; }
      .quick-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
      .quick-btn { background: #fff; color: #3730a3; border: 1px solid #c7d2fe; border-radius: 8px; padding: 6px 11px; font-size: 12px; font-weight: 600; cursor: pointer; }
      .selected-bar { margin-top: 10px; background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 10px; padding: 8px 12px; font-size: 12px; color: #312e81; display: none; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
      .ai-answer { margin-top: 12px; background: #fff; border: 1px solid #c7d2fe; border-radius: 12px; padding: 12px 14px; display: none; }
      .ai-answer-badge { font-size: 11px; font-weight: 700; color: #4338ca; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 6px; }
      .ai-answer-text { font-size: 14px; line-height: 1.55; color: #18181b; white-space: pre-wrap; margin: 0 0 10px; }
      .ai-snippets { font-size: 12px; color: #52525b; border-top: 1px solid #e4e4e7; padding-top: 8px; margin-top: 8px; }
      .ai-snippet-item { margin: 4px 0; cursor: pointer; text-decoration: underline; color: #3730a3; display: block; text-align: left; background: none; border: 0; padding: 2px 0; border-radius: 0; font-weight: 500; font-size: 12px; }
      .status { font-size: 13px; color: #71717a; margin-bottom: 10px; min-height: 18px; }

      /* Document Page Navigation & Book Stage */
      .page-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; background: #fafafa; border: 1px solid #e4e4e7; border-radius: 12px; padding: 10px 12px; margin-bottom: 14px; }
      .page-nav-group { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      .page-indicator { font-size: 13px; font-weight: 700; color: #18181b; min-width: 92px; text-align: center; font-variant-numeric: tabular-nums; }
      .auto-turn-toggle { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; color: #3f3f46; cursor: pointer; }
      .view-mode-pills { display: inline-flex; background: #e4e4e7; padding: 3px; border-radius: 9px; gap: 2px; }
      .view-mode-btn { background: transparent; color: #52525b; padding: 5px 10px; font-size: 12px; font-weight: 600; border-radius: 7px; }
      .view-mode-btn.active { background: #fff; color: #18181b; box-shadow: 0 1px 3px rgba(0,0,0,0.08); }

      .book-stage { display: grid; grid-template-columns: 1fr; gap: 16px; align-items: start; }
      .book-stage.split { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
      @media (max-width: 820px) {
        .book-stage.split { grid-template-columns: 1fr; }
      }
      @keyframes pageTurnNext {
        0% { opacity: 0.45; transform: perspective(900px) rotateY(-4deg) translateX(14px); }
        100% { opacity: 1; transform: perspective(900px) rotateY(0deg) translateX(0); }
      }
      @keyframes pageTurnPrev {
        0% { opacity: 0.45; transform: perspective(900px) rotateY(4deg) translateX(-14px); }
        100% { opacity: 1; transform: perspective(900px) rotateY(0deg) translateX(0); }
      }
      .book-stage.anim-next { animation: pageTurnNext 0.34s cubic-bezier(0.22, 1, 0.36, 1); }
      .book-stage.anim-prev { animation: pageTurnPrev 0.34s cubic-bezier(0.22, 1, 0.36, 1); }
      @media (prefers-reduced-motion: reduce) {
        .book-stage.anim-next, .book-stage.anim-prev { animation: none; }
      }

      .visual-page-card { background: #f8fafc; border: 1px solid #d4d4d8; border-radius: 12px; padding: 12px; box-shadow: 0 6px 20px rgba(0,0,0,0.06); }
      .visual-page-header { display: flex; justify-content: space-between; align-items: center; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #52525b; margin-bottom: 8px; }
      .visual-page-frame { background: #fff; border: 1px solid #e4e4e7; border-radius: 8px; overflow: hidden; display: flex; align-items: center; justify-content: center; min-height: 240px; }
      .visual-page-frame img, .visual-page-frame canvas { display: block; width: 100%; height: auto; }
      .visual-caption-bar { margin-top: 10px; background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 8px; padding: 8px 10px; font-size: 12px; color: #312e81; display: none; line-height: 1.45; }

      .paper-sheet { background: #fff; border: 1px solid #d4d4d8; border-radius: 12px; padding: 22px 20px 18px; box-shadow: 0 6px 20px rgba(0,0,0,0.05), 3px 3px 0 #f4f4f5, 6px 6px 0 #e4e4e7; }
      .paper-sheet-head { display: flex; justify-content: space-between; align-items: center; padding-bottom: 10px; margin-bottom: 14px; border-bottom: 1px solid #e4e4e7; font-size: 11px; font-weight: 700; color: #71717a; text-transform: uppercase; letter-spacing: 0.05em; }
      .doc-body { line-height: 1.7; font-size: 15px; color: #27272a; min-height: 200px; }
      .doc-para { margin: 0 0 12px; padding: 7px 10px; border-left: 3px solid transparent; border-radius: 8px; white-space: pre-wrap; cursor: pointer; transition: background 0.15s ease, border-color 0.15s ease; }
      .doc-para:hover { background: #f4f4f5; }
      .doc-para.selected-para { background: #eef2ff; border-left-color: #6366f1; }
      .doc-para.reading-para { background: #fef9c3; border-left-color: #ca8a04; color: #18181b; box-shadow: 0 1px 4px rgba(202, 138, 4, 0.16); }
      mark.ai-hit { background: #fef08a; color: #18181b; padding: 1px 4px; border-radius: 4px; }
      .paper-sheet-foot { display: flex; justify-content: space-between; align-items: center; margin-top: 16px; padding-top: 12px; border-top: 1px solid #e4e4e7; font-size: 12px; color: #71717a; }

      /* Staff Update, Sentence Diff & Page Audio Editor */
      .staff-panel { display: none; margin: 12px 0 18px; background: #fafafa; border: 1.5px solid #cbd5e1; border-radius: 14px; padding: 16px; }
      .staff-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding-bottom: 10px; border-bottom: 1px solid #e4e4e7; margin-bottom: 12px; }
      .staff-section { background: #fff; border: 1px solid #e4e4e7; border-radius: 10px; padding: 12px; margin-bottom: 12px; }
      .staff-section h3 { margin: 0 0 8px; font-size: 14px; color: #18181b; }
      .staff-textarea { width: 100%; border: 1px solid #d4d4d8; border-radius: 8px; padding: 9px 11px; font-size: 13px; font-family: inherit; line-height: 1.5; resize: vertical; }
      .staff-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 8px; }
      .staff-input { border: 1px solid #d4d4d8; border-radius: 8px; padding: 7px 10px; font-size: 13px; background: #fff; color: #18181b; }
      .diff-page-card { border: 1px solid #e4e4e7; border-radius: 10px; padding: 10px; margin-top: 8px; background: #fff; }
      .diff-op { border-radius: 8px; padding: 8px 10px; margin-top: 6px; font-size: 13px; line-height: 1.45; }
      .diff-removed { background: #fef2f2; border: 1px solid #fecaca; }
      .diff-added { background: #f0fdf4; border: 1px solid #bbf7d0; }
      .diff-modified { background: #fffbeb; border: 1px solid #fde68a; }
      .diff-strike { text-decoration: line-through; color: #991b1b; }
      .diff-add-txt { color: #166534; font-weight: 600; }
      .audio-patch-badge { display: inline-block; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: #fef3c7; color: #92400e; }
      .audio-ready-badge { display: inline-block; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: #dcfce7; color: #166534; }
    </style>
  </head>
  <body>
    <div
      id="handoffMeta"
      style="display:none;"
      data-langs="<?= clientLanguagesJson ?>"
      data-pages="<?= docPagesJson ?>"
      data-baseline-pages="<?= baselinePagesJson ?>"
      data-live-doc-pages="<?= liveDocPagesJson ?>"
      data-page-audio="<?= pageAudioOverridesJson ?>"
      data-page-images="<?= pageImagesJson ?>"
      data-has-remote-pdf="<?= hasRemotePdf ?>"
      data-default-lang="<?= defaultLang ?>"
      data-show-picker="<?= showLanguagePicker ?>"
      data-initial-lang="<?= initialLangParam ?>"
    ></div>

    <div class="card">
      <h1><?= docTitle ?></h1>

      <!-- STEP 1: CLIENT LANGUAGE CHOOSER -->
      <div id="langGate" style="display:none;">
        <p class="gate-sub">
          <strong>Choose your language to read &amp; listen</strong><br />
          Elige tu idioma para leer y escuchar &middot; Xaiv koj hom lus los nyeem thiab mloog
        </p>
        <div id="featuredLangGrid" class="lang-grid"></div>
        <div class="more-langs-row">
          <select id="gateMoreLangSelect" aria-label="More languages"></select>
          <button type="button" onclick="chooseFromGateSelect()">Continue</button>
          <button type="button" class="secondary" onclick="selectClientLanguage('original')">Keep Original</button>
        </div>
      </div>

      <!-- STEP 2: MULTILINGUAL PAGE-BY-PAGE AUDIO & SEARCH READER -->
      <div id="readerView" style="display:none;">
        <div class="lang-bar">
          <span id="activeLangLabel" class="lang-bar-label">Language: Original</span>
          <div class="lang-bar-controls">
            <select id="inlineLangSelect" aria-label="Switch reading and listening language" onchange="selectClientLanguage(this.value)"></select>
            <button type="button" class="secondary" onclick="openLanguageGate()" style="padding:7px 12px; font-size:12px;">All Languages</button>
            <button type="button" class="secondary" onclick="toggleStaffPanel()" id="staffToggleBtn" style="padding:7px 12px; font-size:12px;">Staff: Update Doc &amp; Audio</button>
          </div>
        </div>

        <div id="langStatus" class="lang-status"></div>

        <!-- STAFF UPDATE & PAGE AUDIO EDITOR PANEL -->
        <div id="staffUpdatePanel" class="staff-panel">
          <div class="staff-header">
            <div>
              <strong style="font-size:15px;">Next-Year Document Updater &amp; Page Audio Editor</strong>
              <div style="font-size:12px; color:#52525b;">Find what changed per page, cut out old sentences or add new text, then edit audio only on the pages that changed.</div>
            </div>
            <button type="button" class="secondary" onclick="toggleStaffPanel()" style="padding:6px 12px; font-size:12px;">Close Editor</button>
          </div>

          <div class="staff-section">
            <h3>1. Find What Changed (Compare or Year Rollover)</h3>
            <div class="staff-row" style="margin-top:0; margin-bottom:8px;">
              <input id="staffFindInput" class="staff-input" type="text" value="2026" placeholder="Find (e.g. 2026)" style="width:140px;" />
              <span style="font-size:12px; color:#71717a;">&rarr;</span>
              <input id="staffReplaceInput" class="staff-input" type="text" value="2027" placeholder="Replace with (e.g. 2027)" style="width:150px;" />
              <button type="button" class="secondary" onclick="runStaffFindReplace()" style="padding:7px 12px; font-size:12px;">Replace Across Pages</button>
              <button type="button" class="secondary" onclick="compareWithLiveGoogleDoc()" id="compareGoogleDocBtn" style="padding:7px 12px; font-size:12px; display:none;">Compare Live Google Doc</button>
              <input id="staffUploadNewInput" type="file" accept=".txt,.html,.htm" onchange="loadNewTextFileForDiff(event)" style="display:none;" />
              <button type="button" class="secondary" onclick="document.getElementById('staffUploadNewInput').click()" style="padding:7px 12px; font-size:12px;">Upload Next Year (.txt/.html)</button>
            </div>
            <textarea id="staffNewTextInput" class="staff-textarea" rows="3" placeholder="Or paste next year's updated text here to find exact changed sentences on every page..."></textarea>
            <div class="staff-row">
              <button type="button" onclick="runStaffDiffCompare()" style="padding:7px 14px; font-size:12px;">Find Sentence Changes</button>
              <button type="button" class="secondary" onclick="applyAllStaffDiffs()" id="applyAllDiffsBtn" style="padding:7px 12px; font-size:12px; display:none;">Apply All Cuts &amp; Additions</button>
              <span id="staffDiffStatus" style="font-size:12px; color:#3730a3;"></span>
            </div>
            <div id="staffDiffResults"></div>
          </div>

          <div class="staff-section">
            <h3>2. Cut Out or Edit Sentences on Page <span id="staffPageEditNum">1</span></h3>
            <div id="staffSentenceChips" style="margin-bottom:8px;"></div>
            <textarea id="staffCurrentPageEdit" class="staff-textarea" rows="4" aria-label="Edit current page text"></textarea>
            <div class="staff-row">
              <button type="button" onclick="saveCurrentPageTextEdit()" style="padding:7px 14px; font-size:12px;">Save Page Text Change</button>
              <span style="font-size:12px; color:#71717a;">Saving marks this page so you can update only its audio below.</span>
            </div>
          </div>

          <div class="staff-section">
            <h3>3. Edit Audio Only on Changed Pages (<span id="staffAudioPageBadge" class="audio-ready-badge">In Sync</span>)</h3>
            <div class="staff-row" style="margin-top:0;">
              <button type="button" onclick="regenerateHtmlPageAudio()" style="padding:7px 12px; font-size:12px;">Test / Regenerate Page Audio</button>
              <button type="button" class="secondary" onclick="toggleMicRecordPageAudio()" id="staffMicBtn" style="padding:7px 12px; font-size:12px;">Record Mic Clip for This Page</button>
              <input id="staffAudioUploadInput" type="file" accept="audio/*,.wav,.mp3,.m4a" onchange="uploadPageAudioOverride(event)" style="display:none;" />
              <button type="button" class="secondary" onclick="document.getElementById('staffAudioUploadInput').click()" style="padding:7px 12px; font-size:12px;">Upload Audio for This Page</button>
              <button type="button" class="secondary" onclick="clearPageAudioOverride()" id="clearPageAudioBtn" style="padding:7px 12px; font-size:12px; display:none;">Remove Page Audio Clip</button>
            </div>
            <div id="staffPageAudioTrimRow" class="staff-row" style="display:none; padding-top:8px; border-top:1px solid #e4e4e7;">
              <span style="font-size:12px; font-weight:600;">Trim / Cut Clip Window (sec):</span>
              <input id="staffTrimStart" class="staff-input" type="number" step="0.1" min="0" value="0" style="width:76px;" onchange="updatePageAudioTrim()" />
              <span style="font-size:12px;">to</span>
              <input id="staffTrimEnd" class="staff-input" type="number" step="0.1" min="0" value="0" style="width:76px;" onchange="updatePageAudioTrim()" />
              <span style="font-size:11px; color:#71717a;">(0 = play to end)</span>
              <button type="button" class="secondary" onclick="previewPageAudioOverride()" style="padding:6px 10px; font-size:12px;">Preview Clip</button>
            </div>
            <div id="staffAudioStatus" style="font-size:12px; color:#166534; margin-top:6px;"></div>
          </div>

          <div class="staff-section" style="margin-bottom:0;">
            <h3>4. Save Your Updated HTML or Publish Live</h3>
            <div class="staff-row" style="margin-top:0;">
              <button type="button" onclick="downloadUpdatedHtmlFile()" style="padding:7px 14px; font-size:12px;">Download Updated HTML</button>
              <button type="button" class="secondary" onclick="copyUpdatedPagesJson()" style="padding:7px 12px; font-size:12px;">Copy Updated Pages for Code.gs</button>
              <input id="staffPinInput" class="staff-input" type="password" placeholder="Staff PIN (for Live Save)" style="width:165px;" />
              <button type="button" class="secondary" onclick="publishLiveStaffUpdate()" id="publishLiveBtn" style="padding:7px 12px; font-size:12px;">Publish Live Update</button>
            </div>
            <div id="staffSaveStatus" style="font-size:12px; color:#3730a3; margin-top:6px;"></div>
          </div>
        </div>

        <div class="actions">
          <button id="playBtn" onclick="togglePlayDocument()">Listen &amp; Turn Pages</button>
          <button id="stopSpeechBtn" type="button" class="secondary" onclick="stopAllAudio()" style="display:none;">Stop Reading</button>
          <? if (sourceUrl) { ?>
            <a class="doc-link" href="<?= sourceUrl ?>" target="_blank" rel="noopener noreferrer">Open Original Document</a>
          <? } ?>
        </div>
        <div id="status" class="status"></div>
        <audio id="player" controls></audio>

        <div class="ai-search">
          <label class="ai-search-label" for="aiQuery">Need Clarity on Phrasing? Ask Google in Your Browser or Search Doc</label>
          <p class="ai-search-hint">Type a question or tap any paragraph on the page to listen from there, ask Google, or get a plain-language explanation.</p>
          <form class="ai-search-row" onsubmit="runAiSearch(event)">
            <input id="aiQuery" type="text" maxlength="400" oninput="syncGoogleBrowserLinks()" placeholder="Ask Google what wording means or search this doc…" />
            <a id="googleBrowserLink" class="google-btn" href="https://www.google.com/" target="_blank" rel="noopener noreferrer">Ask Google (Browser)</a>
            <button id="webAiBtn" type="button" class="secondary" onclick="runWebGroundedAi()">AI + Google Search</button>
            <button id="askBtn" type="submit" class="secondary">Check in Doc</button>
            <button id="clearSearchBtn" type="button" class="secondary" onclick="clearSearch()" style="display:none;">Clear</button>
          </form>
          <div class="quick-row">
            <button type="button" class="quick-btn" onclick="quickAsk('Please explain the phrasing here in simple, everyday words.')">Explain in simpler words</button>
            <button type="button" class="quick-btn" onclick="quickAsk('What do I actually need to do or follow here?')">What do I need to do?</button>
            <button type="button" class="quick-btn" onclick="quickAsk('Explain any legal, consent, or policy terms plainly.')">Explain any legal terms</button>
          </div>
          <div id="selectedBar" class="selected-bar">
            <span id="selectedPreview"></span>
            <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
              <button type="button" onclick="listenFromSelectedPara()" style="padding:6px 12px; font-size:12px;">Listen from Here</button>
              <a id="selectedGoogleLink" class="google-btn-sm" href="https://www.google.com/" target="_blank" rel="noopener noreferrer">Ask Google (Browser)</a>
              <button type="button" class="secondary" onclick="runWebGroundedAi('Explain what this selected wording means in simple, everyday words.')" style="padding:5px 12px; font-size:12px;">AI + Google Web</button>
              <button type="button" class="secondary" onclick="quickAsk('Explain what this selected wording means in simple, clear words.')" style="padding:5px 12px; font-size:12px;">Explain in Doc</button>
              <button type="button" class="secondary" onclick="clearSelectedPara()" style="padding:5px 10px; font-size:12px;">Deselect</button>
            </div>
          </div>
          <div id="aiAnswerBox" class="ai-answer">
            <div id="aiAnswerBadge" class="ai-answer-badge">Google AI Answer</div>
            <p id="aiAnswerText" class="ai-answer-text"></p>
            <div class="actions" style="margin:0;">
              <button id="speakAnswerBtn" type="button" class="secondary" onclick="speakAiAnswer()" style="padding:7px 14px; font-size:12px;">Read Answer Aloud</button>
              <button id="jumpQuoteBtn" type="button" class="secondary" onclick="jumpToLastQuote()" style="padding:7px 14px; font-size:12px; display:none;">Jump to Spot in Document</button>
            </div>
            <div id="aiSources" class="ai-snippets" style="display:none;"></div>
            <div id="aiSnippets" class="ai-snippets" style="display:none;"></div>
          </div>
        </div>

        <!-- PAGE NAVIGATION BAR -->
        <div class="page-toolbar">
          <div class="page-nav-group">
            <button id="prevPageBtn" type="button" class="secondary" onclick="turnPageBy(-1)" style="padding:7px 12px; font-size:13px;">&lsaquo; Prev</button>
            <span id="pageIndicator" class="page-indicator">Page 1 of 1</span>
            <button id="nextPageBtn" type="button" class="secondary" onclick="turnPageBy(1)" style="padding:7px 12px; font-size:13px;">Next &rsaquo;</button>
            <select id="pageJumpSelect" class="page-select" aria-label="Jump to page" onchange="turnToPage(parseInt(this.value, 10), 'none')" style="padding:6px 10px; font-size:12px;"></select>
          </div>

          <div class="page-nav-group">
            <label class="auto-turn-toggle" for="autoTurnCheck">
              <input id="autoTurnCheck" type="checkbox" checked />
              <span>Auto-turn pages while reading</span>
            </label>
            <div id="viewModePills" class="view-mode-pills" style="display:none;">
              <button id="modeSplitBtn" type="button" class="view-mode-btn active" onclick="setPageViewMode('split')">Page + Text</button>
              <button id="modeVisualBtn" type="button" class="view-mode-btn" onclick="setPageViewMode('visual')">Actual Page</button>
              <button id="modeTextBtn" type="button" class="view-mode-btn" onclick="setPageViewMode('text')">Text Page</button>
            </div>
          </div>
        </div>

        <!-- ACTUAL PAGE & TEXT PAGE STAGE -->
        <div id="bookStage" class="book-stage">
          <div id="visualPageCard" class="visual-page-card" style="display:none;">
            <div class="visual-page-header">
              <span>Original Document Page</span>
              <span id="visualPageLabel">Page 1</span>
            </div>
            <div class="visual-page-frame">
              <img id="visualPageImg" alt="Document page preview" style="display:none;" />
              <canvas id="visualPdfCanvas" style="display:none;"></canvas>
            </div>
            <div id="visualCaptionBar" class="visual-caption-bar"></div>
          </div>

          <div id="textPageCard" class="paper-sheet">
            <div class="paper-sheet-head">
              <span id="sheetDocTitle"><?= docTitle ?></span>
              <span id="sheetPageNum">Page 1</span>
            </div>
            <div id="docBody" class="doc-body"><?= docText ?></div>
            <div class="paper-sheet-foot">
              <button type="button" class="secondary" onclick="turnPageBy(-1)" id="sheetPrevBtn" style="padding:6px 12px; font-size:12px;">&lsaquo; Previous Page</button>
              <span id="sheetFooterLabel">Page 1 of 1</span>
              <button type="button" class="secondary" onclick="turnPageBy(1)" id="sheetNextBtn" style="padding:6px 12px; font-size:12px;">Next Page &rsaquo;</button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <script>
      var metaEl = document.getElementById('handoffMeta');
      var hasGas = typeof google !== 'undefined' && google.script && google.script.run;
      var clientLanguages = [];
      var originalPages = [];
      var baselinePages = [];
      var liveDocPages = [];
      var pageAudioOverrides = {};
      var embeddedPageImages = [];
      try {
        clientLanguages = JSON.parse(metaEl.getAttribute('data-langs') || '[]');
      } catch (e) {
        clientLanguages = [];
      }
      try {
        originalPages = JSON.parse(metaEl.getAttribute('data-pages') || '[]');
      } catch (e2) {
        originalPages = [];
      }
      try {
        baselinePages = JSON.parse(metaEl.getAttribute('data-baseline-pages') || '[]');
      } catch (e2b) {
        baselinePages = [];
      }
      try {
        liveDocPages = JSON.parse(metaEl.getAttribute('data-live-doc-pages') || '[]');
      } catch (e2c) {
        liveDocPages = [];
      }
      try {
        pageAudioOverrides = JSON.parse(metaEl.getAttribute('data-page-audio') || '{}') || {};
      } catch (e2d) {
        pageAudioOverrides = {};
      }
      try {
        embeddedPageImages = JSON.parse(metaEl.getAttribute('data-page-images') || '[]');
      } catch (e3) {
        embeddedPageImages = [];
      }

      var rawDocFallback = document.getElementById('docBody').textContent || '';
      if (!Array.isArray(originalPages) || originalPages.length === 0) {
        originalPages = [rawDocFallback];
      }

      var hasRemotePdf = metaEl.getAttribute('data-has-remote-pdf') === 'true';
      var defaultDocLang = metaEl.getAttribute('data-default-lang') || 'auto';
      var showLanguagePicker = metaEl.getAttribute('data-show-picker') !== 'false';
      var initialLangParam = (metaEl.getAttribute('data-initial-lang') || '').trim();

      var currentPages = originalPages.slice();
      var currentPageIdx = 0;
      var currentLangCode = 'original';
      var translationCache = {
        original: { pages: originalPages.slice(), text: originalPages.join('\\n\\n'), notice: '' },
      };

      var lastAnswer = '';
      var lastQuote = '';
      var selectedPara = '';
      var selectedParaIdx = -1;

      // Visual PDF.js state (for Google Drive PDFs / Google Docs)
      var remotePdfDoc = null;
      var remotePdfLoading = false;
      var remotePdfRenderToken = 0;
      var pageViewMode = 'split';

      // Synchronized read-through state
      var isReadingThrough = false;
      var isPausedReading = false;
      var readingRunId = 0;
      var activeReadPageIdx = -1;
      var activeReadParaIdx = -1;
      var activePageParas = [];
      var ttsAudioCache = {};
      var ttsInFlight = {};
      var isUsingDriveFullAudio = false;
      var driveAudioEndTimes = [];
      var driveLastHandledOverridePage = -1;
      var dirtyAudioPages = {};
      var regeneratedTtsPages = {};
      var staffPendingDiffs = [];
      var staffRecorder = null;
      var staffRecordChunks = [];

      function hasVisualForCurrentOrAnyPage() {
        return embeddedPageImages.length > 0 || remotePdfDoc !== null;
      }

      function updateViewModeUI() {
        var hasVisual = hasVisualForCurrentOrAnyPage();
        var pills = document.getElementById('viewModePills');
        var stage = document.getElementById('bookStage');
        var visualCard = document.getElementById('visualPageCard');
        var textCard = document.getElementById('textPageCard');

        if (!hasVisual) {
          pills.style.display = 'none';
          stage.className = 'book-stage';
          visualCard.style.display = 'none';
          textCard.style.display = 'block';
          return;
        }

        pills.style.display = 'inline-flex';
        document.getElementById('modeSplitBtn').className =
          'view-mode-btn' + (pageViewMode === 'split' ? ' active' : '');
        document.getElementById('modeVisualBtn').className =
          'view-mode-btn' + (pageViewMode === 'visual' ? ' active' : '');
        document.getElementById('modeTextBtn').className =
          'view-mode-btn' + (pageViewMode === 'text' ? ' active' : '');

        if (pageViewMode === 'visual') {
          stage.className = 'book-stage';
          visualCard.style.display = 'block';
          textCard.style.display = 'none';
        } else if (pageViewMode === 'text') {
          stage.className = 'book-stage';
          visualCard.style.display = 'none';
          textCard.style.display = 'block';
        } else {
          stage.className = 'book-stage split';
          visualCard.style.display = 'block';
          textCard.style.display = 'block';
        }
      }

      function setPageViewMode(mode) {
        pageViewMode = mode;
        updateViewModeUI();
        renderVisualPage(currentPageIdx);
      }

      function getLangByCode(code) {
        for (var i = 0; i < clientLanguages.length; i++) {
          if (clientLanguages[i].code === code) return clientLanguages[i];
        }
        return null;
      }

      function getTotalPagesCount() {
        var remoteCount = remotePdfDoc ? remotePdfDoc.numPages : 0;
        return Math.max(currentPages.length, embeddedPageImages.length, remoteCount, 1);
      }

      function populatePageJumpSelect() {
        var sel = document.getElementById('pageJumpSelect');
        var total = getTotalPagesCount();
        sel.textContent = '';
        for (var i = 0; i < total; i++) {
          var opt = document.createElement('option');
          opt.value = String(i);
          opt.textContent = 'Go to page ' + (i + 1);
          sel.appendChild(opt);
        }
        sel.value = String(Math.min(currentPageIdx, total - 1));
      }

      function renderVisualPage(pageIdx) {
        var visualCard = document.getElementById('visualPageCard');
        var imgEl = document.getElementById('visualPageImg');
        var canvasEl = document.getElementById('visualPdfCanvas');
        var labelEl = document.getElementById('visualPageLabel');

        labelEl.textContent = 'Page ' + (pageIdx + 1) + ' of ' + getTotalPagesCount();

        if (embeddedPageImages[pageIdx]) {
          canvasEl.style.display = 'none';
          imgEl.src = embeddedPageImages[pageIdx];
          imgEl.alt = 'Document Page ' + (pageIdx + 1);
          imgEl.style.display = 'block';
          updateViewModeUI();
          return;
        }

        if (remotePdfDoc && pageIdx < remotePdfDoc.numPages) {
          imgEl.style.display = 'none';
          canvasEl.style.display = 'block';
          var myToken = ++remotePdfRenderToken;
          remotePdfDoc.getPage(pageIdx + 1).then(function(pdfPage) {
            if (myToken !== remotePdfRenderToken) return;
            var baseViewport = pdfPage.getViewport({ scale: 1 });
            var targetWidth = Math.min(720, Math.max(320, visualCard.clientWidth ? visualCard.clientWidth - 32 : 620));
            var scale = baseViewport.width > 0 ? targetWidth / baseViewport.width : 1.2;
            var viewport = pdfPage.getViewport({ scale: scale });
            canvasEl.width = Math.round(viewport.width);
            canvasEl.height = Math.round(viewport.height);
            var ctx = canvasEl.getContext('2d');
            if (ctx) {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, canvasEl.width, canvasEl.height);
              pdfPage.render({ canvasContext: ctx, viewport: viewport });
            }
          });
          updateViewModeUI();
          return;
        }

        imgEl.style.display = 'none';
        canvasEl.style.display = 'none';
        if (hasVisualForCurrentOrAnyPage()) {
          updateViewModeUI();
        }
      }

      function initRemotePdfIfNeeded() {
        if (!hasGas || !hasRemotePdf || embeddedPageImages.length > 0 || remotePdfLoading || remotePdfDoc) {
          return;
        }
        remotePdfLoading = true;
        function loadPdfJsScript(cb) {
          if (window.pdfjsLib) {
            cb();
            return;
          }
          var s = document.createElement('script');
          s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
          s.async = true;
          s.onload = cb;
          s.onerror = function() { remotePdfLoading = false; };
          document.head.appendChild(s);
        }

        loadPdfJsScript(function() {
          google.script.run
            .withSuccessHandler(function(res) {
              remotePdfLoading = false;
              if (!res || !res.base64 || !window.pdfjsLib) return;
              try {
                var bin = atob(res.base64);
                var bytes = new Uint8Array(bin.length);
                for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                window.pdfjsLib
                  .getDocument({ data: bytes, disableWorker: true })
                  .promise.then(function(pdfDoc) {
                    remotePdfDoc = pdfDoc;
                    populatePageJumpSelect();
                    updatePageControls();
                    renderVisualPage(currentPageIdx);
                  })
                  .catch(function() {});
              } catch (e) {}
            })
            .withFailureHandler(function() {
              remotePdfLoading = false;
            })
            .getOriginalPdfBase64();
        });
      }

      function populateLanguageControls() {
        var grid = document.getElementById('featuredLangGrid');
        var gateSelect = document.getElementById('gateMoreLangSelect');
        var inlineSelect = document.getElementById('inlineLangSelect');
        grid.textContent = '';
        gateSelect.textContent = '';
        inlineSelect.textContent = '';

        var featured = clientLanguages.filter(function(l) { return l.featured; });
        if (!featured.length) featured = clientLanguages.slice(0, 5);

        featured.forEach(function(lang) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'lang-choice-btn';
          var title = document.createElement('span');
          title.className = 'lang-choice-title';
          title.textContent = lang.label;
          var sub = document.createElement('span');
          sub.className = 'lang-choice-native';
          sub.textContent = lang.nativePrompt || ('Read & listen in ' + lang.label);
          if (lang.rtl) sub.dir = 'rtl';
          btn.appendChild(title);
          btn.appendChild(sub);
          btn.onclick = function() { selectClientLanguage(lang.code); };
          grid.appendChild(btn);
        });

        var placeholderOpt = document.createElement('option');
        placeholderOpt.value = '';
        placeholderOpt.textContent = 'More languages…';
        gateSelect.appendChild(placeholderOpt);

        var origOpt = document.createElement('option');
        origOpt.value = 'original';
        origOpt.textContent = 'Original Document';
        inlineSelect.appendChild(origOpt);

        var groups = [
          { key: 'primary', label: 'Primary Languages' },
          { key: 'community', label: 'Community Languages' },
          { key: 'indigenous', label: 'Wisconsin Indigenous Languages' },
        ];

        groups.forEach(function(grp) {
          var items = clientLanguages.filter(function(l) { return l.group === grp.key; });
          if (!items.length) return;
          var og1 = document.createElement('optgroup');
          og1.label = grp.label;
          var og2 = document.createElement('optgroup');
          og2.label = grp.label;
          items.forEach(function(lang) {
            var o1 = document.createElement('option');
            o1.value = lang.code;
            o1.textContent = lang.label;
            og1.appendChild(o1);

            var o2 = document.createElement('option');
            o2.value = lang.code;
            o2.textContent = lang.label;
            og2.appendChild(o2);
          });
          gateSelect.appendChild(og1);
          inlineSelect.appendChild(og2);
        });
      }

      function chooseFromGateSelect() {
        var val = document.getElementById('gateMoreLangSelect').value;
        if (val) selectClientLanguage(val);
      }

      function openLanguageGate() {
        stopAllAudio();
        document.getElementById('readerView').style.display = 'none';
        document.getElementById('langGate').style.display = 'block';
      }

      function updatePlayButtonLabel() {
        var playBtn = document.getElementById('playBtn');
        var stopBtn = document.getElementById('stopSpeechBtn');
        var lang = getLangByCode(currentLangCode);
        var langShort = lang ? lang.label.split(' (')[0] : '';

        if (isReadingThrough && !isPausedReading) {
          playBtn.textContent = 'Pause Reading (Page ' + (currentPageIdx + 1) + ')';
          stopBtn.style.display = 'inline-block';
        } else if (isPausedReading) {
          playBtn.textContent = 'Resume Reading (Page ' + (currentPageIdx + 1) + ')';
          stopBtn.style.display = 'inline-block';
        } else {
          playBtn.textContent = langShort
            ? 'Listen in ' + langShort + ' (Auto-Turn Pages)'
            : 'Listen & Turn Pages';
          stopBtn.style.display = 'none';
        }
      }

      function stopAllAudio() {
        readingRunId++;
        isReadingThrough = false;
        isPausedReading = false;
        isUsingDriveFullAudio = false;
        activeReadPageIdx = -1;
        activeReadParaIdx = -1;

        var player = document.getElementById('player');
        if (player) {
          player.onended = null;
          player.onerror = null;
          player.ontimeupdate = null;
          if (!player.paused) {
            try { player.pause(); } catch (e) {}
          }
          player.style.display = 'none';
        }
        document.getElementById('visualCaptionBar').style.display = 'none';
        document.getElementById('status').textContent = '';
        updatePlayButtonLabel();
        renderCurrentPage(lastQuote);
      }

      function updateLanguageUi(code, noticeText) {
        var lang = getLangByCode(code);
        var label = lang ? lang.label : 'Original Document';
        document.getElementById('activeLangLabel').textContent = 'Language: ' + label;
        document.getElementById('inlineLangSelect').value = lang ? lang.code : 'original';
        updatePlayButtonLabel();

        var isRtl = Boolean(lang && lang.rtl);
        document.getElementById('docBody').dir = isRtl ? 'rtl' : 'ltr';
        document.getElementById('aiAnswerText').dir = isRtl ? 'rtl' : 'ltr';

        var langStatus = document.getElementById('langStatus');
        if (noticeText) {
          langStatus.textContent = noticeText;
          langStatus.style.display = 'block';
        } else {
          langStatus.textContent = '';
          langStatus.style.display = 'none';
        }
      }

      function updatePageControls() {
        var total = getTotalPagesCount();
        var indicator = document.getElementById('pageIndicator');
        var sheetPageNum = document.getElementById('sheetPageNum');
        var sheetFooter = document.getElementById('sheetFooterLabel');
        var text = 'Page ' + (currentPageIdx + 1) + ' of ' + total;
        indicator.textContent = text;
        sheetPageNum.textContent = text;
        sheetFooter.textContent = text;

        var atFirst = currentPageIdx <= 0;
        var atLast = currentPageIdx >= total - 1;
        document.getElementById('prevPageBtn').disabled = atFirst;
        document.getElementById('sheetPrevBtn').disabled = atFirst;
        document.getElementById('nextPageBtn').disabled = atLast;
        document.getElementById('sheetNextBtn').disabled = atLast;

        var sel = document.getElementById('pageJumpSelect');
        if (sel && sel.options.length === total) {
          sel.value = String(currentPageIdx);
        }
      }

      function triggerPageTurnAnimation(direction) {
        var stage = document.getElementById('bookStage');
        stage.classList.remove('anim-next', 'anim-prev');
        if (direction === 'next' || direction === 'prev') {
          void stage.offsetWidth;
          stage.classList.add(direction === 'next' ? 'anim-next' : 'anim-prev');
        }
      }

      function turnToPage(targetIdx, directionHint) {
        var total = getTotalPagesCount();
        var clamped = Math.max(0, Math.min(total - 1, targetIdx));
        var dir =
          directionHint === 'none'
            ? 'none'
            : directionHint || (clamped > currentPageIdx ? 'next' : clamped < currentPageIdx ? 'prev' : 'none');

        currentPageIdx = clamped;
        selectedPara = '';
        selectedParaIdx = -1;
        document.getElementById('selectedBar').style.display = 'none';

        if (!isReadingThrough && isPausedReading) {
          activeReadPageIdx = clamped;
          activeReadParaIdx = 0;
        }

        triggerPageTurnAnimation(dir);
        updatePageControls();
        renderVisualPage(clamped);
        renderCurrentPage(lastQuote);
        updatePlayButtonLabel();
        syncGoogleBrowserLinks();
        syncStaffEditorToPage(clamped);
      }

      function turnPageBy(delta) {
        turnToPage(currentPageIdx + delta, delta > 0 ? 'next' : 'prev');
      }

      function getParagraphsForPage(pageIdx) {
        var text = currentPages[pageIdx] || '';
        var rawBlocks = text.indexOf('\\n\\n') !== -1 ? text.split(/\\n{2,}/) : text.split(/\\n/);
        var out = [];
        for (var i = 0; i < rawBlocks.length; i++) {
          var t = rawBlocks[i].trim();
          if (t) out.push(t);
        }
        return out;
      }

      function renderCurrentPage(highlightSnippet) {
        var box = document.getElementById('docBody');
        box.textContent = '';
        activePageParas = getParagraphsForPage(currentPageIdx);

        if (activePageParas.length === 0) {
          var emptyNote = document.createElement('p');
          emptyNote.className = 'doc-para';
          emptyNote.style.color = '#71717a';
          emptyNote.textContent = 'Visual graphic page ' + (currentPageIdx + 1) + ' (see page image).';
          box.appendChild(emptyNote);
          return false;
        }

        var lowerHighlight =
          highlightSnippet && highlightSnippet.length >= 3 ? highlightSnippet.toLowerCase() : '';
        var matchedEl = null;
        var readingEl = null;

        activePageParas.forEach(function(paraText, idx) {
          var p = document.createElement('p');
          var isReadingThis = isReadingThrough && activeReadPageIdx === currentPageIdx && activeReadParaIdx === idx;
          var isSelected = selectedParaIdx === idx && selectedPara === paraText;

          p.className =
            'doc-para' +
            (isReadingThis ? ' reading-para' : '') +
            (isSelected ? ' selected-para' : '');

          var pos = lowerHighlight ? paraText.toLowerCase().indexOf(lowerHighlight) : -1;
          if (pos !== -1) {
            if (pos > 0) p.appendChild(document.createTextNode(paraText.slice(0, pos)));
            var mark = document.createElement('mark');
            mark.className = 'ai-hit';
            mark.textContent = paraText.slice(pos, pos + highlightSnippet.length);
            p.appendChild(mark);
            if (pos + highlightSnippet.length < paraText.length) {
              p.appendChild(document.createTextNode(paraText.slice(pos + highlightSnippet.length)));
            }
            if (!matchedEl) matchedEl = mark;
          } else {
            p.textContent = paraText;
          }

          if (isReadingThis) readingEl = p;

          p.onclick = function() {
            if (selectedParaIdx === idx && selectedPara === paraText) {
              clearSelectedPara();
            } else {
              selectedPara = paraText;
              selectedParaIdx = idx;
              document.getElementById('selectedPreview').textContent =
                'Selected: "' + paraText.slice(0, 70) + (paraText.length > 70 ? '…"' : '"');
              document.getElementById('selectedBar').style.display = 'flex';
              syncGoogleBrowserLinks();
              renderCurrentPage(lastQuote);
            }
          };

          box.appendChild(p);
        });

        var captionBar = document.getElementById('visualCaptionBar');
        if (
          isReadingThrough &&
          activeReadPageIdx === currentPageIdx &&
          activeReadParaIdx >= 0 &&
          activePageParas[activeReadParaIdx]
        ) {
          captionBar.textContent = 'Reading aloud: "' + activePageParas[activeReadParaIdx].slice(0, 220) + (activePageParas[activeReadParaIdx].length > 220 ? '…"' : '"');
          captionBar.style.display = pageViewMode === 'visual' ? 'block' : 'none';
        } else {
          captionBar.style.display = 'none';
        }

        if (matchedEl) {
          matchedEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return true;
        }
        if (readingEl) {
          readingEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
        return false;
      }

      function selectClientLanguage(code) {
        var targetCode = code || 'original';
        stopAllAudio();
        ttsAudioCache = {};
        ttsInFlight = {};
        clearSelectedPara();

        document.getElementById('langGate').style.display = 'none';
        document.getElementById('readerView').style.display = 'block';
        currentLangCode = targetCode;

        initRemotePdfIfNeeded();

        var lang = getLangByCode(targetCode);
        if (translationCache[targetCode]) {
          currentPages = translationCache[targetCode].pages.slice();
          populatePageJumpSelect();
          updateLanguageUi(targetCode, translationCache[targetCode].notice);
          turnToPage(0, 'none');
          return;
        }

        if (!hasGas) {
          currentPages = originalPages.slice();
          populatePageJumpSelect();
          updateLanguageUi(
            targetCode,
            'Offline HTML mode: using ' + (lang ? lang.label : targetCode) + ' device speech on your document text.'
          );
          turnToPage(0, 'none');
          return;
        }

        updateLanguageUi(
          targetCode,
          'Translating document pages into ' + (lang ? lang.label : targetCode) + '…'
        );

        google.script.run
          .withSuccessHandler(function(res) {
            var pages =
              res && Array.isArray(res.pages) && res.pages.length > 0
                ? res.pages
                : originalPages.slice();
            var notice = res && typeof res.notice === 'string' ? res.notice : '';
            translationCache[targetCode] = {
              pages: pages,
              text: pages.join('\\n\\n'),
              notice: notice,
            };
            if (currentLangCode !== targetCode) return;
            currentPages = pages.slice();
            populatePageJumpSelect();
            updateLanguageUi(targetCode, notice);
            turnToPage(Math.min(currentPageIdx, currentPages.length - 1), 'none');
          })
          .withFailureHandler(function(err) {
            if (currentLangCode !== targetCode) return;
            currentPages = originalPages.slice();
            populatePageJumpSelect();
            updateLanguageUi(
              targetCode,
              err && err.message ? err.message : 'Unable to translate right now. Showing original text.'
            );
            turnToPage(0, 'none');
          })
          .translateDocument(targetCode);
      }

      function syncGoogleBrowserLinks() {
        var typed = (document.getElementById('aiQuery').value || '').trim();
        var mainLink = document.getElementById('googleBrowserLink');
        var selLink = document.getElementById('selectedGoogleLink');
        var lang = getLangByCode(currentLangCode);
        var langSuffix = lang && lang.code !== 'en' ? ' explain in ' + lang.ttsName : '';

        var mainQuery = typed;
        if (!mainQuery && selectedPara) {
          mainQuery = 'what does "' + selectedPara.slice(0, 160) + '" mean in simple words' + langSuffix;
        } else if (typed && selectedPara) {
          mainQuery = typed + ' "' + selectedPara.slice(0, 110) + '"' + langSuffix;
        }
        mainLink.href = mainQuery
          ? 'https://www.google.com/search?q=' + encodeURIComponent(mainQuery.slice(0, 320))
          : 'https://www.google.com/';

        if (selLink) {
          var selQuery = selectedPara
            ? 'what does "' + selectedPara.slice(0, 160) + '" mean in simple words' + langSuffix
            : '';
          selLink.href = selQuery
            ? 'https://www.google.com/search?q=' + encodeURIComponent(selQuery)
            : 'https://www.google.com/';
        }
      }

      function fetchTtsChunk(textChunk, langCode, onDone) {
        if (!hasGas) {
          onDone(new Error('OFFLINE_HTML'), null);
          return;
        }
        var key = langCode + '::' + textChunk;
        if (ttsAudioCache[key]) {
          onDone(null, ttsAudioCache[key]);
          return;
        }
        if (ttsInFlight[key]) {
          ttsInFlight[key].push(onDone);
          return;
        }
        ttsInFlight[key] = [onDone];
        google.script.run
          .withSuccessHandler(function(res) {
            ttsAudioCache[key] = res;
            var cbs = ttsInFlight[key] || [];
            delete ttsInFlight[key];
            cbs.forEach(function(fn) { fn(null, res); });
          })
          .withFailureHandler(function(err) {
            var cbs = ttsInFlight[key] || [];
            delete ttsInFlight[key];
            cbs.forEach(function(fn) { fn(err || new Error('TTS_FAILED'), null); });
          })
          .getAudioPayload(textChunk.slice(0, 1200), langCode);
      }

      function findNextReadablePosition(pageIdx, paraIdx) {
        var total = getTotalPagesCount();
        var p = pageIdx;
        var q = paraIdx;
        while (p < total) {
          var paras = getParagraphsForPage(p);
          if (q < paras.length) {
            return { pageIdx: p, paraIdx: q, paras: paras };
          }
          p++;
          q = 0;
        }
        return null;
      }

      function prefetchNextSegment(pageIdx, paraIdx) {
        var paras = getParagraphsForPage(pageIdx);
        var nextPos = null;
        if (paraIdx + 1 < paras.length) {
          nextPos = { pageIdx: pageIdx, paraIdx: paraIdx + 1, paras: paras };
        } else if (document.getElementById('autoTurnCheck').checked && pageIdx + 1 < getTotalPagesCount()) {
          nextPos = findNextReadablePosition(pageIdx + 1, 0);
        }
        if (nextPos && nextPos.paras[nextPos.paraIdx]) {
          fetchTtsChunk(nextPos.paras[nextPos.paraIdx], currentLangCode, function() {});
        }
      }

      // A robotic device voice is never used, so a missing recording is reported instead.
      function reportMissingVoice() {
        stopAllAudio();
        document.getElementById('status').textContent =
          'Audio is not available right now. You can still read every page.';
      }

      function advanceAfterSegment(pageIdx, paraIdx, runId) {
        if (runId !== readingRunId || !isReadingThrough) return;
        var paras = getParagraphsForPage(pageIdx);
        if (paraIdx + 1 < paras.length) {
          playStep(pageIdx, paraIdx + 1, runId);
          return;
        }

        var autoTurn = document.getElementById('autoTurnCheck').checked;
        var total = getTotalPagesCount();
        if (autoTurn && pageIdx + 1 < total) {
          var nextPos = findNextReadablePosition(pageIdx + 1, 0);
          if (nextPos) {
            turnToPage(nextPos.pageIdx, 'next');
            playStep(nextPos.pageIdx, nextPos.paraIdx, runId);
            return;
          }
        }

        // Reached end of page / document
        isReadingThrough = false;
        isPausedReading = false;
        activeReadPageIdx = -1;
        activeReadParaIdx = -1;
        document.getElementById('status').textContent = 'Finished reading.';
        document.getElementById('visualCaptionBar').style.display = 'none';
        updatePlayButtonLabel();
        renderCurrentPage(lastQuote);
      }

      function playEditedPageOverride(pageIdx, runId, onDoneOverride) {
        var ov = pageAudioOverrides[String(pageIdx)];
        if (!ov || !ov.dataUrl) return false;
        var player = document.getElementById('player');
        var status = document.getElementById('status');
        activeReadPageIdx = pageIdx;
        activeReadParaIdx = 0;
        renderCurrentPage(lastQuote);
        updatePlayButtonLabel();
        status.textContent = 'Playing updated audio for Page ' + (pageIdx + 1) + '…';
        player.style.display = 'block';
        player.onended = null;
        player.onerror = null;
        player.ontimeupdate = null;

        var trimStart = Number(ov.trimStart) || 0;
        var trimEnd = Number(ov.trimEnd) || 0;
        var finished = false;
        function finishOv() {
          if (finished) return;
          finished = true;
          player.ontimeupdate = null;
          player.onended = null;
          if (runId !== readingRunId || !isReadingThrough) return;
          onDoneOverride();
        }
        player.onloadedmetadata = function() {
          if (trimStart > 0 && trimStart < (player.duration || 999999)) {
            try { player.currentTime = trimStart; } catch (e) {}
          }
        };
        player.ontimeupdate = function() {
          if (trimEnd > 0 && player.currentTime >= trimEnd) {
            try { player.pause(); } catch (e) {}
            finishOv();
          }
        };
        player.onended = finishOv;
        player.onerror = finishOv;
        player.src = ov.dataUrl;
        player.play().catch(finishOv);
        return true;
      }

      function playStep(pageIdx, paraIdx, runId) {
        if (runId !== readingRunId || !isReadingThrough) return;
        var pos = findNextReadablePosition(pageIdx, paraIdx);
        if (!pos) {
          advanceAfterSegment(pageIdx, paraIdx, runId);
          return;
        }

        if (pos.pageIdx !== currentPageIdx) {
          turnToPage(pos.pageIdx, pos.pageIdx > currentPageIdx ? 'next' : 'prev');
        }

        // If this page has a targeted edited audio clip, play it in place of the whole page
        if (
          pos.paraIdx === 0 &&
          pageAudioOverrides[String(pos.pageIdx)] &&
          pageAudioOverrides[String(pos.pageIdx)].dataUrl
        ) {
          var handled = playEditedPageOverride(pos.pageIdx, runId, function() {
            var parasOnPage = getParagraphsForPage(pos.pageIdx);
            var lastPara = Math.max(0, parasOnPage.length - 1);
            advanceAfterSegment(pos.pageIdx, lastPara, runId);
          });
          if (handled) return;
        }

        activeReadPageIdx = pos.pageIdx;
        activeReadParaIdx = pos.paraIdx;
        renderCurrentPage(lastQuote);
        updatePlayButtonLabel();

        var segText = pos.paras[pos.paraIdx];
        var status = document.getElementById('status');
        status.textContent =
          'Loading Page ' + (pos.pageIdx + 1) + ' audio (' +
          (pos.paraIdx + 1) + '/' + pos.paras.length + ')…';

        var player = document.getElementById('player');
        fetchTtsChunk(segText, currentLangCode, function(err, res) {
          if (runId !== readingRunId || !isReadingThrough) return;
          if (!err && res && res.audioBase64 && !res.isFullRecording) {
            status.textContent =
              'Reading Page ' + (pos.pageIdx + 1) + ' of ' + getTotalPagesCount() + '…';
            player.style.display = 'block';
            player.ontimeupdate = null;
            player.onended = function() {
              advanceAfterSegment(pos.pageIdx, pos.paraIdx, runId);
            };
            player.onerror = function() {
              reportMissingVoice();
            };
            player.src = 'data:' + res.mimeType + ';base64,' + res.audioBase64;
            player.play().catch(function() {
              reportMissingVoice();
            });
            prefetchNextSegment(pos.pageIdx, pos.paraIdx);
          } else {
            reportMissingVoice();
          }
        });
      }

      function attachDriveAudioPageSync(player, driveSrc, runId) {
        var weights = currentPages.map(function(p) { return Math.max(80, String(p || '').length); });
        var totalW = weights.reduce(function(a, b) { return a + b; }, 0) || 1;
        var cumulative = [];
        var acc = 0;
        for (var i = 0; i < weights.length; i++) {
          acc += weights[i];
          cumulative.push(acc / totalW);
        }

        driveLastHandledOverridePage = -1;
        player.ontimeupdate = function() {
          if (!player.duration || !isFinite(player.duration)) return;
          var ratio = player.currentTime / player.duration;
          var targetPage = currentPages.length - 1;
          for (var i = 0; i < cumulative.length; i++) {
            if (ratio <= cumulative[i]) {
              targetPage = i;
              break;
            }
          }
          if (targetPage !== currentPageIdx && document.getElementById('autoTurnCheck').checked) {
            turnToPage(targetPage, targetPage > currentPageIdx ? 'next' : 'prev');
          }
          // If this page has a patched override clip, swap it in cleanly then resume the Drive WAV at next page!
          var ov = pageAudioOverrides[String(targetPage)];
          if (ov && ov.dataUrl && driveLastHandledOverridePage !== targetPage) {
            driveLastHandledOverridePage = targetPage;
            var resumeSec = cumulative[targetPage] * player.duration;
            try { player.pause(); } catch (e) {}
            playEditedPageOverride(targetPage, runId, function() {
              if (targetPage >= currentPages.length - 1 || resumeSec >= (player.duration || 0) - 0.15) {
                stopAllAudio();
                document.getElementById('status').textContent = 'Finished listening.';
                return;
              }
              player.src = driveSrc;
              player.onloadedmetadata = function() {
                try { player.currentTime = resumeSec; } catch (e2) {}
                player.play();
              };
              attachDriveAudioPageSync(player, driveSrc, runId);
              player.onended = function() {
                stopAllAudio();
                document.getElementById('status').textContent = 'Finished listening.';
              };
            });
          }
        };
      }

      function startReadThroughFrom(pageIdx, paraIdx, forcePerPageTts) {
        var runId = ++readingRunId;
        isReadingThrough = true;
        isPausedReading = false;
        updatePlayButtonLabel();

        var isOriginal =
          currentLangCode === 'original' ||
          (defaultDocLang && defaultDocLang !== 'auto' && currentLangCode === defaultDocLang);

        var hasUnpatchedTextEdits =
          Object.keys(dirtyAudioPages).length > 0 || Object.keys(regeneratedTtsPages).length > 0;

        // If starting from Page 1 paragraph 0 in original language with no unpatched page edits, check for full Drive WAV
        if (hasGas && isOriginal && pageIdx === 0 && paraIdx === 0 && !forcePerPageTts && !hasUnpatchedTextEdits) {
          var player = document.getElementById('player');
          var status = document.getElementById('status');
          status.textContent = 'Checking voice recording…';
          google.script.run
            .withSuccessHandler(function(res) {
              if (runId !== readingRunId || !isReadingThrough) return;
              if (res && res.isFullRecording && res.audioBase64) {
                isUsingDriveFullAudio = true;
                var driveSrc = 'data:' + res.mimeType + ';base64,' + res.audioBase64;
                status.textContent = 'Playing recorded audio (pages will turn automatically)…';
                player.style.display = 'block';
                player.src = driveSrc;
                attachDriveAudioPageSync(player, driveSrc, runId);
                player.onended = function() {
                  stopAllAudio();
                  document.getElementById('status').textContent = 'Finished listening.';
                };
                player.play().catch(function() {
                  isUsingDriveFullAudio = false;
                  playStep(pageIdx, paraIdx, runId);
                });
              } else {
                playStep(pageIdx, paraIdx, runId);
              }
            })
            .withFailureHandler(function() {
              if (runId !== readingRunId || !isReadingThrough) return;
              playStep(pageIdx, paraIdx, runId);
            })
            .getAudioPayload('', currentLangCode);
          return;
        }

        playStep(pageIdx, paraIdx, runId);
      }

      function togglePlayDocument() {
        var player = document.getElementById('player');

        if (isUsingDriveFullAudio && player.src) {
          if (!player.paused) {
            player.pause();
            isPausedReading = true;
            isReadingThrough = false;
          } else {
            player.play();
            isPausedReading = false;
            isReadingThrough = true;
          }
          updatePlayButtonLabel();
          return;
        }

        if (isReadingThrough && !isPausedReading) {
          // Pause current read-through at current page & paragraph
          var savedPage = activeReadPageIdx >= 0 ? activeReadPageIdx : currentPageIdx;
          var savedPara = activeReadParaIdx >= 0 ? activeReadParaIdx : 0;
          readingRunId++;
          isReadingThrough = false;
          isPausedReading = true;
          activeReadPageIdx = savedPage;
          activeReadParaIdx = savedPara;
          if (!player.paused) {
            try { player.pause(); } catch (e) {}
          }
          document.getElementById('status').textContent = 'Paused on Page ' + (currentPageIdx + 1) + '.';
          updatePlayButtonLabel();
          return;
        }

        if (isPausedReading) {
          var resumePage = activeReadPageIdx === currentPageIdx ? activeReadPageIdx : currentPageIdx;
          var resumePara = activeReadPageIdx === currentPageIdx && activeReadParaIdx >= 0 ? activeReadParaIdx : 0;
          startReadThroughFrom(resumePage, resumePara);
          return;
        }

        startReadThroughFrom(currentPageIdx, 0);
      }

      function listenFromSelectedPara() {
        if (selectedParaIdx < 0) return;
        startReadThroughFrom(currentPageIdx, selectedParaIdx);
      }

      function findSnippetAcrossPages(snippet) {
        var needle = String(snippet || '').trim().toLowerCase();
        if (needle.length < 3) return -1;
        if ((currentPages[currentPageIdx] || '').toLowerCase().indexOf(needle) !== -1) {
          return currentPageIdx;
        }
        for (var i = 0; i < currentPages.length; i++) {
          if (String(currentPages[i] || '').toLowerCase().indexOf(needle) !== -1) {
            return i;
          }
        }
        return -1;
      }

      function highlightQuote(snippet) {
        var foundPage = findSnippetAcrossPages(snippet);
        if (foundPage !== -1 && foundPage !== currentPageIdx) {
          turnToPage(foundPage, foundPage > currentPageIdx ? 'next' : 'prev');
        }
        return renderCurrentPage(snippet);
      }

      function jumpToLastQuote() {
        if (lastQuote) highlightQuote(lastQuote);
      }

      function clearSelectedPara() {
        selectedPara = '';
        selectedParaIdx = -1;
        document.getElementById('selectedBar').style.display = 'none';
        syncGoogleBrowserLinks();
        renderCurrentPage(lastQuote);
      }

      function clearSearch() {
        document.getElementById('aiQuery').value = '';
        document.getElementById('aiAnswerBox').style.display = 'none';
        document.getElementById('clearSearchBtn').style.display = 'none';
        lastAnswer = '';
        lastQuote = '';
        clearSelectedPara();
        syncGoogleBrowserLinks();
      }

      function quickAsk(promptText) {
        document.getElementById('aiQuery').value = promptText;
        syncGoogleBrowserLinks();
        executeAiQuery(promptText);
      }

      function runAiSearch(e) {
        e.preventDefault();
        var input = document.getElementById('aiQuery');
        var q = (input.value || '').trim();
        if (!q) return;
        syncGoogleBrowserLinks();
        executeAiQuery(q);
      }

      function executeAiQuery(q) {
        var askBtn = document.getElementById('askBtn');
        var answerBox = document.getElementById('aiAnswerBox');
        var badge = document.getElementById('aiAnswerBadge');
        var textEl = document.getElementById('aiAnswerText');
        var snippetsEl = document.getElementById('aiSnippets');
        var jumpBtn = document.getElementById('jumpQuoteBtn');

        askBtn.disabled = true;
        askBtn.textContent = 'Checking…';
        document.getElementById('clearSearchBtn').style.display = 'inline-block';

        google.script.run
          .withSuccessHandler(function(res) {
            askBtn.disabled = false;
            askBtn.textContent = 'Check in Doc';
            answerBox.style.display = 'block';
            badge.textContent = res.mode === 'ai' ? 'Google AI Phrasing Clarity' : 'Document Keyword Matches';
            lastAnswer = res.answer || '';
            textEl.textContent = lastAnswer;

            lastQuote = res.matchedQuote || '';
            var matched = lastQuote ? highlightQuote(lastQuote) : false;
            jumpBtn.style.display = matched ? 'inline-block' : 'none';

            snippetsEl.textContent = '';
            document.getElementById('aiSources').style.display = 'none';
            if (Array.isArray(res.snippets) && res.snippets.length > 0) {
              var heading = document.createElement('div');
              heading.textContent = 'Matching sections (click to jump to page & highlight):';
              heading.style.fontWeight = '600';
              snippetsEl.appendChild(heading);
              res.snippets.forEach(function(snip) {
                var btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'ai-snippet-item';
                btn.textContent = snip;
                btn.onclick = function() {
                  lastQuote = snip.slice(0, 90);
                  highlightQuote(lastQuote);
                };
                snippetsEl.appendChild(btn);
              });
              snippetsEl.style.display = 'block';
            } else {
              snippetsEl.style.display = 'none';
            }
          })
          .withFailureHandler(function(err) {
            askBtn.disabled = false;
            askBtn.textContent = 'Check in Doc';
            answerBox.style.display = 'block';
            badge.textContent = 'Search Notice';
            textEl.textContent = err && err.message ? err.message : 'Unable to reach AI helper right now.';
            snippetsEl.style.display = 'none';
            document.getElementById('aiSources').style.display = 'none';
            jumpBtn.style.display = 'none';
          })
          .askDocumentAi(q, selectedPara, currentLangCode);
      }

      function runWebGroundedAi(presetPrompt) {
        var input = document.getElementById('aiQuery');
        var q = (presetPrompt || input.value || '').trim();
        if (!q && !selectedPara) {
          q = 'Explain the key terms in this document in simple words.';
        }
        var webBtn = document.getElementById('webAiBtn');
        var answerBox = document.getElementById('aiAnswerBox');
        var badge = document.getElementById('aiAnswerBadge');
        var textEl = document.getElementById('aiAnswerText');
        var sourcesEl = document.getElementById('aiSources');
        var snippetsEl = document.getElementById('aiSnippets');
        var jumpBtn = document.getElementById('jumpQuoteBtn');

        webBtn.disabled = true;
        webBtn.textContent = 'Searching Web AI…';
        document.getElementById('clearSearchBtn').style.display = 'inline-block';

        google.script.run
          .withSuccessHandler(function(res) {
            webBtn.disabled = false;
            webBtn.textContent = 'AI + Google Search';
            answerBox.style.display = 'block';
            badge.textContent = 'Google Search-Grounded AI';
            lastAnswer = res.answer || '';
            textEl.textContent = lastAnswer;
            snippetsEl.style.display = 'none';
            jumpBtn.style.display = 'none';

            sourcesEl.textContent = '';
            if (Array.isArray(res.sources) && res.sources.length > 0) {
              var sHeading = document.createElement('div');
              sHeading.textContent = 'Google Search Sources:';
              sHeading.style.fontWeight = '600';
              sourcesEl.appendChild(sHeading);
              res.sources.forEach(function(src) {
                if (src && typeof src.url === 'string' && /^https?:\\/\\//i.test(src.url)) {
                  var link = document.createElement('a');
                  link.href = src.url;
                  link.target = '_blank';
                  link.rel = 'noopener noreferrer';
                  link.className = 'ai-snippet-item';
                  link.textContent = src.title || src.url;
                  sourcesEl.appendChild(link);
                }
              });
              sourcesEl.style.display = 'block';
            } else {
              sourcesEl.style.display = 'none';
            }
          })
          .withFailureHandler(function(err) {
            webBtn.disabled = false;
            webBtn.textContent = 'AI + Google Search';
            answerBox.style.display = 'block';
            badge.textContent = 'Search Notice';
            textEl.textContent = err && err.message ? err.message : 'Unable to reach Google Search AI.';
            sourcesEl.style.display = 'none';
          })
          .askGoogleGroundedAi(q, selectedPara, currentLangCode);
      }

      function speakAiAnswer() {
        if (!lastAnswer) return;
        var btn = document.getElementById('speakAnswerBtn');
        var player = document.getElementById('player');
        stopAllAudio();
        if (!hasGas) {
          reportMissingVoice();
          return;
        }
        btn.disabled = true;
        btn.textContent = 'Generating Voice…';
        google.script.run
          .withSuccessHandler(function(res) {
            btn.disabled = false;
            btn.textContent = 'Read Answer Aloud';
            player.style.display = 'block';
            player.src = 'data:' + res.mimeType + ';base64,' + res.audioBase64;
            player.play();
          })
          .withFailureHandler(function() {
            btn.disabled = false;
            btn.textContent = 'Read Answer Aloud';
            reportMissingVoice();
          })
          .getAudioPayload(lastAnswer, currentLangCode);
      }

      // ===== STAFF NEXT-YEAR UPDATE, SENTENCE DIFF & PAGE AUDIO EDITOR =====
      function splitHtmlSentences(txt) {
        var clean = String(txt || '').replace(/\\r\\n?/g, '\\n').trim();
        if (!clean) return [];
        var paras = clean.split(/\\n+/);
        var out = [];
        for (var i = 0; i < paras.length; i++) {
          var p = paras[i].trim();
          if (!p) continue;
          var parts = p.match(/[^.!?]+(?:[.!?]+["')]*|$)/g) || [p];
          for (var j = 0; j < parts.length; j++) {
            var s = parts[j].trim();
            if (s) out.push(s);
          }
        }
        return out;
      }

      function computeHtmlSentenceDiff(oldText, newText) {
        var a = splitHtmlSentences(oldText);
        var b = splitHtmlSentences(newText);
        var m = a.length;
        var n = b.length;
        var dp = [];
        for (var r = 0; r <= m; r++) {
          dp[r] = [];
          for (var c = 0; c <= n; c++) dp[r][c] = 0;
        }
        for (var i = m - 1; i >= 0; i--) {
          for (var j = n - 1; j >= 0; j--) {
            if (a[i].replace(/\\s+/g, ' ') === b[j].replace(/\\s+/g, ' ')) {
              dp[i][j] = 1 + dp[i + 1][j + 1];
            } else {
              dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
            }
          }
        }
        var raw = [];
        var p = 0;
        var q = 0;
        while (p < m && q < n) {
          if (a[p].replace(/\\s+/g, ' ') === b[q].replace(/\\s+/g, ' ')) {
            raw.push({ type: 'same', oldSentence: a[p], newSentence: b[q] });
            p++; q++;
          } else if (dp[p + 1][q] >= dp[p][q + 1]) {
            raw.push({ type: 'removed', oldSentence: a[p] });
            p++;
          } else {
            raw.push({ type: 'added', newSentence: b[q] });
            q++;
          }
        }
        while (p < m) { raw.push({ type: 'removed', oldSentence: a[p++] }); }
        while (q < n) { raw.push({ type: 'added', newSentence: b[q++] }); }

        var ops = [];
        var idx = 0;
        while (idx < raw.length) {
          if (raw[idx].type === 'same') {
            ops.push(raw[idx++]);
            continue;
          }
          var rem = [];
          while (idx < raw.length && raw[idx].type === 'removed') rem.push(raw[idx++].oldSentence);
          var add = [];
          while (idx < raw.length && raw[idx].type === 'added') add.push(raw[idx++].newSentence);
          var pairs = Math.min(rem.length, add.length);
          for (var k = 0; k < pairs; k++) ops.push({ type: 'modified', oldSentence: rem[k], newSentence: add[k] });
          for (var k2 = pairs; k2 < rem.length; k2++) ops.push({ type: 'removed', oldSentence: rem[k2] });
          for (var k3 = pairs; k3 < add.length; k3++) ops.push({ type: 'added', newSentence: add[k3] });
        }
        return ops;
      }

      function paginateHtmlText(rawText) {
        var clean = String(rawText || '').replace(/\\r\\n?/g, '\\n').trim();
        if (!clean) return [];
        if (clean.indexOf('\\f') !== -1) {
          return clean.split(/\\f+/).map(function(x) { return x.trim(); }).filter(Boolean);
        }
        var paras = clean.split(/\\n{2,}/);
        var pages = [];
        var cur = '';
        for (var i = 0; i < paras.length; i++) {
          var p = paras[i].trim();
          if (!p) continue;
          var next = cur ? cur + '\\n\\n' + p : p;
          if (next.length > 1800 && cur) {
            pages.push(cur);
            cur = p;
          } else {
            cur = next;
          }
        }
        if (cur) pages.push(cur);
        return pages.length ? pages : [clean];
      }

      function toggleStaffPanel() {
        var panel = document.getElementById('staffUpdatePanel');
        var isOpen = panel.style.display === 'block';
        panel.style.display = isOpen ? 'none' : 'block';
        if (!isOpen) {
          var gBtn = document.getElementById('compareGoogleDocBtn');
          if (gBtn) gBtn.style.display = liveDocPages.length > 0 ? 'inline-block' : 'none';
          syncStaffEditorToPage(currentPageIdx);
        }
      }

      function syncStaffEditorToPage(pageIdx) {
        var numEl = document.getElementById('staffPageEditNum');
        var areaEl = document.getElementById('staffCurrentPageEdit');
        var chipsEl = document.getElementById('staffSentenceChips');
        var badgeEl = document.getElementById('staffAudioPageBadge');
        var trimRow = document.getElementById('staffPageAudioTrimRow');
        var clearBtn = document.getElementById('clearPageAudioBtn');
        if (!numEl || !areaEl) return;

        numEl.textContent = String(pageIdx + 1);
        var pageText = currentPages[pageIdx] || '';
        areaEl.value = pageText;

        chipsEl.textContent = '';
        var sentences = splitHtmlSentences(pageText);
        if (sentences.length > 0) {
          var hint = document.createElement('div');
          hint.style.fontSize = '11px';
          hint.style.color = '#71717a';
          hint.style.marginBottom = '4px';
          hint.textContent = 'Click "Cut" next to any outdated sentence on this page:';
          chipsEl.appendChild(hint);

          sentences.forEach(function(sent, sIdx) {
            var row = document.createElement('div');
            row.style.display = 'flex';
            row.style.alignItems = 'center';
            row.style.justifyContent = 'space-between';
            row.style.gap = '6px';
            row.style.padding = '4px 8px';
            row.style.marginBottom = '4px';
            row.style.background = '#f4f4f5';
            row.style.borderRadius = '6px';
            row.style.fontSize = '12px';

            var span = document.createElement('span');
            span.textContent = sent.slice(0, 110) + (sent.length > 110 ? '…' : '');
            var cutBtn = document.createElement('button');
            cutBtn.type = 'button';
            cutBtn.className = 'secondary';
            cutBtn.textContent = 'Cut Sentence';
            cutBtn.style.padding = '3px 8px';
            cutBtn.style.fontSize = '11px';
            cutBtn.style.color = '#991b1b';
            cutBtn.onclick = function() {
              var kept = sentences.filter(function(_, idx) { return idx !== sIdx; }).join(' ');
              areaEl.value = kept;
              saveCurrentPageTextEdit();
            };
            row.appendChild(span);
            row.appendChild(cutBtn);
            chipsEl.appendChild(row);
          });
        }

        var ov = pageAudioOverrides[String(pageIdx)];
        if (ov && ov.dataUrl) {
          badgeEl.className = 'audio-ready-badge';
          badgeEl.textContent = 'Custom Page Audio Attached';
          trimRow.style.display = 'flex';
          clearBtn.style.display = 'inline-block';
          document.getElementById('staffTrimStart').value = String(ov.trimStart || 0);
          document.getElementById('staffTrimEnd').value = String(ov.trimEnd || 0);
        } else if (dirtyAudioPages[pageIdx]) {
          badgeEl.className = 'audio-patch-badge';
          badgeEl.textContent = 'Text Changed — Update Audio';
          trimRow.style.display = 'none';
          clearBtn.style.display = 'none';
        } else {
          badgeEl.className = 'audio-ready-badge';
          badgeEl.textContent = 'In Sync';
          trimRow.style.display = 'none';
          clearBtn.style.display = 'none';
        }
      }

      function markPageUpdated(pageIdx, newPageText) {
        originalPages[pageIdx] = newPageText;
        currentPages[pageIdx] = newPageText;
        translationCache = {
          original: { pages: originalPages.slice(), text: originalPages.join('\\n\\n'), notice: '' },
        };
        dirtyAudioPages[pageIdx] = true;
        // Clear stale TTS audio cache only for this edited page
        Object.keys(ttsAudioCache).forEach(function(k) {
          if (newPageText.indexOf(k.split('::')[1] || '') === -1) {
            delete ttsAudioCache[k];
          }
        });
        renderCurrentPage(lastQuote);
        syncStaffEditorToPage(pageIdx);
      }

      function saveCurrentPageTextEdit() {
        var nextText = (document.getElementById('staffCurrentPageEdit').value || '').trim();
        markPageUpdated(currentPageIdx, nextText);
        document.getElementById('staffDiffStatus').textContent =
          'Saved text change on Page ' + (currentPageIdx + 1) + '. Update its audio below when ready.';
      }

      function runStaffFindReplace() {
        var findVal = (document.getElementById('staffFindInput').value || '').trim();
        var replaceVal = document.getElementById('staffReplaceInput').value || '';
        if (!findVal) return;
        var escaped = findVal.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&');
        var re = new RegExp(escaped, 'g');
        var changed = [];
        for (var i = 0; i < currentPages.length; i++) {
          var next = String(currentPages[i] || '').replace(re, replaceVal);
          if (next !== currentPages[i]) {
            changed.push(i);
            markPageUpdated(i, next);
          }
        }
        document.getElementById('staffDiffStatus').textContent = changed.length
          ? 'Updated "' + findVal + '" -> "' + replaceVal + '" on ' + changed.map(function(n) { return 'Page ' + (n + 1); }).join(', ') + '.'
          : 'No matches for "' + findVal + '" found.';
      }

      function loadNewTextFileForDiff(e) {
        var file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function() {
          var content = String(reader.result || '');
          var match = content.match(/data-pages\\s*=\\s*(["'])([\\s\\S]*?)\\1/i);
          if (match) {
            try {
              var decoded = match[2].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
              var parsed = JSON.parse(decoded);
              if (Array.isArray(parsed)) {
                document.getElementById('staffNewTextInput').value = parsed.join('\\n\\n\\f\\n\\n');
                runStaffDiffCompare(parsed);
                return;
              }
            } catch (err) {}
          }
          document.getElementById('staffNewTextInput').value = content;
          runStaffDiffCompare();
        };
        reader.readAsText(file);
      }

      function compareWithLiveGoogleDoc() {
        if (!liveDocPages.length) return;
        document.getElementById('staffNewTextInput').value = liveDocPages.join('\\n\\n');
        runStaffDiffCompare(liveDocPages);
      }

      function runStaffDiffCompare(explicitNewPages) {
        var rawNew = (document.getElementById('staffNewTextInput').value || '').trim();
        var newPages = Array.isArray(explicitNewPages) && explicitNewPages.length
          ? explicitNewPages
          : paginateHtmlText(rawNew);
        if (!newPages.length) {
          document.getElementById('staffDiffStatus').textContent = 'Paste or upload next year\\'s text first.';
          return;
        }

        var container = document.getElementById('staffDiffResults');
        container.textContent = '';
        staffPendingDiffs = [];
        var totalPages = Math.max(currentPages.length, newPages.length);
        var changedCount = 0;

        for (var p = 0; p < totalPages; p++) {
          (function(pageIdx) {
            var oldP = currentPages[pageIdx] || '';
            var newP = newPages[pageIdx] || '';
            var ops = computeHtmlSentenceDiff(oldP, newP);
            var changes = ops.filter(function(o) { return o.type !== 'same'; });
            if (!changes.length) return;
            changedCount++;
            staffPendingDiffs.push({ pageIdx: pageIdx, ops: ops });

            var card = document.createElement('div');
            card.className = 'diff-page-card';
            var head = document.createElement('div');
            head.style.display = 'flex';
            head.style.justifyContent = 'space-between';
            head.style.alignItems = 'center';
            head.style.fontWeight = '700';
            head.style.fontSize = '13px';
            var titleSpan = document.createElement('span');
            titleSpan.textContent = 'Page ' + (pageIdx + 1) + ' (' + changes.length + ' changes)';
            var jumpBtn = document.createElement('button');
            jumpBtn.type = 'button';
            jumpBtn.className = 'secondary';
            jumpBtn.textContent = 'View Page ' + (pageIdx + 1);
            jumpBtn.style.padding = '3px 8px';
            jumpBtn.style.fontSize = '11px';
            jumpBtn.onclick = function() { turnToPage(pageIdx, 'none'); };
            head.appendChild(titleSpan);
            head.appendChild(jumpBtn);
            card.appendChild(head);

            ops.forEach(function(op, opIdx) {
              if (op.type === 'same') return;
              var row = document.createElement('div');
              row.className = 'diff-op ' + (op.type === 'removed' ? 'diff-removed' : op.type === 'added' ? 'diff-added' : 'diff-modified');

              var txt = document.createElement('div');
              if (op.type === 'removed') {
                var sOld = document.createElement('span');
                sOld.className = 'diff-strike';
                sOld.textContent = 'Removed: ' + op.oldSentence;
                txt.appendChild(sOld);
              } else if (op.type === 'added') {
                var sNew = document.createElement('span');
                sNew.className = 'diff-add-txt';
                sNew.textContent = 'Added: ' + op.newSentence;
                txt.appendChild(sNew);
              } else {
                var mOld = document.createElement('div');
                mOld.className = 'diff-strike';
                mOld.textContent = 'Old: ' + op.oldSentence;
                var mNew = document.createElement('div');
                mNew.className = 'diff-add-txt';
                mNew.textContent = 'New: ' + op.newSentence;
                txt.appendChild(mOld);
                txt.appendChild(mNew);
              }
              row.appendChild(txt);

              var actBtn = document.createElement('button');
              actBtn.type = 'button';
              actBtn.style.marginTop = '6px';
              actBtn.style.padding = '4px 10px';
              actBtn.style.fontSize = '11px';
              actBtn.textContent = op.type === 'removed' ? 'Cut Sentence' : op.type === 'added' ? 'Add Sentence' : 'Replace Sentence';
              actBtn.onclick = function() {
                op.applied = true;
                var rebuilt = [];
                ops.forEach(function(o) {
                  if (o.type === 'same') rebuilt.push(o.oldSentence);
                  else if (o.type === 'removed') {
                    if (!o.applied && o !== op) rebuilt.push(o.oldSentence);
                  } else if (o.type === 'added') {
                    if (o.applied || o === op) rebuilt.push(o.newSentence);
                  } else {
                    rebuilt.push(o.applied || o === op ? o.newSentence : o.oldSentence);
                  }
                });
                markPageUpdated(pageIdx, rebuilt.join(' ').trim());
                turnToPage(pageIdx, 'none');
                actBtn.disabled = true;
                actBtn.textContent = 'Applied';
              };
              row.appendChild(actBtn);
              card.appendChild(row);
            });

            container.appendChild(card);
          })(p);
        }

        document.getElementById('applyAllDiffsBtn').style.display = changedCount > 0 ? 'inline-block' : 'none';
        document.getElementById('staffDiffStatus').textContent = changedCount > 0
          ? 'Found changes on ' + changedCount + ' page(s).'
          : 'No sentence differences found.';
      }

      function applyAllStaffDiffs() {
        if (!staffPendingDiffs.length) return;
        staffPendingDiffs.forEach(function(entry) {
          var rebuilt = [];
          entry.ops.forEach(function(o) {
            if (o.type === 'same') rebuilt.push(o.oldSentence);
            else if (o.type === 'added' || o.type === 'modified') rebuilt.push(o.newSentence);
          });
          markPageUpdated(entry.pageIdx, rebuilt.join(' ').trim());
        });
        document.getElementById('staffDiffStatus').textContent =
          'Applied all cuts & additions! Updated pages are marked for audio editing below.';
      }

      function regenerateHtmlPageAudio() {
        var pageText = (currentPages[currentPageIdx] || '').trim();
        if (!pageText) return;
        delete dirtyAudioPages[currentPageIdx];
        regeneratedTtsPages[currentPageIdx] = true;
        ttsAudioCache = {};
        syncStaffEditorToPage(currentPageIdx);
        document.getElementById('staffAudioStatus').textContent =
          'Cleared old audio cache for Page ' + (currentPageIdx + 1) + ' and reading updated text now…';
        stopAllAudio();
        startReadThroughFrom(currentPageIdx, 0, true);
      }

      function uploadPageAudioOverride(e) {
        var file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function() {
          pageAudioOverrides[String(currentPageIdx)] = {
            dataUrl: String(reader.result || ''),
            trimStart: 0,
            trimEnd: 0,
            label: file.name,
          };
          delete dirtyAudioPages[currentPageIdx];
          syncStaffEditorToPage(currentPageIdx);
          document.getElementById('staffAudioStatus').textContent =
            'Attached "' + file.name + '" to Page ' + (currentPageIdx + 1) + '. Adjust trim times above or preview.';
        };
        reader.readAsDataURL(file);
      }

      function toggleMicRecordPageAudio() {
        var btn = document.getElementById('staffMicBtn');
        var statusEl = document.getElementById('staffAudioStatus');
        if (staffRecorder && staffRecorder.state === 'recording') {
          staffRecorder.stop();
          btn.textContent = 'Record Mic Clip for This Page';
          return;
        }
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          statusEl.textContent = 'Microphone recording is not available in this frame. Upload a recorded WAV/MP3 clip instead.';
          return;
        }
        navigator.mediaDevices.getUserMedia({ audio: true }).then(function(stream) {
          staffRecordChunks = [];
          staffRecorder = new MediaRecorder(stream);
          staffRecorder.ondataavailable = function(ev) {
            if (ev.data && ev.data.size > 0) staffRecordChunks.push(ev.data);
          };
          staffRecorder.onstop = function() {
            stream.getTracks().forEach(function(t) { t.stop(); });
            var blob = new Blob(staffRecordChunks, { type: staffRecorder.mimeType || 'audio/webm' });
            var fr = new FileReader();
            fr.onload = function() {
              pageAudioOverrides[String(currentPageIdx)] = {
                dataUrl: String(fr.result || ''),
                trimStart: 0,
                trimEnd: 0,
                label: 'Mic Recording',
              };
              delete dirtyAudioPages[currentPageIdx];
              syncStaffEditorToPage(currentPageIdx);
              statusEl.textContent = 'Saved microphone audio for Page ' + (currentPageIdx + 1) + '!';
            };
            fr.readAsDataURL(blob);
          };
          staffRecorder.start();
          btn.textContent = 'Stop Recording Page ' + (currentPageIdx + 1);
          statusEl.textContent = 'Recording Page ' + (currentPageIdx + 1) + '… Click Stop when done.';
        }).catch(function() {
          statusEl.textContent = 'Microphone access denied or blocked by iframe. Use "Upload Audio for This Page" instead.';
        });
      }

      function updatePageAudioTrim() {
        var ov = pageAudioOverrides[String(currentPageIdx)];
        if (!ov) return;
        ov.trimStart = Math.max(0, parseFloat(document.getElementById('staffTrimStart').value) || 0);
        ov.trimEnd = Math.max(0, parseFloat(document.getElementById('staffTrimEnd').value) || 0);
      }

      function previewPageAudioOverride() {
        stopAllAudio();
        readingRunId++;
        isReadingThrough = true;
        playEditedPageOverride(currentPageIdx, readingRunId, function() {
          stopAllAudio();
        });
      }

      function clearPageAudioOverride() {
        delete pageAudioOverrides[String(currentPageIdx)];
        syncStaffEditorToPage(currentPageIdx);
        document.getElementById('staffAudioStatus').textContent =
          'Removed custom audio clip from Page ' + (currentPageIdx + 1) + '. Page will use live voice / Drive audio.';
      }

      function downloadUpdatedHtmlFile() {
        var cloneDoc = document.documentElement.cloneNode(true);
        var cloneMeta = cloneDoc.querySelector('#handoffMeta');
        if (cloneMeta) {
          cloneMeta.setAttribute('data-pages', JSON.stringify(originalPages));
          cloneMeta.setAttribute('data-baseline-pages', JSON.stringify(originalPages));
          cloneMeta.setAttribute('data-page-audio', JSON.stringify(pageAudioOverrides));
        }
        var clonePanel = cloneDoc.querySelector('#staffUpdatePanel');
        if (clonePanel) clonePanel.style.display = 'none';
        ['#staffDiffResults', '#staffSentenceChips', '#staffDiffStatus', '#staffAudioStatus', '#staffSaveStatus', '#status'].forEach(function(sel) {
          var el = cloneDoc.querySelector(sel);
          if (el) el.textContent = '';
        });
        var clonePin = cloneDoc.querySelector('#staffPinInput');
        if (clonePin) clonePin.value = '';
        var clonePlayer = cloneDoc.querySelector('#player');
        if (clonePlayer) {
          clonePlayer.removeAttribute('src');
          clonePlayer.style.display = 'none';
        }
        var cloneBody = cloneDoc.querySelector('#docBody');
        if (cloneBody) cloneBody.textContent = originalPages[0] || '';
        var cloneReader = cloneDoc.querySelector('#readerView');
        if (cloneReader && showLanguagePicker) cloneReader.style.display = 'none';
        var cloneGate = cloneDoc.querySelector('#langGate');
        if (cloneGate && showLanguagePicker) cloneGate.style.display = 'block';
        var htmlString = '<!DOCTYPE html>\\n' + cloneDoc.outerHTML;
        var blob = new Blob([htmlString], { type: 'text/html;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'cp-center-handout-updated.html';
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
        document.getElementById('staffSaveStatus').textContent =
          'Downloaded updated standalone HTML with all sentence & page-audio changes!';
      }

      function copyUpdatedPagesJson() {
        navigator.clipboard.writeText(JSON.stringify(originalPages, null, 2));
        document.getElementById('staffSaveStatus').textContent =
          'Copied updated pages JSON — paste into HANDOFF_CONFIG.pages in Code.gs.';
      }

      function publishLiveStaffUpdate() {
        var statusEl = document.getElementById('staffSaveStatus');
        if (!hasGas) {
          statusEl.textContent = 'Running standalone outside Apps Script — use "Download Updated HTML" instead.';
          return;
        }
        var pin = document.getElementById('staffPinInput').value || '';
        var btn = document.getElementById('publishLiveBtn');
        btn.disabled = true;
        btn.textContent = 'Publishing…';
        google.script.run
          .withSuccessHandler(function(res) {
            btn.disabled = false;
            btn.textContent = 'Publish Live Update';
            statusEl.textContent = (res && res.message) ? res.message : 'Update finished.';
          })
          .withFailureHandler(function(err) {
            btn.disabled = false;
            btn.textContent = 'Publish Live Update';
            statusEl.textContent = err && err.message ? err.message : 'Could not publish update.';
          })
          .publishStaffUpdate(
            JSON.stringify(originalPages),
            JSON.stringify(pageAudioOverrides),
            pin
          );
      }

      // Initialize language chooser or direct language parameter
      populateLanguageControls();
      populatePageJumpSelect();
      if (initialLangParam && getLangByCode(initialLangParam)) {
        selectClientLanguage(initialLangParam);
      } else if (showLanguagePicker) {
        document.getElementById('langGate').style.display = 'block';
        document.getElementById('readerView').style.display = 'none';
      } else {
        selectClientLanguage('original');
      }
    </script>
  </body>
</html>`;
  }, []);

  const buildCaptionedPngBlob = async (): Promise<Blob | null> => {
    if (!qrDataUrl) return null;
    const img = new Image();
    img.src = qrDataUrl;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Failed to load QR image'));
    });

    const trimmedTitle = includeTitleOnCard ? docTitle.trim() : '';
    const trimmedCaption = caption.trim();
    const padding = Math.round(size * 0.07);
    const titleHeight = trimmedTitle ? Math.round(size * 0.13) : 0;
    const captionHeight = trimmedCaption ? Math.round(size * 0.13) : 0;
    const canvas = document.createElement('canvas');
    canvas.width = size + padding * 2;
    canvas.height = size + padding * 2 + titleHeight + captionHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (trimmedTitle) {
      ctx.fillStyle = fgColor;
      const titleFontSize = Math.max(15, Math.round(size * 0.052));
      ctx.font = `700 ${titleFontSize}px "DM Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        trimmedTitle,
        canvas.width / 2,
        padding + titleHeight / 2,
        canvas.width - padding * 2
      );
    }

    const qrTop = padding + titleHeight;
    ctx.drawImage(img, padding, qrTop, size, size);

    if (trimmedCaption) {
      ctx.fillStyle = fgColor;
      const fontSize = Math.max(13, Math.round(size * 0.044));
      ctx.font = `600 ${fontSize}px "DM Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        trimmedCaption,
        canvas.width / 2,
        qrTop + size + captionHeight / 2,
        canvas.width - padding * 2
      );
    }

    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    });
  };

  const handleDownloadPng = async () => {
    const blob = await buildCaptionedPngBlob();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cp-handoff-qr-${new Date().toISOString().slice(0, 10)}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadSvg = () => {
    if (!qrSvg) return;
    const blob = new Blob([qrSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cp-handoff-qr-${new Date().toISOString().slice(0, 10)}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCopyPng = async () => {
    const blob = await buildCaptionedPngBlob();
    if (!blob) return;
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopiedQr(true);
        window.setTimeout(() => setCopiedQr(false), 2000);
      } else {
        setQrError('Clipboard image copy is not supported in this browser—use PNG download.');
      }
    } catch {
      setQrError('Could not copy image to clipboard—use PNG download.');
    }
  };

  const handleCopyWebsiteHtml = async () => {
    const copied = await copyTextSafely(websiteEmbedHtml);
    if (copied) {
      setCopiedWebsiteHtml(true);
      window.setTimeout(() => setCopiedWebsiteHtml(false), 2000);
    } else {
      setQrError('Could not copy HTML snippet to clipboard.');
    }
  };

  const handleCopyCanvaPrompt = async () => {
    const copied = await copyTextSafely(
      buildCanvaCodePrompt(
        docTitle.trim() || 'CP Center Handout',
        safeWebsiteHref,
        pagesByLang
          .filter((l) => l.pages && isOnWebsite(l.lang))
          .map(({ lang }) => ({
            code: lang,
            name: DOCUMENT_LANGUAGES.find((l) => l.value === lang)?.label || lang,
          }))
      )
    );
    if (!copied) {
      setQrError('Could not copy the prompt.');
      return;
    }
    setCopiedCanvaPrompt(true);
    window.setTimeout(() => setCopiedCanvaPrompt(false), 2000);
  };

  const handleCopyTargetUrl = async () => {
    if (!safeWebsiteHref) return;
    const copied = await copyTextSafely(safeWebsiteHref);
    if (copied) {
      setCopiedTargetUrl(true);
      window.setTimeout(() => setCopiedTargetUrl(false), 2000);
    } else {
      setQrError('Could not copy link to clipboard.');
    }
  };

  const handleCopyLiveUrl = async () => {
    const copied = await copyTextSafely(liveReaderUrl);
    if (copied) {
      setCopiedLiveUrl(true);
      window.setTimeout(() => setCopiedLiveUrl(false), 2000);
    } else {
      setQrError('Could not copy live reader link to clipboard.');
    }
  };

  const handleCopyDocTextForCanva = async (lang: RecordingLang) => {
    const docText = (pagesByLang.find((l) => l.lang === lang)?.pages || []).join('\n\n');
    if (!docText.trim()) return;
    const copied = await copyTextSafely(docText.trim());
    if (copied) {
      setCopiedDocForCanva(lang);
      window.setTimeout(() => setCopiedDocForCanva(null), 2000);
    } else {
      setQrError('Could not copy document text to clipboard.');
    }
  };

  const handleCopyIframeHtml = async () => {
    const copied = await copyTextSafely(webfittersIframeHtml);
    if (copied) {
      setCopiedIframeHtml(true);
      window.setTimeout(() => setCopiedIframeHtml(false), 2000);
    } else {
      setQrError('Could not copy iframe embed code to clipboard.');
    }
  };

  const handleCopyWebfittersNote = async () => {
    const copied = await copyTextSafely(webfittersHandoffNote);
    if (copied) {
      setCopiedWebfittersNote(true);
      window.setTimeout(() => setCopiedWebfittersNote(false), 2500);
    } else {
      setQrError('Could not copy Webfitters handoff note to clipboard.');
    }
  };

  const handleCopyScriptFile = async (which: 'code' | 'html') => {
    const text = which === 'code' ? generatedCodeGs : generatedIndexHtml;
    const copied = await copyTextSafely(text);
    if (!copied) {
      setLibraryError('Clipboard access was blocked by the browser. Select the code box below and copy manually.');
      return;
    }
    setCopiedCode(which);
    if (which === 'code') setHasCopiedCodeGs(true);
    if (which === 'html') setHasCopiedIndexHtml(true);
    if (docText.trim()) {
      void handleSaveCurrentHandout({
        silent: true,
        summary: `Auto-saved when exporting ${which === 'code' ? 'Code.gs' : 'Index.html'} (${yearTag})`,
      });
    }
    window.setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleOpenSample = async () => {
    // Keep whatever is open now before the sample takes its place.
    if (docText.trim() && activeHandoutId !== SAMPLE_HANDOUT.id) {
      await handleSaveCurrentHandout({ silent: true, summary: 'Saved before opening the sample' });
    }
    await saveTranslation({
      handoutId: SAMPLE_HANDOUT.id,
      lang: 'es',
      pages: SAMPLE_HANDOUT.pages.map((p) => ({ source: p.en, text: p.es })),
    }).catch(() => {});
    const pages = SAMPLE_HANDOUT.pages.map((p) => p.en);
    handleStartNewHandout();
    setActiveHandoutId(SAMPLE_HANDOUT.id);
    setDocTitle(SAMPLE_HANDOUT.title);
    setCaption(SAMPLE_HANDOUT.caption);
    setDocPages(pages);
    setDocText(pages.join('\n\n'));
    setLanguage('en');
    setWebappFeaturedLangs(['en', 'es']);
    setWebappShowLangPicker(true);
    setImportError(null);
    setImportStatus(null);
    setStep3Mode('html');
    setLibraryNotice(
      'This is a finished sample in English and Spanish. Try it in the preview below, or see it on an example website in Step 4. To hear it, add your Google key and click Record all.'
    );
    goToStage(3);
  };

  const step1Done = docText.trim().length > 0 || sourceLink.trim().length > 0;
  const step2Done = Boolean(selectedVoiceName);
  const step3Done = Boolean(docText.trim() && standaloneHtml) || (hasCopiedCodeGs && hasCopiedIndexHtml);
  const step4Done = Boolean(qrDataUrl);

  const cleanScriptId = scriptId.trim();
  const scriptEditorUrl = /^[a-zA-Z0-9_-]{20,120}$/.test(cleanScriptId)
    ? `https://script.google.com/d/${encodeURIComponent(cleanScriptId)}/edit`
    : 'https://script.google.com/';

  const goToStage = (stage: 1 | 2 | 3 | 4) => {
    setActiveStage(stage);
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const estimatedPages = Math.max(
    docText.trim() ? 1 : 0,
    Math.ceil(docText.length / CHARS_PER_PAGE)
  );

  const stages: Array<{ num: 1 | 2 | 3 | 4; title: string; detail: string; done: boolean }> = [
    {
      num: 1,
      title: 'Document & Translation',
      detail:
        detectedSource === 'google-docs'
          ? 'Google Docs linked'
          : detectedSource === 'microsoft-onedrive'
          ? 'OneDrive Word linked'
          : detectedSource === 'canva'
          ? 'Canva design linked'
          : docText.trim()
          ? `${estimatedPages} ${estimatedPages === 1 ? 'page' : 'pages'} ready`
          : 'Add document',
      done: step1Done,
    },
    {
      num: 2,
      title: 'Voice & Audio WAV',
      detail: `${selectedVoiceName || 'Default'} · ${
        language === 'auto' ? 'Auto' : language.toUpperCase()
      }`,
      done: step2Done,
    },
    {
      num: 3,
      title: 'Live Reader Page',
      detail: !docText.trim()
        ? 'Auto-built on add'
        : isPublishingLive
        ? 'Working…'
        : isLive
        ? liveSyncLabel
        : 'Website files ready',
      done: step3Done,
    },
    {
      num: 4,
      title: 'Webfitters, Canva & QR',
      detail: step4Done ? 'QR ready' : 'Add doc for QR',
      done: step4Done,
    },
  ];

  return (
    <div
      ref={scrollContainerRef}
      className="flex-1 overflow-y-auto custom-scrollbar px-4 sm:px-6 lg:px-8 py-6 sm:py-8"
    >
      <div className="max-w-7xl mx-auto space-y-6">
        <input
          ref={baselineFileInputRef}
          type="file"
          accept={`${ACCEPTED_DOCUMENT_TYPES},.html,.htm,.gs,.json`}
          onChange={handleUploadBaselineFile}
          className="hidden"
        />
        {/* Workspace Header */}
        <div className="pb-5 border-b border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-900 dark:text-white">
              CP Center Handout Pipeline
            </h1>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                {docTitle.trim() || 'Untitled Handout'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {yearTag} (v{activeHandoutVersion})
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {estimatedPages} / 50 pages
              </span>
              <span aria-hidden="true">·</span>
              <span>Voice: {selectedVoiceName || 'Zephyr'}</span>
              {changedPageIndices.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-amber-600 dark:text-amber-400">
                    {changedPageIndices.length} changed {changedPageIndices.length === 1 ? 'page' : 'pages'} pending audio
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setShowSavedLibrary((prev) => !prev)}
              className="px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <FolderOpen size={13} className="text-indigo-600 dark:text-indigo-400" />
              <span>Saved Handouts ({savedHandouts.length})</span>
            </button>

            <button
              type="button"
              onClick={() => handleSaveCurrentHandout()}
              disabled={isSavingHandout || !docText.trim()}
              className="px-3.5 py-2 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {isSavingHandout ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
              <span>{isSavingHandout ? 'Saving…' : 'Save Handout'}</span>
            </button>

            {authUser ? (
              <button
                type="button"
                onClick={onSignOut}
                title={`Signed in as ${authUser.email || 'Google user'} (Cloud Sync Active)`}
                className="px-3 py-2 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Cloud size={13} />
                <span className="max-w-[130px] truncate">{authUser.email?.split('@')[0] || 'Synced'}</span>
                <LogOut size={12} className="opacity-70" />
              </button>
            ) : (
              onSignIn && (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="px-3 py-2 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <LogIn size={13} />
                  <span>Sign in to Cloud-Sync</span>
                </button>
              )
            )}

            <button
              type="button"
              onClick={() => void handleOpenSample()}
              className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-600 dark:text-zinc-300 transition-colors whitespace-nowrap"
            >
              Open sample page
            </button>
          </div>
        </div>

        <GeminiKeySettings />

        {(libraryNotice || libraryError || authError) && (
          <div
            className={`rounded-xl border px-4 py-2.5 text-xs flex items-center justify-between gap-3 ${
              libraryError || authError
                ? 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300'
                : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-300'
            }`}
          >
            <span>{libraryError || authError || libraryNotice}</span>
            <button
              type="button"
              onClick={() => {
                setLibraryNotice(null);
                setLibraryError(null);
                onClearAuthError?.();
              }}
              className="text-xs font-semibold underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Saved Handouts & Version History Drawer */}
        {showSavedLibrary && (
          <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-200 dark:border-zinc-800">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                  Saved Handouts Library &amp; Year-over-Year History
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Load any saved handout back with its pages, voice settings, Apps Script/QR config, and saved per-page audio — then upload next year&apos;s update to auto-detect what changed.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={yearTag}
                  onChange={(e) => setYearTag(e.target.value.slice(0, 24))}
                  aria-label="Edition year tag"
                  placeholder="Year (e.g. 2026)"
                  className="w-24 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 text-xs font-mono text-zinc-900 dark:text-white"
                />
                <input
                  ref={staffCopyInputRef}
                  type="file"
                  accept=".zip"
                  onChange={(e) => void handleOpenStaffCopy(e)}
                  aria-label="Staff copy file"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => staffCopyInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 text-xs font-semibold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1"
                >
                  <FolderOpen size={12} />
                  <span>Open staff copy</span>
                </button>
                <button
                  type="button"
                  onClick={handleStartNewHandout}
                  className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 text-xs font-semibold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1"
                >
                  <Plus size={12} />
                  <span>New Handout</span>
                </button>
              </div>
            </div>

            {isLoadingLibrary ? (
              <p className="text-xs text-zinc-500 flex items-center gap-2">
                <Loader2 size={13} className="animate-spin" />
                <span>Loading your saved handouts…</span>
              </p>
            ) : savedHandouts.length === 0 ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 py-3">
                No saved handouts yet. Build your handout below and click <strong>Save Handout</strong> (or copy Code.gs / Index.html in Step 3) — it will be saved here automatically for next year&apos;s updates.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-64 overflow-y-auto custom-scrollbar pr-1">
                {savedHandouts.map((item) => {
                  const isCurrent = item.id === activeHandoutId;
                  return (
                    <div
                      key={item.id}
                      className={`rounded-lg border p-3 flex flex-col justify-between gap-2.5 ${
                        isCurrent
                          ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/20'
                          : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/50'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-zinc-900 dark:text-white line-clamp-1">
                            {item.title}
                          </p>
                          <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400 shrink-0">
                            {item.yearTag || 'Saved'} · v{item.versionNumber}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {item.pages.length} {item.pages.length === 1 ? 'page' : 'pages'} · {item.voiceName} · {item.storageSource === 'cloud' ? 'Cloud' : 'Browser'}
                        </p>
                        {item.changedPageIndices.length > 0 && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                            Last changed: {item.changedPageIndices.map((i) => `Pg ${i + 1}`).join(', ')}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-200/70 dark:border-zinc-800">
                        <button
                          type="button"
                          onClick={() => handleLoadSavedHandout(item)}
                          className="px-2.5 py-1 rounded-md bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white text-[11px] font-semibold"
                        >
                          {isCurrent ? 'Reload Saved' : 'Open & Update'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSavedHandout(item)}
                          aria-label={`Delete ${item.title}`}
                          className="p-1 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {activeRevisions.length > 0 && (
              <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  <History size={13} className="text-indigo-500" />
                  <span>Saved Revisions for &ldquo;{docTitle}&rdquo;</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeRevisions.slice(0, 8).map((rev) => (
                    <div
                      key={rev.id}
                      className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 text-[11px] flex items-center gap-2"
                    >
                      <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                        {rev.yearTag} v{rev.versionNumber}
                      </span>
                      <span className="text-zinc-500">({rev.pages.length}p)</span>
                      <button
                        type="button"
                        onClick={() => handleRestoreRevisionAsBaseline(rev, 'compare')}
                        className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
                      >
                        Diff
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRestoreRevisionAsBaseline(rev, 'restore')}
                        className="text-zinc-600 dark:text-zinc-300 font-medium hover:underline"
                      >
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Clickable 4-Stage Navigation Rail */}
        <div
          role="tablist"
          aria-label="Handout workflow stages"
          className="grid grid-cols-2 lg:grid-cols-4 gap-2.5"
        >
          {stages.map((item) => {
            const isCurrent = activeStage === item.num;
            return (
              <button
                key={item.num}
                type="button"
                role="tab"
                aria-selected={isCurrent}
                onClick={() => goToStage(item.num)}
                className={`text-left rounded-xl border px-4 py-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                  isCurrent
                    ? 'bg-white dark:bg-zinc-900 border-zinc-900 dark:border-indigo-500 shadow-sm'
                    : 'bg-zinc-50/80 dark:bg-zinc-900/40 border-zinc-200 dark:border-zinc-800 hover:bg-white dark:hover:bg-zinc-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-xs font-mono tabular-nums font-semibold ${
                      isCurrent
                        ? 'text-indigo-600 dark:text-indigo-400'
                        : 'text-zinc-400 dark:text-zinc-500'
                    }`}
                  >
                    0{item.num}
                  </span>
                  {item.done && (
                    <CheckCircle2
                      size={14}
                      className="text-emerald-600 dark:text-emerald-400 shrink-0"
                    />
                  )}
                </div>
                <p className="text-sm font-semibold text-zinc-900 dark:text-white mt-1 truncate">
                  {item.title}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                  {item.detail}
                </p>
              </button>
            );
          })}
        </div>

        {/* Focused Two-Column Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Left Main Stage Panel */}
          <div className="lg:col-span-7 xl:col-span-8 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800">
            {/* STAGE 1: Document Source & Translation Coach */}
            {activeStage === 1 && (
              <>
                <div className="p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
                        01. Document Source &amp; Text
                      </h2>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        Import a Google Doc, upload a Word (.docx), Canva PDF, .odt, .rtf, or .txt file (up to 50 pages), or paste text.
                      </p>
                    </div>
                    {detectedSource && (
                      <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                        {detectedSource === 'google-docs'
                          ? 'Google Docs linked'
                          : detectedSource === 'microsoft-onedrive'
                          ? 'OneDrive Word linked'
                          : detectedSource === 'canva'
                          ? 'Canva design linked'
                          : 'Web link ready'}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="handoff-doc-title"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                      >
                        Handout title
                      </label>
                      <input
                        id="handoff-doc-title"
                        type="text"
                        value={docTitle}
                        onChange={(e) => setDocTitle(e.target.value)}
                        maxLength={80}
                        placeholder="e.g. Welcome Guide — Hmong"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 rounded-lg px-3 py-2 text-sm text-zinc-900 dark:text-white border border-zinc-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="handoff-source-link"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                      >
                        Google Docs, OneDrive Word, or Canva link
                      </label>
                      <div className="flex gap-2">
                        <input
                          id="handoff-source-link"
                          type="url"
                          value={sourceLink}
                          onChange={(e) => {
                            setSourceLink(e.target.value);
                            setImportError(null);
                            setImportStatus(null);
                          }}
                          placeholder="https://docs.google.com/document/d/... or canva.com/design/..."
                          className="flex-1 min-w-0 bg-zinc-50 dark:bg-zinc-950 rounded-lg px-3 py-2 text-sm text-zinc-900 dark:text-white border border-zinc-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                        />
                        {detectedSource === 'google-docs' && (
                          <button
                            type="button"
                            onClick={handleImportFromGoogleDoc}
                            disabled={isImportingDoc}
                            className="px-3.5 py-2 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
                          >
                            {isImportingDoc ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <Link2 size={13} />
                            )}
                            <span>{isImportingDoc ? 'Fetching…' : 'Fetch Text'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {detectedSource === 'microsoft-onedrive' && (
                    <p className="text-xs text-zinc-600 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-800/50 rounded-lg px-3.5 py-2.5 border border-zinc-200/80 dark:border-zinc-800">
                      OneDrive / Word links are included in your QR and Apps Script handoff page. Upload your Word <code>.docx</code> or <code>.pdf</code> file below (or paste your text) to translate and record audio.
                    </p>
                  )}

                  {detectedSource === 'canva' && (
                    <p className="text-xs text-zinc-600 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-800/50 rounded-lg px-3.5 py-2.5 border border-zinc-200/80 dark:border-zinc-800">
                      Canva link detected and saved for your handoff page. To translate or record your Canva handout, download it from Canva as <strong>PDF Standard</strong> and click <strong>Upload PDF / Word / .txt</strong> below.
                    </p>
                  )}

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="handoff-doc-text"
                        className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Document text
                      </label>
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
                          {estimatedPages}/50 pages · {docText.length.toLocaleString()} chars
                        </span>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept={ACCEPTED_DOCUMENT_TYPES}
                          onChange={handleUploadTextFile}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={isParsingPdf}
                          className="px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-50 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          {isParsingPdf ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <FileText size={12} />
                          )}
                          <span>{isParsingPdf ? 'Reading file…' : 'Upload PDF / Word / .txt'}</span>
                        </button>
                      </div>
                    </div>
                    <textarea
                      id="handoff-doc-text"
                      value={docText}
                      onChange={(e) => {
                        setDocText(e.target.value);
                        setDocPages([]);
                      }}
                      maxLength={MAX_DOC_CHARS}
                      rows={6}
                      placeholder="Fetched from Google Docs, extracted from a Word (.docx) or PDF file, or pasted directly here…"
                      className="w-full bg-zinc-50 dark:bg-zinc-950 rounded-lg px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 resize-y leading-relaxed"
                    />
                    {importStatus && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1.5 flex items-center gap-1.5">
                        <CheckCircle2 size={13} />
                        <span>{importStatus}</span>
                      </p>
                    )}
                    {docPageImages.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 px-3 py-2 text-xs text-zinc-700 dark:text-zinc-300">
                        <span>
                          <strong>{docPageImages.length}</strong> actual PDF{' '}
                          {docPageImages.length === 1 ? 'page image' : 'page images'} attached for the QR page-turn viewer
                        </span>
                        <button
                          type="button"
                          onClick={() => setDocPageImages([])}
                          className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white underline"
                        >
                          Remove page images
                        </button>
                      </div>
                    )}
                    {importError && (
                      <p className="text-xs text-red-600 dark:text-red-400 mt-1.5 flex items-center gap-1.5">
                        <AlertCircle size={13} />
                        <span>{importError}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Hairline-separated Annual Update & Sentence Diff Finder */}
                <div className="p-5 sm:p-6 space-y-4">
                  <button
                    type="button"
                    onClick={() => setShowAnnualUpdater((prev) => !prev)}
                    className="w-full flex items-center justify-between gap-3 text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Scissors size={17} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <div className="min-w-0">
                        <span className="block text-sm font-semibold text-zinc-900 dark:text-white">
                          Next-Year Update &amp; Sentence Diff Finder
                        </span>
                        <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                          Compare against last year&apos;s handout or Index.html, cut out outdated sentences or add new ones, and flag changed pages for audio editing.
                        </span>
                      </div>
                    </div>
                    {showAnnualUpdater ? (
                      <ChevronUp size={16} className="text-zinc-400 shrink-0" />
                    ) : (
                      <ChevronDown size={16} className="text-zinc-400 shrink-0" />
                    )}
                  </button>

                  {showAnnualUpdater && (
                    <div className="space-y-4 pt-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleSnapshotBaseline}
                          className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                        >
                          <RefreshCw size={12} />
                          <span>Snapshot Current as Last Year</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => baselineFileInputRef.current?.click()}
                          className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 transition-colors"
                        >
                          <Upload size={12} />
                          <span>Load Previous PDF / Word / Index.html</span>
                        </button>
                      </div>

                      {/* Quick Year / Find & Replace Rollover */}
                      <div className="rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-3 space-y-2">
                        <span className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                          Quick Year / Text Update Across All Pages
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={findTerm}
                            onChange={(e) => setFindTerm(e.target.value)}
                            placeholder="Find (e.g. 2026)"
                            aria-label="Find text across pages"
                            className="flex-1 min-w-[120px] bg-white dark:bg-zinc-900 rounded-lg px-2.5 py-1.5 text-xs border border-zinc-200 dark:border-zinc-700"
                          />
                          <ArrowRight size={13} className="text-zinc-400 shrink-0" />
                          <input
                            type="text"
                            value={replaceTerm}
                            onChange={(e) => setReplaceTerm(e.target.value)}
                            placeholder="Replace with (e.g. 2027)"
                            aria-label="Replace with text across pages"
                            className="flex-1 min-w-[120px] bg-white dark:bg-zinc-900 rounded-lg px-2.5 py-1.5 text-xs border border-zinc-200 dark:border-zinc-700"
                          />
                          <button
                            type="button"
                            onClick={handleQuickFindReplaceUpdate}
                            className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-100 text-xs font-semibold text-zinc-800 dark:text-zinc-100 whitespace-nowrap"
                          >
                            Update Year / Text
                          </button>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="baseline-compare-text"
                          className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                        >
                          Last year&apos;s version (or paste old Index.html / Code.gs / document text)
                        </label>
                        <textarea
                          id="baseline-compare-text"
                          value={baselineInputText}
                          onChange={(e) => handleLoadBaselineTextOrHtml(e.target.value)}
                          rows={3}
                          placeholder="Paste last year's text, Index.html, or Code.gs here — then upload or edit next year's document above to see exact changed sentences per page…"
                          className="w-full bg-zinc-50 dark:bg-zinc-950 rounded-lg px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 resize-y"
                        />
                      </div>

                      {updaterStatus && (
                        <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                          <CheckCircle2 size={13} className="shrink-0" />
                          <span>{updaterStatus}</span>
                        </p>
                      )}
                      {updaterError && (
                        <p className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1.5">
                          <AlertCircle size={13} className="shrink-0" />
                          <span>{updaterError}</span>
                        </p>
                      )}

                      {pageDiffSummaries.length > 0 && (() => {
                        const changedPages = pageDiffSummaries.filter((p) => p.hasChanges);
                        const displayed = diffChangedOnly ? changedPages : pageDiffSummaries;
                        return (
                          <div className="space-y-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-zinc-900 dark:text-white">
                                {changedPages.length > 0
                                  ? `Changed Pages: ${changedPages.map((p) => `Page ${p.pageIndex + 1}`).join(', ')}`
                                  : 'No sentence differences between baseline and current document.'}
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setDiffChangedOnly((prev) => !prev)}
                                  className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                                >
                                  {diffChangedOnly ? 'Show All Pages' : 'Changed Pages Only'}
                                </button>
                                {changedPages.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={handleApplyDiffUpdates}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1"
                                  >
                                    <Check size={12} />
                                    <span>Apply Chosen Cuts &amp; Additions</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="max-h-72 overflow-y-auto custom-scrollbar space-y-2.5 pr-1">
                              {displayed.map((pageSummary) => (
                                <div
                                  key={pageSummary.pageIndex}
                                  className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950 p-3 space-y-2 text-xs"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-zinc-900 dark:text-white">
                                      Page {pageSummary.pageIndex + 1}
                                    </span>
                                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                      {pageSummary.removedCount} removed · {pageSummary.addedCount} added · {pageSummary.modifiedCount} modified
                                    </span>
                                  </div>
                                  {pageSummary.ops
                                    .filter((op) => op.type !== 'same')
                                    .map((op) => {
                                      const decKey = `${pageSummary.pageIndex}:${op.id}`;
                                      const currentDecision = diffDecisions[decKey] || 'accept';
                                      return (
                                        <div
                                          key={op.id}
                                          className={`rounded-md p-2 border space-y-1.5 ${
                                            op.type === 'removed'
                                              ? 'bg-red-50/70 dark:bg-red-950/25 border-red-200 dark:border-red-900/50'
                                              : op.type === 'added'
                                              ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900/50'
                                              : 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-900/50'
                                          }`}
                                        >
                                          {op.oldSentence && (
                                            <p
                                              className={
                                                currentDecision === 'accept'
                                                  ? 'line-through text-red-700 dark:text-red-300'
                                                  : 'text-zinc-800 dark:text-zinc-200'
                                              }
                                            >
                                              {op.oldSentence}
                                            </p>
                                          )}
                                          {op.newSentence && (
                                            <p
                                              className={
                                                currentDecision === 'accept'
                                                  ? 'text-emerald-800 dark:text-emerald-300 font-medium'
                                                  : 'line-through text-zinc-400'
                                              }
                                            >
                                              {op.newSentence}
                                            </p>
                                          )}
                                          <div className="flex items-center gap-1.5">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setDiffDecisions((prev) => ({
                                                  ...prev,
                                                  [decKey]: 'accept',
                                                }))
                                              }
                                              className={`px-2 py-0.5 rounded text-[11px] font-semibold inline-flex items-center gap-1 ${
                                                currentDecision === 'accept'
                                                  ? 'bg-zinc-900 dark:bg-indigo-600 text-white'
                                                  : 'bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                                              }`}
                                            >
                                              {op.type === 'removed' ? <Scissors size={10} /> : <Plus size={10} />}
                                              <span>
                                                {op.type === 'removed'
                                                  ? 'Cut Sentence'
                                                  : op.type === 'added'
                                                  ? 'Add Sentence'
                                                  : 'Use Updated'}
                                              </span>
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setDiffDecisions((prev) => ({
                                                  ...prev,
                                                  [decKey]: 'keep-old',
                                                }))
                                              }
                                              className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                                currentDecision === 'keep-old'
                                                  ? 'bg-zinc-900 dark:bg-indigo-600 text-white'
                                                  : 'bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                                              }`}
                                            >
                                              {op.type === 'added' ? 'Skip' : 'Keep Old'}
                                            </button>
                                          </div>
                                        </div>
                                      );
                                    })}
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>

                {/* Hairline-separated Translation, Grammar & Legal Clarity Coach */}
                <div className="p-5 sm:p-6 space-y-4">
                  <button
                    type="button"
                    onClick={() => setShowCoach((prev) => !prev)}
                    className="w-full flex items-center justify-between gap-3 text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Languages size={17} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <div className="min-w-0">
                        <span className="block text-sm font-semibold text-zinc-900 dark:text-white">
                          Translation, Grammar &amp; Legal Clarity Check
                        </span>
                        <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                          Run offline dictionary checks (0 API calls) or full Gemini review for legal accuracy.
                        </span>
                      </div>
                    </div>
                    {showCoach ? (
                      <ChevronUp size={16} className="text-zinc-400 shrink-0" />
                    ) : (
                      <ChevronDown size={16} className="text-zinc-400 shrink-0" />
                    )}
                  </button>

                  {showCoach && (
                    <div className="space-y-4 pt-2">
                      {/* Engine Switcher */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setCoachEngine('offline')}
                          className={`px-3 py-2 rounded-md text-xs font-semibold transition-colors ${
                            coachEngine === 'offline'
                              ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                          }`}
                        >
                          Offline / Browser Free (0 API Calls)
                        </button>
                        <button
                          type="button"
                          onClick={() => setCoachEngine('gemini')}
                          className={`px-3 py-2 rounded-md text-xs font-semibold transition-colors ${
                            coachEngine === 'gemini'
                              ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                          }`}
                        >
                          Gemini AI Coach (Full Handbooks)
                        </button>
                      </div>

                      {coachEngine === 'offline' && (
                        <p className="text-xs text-zinc-600 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-800/50 rounded-lg px-3.5 py-2.5 border border-zinc-200/80 dark:border-zinc-800 leading-relaxed">
                          {getBrowserTranslatorApi() && supportsBrowserOnDeviceLanguage(coachTargetLang)
                            ? 'Your browser supports built-in on-device translation for this language — runs locally with zero API calls, backed by the embedded CP Center glossary.'
                            : coachTargetLang === 'hmn-white' || coachTargetLang === 'hmn-green'
                            ? 'Browser on-device translators do not cover Hmong yet — uses our embedded White & Green Hmong RPA dictionary (+ any custom CSV/JSON terms you import) with zero API calls.'
                            : 'Runs locally with the embedded CP Center & Handbook dictionary (0 API calls). Desktop Chrome 138+ also translates supported sentences on-device.'}
                        </p>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label
                            htmlFor="coach-doc-type"
                            className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                          >
                            Document type
                          </label>
                          <select
                            id="coach-doc-type"
                            value={coachDocType}
                            onChange={(e) => setCoachDocType(e.target.value)}
                            className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 rounded-lg px-3 py-2 text-xs font-medium"
                          >
                            <option value="Employee Handbook">Employee Handbook</option>
                            <option value="CP Center Client Handout">CP Center Client Handout</option>
                            <option value="Intake / Consent Form">Intake / Consent Form</option>
                            <option value="Schedule & Policy Notice">Schedule &amp; Policy Notice</option>
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="coach-target-lang"
                            className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                          >
                            Target language
                          </label>
                          <select
                            id="coach-target-lang"
                            value={coachTargetLang}
                            onChange={(e) =>
                              setCoachTargetLang(e.target.value as Exclude<DocumentLanguage, 'auto'>)
                            }
                            className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 rounded-lg px-3 py-2 text-xs font-medium"
                          >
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
                      </div>

                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                          <label
                            htmlFor="coach-existing-draft"
                            className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                          >
                            Already-translated draft to check (optional)
                          </label>
                          <div>
                            <input
                              ref={draftFileInputRef}
                              type="file"
                              accept={ACCEPTED_DOCUMENT_TYPES}
                              onChange={handleUploadDraftFile}
                              className="hidden"
                            />
                            <button
                              type="button"
                              onClick={() => draftFileInputRef.current?.click()}
                              className="px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 transition-colors"
                            >
                              Upload Draft PDF / Word / .txt
                            </button>
                          </div>
                        </div>
                        <textarea
                          id="coach-existing-draft"
                          value={existingDraftText}
                          onChange={(e) => setExistingDraftText(e.target.value)}
                          maxLength={MAX_DOC_CHARS}
                          rows={3}
                          placeholder="Optional: Paste an existing translation to compare against the original text, or leave blank to translate fresh."
                          className="w-full bg-zinc-50 dark:bg-zinc-950 rounded-lg px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 resize-y"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                          <Info size={13} className="text-indigo-500 shrink-0" />
                          <span>
                            {coachProgress
                              ? coachProgress
                              : coachEngine === 'offline'
                              ? 'Runs local grammar, legal-clarity, and cultural checks.'
                              : 'Adapts grammar, legal terms, and cultural meaning.'}
                          </span>
                        </span>
                        <div className="flex items-center gap-2">
                          {isCoaching && (
                            <button
                              type="button"
                              onClick={handleStopCoaching}
                              className="px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 transition-colors"
                            >
                              Stop
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={handleRunTranslationCoach}
                            disabled={isCoaching || !docText.trim()}
                            className="px-4 py-2 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            {isCoaching ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <Sparkles size={13} />
                            )}
                            <span>
                              {isCoaching
                                ? 'Checking…'
                                : coachEngine === 'offline'
                                ? 'Translate / Check Offline'
                                : existingDraftText.trim()
                                ? 'Review Draft & Coach'
                                : 'Translate & Coach'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* Embedded Offline Dictionary & Custom Glossary Drawer */}
                      <div className="pt-3 border-t border-zinc-200/80 dark:border-zinc-800">
                        <button
                          type="button"
                          onClick={() => setShowOfflineDict((prev) => !prev)}
                          className="w-full py-1.5 flex items-center justify-between gap-2 text-left text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:text-zinc-900 dark:hover:text-white transition-colors"
                        >
                          <span className="flex items-center gap-2">
                            <BookOpen size={14} className="text-indigo-500 dark:text-indigo-400" />
                            <span>
                              Embedded Offline Dictionary ({searchOfflineGlossary('', customGlossary).length} phrases)
                            </span>
                          </span>
                          {showOfflineDict ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>

                        {showOfflineDict && (
                          <div className="mt-2.5 space-y-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="relative flex-1 min-w-[180px]">
                                <Search
                                  size={13}
                                  className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
                                />
                                <input
                                  type="text"
                                  value={dictSearch}
                                  onChange={(e) => setDictSearch(e.target.value)}
                                  placeholder="Look up word (e.g. paycheck, sick leave, Hmong, Swahili)…"
                                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100"
                                />
                              </div>

                              <input
                                ref={glossaryFileInputRef}
                                type="file"
                                accept=".csv,.tsv,.json,.txt"
                                onChange={handleUploadGlossaryFile}
                                className="hidden"
                              />
                              <button
                                type="button"
                                onClick={() => glossaryFileInputRef.current?.click()}
                                className="px-3 py-1.5 rounded-lg bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 transition-colors whitespace-nowrap"
                              >
                                Import CSV / JSON
                              </button>
                              {customGlossary.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setCustomGlossary([])}
                                  className="p-1.5 rounded-lg text-zinc-400 hover:text-red-500 transition-colors"
                                  title="Clear imported custom dictionary entries"
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </div>

                            <div className="max-h-48 overflow-y-auto custom-scrollbar divide-y divide-zinc-200/70 dark:divide-zinc-800 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/50">
                              {searchOfflineGlossary(dictSearch, customGlossary).map((entry) => {
                                const targetTerm = getGlossaryTranslationForLang(entry, coachTargetLang);
                                return (
                                  <div
                                    key={entry.id}
                                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                                  >
                                    <div className="min-w-0">
                                      <span className="font-medium text-zinc-900 dark:text-white">
                                        {entry.en}
                                      </span>
                                      <span className="mx-1.5 text-zinc-400">&rarr;</span>
                                      <span className="text-indigo-700 dark:text-indigo-300 font-medium">
                                        {targetTerm}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void copyTextSafely(targetTerm);
                                      }}
                                      className="px-2 py-0.5 rounded bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 shrink-0"
                                    >
                                      Copy
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>

                      {coachError && (
                        <p className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1.5">
                          <AlertCircle size={13} className="shrink-0" />
                          <span>{coachError}</span>
                        </p>
                      )}

                      {coachResult && (() => {
                        const flaggedEntries = coachResult.changeNotes
                          .map((note, index) => ({ note, index }))
                          .filter((entry) => entry.note.status !== 'auto-fixed');
                        const autoFixedEntries = coachResult.changeNotes
                          .map((note, index) => ({ note, index }))
                          .filter((entry) => entry.note.status === 'auto-fixed');

                        return (
                          <div className="space-y-4 pt-4 border-t border-zinc-200 dark:border-zinc-800">
                            <div className="rounded-lg bg-zinc-50 dark:bg-zinc-950 p-3.5 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-zinc-900 dark:text-white">
                                  Coach Summary · {coachResult.detectedSourceLanguage}
                                </span>
                                <div className="flex items-center gap-3 text-xs tabular-nums">
                                  {autoFixedEntries.length > 0 && (
                                    <span className="font-medium text-emerald-700 dark:text-emerald-400">
                                      {autoFixedEntries.length} Auto-Fixed
                                    </span>
                                  )}
                                  {flaggedEntries.length > 0 && (
                                    <span className="font-medium text-amber-700 dark:text-amber-300">
                                      {flaggedEntries.length} Needs Check
                                    </span>
                                  )}
                                </div>
                              </div>
                              <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                                {coachResult.overallSummary}
                              </p>
                              {coachResult.ttsReadabilityTip && (
                                <p className="text-xs text-zinc-500 dark:text-zinc-400 pt-1">
                                  <strong>Voice tip:</strong> {coachResult.ttsReadabilityTip}
                                </p>
                              )}
                            </div>

                            {flaggedEntries.length > 0 && (
                              <div className="space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                                    <AlertTriangle size={13} />
                                    <span>
                                      Flagged Spots — Please Run a Check ({flaggedEntries.length})
                                    </span>
                                  </p>
                                  <div className="flex items-center gap-2">
                                    {isCheckingAllNotes ? (
                                      <>
                                        <span className="text-xs font-medium text-amber-700 dark:text-amber-300 inline-flex items-center gap-1.5 tabular-nums">
                                          <Loader2 size={12} className="animate-spin" />
                                          <span>{checkAllProgress || 'Checking all…'}</span>
                                        </span>
                                        <button
                                          type="button"
                                          onClick={handleStopAllSpotChecks}
                                          className="px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-700 bg-white dark:bg-zinc-900 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-amber-800 dark:text-amber-200 text-xs font-semibold transition-colors whitespace-nowrap"
                                        >
                                          Stop
                                        </button>
                                      </>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={handleRunAllSpotChecks}
                                        disabled={checkingNoteIndex !== null}
                                        className="px-3 py-1 rounded-md bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                      >
                                        <Sparkles size={12} />
                                        <span>Run All Checks ({flaggedEntries.length})</span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                                <div className="max-h-60 overflow-y-auto custom-scrollbar space-y-2 pr-1">
                                  {flaggedEntries.map(({ note, index }) => (
                                    <div
                                      key={index}
                                      className="rounded-lg bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/70 p-3 text-xs space-y-1.5"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="font-semibold text-amber-900 dark:text-amber-300">
                                          {note.issueType}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => handleRunSpotCheck(index)}
                                          disabled={checkingNoteIndex !== null || isCheckingAllNotes}
                                          className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                                        >
                                          {checkingNoteIndex === index ? (
                                            <Loader2 size={11} className="animate-spin" />
                                          ) : (
                                            <Sparkles size={11} />
                                          )}
                                          <span>
                                            {checkingNoteIndex === index ? 'Checking…' : 'Run Check'}
                                          </span>
                                        </button>
                                      </div>
                                      {note.originalOrDraft && (
                                        <p className="text-zinc-700 dark:text-zinc-200">
                                          <strong>Highlighted spot:</strong>{' '}
                                          <span className="bg-amber-200/80 dark:bg-amber-500/30 px-1 rounded">
                                            {note.originalOrDraft}
                                          </span>
                                        </p>
                                      )}
                                      {note.suggestedFix && (
                                        <p className="text-emerald-700 dark:text-emerald-300">
                                          <strong>Suggestion:</strong> {note.suggestedFix}
                                        </p>
                                      )}
                                      <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">
                                        {note.reason}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {autoFixedEntries.length > 0 && (
                              <div className="space-y-2">
                                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                                  <Wrench size={13} />
                                  <span>Auto-Fixed ({autoFixedEntries.length})</span>
                                </p>
                                <div className="max-h-40 overflow-y-auto custom-scrollbar space-y-1.5 pr-1">
                                  {autoFixedEntries.map(({ note, index }) => (
                                    <div
                                      key={index}
                                      className="rounded-lg bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/50 px-3 py-2 text-xs space-y-0.5"
                                    >
                                      <span className="block font-semibold text-emerald-800 dark:text-emerald-300">
                                        {note.issueType}
                                      </span>
                                      {(note.originalOrDraft || note.suggestedFix) && (
                                        <p className="text-zinc-700 dark:text-zinc-200">
                                          {note.originalOrDraft && (
                                            <span className="line-through text-zinc-400 dark:text-zinc-500 mr-1.5">
                                              {note.originalOrDraft}
                                            </span>
                                          )}
                                          {note.suggestedFix && (
                                            <span className="font-medium text-emerald-700 dark:text-emerald-300">
                                              &rarr; {note.suggestedFix}
                                            </span>
                                          )}
                                        </p>
                                      )}
                                      <p className="text-zinc-600 dark:text-zinc-300 leading-snug">
                                        {note.reason}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                                  Coached translation output
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setIsEditingCoachOutput((prev) => !prev)}
                                    className="px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 transition-colors"
                                  >
                                    <Pencil size={11} />
                                    <span>
                                      {isEditingCoachOutput ? 'Highlight View' : 'Edit Text'}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleCopyCoachTranslation}
                                    className="px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 transition-colors"
                                  >
                                    {copiedCoachText ? (
                                      <Check size={11} className="text-emerald-500" />
                                    ) : (
                                      <Copy size={11} />
                                    )}
                                    <span>{copiedCoachText ? 'Copied' : 'Copy'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleApplyCoachTranslation}
                                    className="px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                                  >
                                    <CheckCircle2 size={12} />
                                    <span>
                                      {appliedCoachNotice
                                        ? 'Applied!'
                                        : 'Use for Voice & Script'}
                                    </span>
                                  </button>
                                </div>
                              </div>

                              {isEditingCoachOutput ? (
                                <textarea
                                  value={coachResult.improvedTranslation}
                                  onChange={(e) =>
                                    setCoachResult((prev) =>
                                      prev ? { ...prev, improvedTranslation: e.target.value } : prev
                                    )
                                  }
                                  rows={6}
                                  className="w-full rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 p-3 text-xs text-zinc-800 dark:text-zinc-200 leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                                />
                              ) : (
                                <div className="max-h-52 overflow-y-auto custom-scrollbar rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-3 text-xs text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap leading-relaxed">
                                  {renderHighlightedTranslation(
                                    coachResult.improvedTranslation,
                                    flaggedEntries.map((e) => e.note)
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>

                <div className="px-5 sm:px-6 py-4 bg-zinc-50/70 dark:bg-zinc-950/50 flex items-center justify-end rounded-b-xl">
                  <button
                    type="button"
                    onClick={() => goToStage(2)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                  >
                    <span>
                      {changedPageIndices.length > 0
                        ? `Next: Auto-Update Audio (${changedPageIndices.length} Changed ${changedPageIndices.length === 1 ? 'Page' : 'Pages'})`
                        : 'Next: Voice & WAV Audio'}
                    </span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              </>
            )}

            {/* STAGE 2: Voice Recording & WAV Export */}
            {activeStage === 2 && (
              <>
                <div className="p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
                        02. Choose Voice &amp; Download WAV
                      </h2>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        Listen to voices, audition your handout text, then click Accept &amp; Download WAV.
                      </p>
                    </div>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                      <Volume2 size={14} />
                      <span className="tabular-nums">{estimatedPages} / 50 pages queued</span>
                    </span>
                  </div>

                  {!docText.trim() && (
                    <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-3">
                      <span>No document text added yet. Add text in Step 1 before generating audio.</span>
                      <button
                        type="button"
                        onClick={() => goToStage(1)}
                        className="font-semibold underline whitespace-nowrap"
                      >
                        Go to Step 1
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="handoff-personal-voice"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                      >
                        Saved voice profile
                      </label>
                      <select
                        id="handoff-personal-voice"
                        value={selectedPersonalId}
                        onChange={(e) => handleSelectPersonalVoice(e.target.value)}
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      >
                        <option value="">
                          {personalVoices.length > 0
                            ? 'Custom / Google voice selection'
                            : 'No saved profiles yet (using Google voices)'}
                        </option>
                        {personalVoices.map((pv) => (
                          <option key={pv.id} value={pv.id}>
                            {pv.name} ({pv.baseVoice})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="handoff-language"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                      >
                        Document spoken language
                      </label>
                      <select
                        id="handoff-language"
                        value={language}
                        onChange={(e) => setLanguage(e.target.value as DocumentLanguage)}
                        className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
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
                  </div>

                  <AiTtsPreview
                    text={docText}
                    voices={allVoices}
                    allVoices={allVoices}
                    selectedVoiceName={selectedVoiceName}
                    onSelectVoice={setSelectedVoiceName}
                    styleDirection={styleDirection}
                    language={language}
                    hmongPhoneticAssist={true}
                    eq={eq}
                    onEqChange={setEq}
                    onStyleDirectionChange={setStyleDirection}
                    pages={effectiveDocPages}
                    changedPageIndices={changedPageIndices}
                    onUpdatePageText={handleUpdateSinglePageText}
                    handoutId={activeHandoutId}
                    onAudioSavedToVault={() => {
                      setLiveAudioReady(true);
                    }}
                    onChangedPagesAudioUpdated={(updatedPages) => {
                      const remaining = changedPageIndices.filter(
                        (idx) => !updatedPages.includes(idx)
                      );
                      setChangedPageIndices(remaining);
                      setLiveAudioReady(true);
                      void handleSaveCurrentHandout({
                        silent: true,
                        overrideChanged: remaining,
                        summary: `Updated audio for ${updatedPages
                          .map((i) => `Page ${i + 1}`)
                          .join(', ')} (${yearTag})`,
                      });
                    }}
                  />
                </div>

                <div className="px-5 sm:px-6 py-4 bg-zinc-50/70 dark:bg-zinc-950/50 flex items-center justify-between gap-3 rounded-b-xl">
                  <button
                    type="button"
                    onClick={() => goToStage(1)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-200 transition-colors"
                  >
                    <ArrowLeft size={14} />
                    <span>Back</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => goToStage(3)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                  >
                    <span>Next: Live Reader Page</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              </>
            )}

            {/* STAGE 3: Standalone HTML Web Page, Built-In Live Reader & Optional Apps Script */}
            {activeStage === 3 && (
              <>
                <div className="p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
                        03. Ready-to-Host HTML Reader Page
                      </h2>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        Auto-built as a single standalone <code>.html</code> web page that works on any phone or computer from the CP website — no Google Drive or Apps Script needed.
                      </p>
                    </div>
                    <div className="inline-flex items-center p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setStep3Mode('html')}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                          step3Mode === 'html'
                            ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                            : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        <FileText size={13} />
                        <span>Standalone HTML</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep3Mode('live')}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                          step3Mode === 'live'
                            ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                            : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        <Globe size={13} />
                        <span>App Live Link</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep3Mode('gas')}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                          step3Mode === 'gas'
                            ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                            : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        <Code2 size={13} />
                        <span>Advanced: Apps Script</span>
                      </button>
                    </div>
                  </div>

                  {/* Client Language Chooser Configuration (applies to Standalone HTML, Live Reader & Apps Script) */}
                  <div className="rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="webapp-show-lang-picker"
                        className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-white cursor-pointer"
                      >
                        <input
                          id="webapp-show-lang-picker"
                          type="checkbox"
                          checked={webappShowLangPicker}
                          onChange={(e) => setWebappShowLangPicker(e.target.checked)}
                          className="rounded border-zinc-300 dark:border-zinc-700 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span>Ask clients to choose a language to read &amp; listen when they open the QR link</span>
                      </label>
                      <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                        {webappFeaturedLangs.length} featured · 27 total
                      </span>
                    </div>

                    {webappShowLangPicker && (
                      <div className="space-y-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                        <p className="text-xs text-zinc-600 dark:text-zinc-400">
                          Featured quick-pick buttons shown first on the QR page (all 27 languages stay available in the <strong>More languages…</strong> dropdown):
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {WEBAPP_QUICK_TOGGLE_LANGS.map((code) => {
                            const opt = DOCUMENT_LANGUAGES.find((l) => l.value === code);
                            if (!opt) return null;
                            const isSelected = webappFeaturedLangs.includes(code);
                            const isBundled = Boolean(bundledTranslations[code]);
                            return (
                              <button
                                key={code}
                                type="button"
                                onClick={() => toggleWebappFeaturedLang(code)}
                                aria-pressed={isSelected}
                                className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                                  isSelected
                                    ? 'bg-zinc-900 dark:bg-indigo-600 border-zinc-900 dark:border-indigo-500 text-white'
                                    : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-zinc-500'
                                }`}
                              >
                                {opt.label.split(' (')[0]}
                                {isBundled ? ' ✓' : ''}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* STEP 3: Highlight Different English Sentences -> Tag -> Translate -> Thread into Updated Document */}
                  {docText.trim() && (
                    <div className="rounded-xl border border-amber-200/90 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/15 p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Tag size={14} className="text-amber-700 dark:text-amber-400 shrink-0" />
                            <h3 className="text-xs font-semibold text-zinc-900 dark:text-white">
                              Changed English Sentences — Tag, Translate &amp; Thread into Updated Document
                            </h3>
                            {taggedSentenceChanges.length > 0 && (
                              <span className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-amber-200/80 dark:bg-amber-900/60 text-amber-950 dark:text-amber-100 tabular-nums">
                                {selectedTaggedChanges.length}/{taggedSentenceChanges.length} tagged
                              </span>
                            )}
                            {taggedSentenceChanges.length > 0 &&
                              targetThreadingLangs.length > 0 &&
                              targetThreadingLangs.every((l) => threadedLangCodes.includes(l)) && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200">
                                  <CheckCircle2 size={11} />
                                  Threaded into updated document
                                </span>
                              )}
                          </div>
                          <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                            Different English sentences are highlighted automatically. Tag the ones you want updated, translate only those sentences, and thread them directly into the updated <code>.html</code> document while keeping unchanged translations intact.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => baselineFileInputRef.current?.click()}
                            className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                          >
                            <Upload size={11} />
                            <span>
                              {baselinePages.length > 0
                                ? 'Change Previous .html / Doc'
                                : 'Load Previous .html / Doc'}
                            </span>
                          </button>
                          {baselinePages.length === 0 && (
                            <button
                              type="button"
                              onClick={handleSnapshotBaseline}
                              className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                            >
                              <History size={11} />
                              <span>Snapshot Current as Baseline</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {baselinePages.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-amber-300/80 dark:border-amber-800/70 bg-white/80 dark:bg-zinc-900/60 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs text-zinc-700 dark:text-zinc-300">
                            Load last year&apos;s standalone <code>.html</code> (or Word/PDF) to highlight every changed English sentence automatically and preserve last year&apos;s untouched translations when threading.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setShowAnnualUpdater(true);
                              goToStage(1);
                            }}
                            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
                          >
                            Open Annual Updater in Step 1 →
                          </button>
                        </div>
                      ) : taggedSentenceChanges.length === 0 ? (
                        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/25 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs text-emerald-900 dark:text-emerald-200">
                            <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>
                              All English sentences match your loaded previous version — no sentence differences to tag or re-translate right now.
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => goToStage(1)}
                            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
                          >
                            Edit English Text in Step 1
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {Object.keys(baselineBundledTranslations).length > 0 && (
                            <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 px-3 py-2 text-[11px] text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                              <CheckCircle2 size={12} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span>
                                Preserved previous translations for{' '}
                                <strong>
                                  {Object.keys(baselineBundledTranslations)
                                    .map(
                                      (code) =>
                                        DOCUMENT_LANGUAGES.find((l) => l.value === code)?.label.split(
                                          ' ('
                                        )[0] || code.toUpperCase()
                                    )
                                    .join(', ')}
                                </strong>{' '}
                                — threading will replace only the tagged sentences below and leave every unchanged sentence intact.
                              </span>
                            </div>
                          )}

                          {/* Action Bar: Translate Tagged & Thread into Updated Document */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleTranslateAndThreadTaggedChanges()}
                                disabled={
                                  isThreadingTranslations || selectedTaggedChanges.length === 0
                                }
                                className="px-3.5 py-2 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                              >
                                {isThreadingTranslations ? (
                                  <Loader2 size={13} className="animate-spin" />
                                ) : (
                                  <Languages size={13} />
                                )}
                                <span>
                                  {isThreadingTranslations
                                    ? 'Translating & Threading…'
                                    : `Translate ${selectedTaggedChanges.length} Tagged ${
                                        selectedTaggedChanges.length === 1
                                          ? 'Sentence'
                                          : 'Sentences'
                                      } & Thread into Updated Document`}
                                </span>
                              </button>

                              {targetThreadingLangs.length > 1 && (
                                <select
                                  aria-label="Filter threaded translation preview by language"
                                  value={activeTagLangFilter}
                                  onChange={(e) =>
                                    setActiveTagLangFilter(
                                      e.target.value as 'all' | Exclude<DocumentLanguage, 'auto'>
                                    )
                                  }
                                  className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200"
                                >
                                  <option value="all">
                                    Show all {targetThreadingLangs.length} languages
                                  </option>
                                  {targetThreadingLangs.map((code) => {
                                    const label =
                                      DOCUMENT_LANGUAGES.find((l) => l.value === code)?.label.split(
                                        ' ('
                                      )[0] || code;
                                    return (
                                      <option key={code} value={code}>
                                        {label}
                                      </option>
                                    );
                                  })}
                                </select>
                              )}
                            </div>

                            {/* Per-language threaded badges */}
                            <div className="flex flex-wrap items-center gap-1.5">
                              {targetThreadingLangs.map((code) => {
                                const label =
                                  DOCUMENT_LANGUAGES.find((l) => l.value === code)?.label.split(
                                    ' ('
                                  )[0] || code;
                                const isThreaded = threadedLangCodes.includes(code);
                                return (
                                  <span
                                    key={code}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border ${
                                      isThreaded
                                        ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
                                        : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400'
                                    }`}
                                  >
                                    {isThreaded && <Check size={10} />}
                                    <span>{label}</span>
                                  </span>
                                );
                              })}
                            </div>
                          </div>

                          {threadProgress && (
                            <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                              {threadProgress}
                            </p>
                          )}
                          {threadError && (
                            <p className="text-xs font-medium text-red-700 dark:text-red-300">
                              {threadError}
                            </p>
                          )}

                          {/* Highlighted & Tagged Changed English Sentence Cards */}
                          <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                            {taggedSentenceChanges.map((change) => {
                              const tagged = isChangeTagged(change);
                              const category = getChangeCategory(change);
                              const previewLangs =
                                activeTagLangFilter === 'all'
                                  ? targetThreadingLangs
                                  : targetThreadingLangs.filter((l) => l === activeTagLangFilter);

                              return (
                                <div
                                  key={change.key}
                                  className={`rounded-lg border p-3 space-y-2 transition-colors ${
                                    tagged
                                      ? 'border-amber-200 dark:border-amber-800/70 bg-white dark:bg-zinc-900'
                                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/40 opacity-65'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                        <input
                                          type="checkbox"
                                          checked={tagged}
                                          onChange={() => toggleSentenceTag(change)}
                                          className="rounded border-zinc-300 dark:border-zinc-600 text-indigo-600 focus:ring-indigo-500"
                                        />
                                        <span className="px-1.5 py-0.5 rounded bg-zinc-900 dark:bg-amber-500/20 text-white dark:text-amber-200 font-mono text-[11px] font-semibold">
                                          {change.tagId}
                                        </span>
                                      </label>
                                      <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                                        Page {change.pageIndex + 1}
                                      </span>
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide ${
                                          change.type === 'added'
                                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                                            : change.type === 'removed'
                                            ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200'
                                            : 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200'
                                        }`}
                                      >
                                        {change.type}
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-1.5">
                                      <label
                                        htmlFor={`tag-cat-${change.key}`}
                                        className="text-[11px] text-zinc-500 dark:text-zinc-400"
                                      >
                                        Tag:
                                      </label>
                                      <select
                                        id={`tag-cat-${change.key}`}
                                        value={category}
                                        onChange={(e) =>
                                          updateSentenceTagCategory(
                                            change,
                                            e.target.value as SentenceTagCategory
                                          )
                                        }
                                        className="bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 rounded px-2 py-0.5 text-[11px] font-medium text-zinc-800 dark:text-zinc-200"
                                      >
                                        {SENTENCE_TAG_CATEGORIES.map((cat) => (
                                          <option key={cat} value={cat}>
                                            {cat}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  </div>

                                  {/* Highlighted Different English Sentence */}
                                  {renderHighlightedEnglishSentence(change)}

                                  {/* Inline Translated & Threaded Sentences per Language */}
                                  {tagged &&
                                    change.type !== 'removed' &&
                                    previewLangs.some(
                                      (code) => taggedTranslationsByLang[code]?.[change.key]
                                    ) && (
                                      <div className="pt-1.5 border-t border-zinc-100 dark:border-zinc-800 space-y-1.5">
                                        {previewLangs.map((code) => {
                                          const translatedVal =
                                            taggedTranslationsByLang[code]?.[change.key];
                                          if (!translatedVal) return null;
                                          const langLabel =
                                            DOCUMENT_LANGUAGES.find(
                                              (l) => l.value === code
                                            )?.label.split(' (')[0] || code;
                                          return (
                                            <div
                                              key={code}
                                              className="flex flex-col sm:flex-row sm:items-center gap-1.5"
                                            >
                                              <span className="shrink-0 w-24 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                                                <Check size={10} />
                                                {langLabel}
                                              </span>
                                              <input
                                                type="text"
                                                value={translatedVal}
                                                onChange={(e) =>
                                                  handleUpdateAndReThreadSentence(
                                                    code,
                                                    change,
                                                    e.target.value
                                                  )
                                                }
                                                aria-label={`${langLabel} threaded translation for ${change.tagId}`}
                                                className="flex-1 min-w-0 bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-900/60 rounded px-2 py-1 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                                              />
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {step3Mode === 'html' ? (
                    <div className="space-y-4">
                      {!docText.trim() ? (
                        <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-950/60 p-6 text-center space-y-2">
                          <BookOpen size={24} className="mx-auto text-zinc-400" />
                          <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                            Add or upload a document in Step 1 to auto-build your standalone HTML page
                          </p>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400">
                            As soon as a document is loaded, a single self-contained <code>.html</code> file is built automatically so anyone on a phone or computer can read, switch languages, and listen straight from the CP website.
                          </p>
                          <button
                            type="button"
                            onClick={() => goToStage(1)}
                            className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
                          >
                            <ArrowLeft size={13} />
                            <span>Go to Step 1</span>
                          </button>
                        </div>
                      ) : (
                        <>
                          {/* Ready-to-Host Standalone HTML Banner & Actions */}
                          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/25 p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                                  <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  <span>
                                    1. Translate · <code className="font-mono">{standaloneFilename}</code>
                                    {standaloneHtmlSizeLabel ? ` (${standaloneHtmlSizeLabel})` : ''}
                                  </span>
                                </div>
                                <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
                                  Translates every language chosen above. Text that was translated before is reused, so nothing is paid for twice.
                                </p>
                              </div>

                            </div>

                            {/* Bundle Featured Languages + Studio WAV Audio Embed Options */}
                            <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-emerald-200/80 dark:border-emerald-900/60">
                              <div className="flex flex-wrap items-center gap-3">
                                <button
                                  type="button"
                                  onClick={handleBundleFeaturedLanguages}
                                  disabled={isBundlingTranslations}
                                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 border border-emerald-300 dark:border-emerald-800 text-xs font-semibold text-emerald-900 dark:text-emerald-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-50"
                                >
                                  {isBundlingTranslations ? (
                                    <Loader2 size={12} className="animate-spin" />
                                  ) : (
                                    <Languages size={12} />
                                  )}
                                  <span>
                                    {isBundlingTranslations
                                      ? 'Translating…'
                                      : Object.keys(bundledTranslations).length > 0
                                      ? `Translate the rest (${Object.keys(bundledTranslations).length} done)`
                                      : 'Translate featured languages'}
                                  </span>
                                </button>

                                {embeddedAudioDataUrl && !sourceIsRecorded && includeWebsiteAudio && (
                                  <label className="inline-flex items-center gap-1.5 text-xs text-emerald-900 dark:text-emerald-200 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={embedAudioInHtml}
                                      onChange={(e) => setEmbedAudioInHtml(e.target.checked)}
                                      className="rounded border-emerald-400 text-indigo-600 focus:ring-indigo-500"
                                    />
                                    <span>Include the Step 2 recording ({embeddedAudioSizeMb} MB)</span>
                                  </label>
                                )}
                              </div>
                            </div>

                            {bundleProgress && (
                              <p className="text-xs text-emerald-900 dark:text-emerald-200 font-medium">
                                {bundleProgress}
                              </p>
                            )}
                            {bundleError && (
                              <p className="text-xs text-red-700 dark:text-red-300 font-medium">
                                {bundleError}
                              </p>
                            )}
                          </div>

                          <RecordingsPanel
                            key={activeHandoutId}
                            handoutId={activeHandoutId}
                            sourceLang={sourceLang}
                            pagesByLang={pagesByLang}
                            recordings={recordings}
                            onRecordingsChange={setRecordings}
                            onTranslate={(lang) => translateLanguages([lang])}
                            onEditTranslation={handleEditTranslation}
                            onCheckWithAi={checkTranslationWithAi}
                            sourcePages={effectiveDocPages}
                            checkedLangs={checkedLangs}
                            onSetChecked={setLangChecked}
                            voiceName={selectedVoiceName || 'Zephyr'}
                            styleDirection={styleDirection}
                            eq={eq}
                          />

                          <section
                            aria-label="Files for the website and the center"
                            className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3"
                          >
                            <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">3. Download for the website</h3>
                            <div className="flex flex-wrap items-center gap-2">
                              <label htmlFor="web-page-name" className="text-xs font-semibold text-zinc-900 dark:text-white">
                                Web page name
                              </label>
                              <input
                                id="web-page-name"
                                type="text"
                                value={pageNameDraft ?? pageName}
                                onChange={(e) => setPageNameDraft(e.target.value)}
                                onBlur={commitPageName}
                                className="flex-1 min-w-[180px] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-900 dark:text-white"
                              />
                              <span className="text-xs font-mono text-zinc-600 dark:text-zinc-400">.html</span>
                            </div>
                            <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                              The QR code opens this name. Once a QR code is printed, never change it, not even for a new year.
                            </p>

                            <label className="flex items-center gap-2 text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={includeWebsiteAudio}
                                onChange={(e) => setIncludeWebsiteAudio(e.target.checked)}
                              />
                              <span>
                                Include audio on the website
                                {websiteReadyRecordings.length > 0 &&
                                  ` (about ${formatMb(
                                    websiteReadyRecordings.reduce((sum, rec) => sum + rec.durationSec, 0) * 6000
                                  )} compressed)`}
                              </span>
                            </label>
                            {includeWebsiteAudio && missingRecordings.length > 0 && (
                              <p className="text-xs text-amber-800 dark:text-amber-300">
                                Not fully recorded yet:{' '}
                                {missingRecordings
                                  .map(
                                    ({ lang, done, total }) =>
                                      `${DOCUMENT_LANGUAGES.find((l) => l.value === lang)?.label.split(' (')[0]} (${done} of ${total})`
                                  )
                                  .join(', ')}
                                . Visitors can read those pages but not listen to them.
                              </p>
                            )}

                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void handleDownloadWebsiteFiles()}
                                  disabled={packageProgress !== null}
                                  className="px-3.5 py-2 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-50"
                                >
                                  <Download size={13} />
                                  <span>Download website files</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={handleCopyStandaloneHtml}
                                  className="px-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-zinc-900 hover:bg-emerald-50 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                >
                                  {copiedStandaloneHtml ? (
                                    <Check size={13} className="text-emerald-600 dark:text-emerald-400" />
                                  ) : (
                                    <Copy size={13} />
                                  )}
                                  <span>{copiedStandaloneHtml ? 'Copied HTML' : 'Copy HTML'}</span>
                                </button>
                              </div>
                            <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                              Send the website files to Webfitters for the handouts page, then get the QR code in Step 4. Copy HTML is for text-only pages: it leaves the recordings out.
                            </p>

                            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                              <button
                                type="button"
                                onClick={() => void handleDownloadWavs()}
                                disabled={packageProgress !== null || currentRecordings.length === 0}
                                className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-100 inline-flex items-center gap-1.5 disabled:opacity-50"
                              >
                                <Download size={12} />
                                <span>
                                  Download WAV files
                                  {currentRecordings.length > 0 &&
                                    ` (${formatMb(currentRecordings.reduce((sum, rec) => sum + rec.wav.size, 0))})`}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSaveStaffCopy()}
                                disabled={packageProgress !== null}
                                className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-100 inline-flex items-center gap-1.5 disabled:opacity-50"
                              >
                                <Save size={12} />
                                <span>Save staff copy</span>
                              </button>
                            </div>
                            <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                              Keep both in the center&apos;s own files. Another staff member can open the staff copy from Saved Handouts and update everything. Don&apos;t put the staff copy on the website: whoever has it can change this handout&apos;s live page.
                            </p>
                            <div role="status" aria-live="polite">
                              {packageProgress && (
                                <p className="text-xs font-medium text-indigo-700 dark:text-indigo-300">{packageProgress}</p>
                              )}
                              {packageError && (
                                <p className="text-xs font-medium text-red-700 dark:text-red-300">{packageError}</p>
                              )}
                            </div>
                          </section>

                          {/* CP Website Upload Folder URL (saved once, auto-fills QR code) */}
                          <div className="rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label
                                htmlFor="step3-hosted-base-url"
                                className="text-xs font-semibold text-zinc-900 dark:text-white"
                              >
                                CP Website folder where you upload handouts (save once)
                              </label>
                              {computedHostedHtmlUrl && qrTargetMode !== 'html' && (
                                <button
                                  type="button"
                                  onClick={() => setQrTargetMode('html')}
                                  className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
                                >
                                  Point QR Code to this URL
                                </button>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                id="step3-hosted-base-url"
                                type="url"
                                value={hostedBaseUrl}
                                onChange={(e) => {
                                  setHostedBaseUrl(e.target.value);
                                  if (/^https?:\/\//i.test(e.target.value.trim())) {
                                    setQrTargetMode('html');
                                  }
                                }}
                                placeholder="https://www.wearecp.org/handouts/"
                                className="flex-1 min-w-[220px] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                              />
                            </div>
                            {computedHostedHtmlUrl ? (
                              <p className="text-[11px] text-zinc-600 dark:text-zinc-400 font-mono truncate">
                                QR link → <span className="text-zinc-900 dark:text-zinc-100">{computedHostedHtmlUrl}</span>
                              </p>
                            ) : (
                              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                Upload <code>{standaloneFilename}</code> to your CP website (or attach it to Webfitters in Step 4), paste your folder URL above, and your QR code updates automatically.
                              </p>
                            )}
                          </div>

                          {/* Live Sandboxed Preview of the Exact Standalone .html File */}
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                                Live Preview of <code className="font-mono">{standaloneFilename}</code> (recordings play in the downloaded files, not in this preview)
                              </p>
                            </div>
                            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden bg-white shadow-sm">
                              <iframe
                                title="Standalone HTML Handout Preview"
                                srcDoc={standaloneHtml}
                                sandbox="allow-scripts allow-popups"
                                className="w-full h-[560px] bg-white border-0"
                              />
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  ) : step3Mode === 'live' ? (
                    <div className="space-y-4">
                      {!docText.trim() ? (
                        <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-950/60 p-6 text-center space-y-2">
                          <BookOpen size={24} className="mx-auto text-zinc-400" />
                          <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                            Add or upload a document in Step 1 to preview its live page
                          </p>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400">
                            Nothing goes online until you choose Put online.
                          </p>
                          <button
                            type="button"
                            onClick={() => goToStage(1)}
                            className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
                          >
                            <ArrowLeft size={13} />
                            <span>Go to Step 1</span>
                          </button>
                        </div>
                      ) : (
                        <>
                          {/* Live Link & Instant Publish Status Bar */}
                          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/25 p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                                {isPublishingLive ? (
                                  <Loader2 size={14} className="animate-spin text-emerald-600 dark:text-emerald-400" />
                                ) : (
                                  <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400" />
                                )}
                                <span>
                                  {isPublishingLive ? 'Working…' : `Live page: ${liveSyncLabel}`}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void handlePublishLive()}
                                  disabled={isPublishingLive || !handoutSettings}
                                  className="px-2.5 py-1.5 rounded-lg bg-zinc-900 dark:bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                                >
                                  {isLive ? 'Update live page' : 'Put online'}
                                </button>
                                {isLive && (
                                  <button
                                    type="button"
                                    onClick={() => void handleTakeOffline()}
                                    disabled={isPublishingLive}
                                    className="px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                                  >
                                    Take offline
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleSaveCurrentHandout({
                                      summary: `Saved ${yearTag} live reader version`,
                                    })
                                  }
                                  disabled={isSavingHandout || !docText.trim()}
                                  className="px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-zinc-900 hover:bg-emerald-50 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-50"
                                >
                                  {isSavingHandout ? (
                                    <Loader2 size={12} className="animate-spin" />
                                  ) : (
                                    <Save size={12} />
                                  )}
                                  <span>{isSavingHandout ? 'Saving…' : 'Save Version'}</span>
                                </button>
                                <a
                                  href={liveReaderUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                >
                                  <span>Open Live Page</span>
                                  <ExternalLink size={12} />
                                </a>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                readOnly
                                value={liveReaderUrl}
                                aria-label="Built-in Live Reader URL"
                                className="flex-1 min-w-0 bg-white dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-800/80 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-700 dark:text-zinc-200 truncate"
                              />
                              <button
                                type="button"
                                onClick={handleCopyLiveUrl}
                                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-emerald-200 dark:border-emerald-800/80 text-xs font-semibold text-zinc-800 dark:text-zinc-100 transition-colors whitespace-nowrap"
                              >
                                {copiedLiveUrl ? (
                                  <Check size={12} className="text-emerald-600 dark:text-emerald-400" />
                                ) : (
                                  <Copy size={12} />
                                )}
                                <span>{copiedLiveUrl ? 'Copied' : 'Copy Link'}</span>
                              </button>
                            </div>
                          </div>

                          {/* Interactive Embedded Live Reader Preview */}
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                                Interactive Client Preview (try choosing a language, turning pages, listening, or asking a question)
                              </p>
                            </div>
                            <LiveHandoutReader previewData={livePreviewData} embedded />
                          </div>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-zinc-600 dark:text-zinc-400">
                          Optional standalone Google Apps Script copy — only needed if your team prefers hosting a separate copy inside Google Drive.
                        </p>
                        <a
                          href={scriptEditorUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <span>Open Script Project</span>
                          <ExternalLink size={12} />
                        </a>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label
                            htmlFor="handoff-script-id"
                            className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                          >
                            Apps Script project ID
                          </label>
                          <input
                            id="handoff-script-id"
                            type="text"
                            value={scriptId}
                            onChange={(e) => setScriptId(e.target.value)}
                            placeholder={DEFAULT_SCRIPT_ID}
                            className="w-full font-mono bg-zinc-50 dark:bg-zinc-950 rounded-lg px-3 py-2 text-xs text-zinc-900 dark:text-white border border-zinc-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="handoff-drive-audio"
                            className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                          >
                            Google Drive WAV link or file ID (optional)
                          </label>
                          <input
                            id="handoff-drive-audio"
                            type="text"
                            value={driveAudioLink}
                            onChange={(e) => setDriveAudioLink(e.target.value)}
                            placeholder="Paste Google Drive link to your exported WAV"
                            className="w-full bg-zinc-50 dark:bg-zinc-950 rounded-lg px-3 py-2 text-xs text-zinc-900 dark:text-white border border-zinc-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                          />
                        </div>
                      </div>

                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex items-center p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg">
                            <button
                              type="button"
                              onClick={() => setActiveScriptTab('code')}
                              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                                activeScriptTab === 'code'
                                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                              }`}
                            >
                              <Code2 size={13} />
                              <span>Code.gs</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveScriptTab('html')}
                              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                                activeScriptTab === 'html'
                                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                              }`}
                            >
                              <Sparkles size={13} />
                              <span>Index.html</span>
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void handleSaveCurrentHandout({
                                  summary: `Saved ${yearTag} Apps Script reader version`,
                                })
                              }
                              disabled={isSavingHandout || !docText.trim()}
                              className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-50"
                            >
                              {isSavingHandout ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <Save size={13} />
                              )}
                              <span>{isSavingHandout ? 'Saving…' : 'Save Version'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyScriptFile(activeScriptTab)}
                              className="px-3.5 py-2 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                            >
                              {copiedCode === activeScriptTab ? (
                                <Check size={13} className="text-emerald-300" />
                              ) : (
                                <Copy size={13} />
                              )}
                              <span>
                                {copiedCode === activeScriptTab
                                  ? 'Copied!'
                                  : `Copy ${activeScriptTab === 'code' ? 'Code.gs' : 'Index.html'}`}
                              </span>
                            </button>
                          </div>
                        </div>

                        <pre className="w-full max-h-64 overflow-auto custom-scrollbar rounded-lg bg-zinc-950 text-zinc-100 p-4 text-[11px] font-mono leading-relaxed border border-zinc-800">
                          <code>{activeScriptTab === 'code' ? generatedCodeGs : generatedIndexHtml}</code>
                        </pre>

                        <ol className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed space-y-1.5 list-decimal list-inside bg-zinc-50 dark:bg-zinc-950 rounded-lg p-3.5 border border-zinc-200 dark:border-zinc-800">
                          {APPS_SCRIPT_STEPS.map((step) => (
                            <li key={step}>{step}</li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  )}
                </div>

                <div className="px-5 sm:px-6 py-4 bg-zinc-50/70 dark:bg-zinc-950/50 flex items-center justify-between gap-3 rounded-b-xl">
                  <button
                    type="button"
                    onClick={() => goToStage(2)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-200 transition-colors"
                  >
                    <ArrowLeft size={14} />
                    <span>Back</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => goToStage(4)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
                  >
                    <span>Next: Print &amp; Website QR</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              </>
            )}

            {/* STAGE 4: Printable & Clickable Website QR Code */}
            {activeStage === 4 && (
              <>
                <div className="p-5 sm:p-6 space-y-5">
                  <div>
                    <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
                      04. Handout QR Settings &amp; Webfitters / Canva Publish
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Customize the printed QR card on the right, download PNG/SVG, or publish it to Webfitters, Canva, or any website.
                    </p>
                  </div>

                  {websitePreviewHtml && (
                    <section aria-label="Example website" className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                            See it on an example website
                          </h3>
                          <p className="text-xs text-zinc-600 dark:text-zinc-400">
                            A mock-up laid out like wearecp.org, with a Handouts tab added. Open the handout the way a visitor would. Recordings play only in the downloaded website files.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            downloadBlob(
                              new Blob([websitePreviewHtml], { type: 'text/html;charset=utf-8' }),
                              `${pageName}-example-website.html`
                            )
                          }
                          className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-100 inline-flex items-center gap-1.5"
                        >
                          <Download size={12} />
                          <span>Download example</span>
                        </button>
                      </div>
                      <iframe
                        title="Example website preview"
                        srcDoc={websitePreviewHtml}
                        sandbox="allow-scripts allow-popups"
                        className="w-full h-[600px] bg-white rounded-xl border border-zinc-200 dark:border-zinc-800"
                      />
                    </section>
                  )}

                  {/* STEP 4: Highlighted Changed English Sentences & Threaded Document Verification */}
                  {docText.trim() && baselinePages.length === 0 && (
                    <div className="rounded-xl border border-dashed border-amber-300/80 dark:border-amber-800/70 bg-amber-50/35 dark:bg-amber-950/15 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                        <Tag size={13} className="text-amber-700 dark:text-amber-400 shrink-0" />
                        <span>
                          Updating an existing handout? Load last year&apos;s <code>.html</code> or doc to highlight changed English sentences, tag them, translate, and thread them into this file.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => baselineFileInputRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-[11px] font-semibold text-zinc-800 dark:text-zinc-100 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                      >
                        <Upload size={11} />
                        <span>Load Previous .html / Doc</span>
                      </button>
                    </div>
                  )}

                  {taggedSentenceChanges.length > 0 && (
                    <div className="rounded-xl border border-amber-200/90 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/15 p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Tag size={14} className="text-amber-700 dark:text-amber-400 shrink-0" />
                            <h3 className="text-xs font-semibold text-zinc-900 dark:text-white">
                              Updated English Sentences &amp; Threaded Translations Check
                            </h3>
                            <span className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-amber-200/80 dark:bg-amber-900/60 text-amber-950 dark:text-amber-100 tabular-nums">
                              {selectedTaggedChanges.length} tagged
                            </span>
                            {targetThreadingLangs.length > 0 &&
                            targetThreadingLangs.every((l) => threadedLangCodes.includes(l)) ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200">
                                <CheckCircle2 size={11} />
                                All translations threaded into {standaloneFilename}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200">
                                <AlertCircle size={11} />
                                Needs translation &amp; threading
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                            Review the highlighted English sentences that changed before publishing your updated <code>.html</code> file and QR code.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {targetThreadingLangs.some((l) => !threadedLangCodes.includes(l)) && (
                            <button
                              type="button"
                              onClick={() => void handleTranslateAndThreadTaggedChanges()}
                              disabled={
                                isThreadingTranslations || selectedTaggedChanges.length === 0
                              }
                              className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                            >
                              {isThreadingTranslations ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : (
                                <Languages size={12} />
                              )}
                              <span>
                                {isThreadingTranslations
                                  ? 'Translating & Threading…'
                                  : 'Translate Tagged & Thread Now'}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => goToStage(3)}
                            className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-200 transition-colors whitespace-nowrap"
                          >
                            Edit Tags in Step 3
                          </button>
                        </div>
                      </div>

                      {threadProgress && (
                        <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                          {threadProgress}
                        </p>
                      )}
                      {threadError && (
                        <p className="text-xs font-medium text-red-700 dark:text-red-300">
                          {threadError}
                        </p>
                      )}

                      {/* Compact Highlighted English Changes + Threaded Language Badges */}
                      <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                        {selectedTaggedChanges.map((change) => {
                          const category = getChangeCategory(change);
                          return (
                            <div
                              key={change.key}
                              className="rounded-lg border border-amber-200/90 dark:border-amber-800/60 bg-white dark:bg-zinc-900 p-2.5 space-y-1.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="px-1.5 py-0.5 rounded bg-zinc-900 dark:bg-amber-500/20 text-white dark:text-amber-200 font-mono text-[11px] font-semibold">
                                    {change.tagId}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 text-[11px] font-semibold">
                                    {category}
                                  </span>
                                  <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                                    Page {change.pageIndex + 1}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-1">
                                  {targetThreadingLangs.map((code) => {
                                    const label =
                                      DOCUMENT_LANGUAGES.find(
                                        (l) => l.value === code
                                      )?.label.split(' (')[0] || code;
                                    const hasThreaded =
                                      threadedLangCodes.includes(code) &&
                                      (change.type === 'removed' ||
                                        Boolean(taggedTranslationsByLang[code]?.[change.key]));
                                    return (
                                      <span
                                        key={code}
                                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                          hasThreaded
                                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                                            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'
                                        }`}
                                      >
                                        {hasThreaded ? <Check size={9} /> : null}
                                        {label}
                                      </span>
                                    );
                                  })}
                                </div>
                              </div>

                              {renderHighlightedEnglishSentence(change)}

                              {change.type !== 'removed' &&
                                targetThreadingLangs.some(
                                  (code) => taggedTranslationsByLang[code]?.[change.key]
                                ) && (
                                  <div className="pt-1 border-t border-zinc-100 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                    {targetThreadingLangs.map((code) => {
                                      const val = taggedTranslationsByLang[code]?.[change.key];
                                      if (!val) return null;
                                      const label =
                                        DOCUMENT_LANGUAGES.find(
                                          (l) => l.value === code
                                        )?.label.split(' (')[0] || code;
                                      return (
                                        <div
                                          key={code}
                                          className="rounded bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-900/50 px-2 py-1 text-[11px] text-zinc-800 dark:text-zinc-200"
                                        >
                                          <span className="font-semibold text-emerald-800 dark:text-emerald-300 mr-1.5">
                                            {label}:
                                          </span>
                                          <span>{val}</span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Target Mode Switcher */}
                  <div>
                    <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                      QR destination target
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg">
                      {[
                        { id: 'html', label: 'CP Website HTML' },
                        { id: 'live', label: 'App Live Link' },
                        { id: 'script', label: 'Apps Script' },
                        { id: 'doc', label: 'Doc / Word' },
                        { id: 'audio', label: 'Drive Audio' },
                        { id: 'custom', label: 'Custom Link' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setQrTargetMode(opt.id as QrTargetMode)}
                          className={`px-2 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap truncate ${
                            qrTargetMode === opt.id
                              ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {qrTargetMode === 'html' && (
                    <div className="rounded-lg bg-indigo-50/60 dark:bg-indigo-950/25 border border-indigo-200 dark:border-indigo-900/60 p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-indigo-950 dark:text-indigo-200">
                          Host standalone <code>{standaloneFilename}</code> on your CP website
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDownloadWebsiteFiles()}
                          disabled={!standaloneHtml || packageProgress !== null}
                          className="px-2.5 py-1.5 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Download size={12} />
                          <span>Download website files</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="qr-hosted-base-url"
                            className="block text-[11px] font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                          >
                            CP Website handouts folder (saved for all handouts)
                          </label>
                          <input
                            id="qr-hosted-base-url"
                            type="url"
                            value={hostedBaseUrl}
                            onChange={(e) => setHostedBaseUrl(e.target.value)}
                            placeholder="https://www.wearecp.org/handouts/"
                            className="w-full bg-white dark:bg-zinc-900 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-900 dark:text-white border border-indigo-200 dark:border-indigo-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="qr-hosted-exact-url"
                            className="block text-[11px] font-medium text-zinc-700 dark:text-zinc-300 mb-1"
                          >
                            Or paste exact uploaded page URL (optional override)
                          </label>
                          <input
                            id="qr-hosted-exact-url"
                            type="url"
                            value={hostedExactHtmlUrl}
                            onChange={(e) => setHostedExactHtmlUrl(e.target.value)}
                            placeholder={computedHostedHtmlUrl || `https://www.wearecp.org/handouts/${standaloneFilename}`}
                            className="w-full bg-white dark:bg-zinc-900 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-900 dark:text-white border border-indigo-200 dark:border-indigo-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                          />
                        </div>
                      </div>

                      {computedHostedHtmlUrl && (
                        <p className="text-[11px] font-mono text-indigo-900 dark:text-indigo-200 truncate">
                          QR points to: {computedHostedHtmlUrl}
                        </p>
                      )}
                    </div>
                  )}

                  {qrTargetMode === 'live' && (
                    <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-900/60 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                          {docText.trim()
                            ? `Live page: ${liveSyncLabel}`
                            : 'Add document text in Step 1 to activate this QR link'}
                        </span>
                        {docText.trim() && (
                          <a
                            href={liveReaderUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <span>Open Live Page</span>
                            <ExternalLink size={12} />
                          </a>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          readOnly
                          value={liveReaderUrl}
                          aria-label="Live Reader QR destination URL"
                          className="flex-1 min-w-0 bg-white dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-800/80 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-700 dark:text-zinc-200 truncate"
                        />
                        <button
                          type="button"
                          onClick={handleCopyLiveUrl}
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-emerald-200 dark:border-emerald-800/80 text-xs font-semibold text-zinc-800 dark:text-zinc-100 transition-colors whitespace-nowrap"
                        >
                          {copiedLiveUrl ? (
                            <Check size={12} className="text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy size={12} />
                          )}
                          <span>{copiedLiveUrl ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {qrTargetMode === 'script' && (
                    <div>
                      <label
                        htmlFor="qr-webapp-url"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                      >
                        Deployed Apps Script web app URL (ends in /exec)
                      </label>
                      <input
                        id="qr-webapp-url"
                        type="url"
                        value={webAppUrl}
                        onChange={(e) => setWebAppUrl(e.target.value)}
                        placeholder="https://script.google.com/macros/s/.../exec"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 rounded-lg px-3 py-2 text-xs font-mono text-zinc-900 dark:text-white border border-zinc-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                      />
                    </div>
                  )}

                  {qrTargetMode === 'custom' && (
                    <div>
                      <label
                        htmlFor="qr-custom-value"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                      >
                        Custom link or short message
                      </label>
                      <textarea
                        id="qr-custom-value"
                        value={customQrValue}
                        onChange={(e) => setCustomQrValue(e.target.value)}
                        rows={2}
                        maxLength={MAX_QR_CHARS}
                        placeholder="Paste any URL or short message…"
                        className="w-full bg-zinc-50 dark:bg-zinc-950 rounded-lg px-3 py-2 text-xs text-zinc-900 dark:text-white border border-zinc-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 resize-none"
                      />
                    </div>
                  )}

                  {/* Caption & Print Appearance */}
                  <div className="space-y-4 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="qr-caption-field"
                          className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                        >
                          Printable caption
                        </label>
                        <input
                          id="qr-caption-field"
                          type="text"
                          value={caption}
                          onChange={(e) => setCaption(e.target.value)}
                          maxLength={80}
                          className="w-full bg-zinc-50 dark:bg-zinc-950 rounded-lg px-3 py-2 text-xs text-zinc-900 dark:text-white border border-zinc-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label
                            htmlFor="qr-ec-select"
                            className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                          >
                            Error correction
                          </label>
                          <select
                            id="qr-ec-select"
                            value={ecLevel}
                            onChange={(e) => setEcLevel(e.target.value as ErrorCorrectionLevel)}
                            className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 rounded-lg px-2.5 py-2 text-xs font-medium"
                          >
                            <option value="L">Low (L)</option>
                            <option value="M">Medium (M)</option>
                            <option value="Q">Quartile (Q)</option>
                            <option value="H">High (H)</option>
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="qr-size-select"
                            className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                          >
                            Export size
                          </label>
                          <select
                            id="qr-size-select"
                            value={size}
                            onChange={(e) => setSize(Number(e.target.value))}
                            className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 rounded-lg px-2.5 py-2 text-xs font-medium"
                          >
                            <option value={256}>256 px</option>
                            <option value={512}>512 px</option>
                            <option value={1024}>1024 px (HD)</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={includeTitleOnCard}
                          onChange={(e) => setIncludeTitleOnCard(e.target.checked)}
                          className="rounded border-zinc-300 dark:border-zinc-600 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span>Show Handout Title above QR code</span>
                      </label>

                      <div className="flex items-center gap-2">
                        {COLOR_PRESETS.map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              setFgColor(preset.fg);
                              setBgColor(preset.bg);
                            }}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                              fgColor === preset.fg && bgColor === preset.bg
                                ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                                : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                        <input
                          type="color"
                          value={fgColor}
                          onChange={(e) => setFgColor(e.target.value)}
                          aria-label="QR ink color"
                          className="w-7 h-7 rounded border border-zinc-200 dark:border-zinc-700 cursor-pointer bg-transparent"
                        />
                        <input
                          type="color"
                          value={bgColor}
                          onChange={(e) => setBgColor(e.target.value)}
                          aria-label="QR background color"
                          className="w-7 h-7 rounded border border-zinc-200 dark:border-zinc-700 cursor-pointer bg-transparent"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Webfitters, Canva & Website Clickable QR Guide */}
                  <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                    <button
                      type="button"
                      onClick={() => setShowWebsiteGuide((prev) => !prev)}
                      aria-expanded={showWebsiteGuide}
                      className="w-full flex items-center justify-between gap-2 text-left"
                    >
                      <span className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-white">
                        <Globe size={15} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <span>Publish to Webfitters, Canva, or Your Website</span>
                      </span>
                      {showWebsiteGuide ? (
                        <ChevronUp size={15} className="text-zinc-500 shrink-0" />
                      ) : (
                        <ChevronDown size={15} className="text-zinc-500 shrink-0" />
                      )}
                    </button>

                    {showWebsiteGuide && (
                      <div className="rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-4 space-y-4 text-xs text-zinc-700 dark:text-zinc-300">
                        {/* Segmented Platform Switcher */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-zinc-200/70 dark:bg-zinc-800 rounded-lg">
                          {[
                            { id: 'webfitters', label: 'Webfitters' },
                            { id: 'canva', label: 'Canva' },
                            { id: 'website', label: 'Other Builders' },
                            { id: 'html', label: 'QR HTML' },
                          ].map((tab) => (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() =>
                                setPublishGuideTab(
                                  tab.id as 'webfitters' | 'canva' | 'website' | 'html'
                                )
                              }
                              className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap truncate ${
                                publishGuideTab === tab.id
                                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                              }`}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>

                        {/* TAB 1: WEBFITTERS (WORDPRESS / CMS & SUPPORT HANDOFF) */}
                        {publishGuideTab === 'webfitters' && (
                          <div className="space-y-4">
                            {/* Option A: Clickable QR in Webfitters WordPress CMS */}
                            <div className="space-y-2">
                              <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                Option A — Add a Clickable QR Code in Webfitters WordPress CMS
                              </p>
                              <ol className="list-decimal pl-4 space-y-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                                <li>
                                  Download the <strong>PNG</strong> QR card from the right panel and upload it to your site&apos;s <strong>Media Library</strong>.
                                </li>
                                <li>
                                  On your page or post, insert an <strong>Image</strong> block and select the uploaded QR image.
                                </li>
                                <li>
                                  Click the <strong>Insert Link</strong> icon in the image toolbar, paste your destination URL below, turn on <strong>Open in new tab</strong>, and add alt text like <em>&ldquo;Click or scan to listen &amp; read&rdquo;</em>:
                                </li>
                              </ol>

                              {safeWebsiteHref ? (
                                <div className="flex items-center gap-2 pt-0.5">
                                  <input
                                    type="text"
                                    readOnly
                                    value={safeWebsiteHref}
                                    aria-label="Webfitters destination URL"
                                    className="flex-1 min-w-0 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-700 dark:text-zinc-200 truncate"
                                  />
                                  <button
                                    type="button"
                                    onClick={handleCopyTargetUrl}
                                    className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-100 transition-colors whitespace-nowrap"
                                  >
                                    {copiedTargetUrl ? (
                                      <Check size={12} className="text-emerald-600 dark:text-emerald-400" />
                                    ) : (
                                      <Copy size={12} />
                                    )}
                                    <span>{copiedTargetUrl ? 'Copied' : 'Copy Link'}</span>
                                  </button>
                                </div>
                              ) : (
                                <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-lg px-3 py-2">
                                  Enter a valid <code>https://</code> URL above (such as your Apps Script <code>/exec</code> link) to auto-fill the Webfitters link and embed code.
                                </p>
                              )}
                            </div>

                            {/* Option B: Embed Live Reader Iframe in WordPress Custom HTML Block */}
                            <div className="space-y-2 pt-3.5 border-t border-zinc-200 dark:border-zinc-800">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                  Option B — Embed Live Audio &amp; Search Reader (Custom HTML Block)
                                </p>
                                <button
                                  type="button"
                                  onClick={handleCopyIframeHtml}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                                >
                                  {copiedIframeHtml ? <Check size={12} /> : <Copy size={12} />}
                                  <span>{copiedIframeHtml ? 'Copied Embed' : 'Copy Embed Code'}</span>
                                </button>
                              </div>
                              <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                                Add a <strong>Custom HTML</strong> block on any Webfitters WordPress/CMS page and paste this snippet so clients can listen and search directly on your website (with an automatic fallback link):
                              </p>
                              <pre className="p-3 rounded-lg bg-zinc-900 text-zinc-100 text-[11px] font-mono overflow-x-auto leading-relaxed whitespace-pre-wrap break-all">
                                {webfittersIframeHtml}
                              </pre>
                              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                                <strong>Ready for framing:</strong> Step 3&apos;s <code className="font-mono">Code.gs</code> already enables <code className="font-mono">XFrameOptionsMode.ALLOWALL</code>. If Webfitters enforces a strict Content-Security-Policy header on your domain, ask them to allow <code className="font-mono">frame-src https://script.google.com https://script.googleusercontent.com</code>.
                              </p>
                            </div>

                            {/* Option C: One-Click Handoff Email/Ticket to Webfitters Support */}
                            <div className="space-y-2 pt-3.5 border-t border-zinc-200 dark:border-zinc-800">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                    Option C — Send Directly to Your Webfitters Contact
                                  </p>
                                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                                    Copies a ready-to-send email/ticket with your live reader link, both HTML snippets, and technical CSP note. Attach the PNG/SVG QR file when emailing.
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={handleCopyWebfittersNote}
                                  className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-100 transition-colors whitespace-nowrap"
                                >
                                  {copiedWebfittersNote ? (
                                    <Check size={12} className="text-emerald-600 dark:text-emerald-400" />
                                  ) : (
                                    <Copy size={12} />
                                  )}
                                  <span>
                                    {copiedWebfittersNote
                                      ? 'Copied Handoff Note'
                                      : 'Copy Handoff Note for Webfitters'}
                                  </span>
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* TAB 2: CANVA WORKFLOW */}
                        {publishGuideTab === 'canva' && (
                          <div className="space-y-3.5">
                            <div className="space-y-1.5">
                              <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                1. Add the QR code to your Canva design
                              </p>
                              <ul className="list-disc pl-4 space-y-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                                <li>
                                  For <strong>printed flyers &amp; handbooks</strong>, download <strong>SVG</strong> (razor-sharp vector) or <strong>PNG</strong> (includes your title &amp; caption), then upload via Canva&apos;s <strong>Uploads</strong> panel and drag onto your page (keep at least 1&Prime; &times; 1&Prime;).
                                </li>
                                <li>
                                  Need your checked translation inside Canva? Copy it in one click and paste into Canva text boxes or Canva Docs.
                                </li>
                              </ul>
                              {docText.trim() && (
                                <div className="mt-1 flex flex-wrap gap-2">
                                  {pagesByLang
                                    .filter((l) => l.pages && isOnWebsite(l.lang))
                                    .map(({ lang }) => (
                                      <button
                                        key={lang}
                                        type="button"
                                        onClick={() => void handleCopyDocTextForCanva(lang)}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-100 transition-colors"
                                      >
                                        {copiedDocForCanva === lang ? <Check size={12} /> : <Copy size={12} />}
                                        <span>
                                          {copiedDocForCanva === lang ? 'Copied' : 'Copy'}{' '}
                                          {DOCUMENT_LANGUAGES.find((l) => l.value === lang)?.label.split(' (')[0]} text
                                        </span>
                                      </button>
                                    ))}
                                </div>
                              )}
                            </div>

                            <div className="space-y-2 pt-3 border-t border-zinc-200 dark:border-zinc-800">
                              <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                2. Make the QR clickable in Canva Websites &amp; Digital PDFs
                              </p>
                              <ol className="list-decimal pl-4 space-y-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                                <li>
                                  Click your QR image in Canva and press <strong>Ctrl + K</strong> (<strong>Cmd + K</strong> on Mac) or click the <strong>Link</strong> icon in the toolbar.
                                </li>
                                <li>Paste your destination URL and press <strong>Enter</strong>:</li>
                              </ol>

                              {safeWebsiteHref ? (
                                <div className="flex items-center gap-2 pt-0.5">
                                  <input
                                    type="text"
                                    readOnly
                                    value={safeWebsiteHref}
                                    aria-label="Canva clickable link URL"
                                    className="flex-1 min-w-0 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-700 dark:text-zinc-200 truncate"
                                  />
                                  <button
                                    type="button"
                                    onClick={handleCopyTargetUrl}
                                    className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-100 transition-colors"
                                  >
                                    {copiedTargetUrl ? (
                                      <Check size={12} className="text-emerald-600 dark:text-emerald-400" />
                                    ) : (
                                      <Copy size={12} />
                                    )}
                                    <span>{copiedTargetUrl ? 'Copied' : 'Copy Link'}</span>
                                  </button>
                                </div>
                              ) : (
                                <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-lg px-3 py-2">
                                  Enter a valid <code>https://</code> URL above (such as your Apps Script <code>/exec</code> link) to auto-fill the Canva link.
                                </p>
                              )}

                              <ol
                                start={3}
                                className="list-decimal pl-4 space-y-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400"
                              >
                                <li>
                                  <strong>For email/web PDFs:</strong> Click <strong>Share &rarr; Download &rarr; PDF Standard</strong> (keeps the QR link clickable and file size light).
                                </li>
                                <li>
                                  <strong>For Canva Websites:</strong> Click <strong>Publish Website</strong> — visitors on computers can click the QR code while phone users scan it.
                                </li>
                              </ol>

                              {safeWebsiteHref && (
                                <div className="space-y-1.5 pt-3 border-t border-zinc-200 dark:border-zinc-800">
                                  <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                    3. Add language buttons with Canva Code
                                  </p>
                                  <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                                    On the Canva home page, choose <strong>Code</strong> and paste this prompt. Canva builds one button per language that opens this handout.
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyCanvaPrompt()}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-100"
                                  >
                                    {copiedCanvaPrompt ? <Check size={12} /> : <Copy size={12} />}
                                    <span>{copiedCanvaPrompt ? 'Copied' : 'Copy Canva Code prompt'}</span>
                                  </button>
                                </div>
                              )}

                              <p className="text-xs text-zinc-500 dark:text-zinc-400 pt-1">
                                <strong>Note:</strong> Canva cannot run Google Apps Script inside a Canva page directly; clicking or scanning opens your Apps Script audio &amp; search reader in a browser tab.
                              </p>
                            </div>
                          </div>
                        )}

                        {/* TAB 3: OTHER WEBSITE BUILDERS */}
                        {publishGuideTab === 'website' && (
                          <div className="space-y-2.5">
                            <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                              For Wix, Google Sites, Squarespace, or other website editors, wrap the QR image in a hyperlink so desktop visitors can click it while mobile users scan it.
                            </p>
                            <ol className="list-decimal pl-4 space-y-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                              <li>
                                Click <strong>PNG</strong> on the QR card to download the image.
                              </li>
                              <li>Upload and insert that PNG image onto your webpage.</li>
                              <li>
                                Click the image in your editor, choose the <strong>Insert Link</strong> icon, and paste your destination URL:
                              </li>
                            </ol>

                            {safeWebsiteHref ? (
                              <div className="flex items-center gap-2 pt-0.5">
                                <input
                                  type="text"
                                  readOnly
                                  value={safeWebsiteHref}
                                  aria-label="Website destination URL"
                                  className="flex-1 min-w-0 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-700 dark:text-zinc-200 truncate"
                                />
                                <button
                                  type="button"
                                  onClick={handleCopyTargetUrl}
                                  className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-100 transition-colors"
                                >
                                  {copiedTargetUrl ? (
                                    <Check size={12} className="text-emerald-600 dark:text-emerald-400" />
                                  ) : (
                                    <Copy size={12} />
                                  )}
                                  <span>{copiedTargetUrl ? 'Copied' : 'Copy Link'}</span>
                                </button>
                              </div>
                            ) : (
                              <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-lg px-3 py-2">
                                Enter a valid <code>https://</code> URL above (such as your Apps Script <code>/exec</code> link) to auto-fill the clickable link.
                              </p>
                            )}

                            <p className="text-xs text-zinc-600 dark:text-zinc-400 pl-4">
                              4. Turn on <strong>Open in new tab</strong> and add alt text like <em>&ldquo;Click or scan to listen &amp; read&rdquo;</em>.
                            </p>
                          </div>
                        )}

                        {/* TAB 4: CLICKABLE QR HTML SNIPPET */}
                        {publishGuideTab === 'html' && (
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                Copy-ready clickable QR HTML snippet
                              </p>
                              <button
                                type="button"
                                onClick={handleCopyWebsiteHtml}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
                              >
                                {copiedWebsiteHtml ? <Check size={12} /> : <Copy size={12} />}
                                <span>{copiedWebsiteHtml ? 'Copied HTML' : 'Copy HTML'}</span>
                              </button>
                            </div>
                            <pre className="p-3 rounded-lg bg-zinc-900 text-zinc-100 text-[11px] font-mono overflow-x-auto leading-relaxed whitespace-pre-wrap break-all">
                              {websiteEmbedHtml}
                            </pre>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400">
                              Replace <code className="font-mono">cp-handoff-qr.png</code> with your uploaded image URL from your website&apos;s media library.
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-5 sm:px-6 py-4 bg-zinc-50/70 dark:bg-zinc-950/50 flex items-center justify-start rounded-b-xl">
                  <button
                    type="button"
                    onClick={() => goToStage(3)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-200 transition-colors"
                  >
                    <ArrowLeft size={14} />
                    <span>Back to Live Reader</span>
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Right Persistent Live QR Preview & Handout Summary Rail */}
          <aside className="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-6 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800">
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white flex items-center gap-2">
                  <QrCode size={15} className="text-indigo-600 dark:text-indigo-400" />
                  <span>Live Handout QR Card</span>
                </h2>
                {activeStage !== 4 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowWebsiteGuide(true);
                      goToStage(4);
                    }}
                    className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
                  >
                    Customize / Website Embed
                  </button>
                )}
              </div>

              {qrTargetMode === 'live' && docText.trim() && (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 px-2.5 py-1.5">
                  <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 truncate">
                    {isPublishingLive ? 'Working…' : `Live page: ${liveSyncLabel}`}
                  </span>
                  <a
                    href={liveReaderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
                  >
                    <span>Open</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
              )}

              {qrTargetMode === 'script' && activeStage !== 4 && (
                <div>
                  <label
                    htmlFor="sidebar-webapp-url"
                    className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
                  >
                    Deployed Apps Script URL (/exec)
                  </label>
                  <input
                    id="sidebar-webapp-url"
                    type="url"
                    value={webAppUrl}
                    onChange={(e) => setWebAppUrl(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="w-full bg-zinc-50 dark:bg-zinc-950 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-900 dark:text-white border border-zinc-200 dark:border-zinc-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  />
                </div>
              )}

              {/* Live QR Card Frame */}
              <div className="flex flex-col items-center">
                <div
                  className="w-full max-w-[260px] aspect-square rounded-xl border border-zinc-200 dark:border-zinc-700 flex flex-col items-center justify-center p-4 overflow-hidden transition-colors"
                  style={{ backgroundColor: qrDataUrl ? bgColor : undefined }}
                >
                  {qrDataUrl ? (
                    <div className="flex flex-col items-center justify-center w-full h-full">
                      {includeTitleOnCard && docTitle.trim() && (
                        <p
                          className="mb-1.5 text-xs font-bold text-center leading-tight break-words max-w-full px-2"
                          style={{ color: fgColor }}
                        >
                          {docTitle.trim()}
                        </p>
                      )}
                      <img
                        src={qrDataUrl}
                        alt="Generated CP Center QR code"
                        className="w-full h-auto max-h-[168px] object-contain"
                      />
                      {caption.trim() && (
                        <p
                          className="mt-1.5 text-[11px] font-semibold text-center leading-snug break-words max-w-full px-2"
                          style={{ color: fgColor }}
                        >
                          {caption.trim()}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="text-center space-y-2 text-zinc-400 dark:text-zinc-500 px-3">
                      <QrCode size={36} className="mx-auto opacity-50" strokeWidth={1.5} />
                      <p className="text-xs leading-relaxed">
                        {qrTargetMode === 'html'
                          ? `Enter your CP website folder URL (e.g. https://www.wearecp.org/handouts/) to point this QR code at ${standaloneFilename}.`
                          : qrTargetMode === 'live'
                          ? 'Upload or paste a document in Step 1 — your Live Reader page and QR code will appear here automatically.'
                          : qrTargetMode === 'script'
                          ? 'Paste your deployed Apps Script /exec URL to preview the scan-to-play QR card.'
                          : qrTargetMode === 'doc'
                          ? 'Paste a Google Docs or OneDrive Word link in Step 1.'
                          : qrTargetMode === 'audio'
                          ? 'Paste a Google Drive audio link in Step 3.'
                          : 'Enter a custom URL or message in Step 4.'}
                      </p>
                      {(qrTargetMode === 'script' || qrTargetMode === 'html') && docText.trim() && (
                        <button
                          type="button"
                          onClick={() => setQrTargetMode('live')}
                          className="mt-1 px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-medium text-indigo-600 dark:text-indigo-400 transition-colors"
                        >
                          Preview with App Live Link
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {qrError && (
                <div className="rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/60 p-2.5 text-xs text-red-600 dark:text-red-300 flex items-start gap-2">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <span>{qrError}</span>
                </div>
              )}

              {/* Download / Copy Buttons */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  disabled={!qrDataUrl}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors"
                >
                  <Download size={13} />
                  <span>PNG</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSvg}
                  disabled={!qrSvg}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-800 dark:text-zinc-100 text-xs font-semibold transition-colors"
                >
                  <Download size={13} />
                  <span>SVG</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyPng}
                  disabled={!qrDataUrl}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-800 dark:text-zinc-100 text-xs font-semibold transition-colors"
                >
                  {copiedQr ? (
                    <Check size={13} className="text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy size={13} />
                  )}
                  <span>{copiedQr ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            {/* Clean Unboxed Handout Summary Table */}
            <div className="p-5 space-y-2.5">
              <p className="text-xs font-semibold text-zinc-900 dark:text-white">
                Handout Snapshot
              </p>
              <dl className="divide-y divide-zinc-200/70 dark:divide-zinc-800 text-xs">
                <div className="py-1.5 flex items-center justify-between gap-3">
                  <dt className="text-zinc-500 dark:text-zinc-400">Title</dt>
                  <dd className="font-medium text-zinc-900 dark:text-zinc-100 truncate max-w-[180px]">
                    {docTitle.trim() || 'CP Center Handout'}
                  </dd>
                </div>
                <div className="py-1.5 flex items-center justify-between gap-3">
                  <dt className="text-zinc-500 dark:text-zinc-400">Document</dt>
                  <dd className="font-medium text-zinc-900 dark:text-zinc-100 tabular-nums">
                    {googleDocId
                      ? `Google Doc …${googleDocId.slice(-6)}`
                      : sourceLink.trim()
                      ? 'Web link'
                      : `${estimatedPages} ${estimatedPages === 1 ? 'page' : 'pages'} text`}
                  </dd>
                </div>
                <div className="py-1.5 flex items-center justify-between gap-3">
                  <dt className="text-zinc-500 dark:text-zinc-400">Voice</dt>
                  <dd className="font-medium text-zinc-900 dark:text-zinc-100">
                    {selectedVoiceName || 'Zephyr'}
                  </dd>
                </div>
                <div className="py-1.5 flex items-center justify-between gap-3">
                  <dt className="text-zinc-500 dark:text-zinc-400">Live Reader</dt>
                  <dd className="font-medium text-zinc-900 dark:text-zinc-100">
                    {docText.trim()
                      ? liveSyncLabel
                      : 'Waiting for document'}
                  </dd>
                </div>
                <div className="py-1.5 flex items-center justify-between gap-3">
                  <dt className="text-zinc-500 dark:text-zinc-400">Audio Playback</dt>
                  <dd className="font-medium text-zinc-900 dark:text-zinc-100">
                    {currentRecordings.length > 0
                      ? `${currentRecordings.length} recorded pages`
                      : liveAudioReady
                      ? 'Step 2 recording'
                      : driveAudioFileId
                      ? 'Google Drive WAV'
                      : 'Not recorded yet'}
                  </dd>
                </div>
              </dl>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};

export default CpHandoffPipeline;
