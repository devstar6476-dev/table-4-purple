import PptxGenJS from 'pptxgenjs';
import type { ResearchDossier, SlideDraft } from '../types/research';

export interface PptxExportAssets {
  assembled3dPng?: string | null;
  exploded3dPng?: string | null;
  customSlides?: SlideDraft[];
}

async function fetchImageAsDataUrl(url: string): Promise<string | null> {
  if (!url) return null;
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function exportDossierToPptx(
  dossier: ResearchDossier,
  assets: PptxExportAssets = {},
): Promise<void> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 inches
  pptx.author = 'Safety Pattern Explorer';
  pptx.title = dossier.plainTitle;
  pptx.subject = dossier.categories.join(', ');

  const firstPatentDoc = dossier.originalPatentDrawings?.find(
    (d) => Array.isArray(d.sheets) && d.sheets.length > 0,
  );
  const firstSheet = firstPatentDoc?.sheets?.[0];
  const originalPatentPng = firstSheet
    ? await fetchImageAsDataUrl(firstSheet.proxyUrl || firstSheet.imageUrl)
    : null;

  const slides: SlideDraft[] =
    assets.customSlides && assets.customSlides.length > 0
      ? assets.customSlides
      : dossier.slideDrafts && dossier.slideDrafts.length > 0
        ? dossier.slideDrafts
        : buildFallbackSlides(dossier);

  const SLATE_900 = '0F172A';
  const SLATE_600 = '475569';
  const SLATE_50 = 'F8FAFC';
  const COBALT = '2563EB';
  const AMBER = 'B45309';

  const addHeaderFooter = (slide: PptxGenJS.Slide, title: string, subtitle: string, num: number) => {
    slide.background = { color: 'FFFFFF' };
    slide.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 13.333,
      h: 0.08,
      fill: { color: COBALT },
    });
    slide.addText(title, {
      x: 0.65,
      y: 0.35,
      w: 11.8,
      h: 0.5,
      fontFace: 'Arial',
      fontSize: 22,
      bold: true,
      color: SLATE_900,
    });
    if (subtitle) {
      slide.addText(subtitle, {
        x: 0.65,
        y: 0.85,
        w: 11.8,
        h: 0.32,
        fontFace: 'Arial',
        fontSize: 12,
        color: SLATE_600,
      });
    }
    slide.addText(
      `Safety Pattern Explorer · Sensitivity Ceiling: ${dossier.sensitivityCap === 'PUBLIC_UNCLASSIFIED' ? 'Public / Unclassified' : 'Official Sensitive Max (Public Sources)'} · Slide ${num}`,
      {
        x: 0.65,
        y: 7.05,
        w: 12.0,
        h: 0.28,
        fontFace: 'Arial',
        fontSize: 9,
        color: '94A3B8',
      },
    );
  };

  for (let i = 0; i < slides.length; i++) {
    const draft = slides[i];
    const slide = pptx.addSlide();

    if (i === 0) {
      slide.background = { color: SLATE_50 };
      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 0.25,
        h: 7.5,
        fill: { color: COBALT },
      });
      slide.addText(dossier.categories.join(' · ') || 'MOD Research Pattern', {
        x: 0.85,
        y: 1.15,
        w: 11.2,
        h: 0.35,
        fontFace: 'Arial',
        fontSize: 12,
        bold: true,
        color: COBALT,
      });
      slide.addText(draft.title || dossier.plainTitle, {
        x: 0.85,
        y: 1.6,
        w: 11.2,
        h: 1.3,
        fontFace: 'Arial',
        fontSize: 32,
        bold: true,
        color: SLATE_900,
      });
      slide.addText(draft.subtitle || dossier.everydayAnalogy, {
        x: 0.85,
        y: 3.1,
        w: 10.8,
        h: 1.1,
        fontFace: 'Arial',
        fontSize: 16,
        color: SLATE_600,
      });
      if (draft.bullets?.length) {
        slide.addText(
          draft.bullets.map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
          {
            x: 0.85,
            y: 4.35,
            w: 10.8,
            h: 1.9,
            fontFace: 'Arial',
            fontSize: 14,
            color: SLATE_900,
            paraSpaceAfter: 8,
          },
        );
      }
      const patentNote =
        dossier.verifiedPatentIds && dossier.verifiedPatentIds.length > 0
          ? `Verified Patent(s): ${dossier.verifiedPatentIds.join(', ')}`
          : 'Non-Patent Product / Standard / Paper';
      slide.addText(
        `${patentNote} · ${dossier.citations.length} Citations · ${dossier.sensitivityCap === 'PUBLIC_UNCLASSIFIED' ? 'Public / Unclassified' : 'Official Sensitive Max (Public Releases)'}`,
        {
          x: 0.85,
          y: 6.65,
          w: 10.8,
          h: 0.35,
          fontFace: 'Arial',
          fontSize: 11,
          color: SLATE_600,
        },
      );
      if (draft.speakerNotes) slide.addNotes(draft.speakerNotes);
      continue;
    }

    addHeaderFooter(slide, draft.title, draft.subtitle, i + 1);
    if (draft.speakerNotes) slide.addNotes(draft.speakerNotes);

    const hasPatentDrawing = draft.visualType === 'patent_drawing' && Boolean(originalPatentPng);
    const has3d =
      draft.visualType === '3d_snapshots' && Boolean(assets.assembled3dPng || assets.exploded3dPng);

    if (hasPatentDrawing && originalPatentPng && firstPatentDoc) {
      slide.addText(
        (draft.bullets ?? []).map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
        {
          x: 0.65,
          y: 1.35,
          w: 4.6,
          h: 5.2,
          fontFace: 'Arial',
          fontSize: 13.5,
          color: SLATE_900,
          paraSpaceAfter: 10,
        },
      );
      slide.addImage({
        data: originalPatentPng,
        x: 5.5,
        y: 1.35,
        w: 7.1,
        h: 4.75,
        sizing: { type: 'contain', w: 7.1, h: 4.75 },
      });
      slide.addText(
        `Original Patent Drawing · ${firstPatentDoc.patentId} (${firstSheet?.label || 'Sheet 1'})`,
        {
          x: 5.5,
          y: 6.22,
          w: 7.1,
          h: 0.4,
          fontFace: 'Arial',
          fontSize: 10.5,
          color: SLATE_600,
        },
      );
    } else if (has3d) {
      if (assets.assembled3dPng) {
        slide.addImage({ data: assets.assembled3dPng, x: 0.65, y: 1.35, w: 5.8, h: 3.4 });
        slide.addText('Assembled 3D Pattern View', {
          x: 0.65,
          y: 4.82,
          w: 5.8,
          h: 0.28,
          fontFace: 'Arial',
          fontSize: 10.5,
          bold: true,
          color: SLATE_600,
        });
      }
      if (assets.exploded3dPng) {
        slide.addImage({ data: assets.exploded3dPng, x: 6.75, y: 1.35, w: 5.8, h: 3.4 });
        slide.addText('Exploded 3D View (Amber Wireframe = Missing Piece)', {
          x: 6.75,
          y: 4.82,
          w: 5.8,
          h: 0.28,
          fontFace: 'Arial',
          fontSize: 10.5,
          bold: true,
          color: AMBER,
        });
      }
      slide.addText(
        (draft.bullets ?? []).map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
        {
          x: 0.65,
          y: 5.25,
          w: 11.9,
          h: 1.6,
          fontFace: 'Arial',
          fontSize: 12,
          color: SLATE_900,
          paraSpaceAfter: 6,
        },
      );
    } else {
      slide.addText(
        (draft.bullets ?? []).map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
        {
          x: 0.65,
          y: 1.4,
          w: 11.8,
          h: 5.3,
          fontFace: 'Arial',
          fontSize: 15,
          color: SLATE_900,
          paraSpaceAfter: 12,
        },
      );
    }
  }

  if (dossier.equations && dossier.equations.length > 0) {
    const eqSlide = pptx.addSlide();
    addHeaderFooter(
      eqSlide,
      'Mathematical Model in Plain English',
      'Key governing equations and missing/uncalibrated constants',
      slides.length + 1,
    );
    const eqBullets = dossier.equations.slice(0, 3).flatMap((eq) => [
      `${eq.title}: ${eq.formulaDisplay}`,
      `Plain meaning: ${eq.everydayExplanation}`,
      ...(eq.missingConstantWarning ? [`Gap: ${eq.missingConstantWarning}`] : []),
    ]);
    eqSlide.addText(
      eqBullets.map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
      {
        x: 0.65,
        y: 1.4,
        w: 11.8,
        h: 5.3,
        fontFace: 'Arial',
        fontSize: 13.5,
        color: SLATE_900,
        paraSpaceAfter: 9,
      },
    );
  }

  if (dossier.patentImprovements && dossier.patentImprovements.length > 0) {
    const impSlide = pptx.addSlide();
    const slideIdx =
      slides.length + (dossier.equations && dossier.equations.length > 0 ? 2 : 1);
    addHeaderFooter(
      impSlide,
      'Improvements on Verified Patents & Simplified Patterns',
      'Practical upgrades grounded in real disclosures',
      slideIdx,
    );
    const impBullets = dossier.patentImprovements.slice(0, 3).flatMap((imp) => [
      `${imp.title} (Based on: ${imp.basedOn})`,
      `Upgrade: ${imp.proposedImprovement} — Benefit: ${imp.safetyBenefit}`,
      `Needs testing: ${imp.verificationNeeded}`,
    ]);
    impSlide.addText(
      impBullets.map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
      {
        x: 0.65,
        y: 1.4,
        w: 11.8,
        h: 5.3,
        fontFace: 'Arial',
        fontSize: 13,
        color: SLATE_900,
        paraSpaceAfter: 8,
      },
    );
  }

  const safeFile = (dossier.plainTitle || 'safety-pattern-brief')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  await pptx.writeFile({ fileName: `${safeFile}.pptx` });
}

