import type { PatentSearchResult } from '../types/patent.ts';

const PATENT_ID_REGEX = /^[A-Z]{2}[0-9][0-9A-Z]{3,15}$/;
const ALLOWED_IMAGE_HOSTS = new Set(['patentimages.storage.googleapis.com']);
const ALLOWED_PATENT_HOSTS = new Set(['patents.google.com']);

/**
 * Normalizes a patent ID or extracts one from a patents.google.com URL.
 * Returns null if the input is not a valid patent publication number.
 */
export function normalizePatentId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Handle full patents.google.com URLs
  const urlMatch = trimmed.match(/patents\.google\.com\/patent\/([A-Za-z0-9]+)/i);
  const candidate = (urlMatch ? urlMatch[1] : trimmed)
    .toUpperCase()
    .replace(/[\s,-]/g, '');

  if (!PATENT_ID_REGEX.test(candidate)) {
    return null;
  }
  return candidate;
}

/**
 * Strictly validates that an image URL belongs to Google Patents' image storage
 * over HTTPS (blocking private IPs, localhost, file:, data:, and arbitrary hosts).
 */
export function isAllowedPatentImageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (!ALLOWED_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== '443') return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Strictly validates that a patent page URL targets patents.google.com over HTTPS.
 */
export function isAllowedPatentPageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (!ALLOWED_PATENT_HOSTS.has(parsed.hostname.toLowerCase())) return false;
    if (parsed.username || parsed.password) return false;
    return parsed.pathname.startsWith('/patent/');
  } catch {
    return false;
  }
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&hellip;/g, '…')
    .replace(/&nbsp;/g, ' ')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ParsedPatentPage {
  patentId: string;
  title: string;
  abstract: string;
  descriptionExcerpt: string;
  assignee: string;
  inventors: string[];
  filingYear: string;
  patentUrl: string;
  drawingUrls: string[];
}

/**
 * Extracts a concise excerpt of the Brief Description of the Drawings & key component/material paragraphs.
 */
function extractPatentDescriptionExcerpt(html: string): string {
  const descMatch = html.match(/<section[^>]*itemprop="description"[^>]*>([\s\S]*?)<\/section>/i);
  if (!descMatch) return '';

  const plainText = decodeHtmlEntities(descMatch[1].replace(/<[^>]+>/g, ' '));
  if (!plainText) return '';

  // Prioritize the "BRIEF DESCRIPTION OF THE DRAWINGS" section and following detailed component paragraphs
  const briefIdx = plainText.search(/brief\s+description\s+of\s+(?:the\s+)?(?:several\s+views\s+of\s+the\s+)?drawings?/i);
  if (briefIdx !== -1) {
    return plainText.slice(briefIdx, briefIdx + 4200).trim();
  }
  return plainText.slice(0, 4200).trim();
}

/**
 * Parses metadata, drawing descriptions, and 2D line drawing URLs from a patents.google.com HTML document.
 */
