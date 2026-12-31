/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { StoredTranslation, loadAllTranslations } from './recordings';

function paragraphs(text: string): string[] {
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** Maps source pages, and paragraphs where they line up, to wording already saved. */
export function buildTranslationMemory(stored: StoredTranslation[]): Map<string, string> {
  const memory = new Map<string, string>();
  for (const { pages } of stored) {
    for (const { source, text } of pages) {
      if (!text.trim()) continue;
      const from = paragraphs(source);
      const to = paragraphs(text);
      if (from.length === to.length) from.forEach((p, i) => memory.set(p, to[i]));
      memory.set(source.trim(), text);
    }
  }
  return memory;
}

/** The open handout's own wording wins over the same paragraph in another handout. */
export async function loadTranslationMemory(
  lang: string,
  handoutId: string
): Promise<Map<string, string>> {
  const stored = (await loadAllTranslations()).filter((t) => t.lang === lang);
  return buildTranslationMemory([
    ...stored.filter((t) => t.handoutId !== handoutId),
    ...stored.filter((t) => t.handoutId === handoutId),
  ]);
}

export async function translateWithMemory(
  page: string,
  memory: Map<string, string>,
  translate: (text: string) => Promise<string>
): Promise<string> {
  const key = page.trim();
  if (!key) return '';
  const whole = memory.get(key);
  if (whole !== undefined) return whole;

  const parts = paragraphs(page);
  const missing = parts.filter((p) => !memory.has(p));
  if (missing.length < parts.length) {
    const fresh = missing.length > 0 ? paragraphs(await translate(missing.join('\n\n'))) : [];
    if (fresh.length === missing.length) {
      let next = 0;
      return parts.map((p) => memory.get(p) ?? fresh[next++]).join('\n\n');
    }
  }
  return translate(page);
}
