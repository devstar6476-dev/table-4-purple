import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';
import { createUnifiedGeminiClient } from './geminiAuth.ts';
import type {
  AssemblyPartSpec,
  DrawingOrientation,
  PatentAssemblyModel,
  PatentDrawingSheet,
  PatentSearchResult,
  RerenderFocusArea,
} from '../src/workspaces/render/types/patent.ts';
import {
  buildRerenderAuditInstructions,
  sanitizeAssemblyParts,
} from '../src/workspaces/render/utils/assemblyMath.ts';
import { normalizePatentId } from '../src/workspaces/render/utils/patentParser.ts';

const MODEL_NAME = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI {
  return createUnifiedGeminiClient().client;
}

const VALID_ORIENTATIONS = new Set<DrawingOrientation>([
  'isometric',
  'front',
  'side',
  'top',
  'section',
  'exploded',
  'detail',
]);

/**
 * Searches patents.google.com via Gemini Google Search grounding when direct XHR lookup needs supplementation.
 */
export async function searchPatentsWithGemini(query: string): Promise<PatentSearchResult[]> {
  const ai = getAiClient();

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: `Search patents.google.com for real granted or published mechanical, electrical, or industrial patents matching: "${query}".
Return a JSON array of up to 8 real patents found on patents.google.com. Each item must have:
- patentId (exact publication number like US4321892A, US7654321B2, EP1234567A1)
- title (exact patent title)
- assignee (company or inventor name)
- date (4-digit year)
- snippet (1-2 sentence technical summary of the mechanical structure and internal components)

Output ONLY raw valid JSON array with no markdown code fences.`,
    config: {
      tools: [{ googleSearch: {} }],
      systemInstruction:
        'You are a patent research librarian searching patents.google.com. Only return genuine patent publication numbers grounded in search results.',
    },
  });

  const text = (response.text ?? '').trim();
  const results: PatentSearchResult[] = [];
  const seen = new Set<string>();

  try {
    const cleaned = text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    const startIdx = cleaned.indexOf('[');
    const endIdx = cleaned.lastIndexOf(']');
    if (startIdx !== -1 && endIdx > startIdx) {
      const parsed = JSON.parse(cleaned.slice(startIdx, endIdx + 1)) as Array<
        Record<string, unknown>
      >;
      for (const item of parsed) {
        const pid = normalizePatentId(String(item.patentId ?? ''));
        if (!pid || seen.has(pid)) continue;
        seen.add(pid);
        results.push({
          patentId: pid,
          title: String(item.title ?? `Patent ${pid}`).slice(0, 140),
          assignee: String(item.assignee ?? 'Patent Assignee').slice(0, 100),
          date: String(item.date ?? '').slice(0, 10),
          snippet: String(item.snippet ?? '').slice(0, 260),
          patentUrl: `https://patents.google.com/patent/${pid}/en`,
        });
      }
    }
  } catch {
    // Fall through to grounding chunks extraction
  }

  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  for (const chunk of chunks) {
    const uri = chunk.web?.uri ?? '';
    const title = chunk.web?.title ?? '';
    const pid = normalizePatentId(uri);
    if (pid && !seen.has(pid)) {
      seen.add(pid);
      results.push({
        patentId: pid,
        title: title.replace(/\s*-\s*Google Patents.*$/i, '').trim() || `Patent ${pid}`,
        assignee: 'Google Patents',
        date: '',
        snippet: `Retrieved from patents.google.com (${pid}).`,
        patentUrl: `https://patents.google.com/patent/${pid}/en`,
      });
    }
  }

  return results.slice(0, 8);
}

