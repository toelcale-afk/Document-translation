/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface SentenceDiffOp {
  id: string;
  type: 'same' | 'removed' | 'added' | 'modified';
  oldSentence?: string;
  newSentence?: string;
}

export interface PageDiffSummary {
  pageIndex: number;
  oldPageText: string;
  newPageText: string;
  ops: SentenceDiffOp[];
  hasChanges: boolean;
  removedCount: number;
  addedCount: number;
  modifiedCount: number;
}

/**
 * Splits a block of page text into clean sentences / standalone lines so updates
 * can cut, add, or replace individual sentences cleanly.
 */
export function splitIntoSentences(text: string): string[] {
  const clean = text.replace(/\r\n?/g, '\n').trim();
  if (!clean) return [];

  const paragraphs = clean
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const sentences: string[] = [];
  for (const para of paragraphs) {
    const parts = para.match(/[^.!?。！？]+(?:[.!?。！？]+["'”’)]*|$)/g);
    if (!parts) {
      sentences.push(para);
      continue;
    }
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed) sentences.push(trimmed);
    }
  }
  return sentences;
}

function normalizeForCompare(sentence: string): string {
  return sentence.replace(/\s+/g, ' ').trim();
}

/**
 * Computes an LCS-based sentence diff and pairs adjacent removed+added blocks
 * into 'modified' operations when their positions align.
 */
export function computeSentenceDiff(oldText: string, newText: string): SentenceDiffOp[] {
  const a = splitIntoSentences(oldText);
  const b = splitIntoSentences(newText);
  const m = a.length;
  const n = b.length;

  // Guard against extremely dense single-page tables/lists
  if (m * n > 90000) {
    const ops: SentenceDiffOp[] = [];
    const maxLen = Math.max(m, n);
    for (let i = 0; i < maxLen; i++) {
      const oldS = a[i];
      const newS = b[i];
      if (oldS !== undefined && newS !== undefined) {
        if (normalizeForCompare(oldS) === normalizeForCompare(newS)) {
          ops.push({ id: `s-${i}`, type: 'same', oldSentence: oldS, newSentence: newS });
        } else {
          ops.push({ id: `m-${i}`, type: 'modified', oldSentence: oldS, newSentence: newS });
        }
      } else if (oldS !== undefined) {
        ops.push({ id: `r-${i}`, type: 'removed', oldSentence: oldS });
      } else if (newS !== undefined) {
        ops.push({ id: `a-${i}`, type: 'added', newSentence: newS });
      }
    }
    return ops;
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    const normA = normalizeForCompare(a[i]);
    for (let j = n - 1; j >= 0; j--) {
      if (normA === normalizeForCompare(b[j])) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const rawOps: Array<{ type: 'same' | 'removed' | 'added'; oldSentence?: string; newSentence?: string }> = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (normalizeForCompare(a[i]) === normalizeForCompare(b[j])) {
      rawOps.push({ type: 'same', oldSentence: a[i], newSentence: b[j] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rawOps.push({ type: 'removed', oldSentence: a[i] });
      i++;
    } else {
      rawOps.push({ type: 'added', newSentence: b[j] });
      j++;
    }
  }
  while (i < m) {
    rawOps.push({ type: 'removed', oldSentence: a[i] });
    i++;
  }
  while (j < n) {
    rawOps.push({ type: 'added', newSentence: b[j] });
    j++;
  }

  // Pair contiguous runs of removed + added into modified sentences where 1-to-1
  const paired: SentenceDiffOp[] = [];
  let idx = 0;
  let opCounter = 0;
  while (idx < rawOps.length) {
    if (rawOps[idx].type === 'same') {
      paired.push({
        id: `op-${opCounter++}`,
        type: 'same',
        oldSentence: rawOps[idx].oldSentence,
        newSentence: rawOps[idx].newSentence,
      });
      idx++;
      continue;
    }

    const removedRun: string[] = [];
    while (idx < rawOps.length && rawOps[idx].type === 'removed') {
      if (rawOps[idx].oldSentence) removedRun.push(rawOps[idx].oldSentence!);
      idx++;
    }
    const addedRun: string[] = [];
    while (idx < rawOps.length && rawOps[idx].type === 'added') {
      if (rawOps[idx].newSentence) addedRun.push(rawOps[idx].newSentence!);
      idx++;
    }

    const pairCount = Math.min(removedRun.length, addedRun.length);
    for (let k = 0; k < pairCount; k++) {
      paired.push({
        id: `op-${opCounter++}`,
        type: 'modified',
        oldSentence: removedRun[k],
        newSentence: addedRun[k],
      });
    }
    for (let k = pairCount; k < removedRun.length; k++) {
      paired.push({
        id: `op-${opCounter++}`,
        type: 'removed',
        oldSentence: removedRun[k],
      });
    }
    for (let k = pairCount; k < addedRun.length; k++) {
      paired.push({
        id: `op-${opCounter++}`,
        type: 'added',
        newSentence: addedRun[k],
      });
    }
  }

  return paired;
}

export function computePageByPageDiff(oldPages: string[], newPages: string[]): PageDiffSummary[] {
  const count = Math.max(oldPages.length, newPages.length, 1);
  const summaries: PageDiffSummary[] = [];

  for (let p = 0; p < count; p++) {
    const oldPageText = (oldPages[p] || '').trim();
    const newPageText = (newPages[p] || '').trim();
    const ops = computeSentenceDiff(oldPageText, newPageText);

    let removedCount = 0;
    let addedCount = 0;
    let modifiedCount = 0;
    for (const op of ops) {
      if (op.type === 'removed') removedCount++;
      else if (op.type === 'added') addedCount++;
      else if (op.type === 'modified') modifiedCount++;
    }

    summaries.push({
      pageIndex: p,
      oldPageText,
      newPageText,
      ops,
      hasChanges: removedCount + addedCount + modifiedCount > 0,
      removedCount,
      addedCount,
      modifiedCount,
    });
  }

  return summaries;
}

export type DiffDecision = 'accept' | 'keep-old';

export function buildUpdatedPageFromOps(
  ops: SentenceDiffOp[],
  decisions: Record<string, DiffDecision>
): string {
  const out: string[] = [];
  for (const op of ops) {
    const decision = decisions[op.id] || 'accept';
    if (op.type === 'same') {
      if (op.newSentence || op.oldSentence) {
        out.push((op.newSentence || op.oldSentence)!);
      }
    } else if (op.type === 'removed') {
      if (decision === 'keep-old' && op.oldSentence) {
        out.push(op.oldSentence);
      }
      // decision === 'accept' cuts the removed sentence out
    } else if (op.type === 'added') {
      if (decision === 'accept' && op.newSentence) {
        out.push(op.newSentence);
      }
    } else if (op.type === 'modified') {
      if (decision === 'accept' && op.newSentence) {
        out.push(op.newSentence);
      } else if (decision === 'keep-old' && op.oldSentence) {
        out.push(op.oldSentence);
      }
    }
  }
  return out.join(' ').trim();
}

function unescapeHtmlEntities(str: string): string {
  return str
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/**
 * Extracts pages, title, and any previously bundled translations from a previously
 * exported CP Center HTML reader file (e.g. Standalone .html with cp-handout-data,
 * Index.html with data-pages="...") or Apps Script Code.gs (HANDOFF_CONFIG).
 */
export function extractPagesFromExportedHandoff(
  rawText: string
): { pages: string[]; title?: string; translations?: Record<string, string[]> } | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  // 0. Check Standalone HTML <script id="cp-handout-data" type="application/json">
  const standaloneMatch = trimmed.match(
    /<script[^>]*id\s*=\s*["']cp-handout-data["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (standaloneMatch) {
    try {
      const parsed = JSON.parse(standaloneMatch[1]);
      if (Array.isArray(parsed?.pages) && parsed.pages.length > 0) {
        let translations: Record<string, string[]> | undefined;
        if (parsed?.translations && typeof parsed.translations === 'object') {
          const cleanTranslations: Record<string, string[]> = {};
          for (const [langCode, langPages] of Object.entries(parsed.translations)) {
            if (Array.isArray(langPages) && langPages.length > 0) {
              cleanTranslations[langCode] = langPages.map((p: unknown) => String(p || ''));
            }
          }
          if (Object.keys(cleanTranslations).length > 0) {
            translations = cleanTranslations;
          }
        }
        return {
          pages: parsed.pages.map((p: unknown) => String(p || '')),
          title: typeof parsed?.title === 'string' ? parsed.title : undefined,
          translations,
        };
      }
    } catch {
      // Fall through to other formats
    }
  }

  // 1. Check Index.html data-pages="..." attribute
  const dataPagesMatch = trimmed.match(/data-pages\s*=\s*(["'])([\s\S]*?)\1/i);
  if (dataPagesMatch) {
    try {
      const parsed = JSON.parse(unescapeHtmlEntities(dataPagesMatch[2]));
      if (Array.isArray(parsed) && parsed.length > 0) {
        const titleMatch = trimmed.match(/<title>([\s\S]*?)<\/title>/i);
        return {
          pages: parsed.map((p) => String(p || '')),
          title: titleMatch ? unescapeHtmlEntities(titleMatch[1]).trim() : undefined,
        };
      }
    } catch {
      // Fall through to other formats
    }
  }

  // 2. Check Code.gs HANDOFF_CONFIG JSON
  const configMatch = trimmed.match(/const\s+HANDOFF_CONFIG\s*=\s*(\{[\s\S]*?\});/);
  if (configMatch) {
    try {
      const parsed = JSON.parse(configMatch[1]);
      if (Array.isArray(parsed?.pages) && parsed.pages.length > 0) {
        return {
          pages: parsed.pages.map((p: unknown) => String(p || '')),
          title: typeof parsed?.docTitle === 'string' ? parsed.docTitle : undefined,
        };
      }
      if (typeof parsed?.fallbackText === 'string' && parsed.fallbackText.trim()) {
        return {
          pages: [parsed.fallbackText.trim()],
          title: typeof parsed?.docTitle === 'string' ? parsed.docTitle : undefined,
        };
      }
    } catch {
      // Ignore malformed config
    }
  }

  return null;
}

export type SentenceTagCategory =
  | 'Updated'
  | 'Date / Year'
  | 'Hours'
  | 'Contact'
  | 'Policy'
  | 'Location'
  | 'Added'
  | 'Removed';

export const SENTENCE_TAG_CATEGORIES: SentenceTagCategory[] = [
  'Updated',
  'Date / Year',
  'Hours',
  'Contact',
  'Policy',
  'Location',
  'Added',
  'Removed',
];

export interface TaggedSentenceChange {
  key: string;
  tagId: string;
  pageIndex: number;
  opId: string;
  type: 'modified' | 'added' | 'removed';
  oldSentence?: string;
  newSentence?: string;
  suggestedCategory: SentenceTagCategory;
}

export function suggestSentenceTagCategory(
  type: 'modified' | 'added' | 'removed',
  oldSentence?: string,
  newSentence?: string
): SentenceTagCategory {
  if (type === 'removed') return 'Removed';
  const sample = `${newSentence || ''} ${oldSentence || ''}`.toLowerCase();
  if (
    /\b20\d{2}\b/.test(sample) ||
    /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan\.|feb\.|mar\.|apr\.|aug\.|sept?\.|oct\.|nov\.|dec\.)\b/.test(
      sample
    ) ||
    /\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/.test(sample)
  ) {
    return 'Date / Year';
  }
  if (
    /\b\d{1,2}(:\d{2})?\s*(a\.?m\.?|p\.?m\.?)\b/.test(sample) ||
    /\b(hours|monday|tuesday|wednesday|thursday|friday|saturday|sunday|schedule|open|closed)\b/.test(
      sample
    )
  ) {
    return 'Hours';
  }
  if (
    /\b\d{3}[-.\s)]+\d{3}[-.\s]+\d{4}\b/.test(sample) ||
    sample.includes('@') ||
    /\b(call|phone|email|website|www\.|https?:\/\/|contact)\b/.test(sample)
  ) {
    return 'Contact';
  }
  if (
    /\b(street|st\.|avenue|ave\.|boulevard|blvd|road|rd\.|drive|dr\.|suite|room|green bay|address|building|floor|entrance)\b/.test(
      sample
    )
  ) {
    return 'Location';
  }
  if (
    /\b(policy|fee|cost|price|eligible|eligibility|require|required|must|rule|guideline|form|application|deadline)\b/.test(
      sample
    )
  ) {
    return 'Policy';
  }
  if (type === 'added') return 'Added';
  return 'Updated';
}

/**
 * Extracts a flat ordered list of every changed English sentence across all pages,
 * assigning stable tag IDs (CHG-1, CHG-2, ...) and suggested categories.
 */
export function extractTaggedSentenceChanges(
  summaries: PageDiffSummary[],
  decisions: Record<string, DiffDecision>
): TaggedSentenceChange[] {
  const results: TaggedSentenceChange[] = [];
  let counter = 1;

  for (const summary of summaries) {
    for (const op of summary.ops) {
      if (op.type === 'same') continue;
      const key = `${summary.pageIndex}:${op.id}`;
      const decision = decisions[key] || 'accept';
      if (decision === 'keep-old') continue;

      results.push({
        key,
        tagId: `CHG-${counter++}`,
        pageIndex: summary.pageIndex,
        opId: op.id,
        type: op.type,
        oldSentence: op.oldSentence,
        newSentence: op.newSentence,
        suggestedCategory: suggestSentenceTagCategory(op.type, op.oldSentence, op.newSentence),
      });
    }
  }

  return results;
}

export interface WordDiffSegment {
  text: string;
  changed: boolean;
}

/**
 * Highlights the exact words that changed in `newSentence` compared to `oldSentence`
 * so staff can immediately spot what is different inside a changed English sentence.
 */
export function computeWordDiffHighlights(
  oldSentence: string | undefined,
  newSentence: string
): WordDiffSegment[] {
  const cleanNew = newSentence.trim();
  if (!cleanNew) return [];
  const cleanOld = (oldSentence || '').trim();
  if (!cleanOld) {
    return [{ text: cleanNew, changed: true }];
  }

  const a = cleanOld.split(/\s+/);
  const b = cleanNew.split(/\s+/);
  const m = a.length;
  const n = b.length;

  if (m * n > 40000) {
    return [{ text: cleanNew, changed: true }];
  }

  const norm = (w: string) => w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    const na = norm(a[i]);
    for (let j = n - 1; j >= 0; j--) {
      if (na && na === norm(b[j])) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const newChangedFlags = new Array<boolean>(n).fill(true);
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (norm(a[i]) && norm(a[i]) === norm(b[j])) {
      newChangedFlags[j] = false;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++;
    } else {
      newChangedFlags[j] = true;
      j++;
    }
  }

  const segments: WordDiffSegment[] = [];
  for (let k = 0; k < n; k++) {
    const word = b[k];
    const changed = newChangedFlags[k];
    const prev = segments[segments.length - 1];
    if (prev && prev.changed === changed) {
      prev.text = `${prev.text} ${word}`;
    } else {
      segments.push({ text: word, changed });
    }
  }

  return segments;
}

/**
 * Threads newly translated tagged sentences directly into a translated page,
 * preserving every untouched translated sentence from `existingTranslatedPage`
 * (or splicing into `fallbackFullTranslatedPage` when no prior translation exists).
 */
export function threadTranslatedSentencesIntoPage(
  ops: SentenceDiffOp[],
  decisions: Record<string, DiffDecision>,
  translatedByOpKey: Record<string, string>,
  pageIndex: number,
  existingTranslatedPage?: string,
  fallbackFullTranslatedPage?: string
): string {
  const oldTransSentences = existingTranslatedPage
    ? splitIntoSentences(existingTranslatedPage)
    : [];
  const fallbackTransSentences = fallbackFullTranslatedPage
    ? splitIntoSentences(fallbackFullTranslatedPage)
    : [];

  const oldEnglishCount = ops.filter(
    (op) => op.type === 'same' || op.type === 'removed' || op.type === 'modified'
  ).length;
  const newEnglishCount = ops.filter(
    (op) => op.type === 'same' || op.type === 'added' || op.type === 'modified'
  ).length;

  // Determine whether existingTranslatedPage aligns cleanly sentence-by-sentence
  const existingAligned =
    oldTransSentences.length > 0 &&
    (oldEnglishCount === 0 || Math.abs(oldTransSentences.length - oldEnglishCount) <= 2);

  // If existing translation doesn't align cleanly and we have a freshly translated fallback page,
  // splice tagged sentence translations into the fallback page positions.
  if (!existingAligned && fallbackTransSentences.length > 0) {
    const fallbackAligned =
      newEnglishCount === 0 || Math.abs(fallbackTransSentences.length - newEnglishCount) <= 2;
    if (!fallbackAligned) {
      return fallbackFullTranslatedPage!.trim();
    }
    const out: string[] = [];
    let newIdx = 0;
    for (const op of ops) {
      const key = `${pageIndex}:${op.id}`;
      const decision = decisions[key] || 'accept';
      if (op.type === 'same') {
        out.push(fallbackTransSentences[newIdx] || op.newSentence || op.oldSentence || '');
        newIdx++;
      } else if (op.type === 'removed') {
        if (decision === 'keep-old' && op.oldSentence) {
          out.push(op.oldSentence);
        }
      } else if (op.type === 'modified') {
        if (decision === 'accept') {
          out.push(
            (translatedByOpKey[key] || '').trim() ||
              fallbackTransSentences[newIdx] ||
              op.newSentence ||
              ''
          );
        } else if (op.oldSentence) {
          out.push(op.oldSentence);
        }
        newIdx++;
      } else if (op.type === 'added') {
        if (decision === 'accept') {
          out.push(
            (translatedByOpKey[key] || '').trim() ||
              fallbackTransSentences[newIdx] ||
              op.newSentence ||
              ''
          );
        }
        newIdx++;
      }
    }
    if (newIdx < fallbackTransSentences.length) {
      out.push(...fallbackTransSentences.slice(newIdx));
    }
    return out.filter(Boolean).join(' ').trim();
  }

  // Primary path: weave newly translated tagged sentences directly into the existing translated page
  const out: string[] = [];
  let oldIdx = 0;
  let newIdx = 0;

  for (const op of ops) {
    const key = `${pageIndex}:${op.id}`;
    const decision = decisions[key] || 'accept';

    if (op.type === 'same') {
      const kept =
        oldTransSentences[oldIdx] ||
        fallbackTransSentences[newIdx] ||
        op.newSentence ||
        op.oldSentence ||
        '';
      if (kept) out.push(kept);
      oldIdx++;
      newIdx++;
    } else if (op.type === 'removed') {
      if (decision === 'keep-old') {
        const kept = oldTransSentences[oldIdx] || op.oldSentence || '';
        if (kept) out.push(kept);
      }
      // decision === 'accept' removes the deleted sentence cleanly
      oldIdx++;
    } else if (op.type === 'modified') {
      if (decision === 'keep-old') {
        const kept = oldTransSentences[oldIdx] || op.oldSentence || '';
        if (kept) out.push(kept);
      } else {
        const replacement =
          (translatedByOpKey[key] || '').trim() ||
          fallbackTransSentences[newIdx] ||
          oldTransSentences[oldIdx] ||
          op.newSentence ||
          '';
        if (replacement) out.push(replacement);
      }
      oldIdx++;
      newIdx++;
    } else if (op.type === 'added') {
      if (decision === 'accept') {
        const inserted =
          (translatedByOpKey[key] || '').trim() ||
          fallbackTransSentences[newIdx] ||
          op.newSentence ||
          '';
        if (inserted) out.push(inserted);
      }
      newIdx++;
    }
  }

  if (existingAligned && oldIdx < oldTransSentences.length) {
    out.push(...oldTransSentences.slice(oldIdx));
  }

  return out.filter(Boolean).join(' ').trim();
}

