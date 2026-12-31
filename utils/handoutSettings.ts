/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createEditKey, EDIT_KEY_RE, liveIdFromEditKey } from './handoutKey';

/** Per-handout facts that must never change once a QR code is printed. */
export interface HandoutSettings {
  /** Web page name without ".html". Set once the page is first downloaded or edited by staff. */
  pageName?: string;
  /** Secret that allows updating the live page. Never sent to visitors. */
  editKey: string;
  liveId: string;
  /** Languages a fluent speaker has approved for the website. */
  checkedLangs?: string[];
  /** Whether staff have chosen to put the live page online. */
  isLive?: boolean;
}

const STORAGE_KEY = 'cp_handout_settings_v1';

function loadAll(): Record<string, HandoutSettings> {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function updateHandoutSettings(
  handoutId: string,
  patch: Partial<HandoutSettings>
): HandoutSettings {
  const all = loadAll();
  all[handoutId] = { ...all[handoutId], ...patch };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  return all[handoutId];
}

export async function getHandoutSettings(handoutId: string): Promise<HandoutSettings> {
  const existing = loadAll()[handoutId];
  if (existing && EDIT_KEY_RE.test(existing.editKey || '')) return existing;
  const editKey = createEditKey();
  return updateHandoutSettings(handoutId, { editKey, liveId: await liveIdFromEditKey(editKey) });
}

export function deleteHandoutSettings(handoutId: string): void {
  const all = loadAll();
  delete all[handoutId];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}

export function toPageName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\.html?$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/** Leaves years out so next year's edition keeps the same address. */
export function defaultPageName(title: string): string {
  return toPageName(title.replace(/\b(19|20)\d{2}\b/g, ' ')) || 'cp-handout';
}