const ASSEMBLY_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    msFantasticQuote: {
      type: Type.STRING,
      description:
        'A triumphant 1-sentence remark from Ms Fantastic that MUST include her catchphrase "I am goddamn fantastic Ms Fantastic" and mention the specific mechanical geometry and materials reconstructed from the patent plates.',
    },
    multiViewSummary: {
      type: Type.STRING,
      description:
        '2-3 crisp engineering sentences explaining how the multiple 2D line drawings align across orientations (front, side, top, cross-section, perspective) and how each major part matches its exact drawn silhouette and reference numerals.',
    },
    sheetAnalyses: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          sheetIndex: { type: Type.INTEGER },
          label: { type: Type.STRING },
          orientation: {
            type: Type.STRING,
            description: 'One of: isometric, front, side, top, section, exploded, detail',
          },
          caption: { type: Type.STRING },
          revealedFeatures: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['sheetIndex', 'label', 'orientation', 'caption', 'revealedFeatures'],
      },
    },
    parts: {
      type: Type.ARRAY,
      description:
        '10 to 18 distinct, geometrically accurate 3D components that faithfully mirror the actual shapes, proportions, contact points, and reference numerals shown in the 2D patent drawings. NEVER force non-cylindrical parts into cylinders — use extrude_profile for arbitrary 2D silhouettes/brackets/cams/handles/blades/frames, tube_path for curved pipes/ducts/arms/handles, and lathe for contoured or double-walled revolved housings.',
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          refNumeral: { type: Type.STRING, description: 'Exact reference numeral from the patent drawings/specification (e.g. 10, 14, 22a)' },
          name: { type: Type.STRING },
          description: { type: Type.STRING },
          layer: {
            type: Type.STRING,
            description: 'One of: shell, structural, internal, fastener',
          },
          geometry: {
            type: Type.STRING,
            description:
              'One of: hollow_cylinder, cylinder, lathe, extrude_profile, tube_path, gear, blade_ring, tube_coil, bolt_ring, flange, box_beveled, capsule, torus, cone, sphere',
          },
          params: {
            type: Type.OBJECT,
            properties: {
              radius: { type: Type.NUMBER },
              outerRadius: { type: Type.NUMBER },
              innerRadius: { type: Type.NUMBER },
              radiusTop: { type: Type.NUMBER },
              radiusBottom: { type: Type.NUMBER },
              height: { type: Type.NUMBER },
              width: { type: Type.NUMBER },
              depth: { type: Type.NUMBER },
              bevel: { type: Type.NUMBER },
              teeth: { type: Type.INTEGER },
              bladeCount: { type: Type.INTEGER },
              boltCount: { type: Type.INTEGER },
              boltRadius: { type: Type.NUMBER },
              pitchRadius: { type: Type.NUMBER },
              tubeRadius: { type: Type.NUMBER },
              closedPath: { type: Type.BOOLEAN },
              coilRadius: { type: Type.NUMBER },
              coilTurns: { type: Type.NUMBER },
              coilHeight: { type: Type.NUMBER },
              wireRadius: { type: Type.NUMBER },
              holeRadius: { type: Type.NUMBER },
              profile: {
                type: Type.ARRAY,
                description:
                  'For lathe geometry only: array of [radius, y] pairs tracing the exact cross-section contour (closed loops create true double-walled curved shells!).',
                items: {
                  type: Type.ARRAY,
                  items: { type: Type.NUMBER },
                },
              },
              profile2D: {
                type: Type.ARRAY,
                description:
                  'For extrude_profile geometry only: 4 to 24 [x, y] vertices tracing the exact 2D silhouette of a lever, bracket, housing plate, cam, wing, jaw, or frame directly from the patent drawing.',
                items: {
                  type: Type.ARRAY,
                  items: { type: Type.NUMBER },
                },
              },
              pathPoints: {
                type: Type.ARRAY,
                description:
                  'For tube_path geometry only: 3 to 16 [x, y, z] 3D curve points tracing a bent pipe, curved handle, frame tube, or fluid conduit.',
                items: {
                  type: Type.ARRAY,
                  items: { type: Type.NUMBER },
                },
              },
            },
          },
          position: {
            type: Type.ARRAY,
            items: { type: Type.NUMBER },
            description: '[x, y, z] world center position in consistent shared coordinate space centered around [0, 0, 0]. Adjacent parts MUST touch/mate physically with zero floating gaps.',
          },
          rotation: {
            type: Type.ARRAY,
            items: { type: Type.NUMBER },
            description: '[rx, ry, rz] Euler rotation in radians.',
          },
          material: {
            type: Type.STRING,
            description:
              'Real physical fabrication material. One of: brushed_steel, anodized_aluminum, turned_brass, copper_coil, titanium_dark, carbon_fiber, phosphor_bronze, matte_polymer, ceramic_white, elastomer_black, optical_glass, blued_steel, cast_iron, phenolic_wood',
          },
          materialReason: {
            type: Type.STRING,
            description:
              'Concise engineering rationale explaining why this specific part is manufactured from this material (structural load, friction, thermal conductivity, sealing, weight, insulation).',
          },
          explodeVector: {
            type: Type.ARRAY,
            items: { type: Type.NUMBER },
            description:
              '[dx, dy, dz] displacement when exploded (0.8 to 2.6 units along true mechanical disassembly axes so parts separate cleanly without colliding).',
          },
          sourceFigures: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Which patent figures revealed this part, e.g. ["Fig. 1", "Fig. 3"].',
          },
        },
        required: [
          'id',
          'refNumeral',
          'name',
          'description',
          'layer',
          'geometry',
          'params',
          'position',
          'rotation',
          'material',
          'materialReason',
          'explodeVector',
          'sourceFigures',
        ],
      },
    },
  },
  required: ['msFantasticQuote', 'multiViewSummary', 'sheetAnalyses', 'parts'],
};

