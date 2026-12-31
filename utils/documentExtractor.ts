/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import mammoth from 'mammoth';
import JSZip from 'jszip';
import { extractTextFromPdfFile } from './pdfExtractor';

export const ACCEPTED_DOCUMENT_TYPES =
  '.pdf,.docx,.doc,.odt,.rtf,.txt,.md,.text,.csv,.srt,.html,.htm,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text,application/rtf,text/rtf,text/plain,text/markdown,text/html';

const MAX_BINARY_DOC_BYTES = 15 * 1024 * 1024; // 15 MB for PDF / DOCX / ODT
const MAX_TEXT_DOC_BYTES = 2 * 1024 * 1024; // 2 MB for plain text / RTF / HTML

export interface ExtractedDocumentResult {
  text: string;
  pages: string[];
  pageImages: string[];
  formatLabel: string;
  statusMessage: string;
  suggestedTitle: string;
  truncated: boolean;
}

const DEFAULT_PAGE_TARGET_CHARS = 1800;

/**
 * Splits plain document text into clean reading pages at explicit form-feeds (\f)
 * or paragraph boundaries so every document works in a page-turning reader.
 */
export function paginateTextIntoPages(
  rawText: string,
  targetCharsPerPage: number = DEFAULT_PAGE_TARGET_CHARS
): string[] {
  const normalized = rawText.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];

  if (normalized.includes('\f')) {
    const explicit = normalized
      .split(/\f+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (explicit.length > 0) return explicit;
  }

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) return [normalized];

  const pages: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    if (para.length > targetCharsPerPage) {
      if (current) {
        pages.push(current);
        current = '';
      }
      const lines = para.split('\n');
      let lineBuf = '';
      for (const line of lines) {
        const candidate = lineBuf ? `${lineBuf}\n${line}` : line;
        if (candidate.length > targetCharsPerPage && lineBuf) {
          pages.push(lineBuf);
          lineBuf = line;
        } else {
          lineBuf = candidate;
        }
      }
      if (lineBuf) pages.push(lineBuf);
      continue;
    }

    const next = current ? `${current}\n\n${para}` : para;
    if (next.length > targetCharsPerPage && current) {
      pages.push(current);
      current = para;
    } else {
      current = next;
    }
  }

  if (current) pages.push(current);
  return pages.length > 0 ? pages : [normalized];
}

function getFileExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(idx + 1).toLowerCase() : '';
}

function stripExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return (idx > 0 ? fileName.slice(0, idx) : fileName).trim();
}

function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extracts readable plain text from an RTF string locally without executing anything.
 */
function extractTextFromRtf(rtf: string): string {
  // Remove common non-body RTF header destinations
  let cleaned = rtf
    .replace(/\{\\\*\\[^}]*\}/g, '')
    .replace(/\{\\(?:fonttbl|colortbl|stylesheet|info|pict|object|header|footer|listtable|listoverridetable)[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/gi, '');

  // Decode RTF Unicode escapes (\uN?) and Windows-1252 hex escapes (\'xx)
  cleaned = cleaned.replace(/\\u(-?\d+)\??/g, (_m, codeStr) => {
    let code = parseInt(codeStr, 10);
    if (Number.isNaN(code)) return '';
    if (code < 0) code += 65536;
    return String.fromCharCode(code);
  });

  cleaned = cleaned.replace(/\\'([0-9a-fA-F]{2})/g, (_m, hex) =>
    String.fromCharCode(parseInt(hex, 16))
  );

  // Convert structural RTF markers into newlines / tabs / literal chars
  cleaned = cleaned
    .replace(/\\(?:par|line)\b\s?/gi, '\n')
    .replace(/\\tab\b\s?/gi, '\t')
    .replace(/\\([\\{}])/g, '$1')
    .replace(/\\~+/g, ' ')
    .replace(/\\[_-]/g, '-')
    .replace(/\\[a-z]+-?\d*\s?/gi, '')
    .replace(/[{}]/g, '');

  return normalizeExtractedText(cleaned);
}

/**
 * Extracts readable plain text from an OpenDocument Text (.odt) archive locally.
 */
async function extractTextFromOdt(arrayBuffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(arrayBuffer);
  const contentXmlFile = zip.file('content.xml');
  if (!contentXmlFile) {
    throw new Error('Could not find document text inside this .odt file.');
  }

  const xmlString = await contentXmlFile.async('string');
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlString, 'application/xml');
  const parseError = xmlDoc.querySelector('parsererror');
  if (parseError) {
    throw new Error('Could not parse this .odt document.');
  }

  const blocks: string[] = [];
  const walker = xmlDoc.createTreeWalker(xmlDoc.documentElement, NodeFilter.SHOW_ELEMENT);
  let node = walker.nextNode() as Element | null;
  while (node) {
    const localName = node.localName;
    if (localName === 'p' || localName === 'h') {
      const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) blocks.push(text);
    }
    node = walker.nextNode() as Element | null;
  }

  return normalizeExtractedText(blocks.join('\n\n'));
}

