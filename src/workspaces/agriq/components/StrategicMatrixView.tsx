import React, { useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  Download,
  ExternalLink,
  Globe2,
  Loader2,
  ShieldAlert,
  Swords,
  XCircle,
} from 'lucide-react';
import { PatentDossier, RiskSeverity } from '../types.ts';

interface StrategicMatrixViewProps {
  dossier: PatentDossier;
  dossiers: PatentDossier[];
  onSelectDossier: (id: string) => void;
  onSaveDossier: (dossier: PatentDossier) => Promise<void>;
  isSignedIn: boolean;
}

function severityBadgeStyle(sev: RiskSeverity): string {
  switch (sev) {
    case 'Critical':
      return 'border-red-300 bg-red-50 text-red-800';
    case 'High':
      return 'border-amber-300 bg-amber-50 text-amber-900';
    case 'Moderate':
      return 'border-blue-300 bg-blue-50 text-blue-900';
    case 'Low':
    default:
      return 'border-emerald-300 bg-emerald-50 text-emerald-800';
  }
}

export const StrategicMatrixView: React.FC<StrategicMatrixViewProps> = ({
  dossier,
  dossiers,
  onSelectDossier,
  onSaveDossier,
  isSignedIn,
}) => {
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const s = dossier.strategicData;

  const handleSave = async () => {
    setSaving(true);
    setSaveMessage(null);
    try {
      await onSaveDossier(dossier);
      setSaveMessage('Dossier saved to Firestore workspace.');
    } catch (err) {
      setSaveMessage(err instanceof Error ? err.message : 'Could not save dossier.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(dossier, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${dossier.patentNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}-audit.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="font-mono text-xs font-medium uppercase tracking-wider text-blue-600">
            03. Comparative &amp; Geopolitical Decision Matrix
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-900 text-balance">
            {dossier.title}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-mono font-medium text-slate-800">{dossier.patentNumber}</span>
            <span aria-hidden="true">·</span>
            <span>Baseline Equipment: {dossier.baselineEquipment}</span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-slate-700">{s.readinessLevel}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Select Dossier for Strategic Comparison"
            value={dossier.id}
            onChange={(e) => onSelectDossier(e.target.value)}
            className="max-w-xs truncate rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
          >
            {dossiers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.patentNumber} — {d.title.slice(0, 42)}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export Brief
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <BookmarkCheck className="h-3.5 w-3.5" />
            )}
            {isSignedIn ? 'Save to Workspace' : 'Sign In to Save'}
          </button>
        </div>
      </div>

      {saveMessage && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-900">
          {saveMessage}
        </div>
      )}

      {/* Strategic Verdict Summary */}
      <section className="grid grid-cols-1 gap-6 rounded-xl border border-slate-200 bg-slate-50/70 p-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Executive Acquisition Verdict
          </p>
          <p className="mt-2 font-display text-lg font-semibold leading-snug text-slate-900">
            {s.overallVerdict}
          </p>
        </div>
        <div className="border-t border-slate-200 pt-4 lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Delta vs. {dossier.baselineEquipment}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-slate-700">
            {s.baselineComparisonSummary}
          </p>
        </div>
      </section>

      {/* Benefits vs Cons */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Benefits of Acquiring This Technology
            </h2>
          </div>
          <div className="mt-4 divide-y divide-slate-100">
            {(s.benefits ?? []).map((b, idx) => (
              <div key={idx} className="py-3.5 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-4">
                  <h3 className="text-sm font-semibold text-slate-900">{b.title}</h3>
                  {b.metricEstimate && (
                    <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-emerald-700">
                      {b.metricEstimate}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{b.detail}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3.5">
            <XCircle className="h-4 w-4 text-amber-600" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Engineering Cons &amp; Field Limitations
            </h2>
          </div>
          <div className="mt-4 divide-y divide-slate-100">
            {(s.cons ?? []).map((c, idx) => (
              <div key={idx} className="py-3.5 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-4">
                  <h3 className="text-sm font-semibold text-slate-900">{c.title}</h3>
                  {c.metricEstimate && (
                    <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-amber-800">
                      {c.metricEstimate}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{c.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Acquisition Obstructions */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-blue-600" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Acquisition Obstructions (IP / FTO, Regulation, Terrain &amp; CAPEX)
            </h2>
          </div>
          <span className="text-xs text-slate-500">Not formal legal FTO clearance</span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {(s.obstructions ?? []).map((obs, idx) => (
            <div
              key={idx}
              className="flex flex-col justify-between rounded-lg border border-slate-200 p-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-medium text-slate-500">
                    {obs.category}
                  </span>
                  <span
                    className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${severityBadgeStyle(
                      obs.severity,
                    )}`}
                  >
                    {obs.severity} Obstruction
                  </span>
                </div>
                <h3 className="mt-2 text-sm font-semibold text-slate-900">{obs.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{obs.detail}</p>
              </div>
              <div className="mt-3 border-t border-slate-100 pt-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Mitigation Path
                </p>
                <p className="mt-0.5 text-xs text-slate-800">{obs.mitigation}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Competitor Threats & Geopolitical Risks */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Competitor Threats */}
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3.5">
            <Swords className="h-4 w-4 text-red-600" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Competitive Intelligence &amp; Adoption Threats
            </h2>
          </div>
          <div className="mt-4 space-y-4">
            {(s.competitorThreats ?? []).map((threat, idx) => (
              <div key={idx} className="rounded-lg border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {threat.competitorOrRegion}
                  </h3>
                  <span
                    className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${severityBadgeStyle(
                      threat.urgency,
                    )}`}
                  >
                    {threat.urgency} Threat
                  </span>
                </div>
                <p className="mt-1.5 text-xs font-medium text-slate-700">
                  Status: {threat.adoptionStatus}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {threat.strategicImpact}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Geopolitical Risks */}
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3.5">
            <Globe2 className="h-4 w-4 text-blue-600" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Geopolitical &amp; Supply-Chain Risk Exposure
            </h2>
          </div>
          <div className="mt-4 space-y-4">
            {(s.geopoliticalRisks ?? []).map((risk, idx) => (
              <div key={idx} className="rounded-lg border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-900">{risk.domain}</h3>
                  <span
                    className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${severityBadgeStyle(
                      risk.severity,
                    )}`}
                  >
                    {risk.severity} Risk
                  </span>
                </div>
                <p className="mt-1 font-mono text-[11px] text-slate-500">
                  Exposure: {risk.exposureRegion}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  {risk.riskSummary}
                </p>
                <div className="mt-2.5 border-t border-slate-100 pt-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Strategic Contingency
                  </p>
                  <p className="mt-0.5 text-xs text-slate-800">{risk.contingency}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Grounding Citations & Legal Disclaimer */}
      <footer className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 px-5 py-4 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
          <p>
            R&amp;D triage intelligence only. Conduct formal UKIPO / EPO patent counsel Freedom-to-Operate searches prior to commercial tooling commitments.
          </p>
        </div>
        {dossier.sourceUrls.length > 0 && (
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {dossier.sourceUrls.slice(0, 3).map((url, idx) => (
              <a
                key={idx}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline"
              >
                Ref {idx + 1}
                <ExternalLink className="h-3 w-3" />
              </a>
            ))}
          </div>
        )}
      </footer>
    </div>
  );
};