export interface SheetInput {
  label: string;
  mimeType: string;
  base64Data: string;
  displayUrl: string;
  sourceUrl?: string;
}

export interface RerenderAuditContext {
  revision: number;
  correctionNotes?: string;
  focusAreas?: RerenderFocusArea[];
  previousParts: AssemblyPartSpec[];
  currentRenderSnapshot?: {
    mimeType: string;
    base64Data: string;
  };
}

export interface ReconstructRequestInput {
  patentId: string;
  title: string;
  abstract: string;
  descriptionExcerpt?: string;
  assignee: string;
  inventors: string[];
  filingYear: string;
  patentUrl: string;
  source: 'vault' | 'google_patents' | 'upload';
  sheets: SheetInput[];
  rerender?: RerenderAuditContext;
}

/**
 * Sends all 2D patent drawing sheets + patent description excerpt (and optionally a snapshot of the
 * previous 3D render + user correction notes on a Re-Render pass) to Gemini Vision so 3D parts
 * accurately match the patent drawings.
 */
export async function reconstruct3DFromPatentDrawings(
  input: ReconstructRequestInput
): Promise<PatentAssemblyModel> {
  const ai = getAiClient();

  const partsContent: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> =
    [];

  for (let i = 0; i < input.sheets.length; i++) {
    const sheet = input.sheets[i];
    partsContent.push({
      text: `--- 2D Patent Drawing Sheet #${i + 1} (${sheet.label}) ---`,
    });
    partsContent.push({
      inlineData: {
        mimeType: sheet.mimeType,
        data: sheet.base64Data,
      },
    });
  }

  if (input.rerender?.currentRenderSnapshot) {
    partsContent.push({
      text: `--- CURRENT 3D RENDER SNAPSHOT (Revision #${Math.max(1, input.rerender.revision - 1)}) — AUDIT THIS AGAINST THE 2D PATENT SHEETS ABOVE AND FIX EVERY ERROR ---`,
    });
    partsContent.push({
      inlineData: {
        mimeType: input.rerender.currentRenderSnapshot.mimeType,
        data: input.rerender.currentRenderSnapshot.base64Data,
      },
    });
  }

  const specSection = input.descriptionExcerpt
    ? `\nPatent Drawing & Component Specification Excerpt:\n${input.descriptionExcerpt}\n`
    : '';

  const rerenderSection = input.rerender
    ? `\n\n${buildRerenderAuditInstructions({
        correctionNotes: input.rerender.correctionNotes,
        focusAreas: input.rerender.focusAreas,
        previousParts: input.rerender.previousParts,
        revision: input.rerender.revision,
        hasRenderSnapshot: Boolean(input.rerender.currentRenderSnapshot),
      })}\n`
    : '';

  partsContent.push({
    text: `Patent ID: ${input.patentId}
Title: ${input.title}
Abstract: ${input.abstract}${specSection}
Total 2D Drawing Sheets Provided: ${input.sheets.length}${rerenderSection}

CRITICAL GEOMETRIC FIDELITY INSTRUCTIONS (MS FANTASTIC QUALITY STANDARD):
1. INSPECT THE ACTUAL 2D LINE DRAWINGS CAREFULLY BEFORE DESIGNING ANY 3D PART:
   - Read every figure label (FIG. 1, FIG. 2, ...) and reference numeral (10, 12, 14, ...) visible in the drawings AND cross-check them against the Patent Specification Excerpt above.
   - Determine the true overall silhouette, primary axis (vertical vs horizontal vs angled), and exact proportions (length : width : height ratio) from the front, side, top, and perspective views.
   - Do NOT invent generic filler gears/cylinders that do not appear in the drawings! Every part in your output MUST correspond to an actual component drawn in the patent sheets.
2. PICK THE EXACT RIGHT 3D GEOMETRY PRIMITIVE FOR EACH DRAWN SHAPE:
   - Use "extrude_profile" (with 6-20 [x, y] profile2D vertices!) for ANY non-circular 2D profile: curved handles, levers, brackets, structural plates, cams, grippers, lenses, wings, clamps, links, or asymmetrical casings!
   - Use "tube_path" (with 3D pathPoints [x, y, z][]) for bent tubes, conduits, handlebars, hoses, frame rails, curved arms, or wiring manifolds.
   - Use "lathe" (with closed double-walled [radius, y] profile loops) for contoured/bulging/tapered shells, nozzles, bottles, turbine nacelles, domes, and stepped shafts.
   - Use "hollow_cylinder", "flange", "gear", "blade_ring", "tube_coil", "bolt_ring", "box_beveled", "capsule", "torus", "cone", "sphere" ONLY when the drawing genuinely shows those shapes.
3. VERIFY PHYSICAL CONTACT & ALIGNMENT IN 3D COORDINATES:
   - All coordinates share ONE right-handed 3D origin [0, 0, 0] (+Y up, +Z front, +X right), fitting within roughly [-2.0, 2.0].
   - Every shaft must pass THROUGH the bores of the gears/hubs/bearings it supports; every bolt_ring pitchRadius must match its flange pitchRadius; internal parts (layer="internal") MUST sit strictly INSIDE the inner cavity of their enclosing outer shell (layer="shell") without poking outside walls!
   - Nothing may float disconnected in mid-air when assembled (explode = 0).
4. AUTHENTIC FABRICATION MATERIALS FOR MATERIALS VIEW:
   - Assign the exact engineering material each component would genuinely be fabricated from (e.g., carbon_fiber, brushed_steel, anodized_aluminum, turned_brass, copper_coil, titanium_dark, phosphor_bronze, blued_steel, cast_iron, ceramic_white, optical_glass, elastomer_black, matte_polymer, phenolic_wood) — citing the patent text whenever materials are mentioned — and write a concise materialReason for every part!
5. Include your signature celebratory catchphrase "I am goddamn fantastic Ms Fantastic" in msFantasticQuote${input.rerender ? ' and mention what you just corrected in this re-render' : ''}.`,
  });

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: { parts: partsContent },
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
      systemInstruction:
        'You are Ms Fantastic, the world-leading mechanical CAD reverse-engineering expert. Your top priority is strict 1-to-1 geometric fidelity between 2D patent drawings and the reconstructed 3D solid assembly: exact silhouettes, true proportions, matching part counts, physical contact between mating parts, and authentic fabrication materials.',
      responseMimeType: 'application/json',
      responseSchema: ASSEMBLY_RESPONSE_SCHEMA,
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty reconstruction response.');
  }

  const parsed = JSON.parse(rawText) as {
    msFantasticQuote?: string;
    multiViewSummary?: string;
    sheetAnalyses?: Array<{
      sheetIndex?: number;
      label?: string;
      orientation?: string;
      caption?: string;
      revealedFeatures?: string[];
    }>;
    parts?: unknown;
  };

  const sanitizedParts = sanitizeAssemblyParts(parsed.parts);
  if (sanitizedParts.length < 3) {
    throw new Error('Reconstruction produced fewer than 3 valid 3D components.');
  }

  const drawings: PatentDrawingSheet[] = input.sheets.map((sheet, idx) => {
    const analysis =
      parsed.sheetAnalyses?.find((a) => a.sheetIndex === idx || a.sheetIndex === idx + 1) ??
      parsed.sheetAnalyses?.[idx];
    const orientation: DrawingOrientation = VALID_ORIENTATIONS.has(
      analysis?.orientation as DrawingOrientation
    )
      ? (analysis?.orientation as DrawingOrientation)
      : idx === 0
        ? 'isometric'
        : idx === 1
          ? 'section'
          : idx === 2
            ? 'front'
            : 'top';

    return {
      id: `sheet-${idx + 1}`,
      label: analysis?.label?.trim() || sheet.label || `Sheet ${idx + 1}`,
      orientation,
      imageUrl: sheet.displayUrl,
      sourceUrl: sheet.sourceUrl,
      caption:
        analysis?.caption?.trim() ||
        `Patent drawing sheet ${idx + 1} aligned to ${orientation} projection.`,
      revealedFeatures:
        Array.isArray(analysis?.revealedFeatures) && analysis.revealedFeatures.length > 0
          ? analysis.revealedFeatures.slice(0, 5)
          : ['Primary geometry silhouette', 'Component alignment'],
    };
  });

  const rawQuote = (parsed.msFantasticQuote ?? '').trim();
  const msFantasticQuote = rawQuote.toLowerCase().includes('ms fantastic')
    ? rawQuote
    : `I am goddamn fantastic Ms Fantastic — reconciled ${drawings.length} drawing sheets into ${sanitizedParts.length} geometrically faithful 3D components!`;

  return {
    patentId: input.patentId,
    title: input.title,
    assignee: input.assignee,
    inventors: input.inventors,
    filingYear: input.filingYear,
    patentUrl: input.patentUrl,
    abstract: input.abstract,
    source: input.source,
    revision: input.rerender ? input.rerender.revision : 1,
    msFantasticQuote,
    multiViewSummary:
      parsed.multiViewSummary?.trim() ||
      `Correlated ${drawings.length} orthographic and sectional sheets to reconstruct the outer envelope and nested internal sub-assemblies.`,
    drawings,
    parts: sanitizedParts,
  };
}