function buildFallbackSlides(dossier: ResearchDossier): SlideDraft[] {
  const hasPatentDrawing = Boolean(
    dossier.originalPatentDrawings?.some((d) => d.sheets && d.sheets.length > 0),
  );
  return [
    {
      slideNumber: 1,
      title: dossier.plainTitle,
      subtitle: dossier.everydayAnalogy,
      bullets: dossier.plainSteps.slice(0, 3).map((s) => `${s.title}: ${s.plainDescription}`),
      speakerNotes: dossier.plainSummary,
      visualType: 'none',
    },
    {
      slideNumber: 2,
      title: hasPatentDrawing ? 'Original Patent Drawing & Mechanism' : 'Step-by-Step Mechanism',
      subtitle: 'How the core pattern behaves from trigger input to outcome',
      bullets: dossier.plainSteps.map((s) => `${s.stepNumber}. ${s.title}`),
      speakerNotes: dossier.makerSummary,
      visualType: hasPatentDrawing ? 'patent_drawing' : 'none',
    },
    {
      slideNumber: 3,
      title: '3D Structural Breakdown',
      subtitle: dossier.blueprint3d.modelDisclaimer,
      bullets: dossier.blueprint3d.parts
        .slice(0, 5)
        .map((p) => `${p.plainLabel}: ${p.plainRole}`),
      speakerNotes:
        'Download companion .GLB 3D model from Safety Pattern Explorer for interactive rotation inside PowerPoint.',
      visualType: '3d_snapshots',
    },
    {
      slideNumber: 4,
      title: 'Missing Pieces & Open Gaps',
      subtitle: 'Omitted parameters, redactions, and unverified claims',
      bullets: dossier.missingPieces
        .slice(0, 4)
        .map((m) => `${m.title} (${m.blockerType}): ${m.whatIsMissing}`),
      speakerNotes: dossier.deepResearchSummary,
      visualType: 'none',
    },
    {
      slideNumber: 5,
      title: 'Verified Public Facts & Citations',
      subtitle: 'Grounded open-access patents, journals, and standards',
      bullets: [
        ...dossier.verifiedFacts.slice(0, 3).map((f) => `${f.claim} (${f.evidenceSource})`),
        ...dossier.citations.slice(0, 3).map((c) => `${c.sourceKind}: ${c.title}`),
      ],
      speakerNotes: 'All links verified during search grounding.',
      visualType: 'none',
    },
  ];
}
