import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  reconstruct3DFromPatentDrawings,
  searchPatentsWithGemini,
  type SheetInput,
} from './renderGeminiService.ts';
import type { RerenderFocusArea } from '../src/workspaces/render/types/patent.ts';
import { sanitizeAssemblyParts, summarizeAssemblyDiff } from '../src/workspaces/render/utils/assemblyMath.ts';
import {
  isAllowedPatentImageUrl,
  normalizePatentId,
  parseGooglePatentHtml,
  parseGooglePatentsXhrResults,
} from '../src/workspaces/render/utils/patentParser.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB safety cap
const FETCH_TIMEOUT_MS = 12_000;

async function fetchWithTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/json,image/*;q=0.9,*/*;q=0.8',
        ...(init.headers ?? {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchAllowedPatentImage(
  rawUrl: string
): Promise<{ buffer: Buffer; mimeType: string }> {
  if (!isAllowedPatentImageUrl(rawUrl)) {
    throw new Error('Blocked image URL: only HTTPS patentimages.storage.googleapis.com is allowed.');
  }

  // Manually follow at most 2 redirects while re-checking host allowlist every hop
  let currentUrl = rawUrl;
  for (let hop = 0; hop < 3; hop++) {
    const res = await fetchWithTimeout(currentUrl, { redirect: 'manual' });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) throw new Error('Invalid redirect from patent image server.');
      const nextUrl = new URL(location, currentUrl).toString();
      if (!isAllowedPatentImageUrl(nextUrl)) {
        throw new Error('Blocked redirect to non-allowlisted host.');
      }
      currentUrl = nextUrl;
      continue;
    }

    if (!res.ok) {
      throw new Error(`Patent image server returned HTTP ${res.status}`);
    }

    const contentType = (res.headers.get('content-type') || 'image/png').split(';')[0].trim();
    if (!contentType.startsWith('image/')) {
      throw new Error(`Unexpected content type from patent image host: ${contentType}`);
    }

    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength > MAX_IMAGE_BYTES) {
      throw new Error('Patent drawing exceeds 10 MB limit.');
    }

    return {
      buffer: Buffer.from(arrayBuf),
      mimeType: contentType,
    };
  }

  throw new Error('Too many redirects fetching patent drawing.');
}

