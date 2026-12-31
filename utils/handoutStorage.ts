/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { DocumentLanguage, PersonalVoiceProfile, VoiceEqSettings } from '../types';
import { FLAT_EQ_SETTINGS } from './audioProcessing';
import { EDIT_KEY_HEADER } from './handoutKey';
import { db, handleFirestoreError, OperationType } from './firebase';

export interface SavedHandoutRecord {
  id: string;
  ownerId: string;
  title: string;
  yearTag: string;
  sourceLink: string;
  scriptId: string;
  webAppUrl: string;
  driveAudioLink: string;
  voiceName: string;
  styleDirection: string;
  language: DocumentLanguage;
  caption: string;
  webappShowLangPicker: boolean;
  webappFeaturedLangs: Array<Exclude<DocumentLanguage, 'auto'>>;
  eq: VoiceEqSettings;
  pages: string[];
  previousPages: string[];
  changedPageIndices: number[];
  versionNumber: number;
  updatedAtMs: number;
  createdAtMs: number;
  storageSource: 'cloud' | 'local';
}

export interface SavedHandoutRevision {
  id: string;
  handoutId: string;
  yearTag: string;
  versionNumber: number;
  summary: string;
  pages: string[];
  changedPageIndices: number[];
  createdAtMs: number;
}

export interface SaveHandoutInput {
  id?: string;
  title: string;
  yearTag: string;
  sourceLink: string;
  scriptId: string;
  webAppUrl: string;
  driveAudioLink: string;
  voiceName: string;
  styleDirection: string;
  language: DocumentLanguage;
  caption: string;
  webappShowLangPicker: boolean;
  webappFeaturedLangs: Array<Exclude<DocumentLanguage, 'auto'>>;
  eq: VoiceEqSettings;
  pages: string[];
  previousPages: string[];
  changedPageIndices: number[];
  versionNumber?: number;
  revisionSummary?: string;
  existingCreatedAt?: unknown;
}

const LOCAL_HANDOUTS_STORAGE_KEY = 'cp_saved_handouts_library_v1';
const LOCAL_REVISIONS_STORAGE_KEY = 'cp_saved_handout_revisions_v1';
const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function sanitizeEq(eq?: Partial<VoiceEqSettings> | null): VoiceEqSettings {
  return {
    bass: clampNum(eq?.bass, -12, 12, FLAT_EQ_SETTINGS.bass),
    warmth: clampNum(eq?.warmth, -12, 12, FLAT_EQ_SETTINGS.warmth),
    presence: clampNum(eq?.presence, -12, 12, FLAT_EQ_SETTINGS.presence),
    clarity: clampNum(eq?.clarity, -12, 12, FLAT_EQ_SETTINGS.clarity),
    air: clampNum(eq?.air, -12, 12, FLAT_EQ_SETTINGS.air),
    pitchShift: clampNum(eq?.pitchShift, -6, 6, FLAT_EQ_SETTINGS.pitchShift),
    speed: clampNum(eq?.speed, 0.75, 1.35, FLAT_EQ_SETTINGS.speed),
  };
}

export function generateSafeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  const cleanedPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'doc';
  return `${cleanedPrefix}_${ts}_${rand}`;
}

function sanitizePages(pages: string[], maxTotalChars = 350000): string[] {
  const result: string[] = [];
  let remaining = maxTotalChars;
  for (const raw of pages.slice(0, 50)) {
    if (remaining <= 0) break;
    const cap = Math.min(14500, remaining);
    const chunk = String(raw || '').slice(0, cap);
    result.push(chunk);
    remaining -= chunk.length;
  }
  return result;
}

function sanitizeChangedIndices(indices: number[]): number[] {
  const unique = Array.from(
    new Set(
      indices
        .map((n) => Math.trunc(Number(n)))
        .filter((n) => Number.isInteger(n) && n >= 0 && n < 50)
    )
  ).sort((a, b) => a - b);
  return unique.slice(0, 50);
}

function timestampToMs(ts: unknown): number {
  if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  return Date.now();
}

export function loadLocalHandouts(): SavedHandoutRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_HANDOUTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === 'string' && typeof item.title === 'string')
      .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  } catch {
    return [];
  }
}

export function saveLocalHandouts(items: SavedHandoutRecord[]): void {
  try {
    localStorage.setItem(LOCAL_HANDOUTS_STORAGE_KEY, JSON.stringify(items.slice(0, 40)));
  } catch {}
}