export function parseGooglePatentHtml(patentId: string, html: string): ParsedPatentPage {
  const normalizedId = normalizePatentId(patentId) ?? patentId.toUpperCase();

  // Extract DC.title meta tag
  const titleMatch =
    html.match(/<meta\s+name="DC\.title"\s+content="([^"]+)"/i) ||
    html.match(/<meta\s+content="([^"]+)"\s+name="DC\.title"/i) ||
    html.match(/<title>([^<]+)<\/title>/i);
  let title = titleMatch ? decodeHtmlEntities(titleMatch[1]) : `Patent ${normalizedId}`;
  title = title
    .replace(/\s*-\s*Google Patents\s*$/i, '')
    .replace(new RegExp(`^${normalizedId}\\s*-\\s*`, 'i'), '')
    .trim();

  // Extract abstract
  const abstractSection =
    html.match(/<section[^>]*itemprop="abstract"[^>]*>([\s\S]*?)<\/section>/i) ||
    html.match(/<meta\s+name="DC\.description"\s+content="([^"]+)"/i);
  let abstract = '';
  if (abstractSection) {
    abstract = decodeHtmlEntities(
      abstractSection[1].replace(/<[^>]+>/g, ' ').replace(/^Abstract\s*/i, '')
    );
  }

  const descriptionExcerpt = extractPatentDescriptionExcerpt(html);

  // Extract assignee
  const assigneeMatch =
    html.match(/<dd[^>]*itemprop="assigneeOriginal"[^>]*>([\s\S]*?)<\/dd>/i) ||
    html.match(/<dd[^>]*itemprop="assigneeCurrent"[^>]*>([\s\S]*?)<\/dd>/i);
  const assignee = assigneeMatch
    ? decodeHtmlEntities(assigneeMatch[1].replace(/<[^>]+>/g, ' '))
    : 'Independent Assignee';

  // Extract inventors
  const inventors: string[] = [];
  const inventorRegex = /<dd[^>]*itemprop="inventor"[^>]*>([\s\S]*?)<\/dd>/gi;
  let invMatch: RegExpExecArray | null;
  while ((invMatch = inventorRegex.exec(html)) !== null) {
    const name = decodeHtmlEntities(invMatch[1].replace(/<[^>]+>/g, ' '));
    if (name && !inventors.includes(name)) {
      inventors.push(name);
    }
  }

  // Extract date / filing year
  const dateMatch =
    html.match(/<meta\s+name="DC\.date"\s+scheme="dateSubmitted"\s+content="(\d{4})/i) ||
    html.match(/<meta\s+name="DC\.date"\s+content="(\d{4})/i) ||
    html.match(/itemprop="filingDate"[^>]*datetime="(\d{4})/i);
  const filingYear = dateMatch ? dateMatch[1] : 'N/A';

  // Extract full-resolution 2D patent drawings from patentimages.storage.googleapis.com
  const drawingUrls: string[] = [];
  const seen = new Set<string>();

  const fullImgRegex = /https:\/\/patentimages\.storage\.googleapis\.com\/[^\s"'<>]+?\.(?:png|jpg|jpeg)/gi;
  let imgMatch: RegExpExecArray | null;
  while ((imgMatch = fullImgRegex.exec(html)) !== null) {
    const url = imgMatch[0];
    if (!isAllowedPatentImageUrl(url)) continue;
    if (url.includes('/thumbnails/')) continue;
    if (!seen.has(url)) {
      seen.add(url);
      drawingUrls.push(url);
    }
  }

  // Fallback to thumbnails if no full-size URLs matched
  if (drawingUrls.length === 0) {
    const thumbRegex = /https:\/\/patentimages\.storage\.googleapis\.com\/[^\s"'<>]+?\.(?:png|jpg|jpeg)/gi;
    while ((imgMatch = thumbRegex.exec(html)) !== null) {
      const url = imgMatch[0];
      if (isAllowedPatentImageUrl(url) && !seen.has(url)) {
        seen.add(url);
        drawingUrls.push(url);
      }
    }
  }

  // Sort drawing sheets so dedicated figure plates (-D00001, -D00002...) precede cover page (-D00000) when available
  const prioritized = [...drawingUrls].sort((a, b) => {
    const aCover = /-D00000\./i.test(a) ? 1 : 0;
    const bCover = /-D00000\./i.test(b) ? 1 : 0;
    return aCover - bCover;
  });

  return {
    patentId: normalizedId,
    title: title || `Patent ${normalizedId}`,
    abstract: abstract || 'Technical apparatus disclosed in the accompanying patent figures.',
    descriptionExcerpt,
    assignee,
    inventors: inventors.slice(0, 6),
    filingYear,
    patentUrl: `https://patents.google.com/patent/${normalizedId}/en`,
    drawingUrls: prioritized.slice(0, 12),
  };
}

/**
 * Parses Google Patents XHR query JSON payload into clean PatentSearchResult items.
 */
export function parseGooglePatentsXhrResults(payload: unknown): PatentSearchResult[] {
  if (!payload || typeof payload !== 'object') return [];
  const root = payload as { results?: { cluster?: Array<{ result?: Array<Record<string, unknown>> }> } };
  const clusters = root.results?.cluster;
  if (!Array.isArray(clusters)) return [];

  const results: PatentSearchResult[] = [];
  const seen = new Set<string>();

  for (const cluster of clusters) {
    if (!Array.isArray(cluster.result)) continue;
    for (const item of cluster.result) {
      const patent = (item.patent ?? {}) as Record<string, unknown>;
      const rawId = typeof item.id === 'string' ? item.id : '';
      // item.id often looks like "patent/US1234567B2/en"
      const pubNumber =
        typeof patent.publication_number === 'string'
          ? patent.publication_number
          : rawId.replace(/^patent\//i, '').replace(/\/[a-z]{2}$/i, '');

      const normalized = normalizePatentId(pubNumber);
      if (!normalized || seen.has(normalized)) continue;
      seen.add(normalized);

      const rawTitle = typeof patent.title === 'string' ? patent.title : `Patent ${normalized}`;
      const rawSnippet = typeof patent.snippet === 'string' ? patent.snippet : '';
      const rawAssignee = typeof patent.assignee === 'string' ? patent.assignee : 'Patent Assignee';
      const rawDate =
        typeof patent.filing_date === 'string'
          ? patent.filing_date.slice(0, 4)
          : typeof patent.publication_date === 'string'
            ? patent.publication_date.slice(0, 4)
            : '';

      let thumbnailUrl: string | undefined;
      if (typeof patent.thumbnail === 'string' && patent.thumbnail) {
        const candidateThumb = patent.thumbnail.startsWith('http')
          ? patent.thumbnail
          : `https://patentimages.storage.googleapis.com/${patent.thumbnail.replace(/^\/+/, '')}`;
        if (isAllowedPatentImageUrl(candidateThumb)) {
          thumbnailUrl = candidateThumb;
        }
      }

      results.push({
        patentId: normalized,
        title: decodeHtmlEntities(rawTitle.replace(/<[^>]+>/g, '')),
        assignee: decodeHtmlEntities(rawAssignee),
        date: rawDate,
        snippet: decodeHtmlEntities(rawSnippet.replace(/<[^>]+>/g, '')),
        patentUrl: `https://patents.google.com/patent/${normalized}/en`,
        thumbnailUrl,
      });
    }
  }

  return results.slice(0, 10);
}
