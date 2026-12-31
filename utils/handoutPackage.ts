/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import JSZip from 'jszip';
import { EDIT_KEY_RE, liveIdFromEditKey } from './handoutKey';
import { HandoutSettings, toPageName } from './handoutSettings';
import { SavedHandoutRecord } from './handoutStorage';
import { PageRecording, StoredTranslation, wavToMp3 } from './recordings';

export function recordingPath(
  folder: string,
  lang: string,
  page: number,
  type: 'mp3' | 'wav'
): string {
  return `${folder}/${lang}/page-${String(page + 1).padStart(2, '0')}.${type}`;
}

export function websiteAudioFolder(pageName: string): string {
  return `${pageName}-audio`;
}

/**
 * What goes on the website: a small page with every translation, plus compressed recordings
 * that a visitor's phone fetches one page at a time.
 */
export async function buildWebsitePackage(
  pageName: string,
  html: string,
  recordings: PageRecording[],
  onProgress?: (done: number, total: number) => void
): Promise<Blob> {
  const zip = new JSZip();
  zip.file(`${pageName}.html`, html);
  for (const [i, r] of recordings.entries()) {
    onProgress?.(i, recordings.length);
    zip.file(recordingPath(websiteAudioFolder(pageName), r.lang, r.page, 'mp3'), await wavToMp3(r.wav));
  }
  zip.file(
    'READ ME FIRST.txt',
    [
      `1. Unzip this file.`,
      `2. Upload "${pageName}.html"${
        recordings.length > 0 ? ` and the folder "${websiteAudioFolder(pageName)}"` : ''
      } to the handouts folder on the website. Keep them side by side.`,
      `3. When you update this handout, replace the old copies and keep the same names. Printed QR codes will keep working.`,
      '',
    ].join('\r\n')
  );
  return zip.generateAsync({ type: 'blob' });
}

/** Full-quality recordings for the center's own files. */
export async function buildWavArchive(
  pageName: string,
  recordings: PageRecording[]
): Promise<Blob> {
  const zip = new JSZip();
  for (const r of recordings) zip.file(recordingPath(`${pageName}-wav`, r.lang, r.page, 'wav'), r.wav);
  return zip.generateAsync({ type: 'blob' });
}

const STAFF_COPY_FORMAT = 'cp-handout-staff-copy';

export interface StaffCopy {
  record: SavedHandoutRecord;
  settings: HandoutSettings;
  pageImages: string[];
  recordings: PageRecording[];
  translations: StoredTranslation[];
}

/** A complete working copy that another staff member can open and keep updating. */
export async function buildStaffCopy(copy: StaffCopy): Promise<Blob> {
  const zip = new JSZip();
  const recordings = copy.recordings.map(({ wav, ...meta }) => {
    const file = recordingPath('recordings', meta.lang, meta.page, 'wav');
    zip.file(file, wav);
    return { ...meta, file };
  });
  zip.file(
    'handout.json',
    JSON.stringify({ format: STAFF_COPY_FORMAT, version: 1, ...copy, recordings })
  );
  return zip.generateAsync({ type: 'blob' });
}

export async function readStaffCopy(file: Blob): Promise<StaffCopy> {
  const invalid = new Error('That is not a staff copy. Choose the .zip saved with "Save staff copy".');
  let zip: JSZip;
  let data: any;
  try {
    zip = await JSZip.loadAsync(file);
    data = JSON.parse(await zip.file('handout.json')!.async('string'));
  } catch {
    throw invalid;
  }
  const record = data?.record;
  if (
    data?.format !== STAFF_COPY_FORMAT ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(record?.id || '') ||
    typeof record.title !== 'string' ||
    !Array.isArray(record.pages) ||
    !record.pages.every((p: unknown) => typeof p === 'string') ||
    !Array.isArray(record.webappFeaturedLangs) ||
    !EDIT_KEY_RE.test(data.settings?.editKey || '')
  ) {
    throw invalid;
  }
  const recordings: PageRecording[] = [];
  for (const { file: path, ...meta } of data.recordings || []) {
    const entry = zip.file(String(path));
    if (!entry || !Number.isInteger(meta.page) || typeof meta.lang !== 'string') continue;
    recordings.push({
      ...meta,
      handoutId: record.id,
      wav: new Blob([await entry.async('arraybuffer')], { type: 'audio/wav' }),
    });
  }
  return {
    record: { ...record, storageSource: 'local', ownerId: 'local' },
    settings: {
      editKey: data.settings.editKey,
      liveId: await liveIdFromEditKey(data.settings.editKey),
      isLive: Boolean(data.settings.isLive),
      checkedLangs: Array.isArray(data.settings.checkedLangs) ? data.settings.checkedLangs.map(String) : [],
      ...(data.settings.pageName ? { pageName: toPageName(String(data.settings.pageName)) } : {}),
    },
    pageImages: Array.isArray(data.pageImages) ? data.pageImages.map(String) : [],
    recordings,
    translations: (data.translations || []).map((t: StoredTranslation) => ({
      ...t,
      handoutId: record.id,
    })),
  };
}
