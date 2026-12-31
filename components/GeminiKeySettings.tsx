/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { KeyRound, Loader2 } from 'lucide-react';
import {
  GEMINI_KEY_RE,
  aiRequestHeaders,
  getGeminiKey,
  removeGeminiKey,
  saveGeminiKey,
} from '../utils/geminiKey';

const buttonClass =
  'px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-800 dark:text-zinc-100 inline-flex items-center gap-1.5 disabled:opacity-50';

const GeminiKeySettings: React.FC = () => {
  const [savedKey, setSavedKey] = useState(getGeminiKey);
  const [serverHasKey, setServerHasKey] = useState<boolean | null>(null);
  const [draft, setDraft] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((h) => setServerHasKey(Boolean(h?.hasGeminiKey)))
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const key = draft.trim();
    if (!GEMINI_KEY_RE.test(key)) {
      setError('That does not look like a Google API key. Copy the whole key and paste it again.');
      return;
    }
    setError(null);
    setIsTesting(true);
    try {
      const res = await fetch('/api/check-key', { method: 'POST', headers: aiRequestHeaders(key), body: '{}' });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.error || 'The key could not be tested. Please try again.');
      saveGeminiKey(key);
      setSavedKey(key);
      setDraft('');
      setIsEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The key could not be tested. Please try again.');
    } finally {
      setIsTesting(false);
    }
  };

  const handleRemove = () => {
    removeGeminiKey();
    setSavedKey('');
  };

  const status = savedKey
    ? `Using your key ending in ${savedKey.slice(-4)}. It is saved only in this browser.`
    : serverHasKey
    ? 'Using the key set up for this app. You can use your own instead.'
    : serverHasKey === false
    ? 'Add a key to turn on AI translation, AI checks and Google voices. Without one, the built-in dictionary checks and your own uploaded recordings still work.'
    : '';

  return (
    <section
      aria-label="Google API key"
      className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-4 py-3 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2 max-w-2xl">
          <KeyRound size={14} className="mt-0.5 shrink-0 text-zinc-500" />
          <div>
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-white">Google API key</h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">{status}</p>
          </div>
        </div>
        {!isEditing && (
          <div className="flex items-center gap-2">
            {savedKey && (
              <button type="button" className={buttonClass} onClick={handleRemove}>
                Remove key
              </button>
            )}
            <button type="button" className={buttonClass} onClick={() => setIsEditing(true)}>
              {savedKey ? 'Change key' : 'Add key'}
            </button>
          </div>
        )}
      </div>
      {isEditing && (
        <form onSubmit={(e) => void handleSave(e)} className="flex flex-wrap items-center gap-2">
          <label htmlFor="gemini-key" className="sr-only">
            Google API key
          </label>
          <input
            id="gemini-key"
            type="password"
            autoComplete="off"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Paste the key"
            className="flex-1 min-w-[200px] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-900 dark:text-white"
          />
          <button type="submit" className={buttonClass} disabled={isTesting}>
            {isTesting && <Loader2 size={12} className="animate-spin" />}
            {isTesting ? 'Testing…' : 'Test and save'}
          </button>
          <button
            type="button"
            className={buttonClass}
            onClick={() => {
              setIsEditing(false);
              setDraft('');
              setError(null);
            }}
          >
            Cancel
          </button>
          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            Get a key from Google
          </a>
        </form>
      )}
      {error && (
        <p role="alert" className="text-xs font-medium text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </section>
  );
};

export default GeminiKeySettings;