export function loadLocalRevisions(handoutId: string): SavedHandoutRevision[] {
  try {
    const raw = localStorage.getItem(LOCAL_REVISIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, SavedHandoutRevision[]>;
    const list = parsed?.[handoutId];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveLocalRevision(handoutId: string, revision: SavedHandoutRevision): void {
  try {
    const raw = localStorage.getItem(LOCAL_REVISIONS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, SavedHandoutRevision[]>) : {};
    const current = Array.isArray(parsed[handoutId]) ? parsed[handoutId] : [];
    parsed[handoutId] = [revision, ...current.filter((r) => r.id !== revision.id)].slice(0, 15);
    localStorage.setItem(LOCAL_REVISIONS_STORAGE_KEY, JSON.stringify(parsed));
  } catch {}
}

export function saveHandoutLocally(input: SaveHandoutInput): SavedHandoutRecord {
  const existingList = loadLocalHandouts();
  const id = input.id && VALID_ID_REGEX.test(input.id) ? input.id : generateSafeDocId('handout');
  const existing = existingList.find((h) => h.id === id);
  const now = Date.now();
  const versionNumber = Math.max(1, Math.min(10000, input.versionNumber || (existing ? existing.versionNumber + 1 : 1)));

  const record: SavedHandoutRecord = {
    id,
    ownerId: 'local',
    title: (input.title || 'CP Center Handout').trim().slice(0, 120) || 'CP Center Handout',
    yearTag: (input.yearTag || String(new Date().getFullYear())).trim().slice(0, 24),
    sourceLink: (input.sourceLink || '').trim().slice(0, 1000),
    scriptId: (input.scriptId || '').trim().slice(0, 160),
    webAppUrl: (input.webAppUrl || '').trim().slice(0, 1000),
    driveAudioLink: (input.driveAudioLink || '').trim().slice(0, 1000),
    voiceName: (input.voiceName || 'Zephyr').trim().slice(0, 80),
    styleDirection: (input.styleDirection || '').trim().slice(0, 300),
    language: input.language || 'auto',
    caption: (input.caption || 'Scan to listen & read — CP Center').trim().slice(0, 120),
    webappShowLangPicker: Boolean(input.webappShowLangPicker),
    webappFeaturedLangs: input.webappFeaturedLangs.slice(0, 20),
    eq: sanitizeEq(input.eq),
    pages: sanitizePages(input.pages),
    previousPages: sanitizePages(input.previousPages),
    changedPageIndices: sanitizeChangedIndices(input.changedPageIndices),
    versionNumber,
    createdAtMs: existing?.createdAtMs || now,
    updatedAtMs: now,
    storageSource: 'local',
  };

  const nextList = [record, ...existingList.filter((h) => h.id !== id)];
  saveLocalHandouts(nextList);

  saveLocalRevision(id, {
    id: generateSafeDocId(`v${versionNumber}`),
    handoutId: id,
    yearTag: record.yearTag,
    versionNumber,
    summary: (input.revisionSummary || `Saved version ${versionNumber}`).slice(0, 300),
    pages: record.pages,
    changedPageIndices: record.changedPageIndices,
    createdAtMs: now,
  });

  return record;
}

export function deleteLocalHandout(handoutId: string): void {
  const next = loadLocalHandouts().filter((h) => h.id !== handoutId);
  saveLocalHandouts(next);
}

export async function listCloudHandouts(uid: string): Promise<SavedHandoutRecord[]> {
  const path = 'handouts';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          ownerId: String(d.ownerId || uid),
          title: String(d.title || 'CP Center Handout'),
          yearTag: String(d.yearTag || ''),
          sourceLink: String(d.sourceLink || ''),
          scriptId: String(d.scriptId || ''),
          webAppUrl: String(d.webAppUrl || ''),
          driveAudioLink: String(d.driveAudioLink || ''),
          voiceName: String(d.voiceName || 'Zephyr'),
          styleDirection: String(d.styleDirection || ''),
          language: String(d.language || 'auto') as DocumentLanguage,
          caption: String(d.caption || 'Scan to listen & read — CP Center'),
          webappShowLangPicker: Boolean(d.webappShowLangPicker),
          webappFeaturedLangs: Array.isArray(d.webappFeaturedLangs)
            ? (d.webappFeaturedLangs as Array<Exclude<DocumentLanguage, 'auto'>>)
            : (['en', 'es'] as Array<Exclude<DocumentLanguage, 'auto'>>),
          eq: sanitizeEq(d.eq),
          pages: Array.isArray(d.pages) ? d.pages.map(String) : [],
          previousPages: Array.isArray(d.previousPages) ? d.previousPages.map(String) : [],
          changedPageIndices: Array.isArray(d.changedPageIndices)
            ? d.changedPageIndices.map(Number).filter(Number.isInteger)
            : [],
          versionNumber: typeof d.versionNumber === 'number' ? d.versionNumber : 1,
          createdAtMs: timestampToMs(d.createdAt),
          updatedAtMs: timestampToMs(d.updatedAt),
          storageSource: 'cloud' as const,
        };
      })
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveHandoutToCloud(
  uid: string,
  input: SaveHandoutInput,
  isExistingCloudDoc: boolean
): Promise<SavedHandoutRecord> {
  const handoutId =
    input.id && VALID_ID_REGEX.test(input.id) ? input.id : generateSafeDocId('handout');
  const handoutPath = `handouts/${handoutId}`;
  const versionNumber = Math.max(1, Math.min(10000, Math.trunc(input.versionNumber || 1)));
  const revisionId = generateSafeDocId(`v${versionNumber}`);
  const revisionPath = `handouts/${handoutId}/revisions/${revisionId}`;

  const cleanPages = sanitizePages(input.pages);
  const cleanPrevPages = sanitizePages(input.previousPages);
  const cleanChanged = sanitizeChangedIndices(input.changedPageIndices);
  const cleanEq = sanitizeEq(input.eq);
  const cleanFeatured = input.webappFeaturedLangs
    .map((c) => String(c).slice(0, 24))
    .slice(0, 20) as Array<Exclude<DocumentLanguage, 'auto'>>;
  const cleanTitle = (input.title || 'CP Center Handout').trim().slice(0, 120) || 'CP Center Handout';
  const cleanYear = (input.yearTag || String(new Date().getFullYear())).trim().slice(0, 24);

  const mutableFields = {
    title: cleanTitle,
    yearTag: cleanYear,
    sourceLink: (input.sourceLink || '').trim().slice(0, 1000),
    scriptId: (input.scriptId || '').trim().slice(0, 160),
    webAppUrl: (input.webAppUrl || '').trim().slice(0, 1000),
    driveAudioLink: (input.driveAudioLink || '').trim().slice(0, 1000),
    voiceName: (input.voiceName || 'Zephyr').trim().slice(0, 80),
    styleDirection: (input.styleDirection || '').trim().slice(0, 300),
    language: String(input.language || 'auto').slice(0, 24),
    caption: (input.caption || 'Scan to listen & read — CP Center').trim().slice(0, 120),
    webappShowLangPicker: Boolean(input.webappShowLangPicker),
    webappFeaturedLangs: cleanFeatured,
    eq: cleanEq,
    pages: cleanPages,
    previousPages: cleanPrevPages,
    changedPageIndices: cleanChanged,
    versionNumber,
    updatedAt: serverTimestamp(),
  };

  let docExistsInCloud = isExistingCloudDoc;
  try {
    const handoutRef = doc(db, 'handouts', handoutId);
    try {
      const existingSnap = await getDoc(handoutRef);
      docExistsInCloud = existingSnap.exists();
    } catch {
      docExistsInCloud = isExistingCloudDoc;
    }

    const batch = writeBatch(db);

    if (docExistsInCloud) {
      batch.update(handoutRef, mutableFields);
    } else {
      batch.set(handoutRef, {
        ownerId: uid,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }

    const revRef = doc(db, 'handouts', handoutId, 'revisions', revisionId);
    batch.set(revRef, {
      ownerId: uid,
      handoutId,
      yearTag: cleanYear,
      versionNumber,
      summary: (input.revisionSummary || `Saved version ${versionNumber}`).trim().slice(0, 300),
      pages: cleanPages,
      changedPageIndices: cleanChanged,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      docExistsInCloud ? OperationType.UPDATE : OperationType.CREATE,
      docExistsInCloud ? handoutPath : revisionPath
    );
  }

  const now = Date.now();
  return {
    id: handoutId,
    ownerId: uid,
    title: cleanTitle,
    yearTag: cleanYear,
    sourceLink: mutableFields.sourceLink,
    scriptId: mutableFields.scriptId,
    webAppUrl: mutableFields.webAppUrl,
    driveAudioLink: mutableFields.driveAudioLink,
    voiceName: mutableFields.voiceName,
    styleDirection: mutableFields.styleDirection,
    language: mutableFields.language as DocumentLanguage,
    caption: mutableFields.caption,
    webappShowLangPicker: mutableFields.webappShowLangPicker,
    webappFeaturedLangs: cleanFeatured,
    eq: cleanEq,
    pages: cleanPages,
    previousPages: cleanPrevPages,
    changedPageIndices: cleanChanged,
    versionNumber,
    createdAtMs: now,
    updatedAtMs: now,
    storageSource: 'cloud',
  };
}

export async function listCloudRevisions(
  uid: string,
  handoutId: string
): Promise<SavedHandoutRevision[]> {
  const path = `handouts/${handoutId}/revisions`;
  try {
    const q = query(
      collection(db, 'handouts', handoutId, 'revisions'),
      where('ownerId', '==', uid),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          handoutId,
          yearTag: String(d.yearTag || ''),
          versionNumber: typeof d.versionNumber === 'number' ? d.versionNumber : 1,
          summary: String(d.summary || ''),
          pages: Array.isArray(d.pages) ? d.pages.map(String) : [],
          changedPageIndices: Array.isArray(d.changedPageIndices)
            ? d.changedPageIndices.map(Number).filter(Number.isInteger)
            : [],
          createdAtMs: timestampToMs(d.createdAt),
        };
      })
      .sort((a, b) => b.versionNumber - a.versionNumber || b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteCloudHandout(uid: string, handoutId: string): Promise<void> {
  const path = `handouts/${handoutId}`;
  try {
    // Clean up child revisions first so no orphaned records remain
    const revSnap = await getDocs(
      query(
        collection(db, 'handouts', handoutId, 'revisions'),
        where('ownerId', '==', uid),
        limit(50)
      )
    );
    for (const r of revSnap.docs) {
      await deleteDoc(r.ref);
    }
    await deleteDoc(doc(db, 'handouts', handoutId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listCloudPersonalVoices(uid: string): Promise<PersonalVoiceProfile[]> {
  const path = 'personalVoices';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        name: String(d.name || 'Saved Voice'),
        baseVoice: String(d.baseVoice || 'Zephyr'),
        styleDirection: String(d.styleDirection || ''),
        eq: sanitizeEq(d.eq),
        createdAt: new Date(timestampToMs(d.createdAt)).toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudPersonalVoice(
  uid: string,
  profile: PersonalVoiceProfile,
  existsInCloud: boolean
): Promise<void> {
  const safeId = VALID_ID_REGEX.test(profile.id) ? profile.id : generateSafeDocId('voice');
  const path = `personalVoices/${safeId}`;
  const mutable = {
    name: (profile.name || 'Saved Voice').trim().slice(0, 80) || 'Saved Voice',
    baseVoice: (profile.baseVoice || 'Zephyr').trim().slice(0, 80) || 'Zephyr',
    styleDirection: (profile.styleDirection || '').trim().slice(0, 300),
    eq: sanitizeEq(profile.eq),
    updatedAt: serverTimestamp(),
  };

  let docExists = existsInCloud;
  try {
    const ref = doc(db, 'personalVoices', safeId);
    try {
      const existingSnap = await getDoc(ref);
      docExists = existingSnap.exists();
    } catch {
      docExists = existsInCloud;
    }

    if (docExists) {
      await updateDoc(ref, mutable);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...mutable,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      docExists ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function deleteCloudPersonalVoice(voiceId: string): Promise<void> {
  const path = `personalVoices/${voiceId}`;
  try {
    await deleteDoc(doc(db, 'personalVoices', voiceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface PublishedLiveReaderData {
  id: string;
  title: string;
  yearTag: string;
  sourceLink: string;
  driveAudioLink: string;
  voiceName: string;
  styleDirection: string;
  language: DocumentLanguage;
  webappShowLangPicker: boolean;
  webappFeaturedLangs: Array<Exclude<DocumentLanguage, 'auto'>>;
  eq: VoiceEqSettings;
  pages: string[];
  pageImages: string[];
  versionNumber: number;
  updatedAtMs: number;
  hasAudio?: boolean;
  audioUrl?: string | null;
}

const LOCAL_PUBLISHED_KEY_PREFIX = 'cp_published_live_reader_v1_';

export async function publishLiveReaderHandout(
  data: Omit<PublishedLiveReaderData, 'updatedAtMs' | 'hasAudio' | 'audioUrl'>,
  options: { editKey: string; uid?: string | null; emailVerified?: boolean }
): Promise<{ ok: boolean; syncedToServer: boolean; syncedToCloud: boolean }> {
  const safeId = data.id;
  const cleanPages = sanitizePages(data.pages, 300000);
  const cleanFeatured = data.webappFeaturedLangs
    .map((c) => String(c).slice(0, 24))
    .slice(0, 20) as Array<Exclude<DocumentLanguage, 'auto'>>;
  const cleanEq = sanitizeEq(data.eq);
  const now = Date.now();

  const localRecord: PublishedLiveReaderData = {
    ...data,
    id: safeId,
    title: (data.title || 'CP Center Handout').trim().slice(0, 120) || 'CP Center Handout',
    yearTag: (data.yearTag || '').trim().slice(0, 24),
    pages: cleanPages,
    pageImages: (data.pageImages || []).slice(0, 10),
    webappFeaturedLangs: cleanFeatured.length > 0 ? cleanFeatured : ['en', 'es'],
    eq: cleanEq,
    versionNumber: Math.max(1, Math.min(10000, Math.trunc(data.versionNumber || 1))),
    updatedAtMs: now,
  };

  try {
    localStorage.setItem(`${LOCAL_PUBLISHED_KEY_PREFIX}${safeId}`, JSON.stringify(localRecord));
  } catch {}

  let syncedToServer = false;
  try {
    const res = await fetch(`/api/published-handouts/${encodeURIComponent(safeId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', [EDIT_KEY_HEADER]: options.editKey },
      body: JSON.stringify(localRecord),
    });
    syncedToServer = res.ok;
  } catch {
    syncedToServer = false;
  }

  let syncedToCloud = false;
  if (options.uid && options.emailVerified) {
    const ref = doc(db, 'publishedHandouts', safeId);
    const mutable = {
      title: localRecord.title,
      yearTag: localRecord.yearTag,
      sourceLink: (localRecord.sourceLink || '').trim().slice(0, 1000),
      driveAudioLink: (localRecord.driveAudioLink || '').trim().slice(0, 1000),
      voiceName: (localRecord.voiceName || 'Zephyr').trim().slice(0, 80),
      styleDirection: (localRecord.styleDirection || '').trim().slice(0, 300),
      language: String(localRecord.language || 'auto').slice(0, 24),
      webappShowLangPicker: Boolean(localRecord.webappShowLangPicker),
      webappFeaturedLangs: localRecord.webappFeaturedLangs,
      eq: cleanEq,
      pages: cleanPages,
      versionNumber: localRecord.versionNumber,
      updatedAt: serverTimestamp(),
    };
    try {
      const snap = await getDoc(ref);
      if (snap.exists() && snap.data()?.ownerId === options.uid) {
        await updateDoc(ref, mutable);
        syncedToCloud = true;
      } else if (!snap.exists()) {
        await setDoc(ref, {
          ownerId: options.uid,
          ...mutable,
          createdAt: serverTimestamp(),
        });
        syncedToCloud = true;
      }
    } catch {
      syncedToCloud = false;
    }
  }

  return {
    ok: syncedToServer || syncedToCloud,
    syncedToServer,
    syncedToCloud,
  };
}

export async function publishLiveReaderAudio(
  handoutId: string,
  wavBlob: Blob,
  editKey: string
): Promise<boolean> {
  if (!VALID_ID_REGEX.test(handoutId) || !wavBlob || wavBlob.size < 44 || wavBlob.size > 14.5 * 1024 * 1024) {
    return false;
  }
  try {
    const res = await fetch(`/api/published-handouts/${encodeURIComponent(handoutId)}/audio`, {
      method: 'PUT',
      headers: { 'Content-Type': 'audio/wav', [EDIT_KEY_HEADER]: editKey },
      body: wavBlob,
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Removes the public copy everywhere it was published. Throws if any copy may still be online. */
export async function unpublishLiveReaderHandout(
  liveId: string,
  editKey: string,
  uid?: string | null
): Promise<void> {
  const res = await fetch(`/api/published-handouts/${encodeURIComponent(liveId)}`, {
    method: 'DELETE',
    headers: { [EDIT_KEY_HEADER]: editKey },
  });
  if (!res.ok) throw new Error('The live page could not be taken offline. Please try again.');
  if (uid) {
    const ref = doc(db, 'publishedHandouts', liveId);
    const snap = await getDoc(ref);
    if (snap.exists()) await deleteDoc(ref);
  }
  localStorage.removeItem(`${LOCAL_PUBLISHED_KEY_PREFIX}${liveId}`);
}

export async function fetchPublishedLiveReader(
  handoutId: string
): Promise<PublishedLiveReaderData | null> {
  if (!VALID_ID_REGEX.test(handoutId)) return null;

  // 1. Live Express server store (includes PDF page images + WAV audio URL)
  try {
    const res = await fetch(`/api/published-handouts/${encodeURIComponent(handoutId)}`);
    if (res.ok) {
      const data = await res.json();
      if (data && Array.isArray(data.pages) && data.pages.length > 0) {
        return {
          id: handoutId,
          title: String(data.title || 'CP Center Handout'),
          yearTag: String(data.yearTag || ''),
          sourceLink: String(data.sourceLink || ''),
          driveAudioLink: String(data.driveAudioLink || ''),
          voiceName: String(data.voiceName || 'Zephyr'),
          styleDirection: String(data.styleDirection || ''),
          language: String(data.language || 'auto') as DocumentLanguage,
          webappShowLangPicker: data.webappShowLangPicker !== false,
          webappFeaturedLangs: Array.isArray(data.webappFeaturedLangs)
            ? (data.webappFeaturedLangs as Array<Exclude<DocumentLanguage, 'auto'>>)
            : (['en', 'es'] as Array<Exclude<DocumentLanguage, 'auto'>>),
          eq: sanitizeEq(data.eq),
          pages: data.pages.map(String),
          pageImages: Array.isArray(data.pageImages) ? data.pageImages.map(String) : [],
          versionNumber: typeof data.versionNumber === 'number' ? data.versionNumber : 1,
          updatedAtMs: typeof data.updatedAtMs === 'number' ? data.updatedAtMs : Date.now(),
          hasAudio: Boolean(data.hasAudio),
          audioUrl: typeof data.audioUrl === 'string' ? data.audioUrl : null,
        };
      }
    }
  } catch {}

  // 2. Public Firestore snapshot fallback (survives server cold starts)
  try {
    const snap = await getDoc(doc(db, 'publishedHandouts', handoutId));
    if (snap.exists()) {
      const d = snap.data();
      return {
        id: handoutId,
        title: String(d.title || 'CP Center Handout'),
        yearTag: String(d.yearTag || ''),
        sourceLink: String(d.sourceLink || ''),
        driveAudioLink: String(d.driveAudioLink || ''),
        voiceName: String(d.voiceName || 'Zephyr'),
        styleDirection: String(d.styleDirection || ''),
        language: String(d.language || 'auto') as DocumentLanguage,
        webappShowLangPicker: d.webappShowLangPicker !== false,
        webappFeaturedLangs: Array.isArray(d.webappFeaturedLangs)
          ? (d.webappFeaturedLangs as Array<Exclude<DocumentLanguage, 'auto'>>)
          : (['en', 'es'] as Array<Exclude<DocumentLanguage, 'auto'>>),
        eq: sanitizeEq(d.eq),
        pages: Array.isArray(d.pages) ? d.pages.map(String) : [],
        pageImages: [],
        versionNumber: typeof d.versionNumber === 'number' ? d.versionNumber : 1,
        updatedAtMs: timestampToMs(d.updatedAt),
        hasAudio: false,
        audioUrl: null,
      };
    }
  } catch {}

  // 3. Same-browser localStorage cache fallback
  try {
    const raw = localStorage.getItem(`${LOCAL_PUBLISHED_KEY_PREFIX}${handoutId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as PublishedLiveReaderData;
      if (parsed && Array.isArray(parsed.pages) && parsed.pages.length > 0) {
        return parsed;
      }
    }
  } catch {}

  return null;
}
