/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/** Carries a staff member's own Google key to this app's server, which uses it for that request only. */
export const GEMINI_KEY_HEADER = 'x-gemini-key';
export const GEMINI_KEY_RE = /^[A-Za-z0-9_.-]{20,200}$/;
export const NO_KEY_CODE = 'no-key';

const STORAGE_KEY = 'cp_gemini_key_v1';

export function getGeminiKey(): string {
  try {
    const key = localStorage.getItem(STORAGE_KEY) || '';
    return GEMINI_KEY_RE.test(key) ? key : '';
  } catch {
    return '';
  }
}

export function saveGeminiKey(key: string): void {
  localStorage.setItem(STORAGE_KEY, key);
}

export function removeGeminiKey(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function aiRequestHeaders(key: string = getGeminiKey()): Record<string, string> {
  return { 'Content-Type': 'application/json', ...(key ? { [GEMINI_KEY_HEADER]: key } : {}) };
}
