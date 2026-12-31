/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as pdfjsLib from 'pdfjs-dist';

let workerConfigured = false;

function ensurePdfWorker() {
  if (workerConfigured) return;
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();
  workerConfigured = true;
}

export interface PdfExtractionResult {
  text: string;
  pages: string[];
  pageImages: string[];
  pageCount: number;
  extractedPages: number;
  truncatedByPages: boolean;
}

const MAX_VISUAL_PAGES = 10;
const MAX_TOTAL_IMAGE_DATA_CHARS = 420000;
const TARGET_PAGE_IMAGE_WIDTH = 660;

/**
 * Extracts readable text AND lightweight visual page snapshots locally in the browser
 * from a PDF (e.g. a Canva PDF Standard/Print export or multi-page handbook).
 */
export async function extractTextFromPdfFile(
  file: File,
  maxPages: number = 50
): Promise<PdfExtractionResult> {
  ensurePdfWorker();

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    useWorkerFetch: false,
  });

  const pdf = await loadingTask.promise;
  try {
    const totalPages = pdf.numPages;
    const pagesToRead = Math.min(totalPages, maxPages);
    const pages: string[] = [];
    const pageImages: string[] = [];
    let totalImageChars = 0;

    for (let pageNum = 1; pageNum <= pagesToRead; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();

      const lines: string[] = [];
      let currentLine = '';
      let lastY: number | null = null;

      for (const item of textContent.items) {
        if (!('str' in item)) continue;
        const text = item.str;
        const transform = Array.isArray(item.transform) ? item.transform : null;
        const y = transform && typeof transform[5] === 'number' ? transform[5] : null;

        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          if (currentLine.trim()) {
            lines.push(currentLine.trim());
          }
          currentLine = text;
        } else {
          currentLine += currentLine && text && !currentLine.endsWith(' ') && !text.startsWith(' ')
            ? ` ${text}`
            : text;
        }

        if (item.hasEOL) {
          if (currentLine.trim()) {
            lines.push(currentLine.trim());
          }
          currentLine = '';
          lastY = null;
        } else if (y !== null) {
          lastY = y;
        }
      }

      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }

      const pageText = lines.join('\n').trim();
      pages.push(pageText);

      // Capture compact JPEG visual snapshots for the first pages within clipboard budget
      if (
        pageNum <= MAX_VISUAL_PAGES &&
        totalImageChars < MAX_TOTAL_IMAGE_DATA_CHARS &&
        typeof document !== 'undefined'
      ) {
        try {
          const baseViewport = page.getViewport({ scale: 1 });
          const scale =
            baseViewport.width > 0
              ? Math.min(1.5, Math.max(0.5, TARGET_PAGE_IMAGE_WIDTH / baseViewport.width))
              : 1;
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(viewport.width));
          canvas.height = Math.max(1, Math.round(viewport.height));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvas, canvasContext: ctx, viewport }).promise;
            const dataUrl = canvas.toDataURL('image/jpeg', 0.6);
            if (totalImageChars + dataUrl.length <= MAX_TOTAL_IMAGE_DATA_CHARS) {
              pageImages.push(dataUrl);
              totalImageChars += dataUrl.length;
            }
          }
          canvas.width = 0;
          canvas.height = 0;
        } catch {
          // Non-fatal: continue with text extraction if visual snapshot fails
        }
      }
    }

    const nonEmptyPages = pages.filter(Boolean);
    const hasAnyText = nonEmptyPages.length > 0;

    return {
      text: hasAnyText ? nonEmptyPages.join('\n\n').trim() : '',
      pages: hasAnyText ? pages : [],
      pageImages: hasAnyText ? pageImages : [],
      pageCount: totalPages,
      extractedPages: pagesToRead,
      truncatedByPages: totalPages > maxPages,
    };
  } finally {
    await pdf.cleanup();
    await loadingTask.destroy();
  }
}