/**
 * Extracts readable plain text from an HTML file safely via DOMParser (never rendered into the live DOM).
 */
function extractTextFromHtml(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  doc.querySelectorAll('script, style, noscript, iframe, object, embed').forEach((el) => el.remove());
  return normalizeExtractedText(doc.body?.textContent || '');
}

/**
 * Unified local document text extractor for PDFs, Microsoft Word (.docx),
 * OpenDocument (.odt), Rich Text (.rtf), HTML, Markdown, and plain text files.
 */
export async function extractTextFromDocumentFile(
  file: File,
  maxChars: number = 150000,
  maxPdfPages: number = 50
): Promise<ExtractedDocumentResult> {
  const ext = getFileExtension(file.name);
  const mime = (file.type || '').toLowerCase();
  const suggestedTitle = stripExtension(file.name).slice(0, 80);

  if (ext === 'doc' && mime !== 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    throw new Error(
      'Legacy .doc files (Word 97–2003) cannot be read directly in the browser. Open the file in Word or Google Docs, click Save As / Download as .docx or .pdf, and upload that file.'
    );
  }

  // 1. PDF (Canva PDF Standard/Print, Word PDF, scanned handbooks with text layer)
  if (ext === 'pdf' || mime === 'application/pdf') {
    if (file.size > MAX_BINARY_DOC_BYTES) {
      throw new Error('PDF must be under 15 MB.');
    }
    const result = await extractTextFromPdfFile(file, maxPdfPages);
    if (!result.text) {
      throw new Error(
        'No selectable text was found in that PDF. In Canva or Word, export as "PDF Standard" (without flattening text to images), or paste your text directly.'
      );
    }
    const truncated = result.truncatedByPages || result.text.length > maxChars;
    const text = result.text.slice(0, maxChars);
    const pages = result.pages.length > 0 ? result.pages : paginateTextIntoPages(text);
    const visualNote =
      result.pageImages.length > 0
        ? ` (${result.pageImages.length} visual ${result.pageImages.length === 1 ? 'page' : 'pages'} captured)`
        : '';
    return {
      text,
      pages,
      pageImages: result.pageImages,
      formatLabel: 'PDF',
      suggestedTitle,
      truncated,
      statusMessage: truncated
        ? `Extracted first ${result.extractedPages} pages from ${file.name}${visualNote}.`
        : `Extracted ${result.pageCount} ${result.pageCount === 1 ? 'page' : 'pages'} from ${file.name}${visualNote}.`,
    };
  }

  // 2. Microsoft Word (.docx)
  if (
    ext === 'docx' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    if (file.size > MAX_BINARY_DOC_BYTES) {
      throw new Error('Word (.docx) file must be under 15 MB.');
    }
    const arrayBuffer = await file.arrayBuffer();
    const { value } = await mammoth.extractRawText({ arrayBuffer });
    const cleaned = normalizeExtractedText(value || '');
    if (!cleaned) {
      throw new Error('No readable text was found inside that Word (.docx) file.');
    }
    const truncated = cleaned.length > maxChars;
    const text = cleaned.slice(0, maxChars);
    return {
      text,
      pages: paginateTextIntoPages(text),
      pageImages: [],
      formatLabel: 'Word (.docx)',
      suggestedTitle,
      truncated,
      statusMessage: truncated
        ? `Extracted first ~50 pages (${maxChars.toLocaleString()} chars) from Word document ${file.name}.`
        : `Extracted text from Word document ${file.name} (${text.length.toLocaleString()} chars).`,
    };
  }

  // 3. OpenDocument Text (.odt — LibreOffice / Google Docs export)
  if (ext === 'odt' || mime === 'application/vnd.oasis.opendocument.text') {
    if (file.size > MAX_BINARY_DOC_BYTES) {
      throw new Error('OpenDocument (.odt) file must be under 15 MB.');
    }
    const arrayBuffer = await file.arrayBuffer();
    const cleaned = await extractTextFromOdt(arrayBuffer);
    if (!cleaned) {
      throw new Error('No readable text was found inside that .odt file.');
    }
    const truncated = cleaned.length > maxChars;
    const text = cleaned.slice(0, maxChars);
    return {
      text,
      pages: paginateTextIntoPages(text),
      pageImages: [],
      formatLabel: 'OpenDocument (.odt)',
      suggestedTitle,
      truncated,
      statusMessage: truncated
        ? `Extracted first ~50 pages (${maxChars.toLocaleString()} chars) from ${file.name}.`
        : `Extracted text from ${file.name} (${text.length.toLocaleString()} chars).`,
    };
  }

  // 4. Rich Text Format (.rtf)
  if (ext === 'rtf' || mime === 'application/rtf' || mime === 'text/rtf') {
    if (file.size > MAX_TEXT_DOC_BYTES) {
      throw new Error('RTF file must be under 2 MB.');
    }
    const raw = await file.text();
    const cleaned = extractTextFromRtf(raw);
    if (!cleaned) {
      throw new Error('No readable text was found inside that .rtf file.');
    }
    const truncated = cleaned.length > maxChars;
    const text = cleaned.slice(0, maxChars);
    return {
      text,
      pages: paginateTextIntoPages(text),
      pageImages: [],
      formatLabel: 'Rich Text (.rtf)',
      suggestedTitle,
      truncated,
      statusMessage: truncated
        ? `Extracted first ~50 pages (${maxChars.toLocaleString()} chars) from ${file.name}.`
        : `Extracted text from ${file.name} (${text.length.toLocaleString()} chars).`,
    };
  }

  // 5. HTML (.html / .htm)
  if (ext === 'html' || ext === 'htm' || mime === 'text/html') {
    if (file.size > MAX_TEXT_DOC_BYTES) {
      throw new Error('HTML file must be under 2 MB.');
    }
    const raw = await file.text();
    const cleaned = extractTextFromHtml(raw);
    if (!cleaned) {
      throw new Error('No readable text was found inside that HTML file.');
    }
    const truncated = cleaned.length > maxChars;
    const text = cleaned.slice(0, maxChars);
    return {
      text,
      pages: paginateTextIntoPages(text),
      pageImages: [],
      formatLabel: 'HTML',
      suggestedTitle,
      truncated,
      statusMessage: truncated
        ? `Extracted first ~50 pages (${maxChars.toLocaleString()} chars) from ${file.name}.`
        : `Extracted text from ${file.name} (${text.length.toLocaleString()} chars).`,
    };
  }

  // 6. Plain text / Markdown / CSV / SRT
  if (file.size > MAX_TEXT_DOC_BYTES) {
    throw new Error('Text file must be under 2 MB (~50 pages).');
  }
  const raw = await file.text();
  const cleaned = normalizeExtractedText(raw);
  if (!cleaned) {
    throw new Error('Uploaded file is empty.');
  }
  const truncated = cleaned.length > maxChars;
  const text = cleaned.slice(0, maxChars);
  return {
    text,
    pages: paginateTextIntoPages(text),
    pageImages: [],
    formatLabel: 'Text',
    suggestedTitle,
    truncated,
    statusMessage: truncated
      ? `Loaded first ~50 pages (${maxChars.toLocaleString()} chars) of ${file.name}.`
      : `Loaded ${file.name}.`,
  };
}
