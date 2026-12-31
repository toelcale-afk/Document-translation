/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * A live page's address is derived from a secret edit key, so the server can check
 * that whoever is publishing owns the page without storing anything. Visitors only
 * ever see the address (it is in the QR code), which cannot be turned back into the key.
 */
export const LIVE_ID_RE = /^live_[a-f0-9]{40}$/;
export const EDIT_KEY_RE = /^[a-f0-9]{64}$/;
export const EDIT_KEY_HEADER = 'x-handout-key';

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function createEditKey(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

export async function liveIdFromEditKey(editKey: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(editKey));
  return `live_${toHex(new Uint8Array(digest)).slice(0, 40)}`;
}
