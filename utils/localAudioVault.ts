/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface HandoutMediaVaultRecord {
  handoutId: string;
  fullWavBlob?: Blob;
  perPageWavBlobs: Record<number, Blob>;
  pageRanges: Array<{ start: number; end: number }>;
  pageImages: string[];
  updatedAt: number;
}

const DB_NAME = 'cp_center_handout_vault_v1';
const STORE_NAME = 'handout_media';
const DB_VERSION = 1;

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'handoutId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open local media vault'));
  });
}

export async function saveHandoutMediaToVault(
  handoutId: string,
  partial: Partial<Omit<HandoutMediaVaultRecord, 'handoutId' | 'updatedAt'>>
): Promise<void> {
  try {
    const existing = await loadHandoutMediaFromVault(handoutId);
    const merged: HandoutMediaVaultRecord = {
      handoutId,
      fullWavBlob: partial.fullWavBlob !== undefined ? partial.fullWavBlob : existing?.fullWavBlob,
      perPageWavBlobs:
        partial.perPageWavBlobs !== undefined
          ? partial.perPageWavBlobs
          : existing?.perPageWavBlobs || {},
      pageRanges: partial.pageRanges !== undefined ? partial.pageRanges : existing?.pageRanges || [],
      pageImages: partial.pageImages !== undefined ? partial.pageImages : existing?.pageImages || [],
      updatedAt: Date.now(),
    };
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(merged);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Vault write failed'));
    });
    db.close();
  } catch (err) {
    console.warn('Could not persist handout media to local vault:', err);
  }
}

export async function loadHandoutMediaFromVault(
  handoutId: string
): Promise<HandoutMediaVaultRecord | null> {
  try {
    const db = await openVaultDb();
    const record = await new Promise<HandoutMediaVaultRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(handoutId);
      req.onsuccess = () => resolve((req.result as HandoutMediaVaultRecord) || null);
      req.onerror = () => reject(req.error || new Error('Vault read failed'));
    });
    db.close();
    return record;
  } catch {
    return null;
  }
}

export async function deleteHandoutMediaFromVault(handoutId: string): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(handoutId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Vault delete failed'));
    });
    db.close();
  } catch {}
}