export const renderRouter = express.Router();

  // 1. Search patents.google.com (direct XHR query + Gemini Search Grounding fallback)
  renderRouter.get('/patents/search', async (req, res) => {
    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQuery) {
      res.status(400).json({ error: 'Please enter a search term or patent publication number.' });
      return;
    }
    if (rawQuery.length > 200) {
      res.status(400).json({ error: 'Search query must be 200 characters or fewer.' });
      return;
    }

    try {
      // Check if user pasted a direct patent ID or patents.google.com URL
      const directId = normalizePatentId(rawQuery);
      if (directId) {
        const pageRes = await fetchWithTimeout(`https://patents.google.com/patent/${directId}/en`);
        if (pageRes.ok) {
          const html = await pageRes.text();
          const parsed = parseGooglePatentHtml(directId, html);
          res.json({
            source: 'direct_patent',
            results: [
              {
                patentId: parsed.patentId,
                title: parsed.title,
                assignee: parsed.assignee,
                date: parsed.filingYear,
                snippet: parsed.abstract.slice(0, 220),
                patentUrl: parsed.patentUrl,
                thumbnailUrl: parsed.drawingUrls[0],
              },
            ],
          });
          return;
        }
      }

      // Try Google Patents XHR query API directly
      const encodedInner = encodeURIComponent(`q=${encodeURIComponent(rawQuery)}&num=10`);
      const xhrUrl = `https://patents.google.com/xhr/query?url=${encodedInner}&exp=`;
      try {
        const xhrRes = await fetchWithTimeout(xhrUrl, {
          headers: { Accept: 'application/json' },
        });
        if (xhrRes.ok) {
          const json = (await xhrRes.json()) as unknown;
          const parsedResults = parseGooglePatentsXhrResults(json);
          if (parsedResults.length > 0) {
            res.json({ source: 'google_patents_xhr', results: parsedResults });
            return;
          }
        }
      } catch {
        // Fall through to Gemini Search Grounding
      }

      // Fallback: Gemini Google Search Grounding against patents.google.com
      const groundedResults = await searchPatentsWithGemini(rawQuery);
      res.json({ source: 'gemini_search_grounding', results: groundedResults });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to search patents.google.com right now.';
      res.status(502).json({ error: message });
    }
  });

  // 2. SSRF-hardened proxy for patentimages.storage.googleapis.com 2D drawings
  renderRouter.get('/patents/image', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    if (!rawUrl || !isAllowedPatentImageUrl(rawUrl)) {
      res.status(400).json({ error: 'Invalid or disallowed patent drawing URL.' });
      return;
    }

    try {
      const { buffer, mimeType } = await fetchAllowedPatentImage(rawUrl);
      res.setHeader('Content-Type', mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(buffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to fetch patent drawing.';
      res.status(502).json({ error: message });
    }
  });

  // 3. Fetch patent details & all 2D line drawing URLs from patents.google.com
  renderRouter.get('/patents/:patentId', async (req, res) => {
    const normalizedId = normalizePatentId(req.params.patentId ?? '');
    if (!normalizedId) {
      res.status(400).json({ error: 'Invalid patent publication number format (e.g. US4321892A).' });
      return;
    }

    try {
      const patentPageUrl = `https://patents.google.com/patent/${normalizedId}/en`;
      const pageRes = await fetchWithTimeout(patentPageUrl);
      if (!pageRes.ok) {
        res
          .status(pageRes.status === 404 ? 404 : 502)
          .json({ error: `Could not retrieve ${normalizedId} from patents.google.com (HTTP ${pageRes.status}).` });
        return;
      }

      const html = await pageRes.text();
      const parsed = parseGooglePatentHtml(normalizedId, html);

      res.json({
        ...parsed,
        proxiedDrawingUrls: parsed.drawingUrls.map(
          (url) => `/api/render/patents/image?url=${encodeURIComponent(url)}`
        ),
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to load patent details from patents.google.com.';
      res.status(502).json({ error: message });
    }
  });

  // 4. Multi-view 2D-to-3D Reconstruction using Gemini Vision (server-side only)
  renderRouter.post('/reconstruct', async (req, res) => {
    try {
      const body = req.body as {
        patentId?: string;
        title?: string;
        abstract?: string;
        assignee?: string;
        inventors?: string[];
        filingYear?: string;
        patentUrl?: string;
        source?: 'google_patents' | 'upload';
        drawingUrls?: string[];
        uploadedDrawings?: Array<{ label?: string; dataUrl?: string }>;
      };

      const sheets: SheetInput[] = [];
      const source: 'google_patents' | 'upload' =
        body.source === 'upload' ? 'upload' : 'google_patents';

      if (source === 'google_patents') {
        const patentId = normalizePatentId(body.patentId ?? '');
        if (!patentId) {
          res.status(400).json({ error: 'A valid patent ID is required for reconstruction.' });
          return;
        }

        // Always fetch patent page metadata, Brief Description of Drawings, and full-res drawing URLs
        let title = (body.title ?? '').trim();
        let abstract = (body.abstract ?? '').trim();
        let descriptionExcerpt = '';
        let assignee = (body.assignee ?? '').trim();
        let inventors = Array.isArray(body.inventors) ? body.inventors.slice(0, 6) : [];
        let filingYear = (body.filingYear ?? '').trim();
        let drawingUrls = Array.isArray(body.drawingUrls)
          ? body.drawingUrls.filter((u) => typeof u === 'string' && isAllowedPatentImageUrl(u))
          : [];

        const pageRes = await fetchWithTimeout(`https://patents.google.com/patent/${patentId}/en`);
        if (pageRes.ok) {
          const parsed = parseGooglePatentHtml(patentId, await pageRes.text());
          title = title || parsed.title;
          abstract = abstract || parsed.abstract;
          descriptionExcerpt = parsed.descriptionExcerpt;
          assignee = assignee || parsed.assignee;
          inventors = inventors.length > 0 ? inventors : parsed.inventors;
          filingYear = filingYear || parsed.filingYear;
          drawingUrls = drawingUrls.length > 0 ? drawingUrls : parsed.drawingUrls;
        } else if (drawingUrls.length === 0) {
          res.status(502).json({
            error: `Could not fetch patent ${patentId} from patents.google.com (HTTP ${pageRes.status}).`,
          });
          return;
        }

        if (drawingUrls.length === 0) {
          res.status(422).json({
            error: `No 2D line drawing images were found on patents.google.com for ${patentId}. Try another mechanical patent with figures.`,
          });
          return;
        }

        // Download up to 5 drawing sheets in parallel so Gemini correlates multiple views together
        const selectedUrls = drawingUrls.slice(0, 5);
        const downloaded = await Promise.allSettled(
          selectedUrls.map(async (url, idx) => {
            const { buffer, mimeType } = await fetchAllowedPatentImage(url);
            return {
              label: `Sheet ${idx + 1}`,
              mimeType,
              base64Data: buffer.toString('base64'),
              displayUrl: `/api/render/patents/image?url=${encodeURIComponent(url)}`,
              sourceUrl: url,
            } satisfies SheetInput;
          })
        );

        for (const item of downloaded) {
          if (item.status === 'fulfilled') {
            sheets.push(item.value);
          }
        }

        if (sheets.length === 0) {
          res.status(502).json({
            error: 'Could not download the 2D drawing sheets from Google Patents storage.',
          });
          return;
        }

        const assembly = await reconstruct3DFromPatentDrawings({
          patentId,
          title,
          abstract,
          descriptionExcerpt,
          assignee: assignee || 'Google Patents',
          inventors,
          filingYear: filingYear || 'N/A',
          patentUrl: `https://patents.google.com/patent/${patentId}/en`,
          source: 'google_patents',
          sheets,
        });

        res.json({ assembly, analyzedSheetCount: sheets.length });
        return;
      }

      // User-uploaded 2D drawing sheets flow
      const uploads = Array.isArray(body.uploadedDrawings) ? body.uploadedDrawings.slice(0, 6) : [];
      if (uploads.length === 0) {
        res.status(400).json({ error: 'Please upload at least one 2D line drawing image.' });
        return;
      }

      const ALLOWED_UPLOAD_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);
      for (let i = 0; i < uploads.length; i++) {
        const dataUrl = uploads[i]?.dataUrl ?? '';
        const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
        if (!match || !ALLOWED_UPLOAD_MIME.has(match[1])) {
          res.status(400).json({
            error: `Uploaded drawing #${i + 1} must be a valid PNG, JPEG, or WebP image.`,
          });
          return;
        }
        const rawBytes = Buffer.byteLength(match[2], 'base64');
        if (rawBytes > MAX_IMAGE_BYTES) {
          res.status(400).json({ error: `Uploaded drawing #${i + 1} exceeds 10 MB.` });
          return;
        }
        sheets.push({
          label: (uploads[i]?.label ?? `Uploaded Sheet ${i + 1}`).slice(0, 48),
          mimeType: match[1],
          base64Data: match[2],
          displayUrl: dataUrl,
        });
      }

      const customTitle = (body.title ?? '').trim().slice(0, 120) || 'Custom Multi-View Technical Assembly';
      const assembly = await reconstruct3DFromPatentDrawings({
        patentId: 'CUSTOM-CAD',
        title: customTitle,
        abstract:
          (body.abstract ?? '').trim().slice(0, 500) ||
          'Reconstructed directly from user-uploaded multi-view 2D engineering line drawings.',
        assignee: 'Studio Upload',
        inventors: ['User Engineering Drawing'],
        filingYear: String(new Date().getFullYear()),
        patentUrl: 'https://patents.google.com',
        source: 'upload',
        sheets,
      });

      res.json({ assembly, analyzedSheetCount: sheets.length });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unexpected error while reconstructing 3D model.';
      res.status(500).json({ error: message });
    }
  });

  // 5. Re-Render / Visual Self-Audit Correction Endpoint (works for Google Patents, Uploads, and Vault models)
  renderRouter.post('/reconstruct/rerender', async (req, res) => {
    try {
      const body = req.body as {
        patentId?: string;
        title?: string;
        abstract?: string;
        assignee?: string;
        inventors?: string[];
        filingYear?: string;
        patentUrl?: string;
        source?: 'google_patents' | 'upload' | 'vault';
        revision?: number;
        correctionNotes?: string;
        focusAreas?: string[];
        drawingUrls?: string[];
        rasterizedDrawings?: Array<{ label?: string; dataUrl?: string; displayUrl?: string }>;
        currentRenderDataUrl?: string;
        previousParts?: unknown;
      };

      const source: 'google_patents' | 'upload' | 'vault' =
        body.source === 'upload' || body.source === 'vault' ? body.source : 'google_patents';
      const nextRevision = Math.max(2, Math.min(50, Math.round(Number(body.revision) || 2)));
      const correctionNotes =
        typeof body.correctionNotes === 'string' ? body.correctionNotes.trim().slice(0, 800) : '';
      const validFocusSet = new Set<RerenderFocusArea>(['shapes', 'alignment', 'materials']);
      const focusAreas: RerenderFocusArea[] = Array.isArray(body.focusAreas)
        ? body.focusAreas.filter((f): f is RerenderFocusArea =>
            validFocusSet.has(f as RerenderFocusArea)
          )
        : [];
      const previousParts = sanitizeAssemblyParts(body.previousParts);

      const ALLOWED_DATA_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);
      const parseImageDataUrl = (
        raw: string | undefined
      ): { mimeType: string; base64Data: string } | null => {
        if (!raw || typeof raw !== 'string') return null;
        const match = raw.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
        if (!match || !ALLOWED_DATA_MIME.has(match[1])) return null;
        if (Buffer.byteLength(match[2], 'base64') > MAX_IMAGE_BYTES) return null;
        return { mimeType: match[1], base64Data: match[2] };
      };

      const currentRenderSnapshot = parseImageDataUrl(body.currentRenderDataUrl) ?? undefined;
      const sheets: SheetInput[] = [];
      let descriptionExcerpt = '';

      if (source === 'google_patents') {
        const patentId = normalizePatentId(body.patentId ?? '');
        if (!patentId) {
          res.status(400).json({ error: 'A valid patent ID is required to re-render.' });
          return;
        }

        let drawingUrls = Array.isArray(body.drawingUrls)
          ? body.drawingUrls.filter((u) => typeof u === 'string' && isAllowedPatentImageUrl(u))
          : [];

        const pageRes = await fetchWithTimeout(`https://patents.google.com/patent/${patentId}/en`);
        if (pageRes.ok) {
          const parsed = parseGooglePatentHtml(patentId, await pageRes.text());
          descriptionExcerpt = parsed.descriptionExcerpt;
          if (drawingUrls.length === 0) {
            drawingUrls = parsed.drawingUrls;
          }
        }

        const selectedUrls = drawingUrls.slice(0, 5);
        const downloaded = await Promise.allSettled(
          selectedUrls.map(async (url, idx) => {
            const { buffer, mimeType } = await fetchAllowedPatentImage(url);
            return {
              label: `Sheet ${idx + 1}`,
              mimeType,
              base64Data: buffer.toString('base64'),
              displayUrl: `/api/render/patents/image?url=${encodeURIComponent(url)}`,
              sourceUrl: url,
            } satisfies SheetInput;
          })
        );

        for (const item of downloaded) {
          if (item.status === 'fulfilled') sheets.push(item.value);
        }

        if (sheets.length === 0) {
          res.status(502).json({
            error: 'Could not reload the 2D patent drawing sheets for re-rendering.',
          });
          return;
        }

        const assembly = await reconstruct3DFromPatentDrawings({
          patentId,
          title: (body.title ?? '').trim() || `Patent ${patentId}`,
          abstract: (body.abstract ?? '').trim(),
          descriptionExcerpt,
          assignee: (body.assignee ?? '').trim() || 'Google Patents',
          inventors: Array.isArray(body.inventors) ? body.inventors.slice(0, 6) : [],
          filingYear: (body.filingYear ?? '').trim() || 'N/A',
          patentUrl: `https://patents.google.com/patent/${patentId}/en`,
          source: 'google_patents',
          sheets,
          rerender: {
            revision: nextRevision,
            correctionNotes,
            focusAreas,
            previousParts,
            currentRenderSnapshot,
          },
        });

        const changeSummary = summarizeAssemblyDiff(previousParts, assembly.parts);
        res.json({ assembly, analyzedSheetCount: sheets.length, changeSummary });
        return;
      }

      // Vault or user-uploaded sheets (rasterized PNG/JPEG/WebP data URLs sent from studio)
      const incomingSheets = Array.isArray(body.rasterizedDrawings)
        ? body.rasterizedDrawings.slice(0, 6)
        : [];
      for (let i = 0; i < incomingSheets.length; i++) {
        const parsedImg = parseImageDataUrl(incomingSheets[i]?.dataUrl);
        if (!parsedImg) continue;
        sheets.push({
          label: (incomingSheets[i]?.label ?? `Sheet ${i + 1}`).slice(0, 64),
          mimeType: parsedImg.mimeType,
          base64Data: parsedImg.base64Data,
          displayUrl: incomingSheets[i]?.displayUrl || incomingSheets[i]?.dataUrl || '',
        });
      }

      if (sheets.length === 0) {
        res.status(400).json({
          error: 'At least one valid 2D drawing sheet image is required to re-render.',
        });
        return;
      }

      const assembly = await reconstruct3DFromPatentDrawings({
        patentId: (body.patentId ?? 'CUSTOM-CAD').trim().slice(0, 32),
        title: (body.title ?? 'Technical Assembly').trim().slice(0, 140),
        abstract: (body.abstract ?? '').trim().slice(0, 800),
        assignee: (body.assignee ?? 'Studio Archive').trim().slice(0, 100),
        inventors: Array.isArray(body.inventors) ? body.inventors.slice(0, 6) : [],
        filingYear: (body.filingYear ?? 'N/A').trim().slice(0, 12),
        patentUrl:
          typeof body.patentUrl === 'string' && body.patentUrl.startsWith('https://')
            ? body.patentUrl
            : 'https://patents.google.com',
        source,
        sheets,
        rerender: {
          revision: nextRevision,
          correctionNotes,
          focusAreas,
          previousParts,
          currentRenderSnapshot,
        },
      });

      const changeSummary = summarizeAssemblyDiff(previousParts, assembly.parts);
      res.json({ assembly, analyzedSheetCount: sheets.length, changeSummary });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unexpected error while re-rendering 3D model.';
      res.status(500).json({ error: message });
    }
  });


