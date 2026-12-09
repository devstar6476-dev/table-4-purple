import React, { useEffect, useState } from 'react';
import { AlertCircle, FileText, ImagePlus, Loader2, Trash2, X } from 'lucide-react';
import { EQUIPMENT_PRESETS } from '../data/equipmentPresets.ts';

interface NewAuditModalProps {
  open: boolean;
  onClose: () => void;
  defaultBaseline: string;
  defaultRequireDiagrams: boolean;
  onSubmitAudit: (payload: {
    title: string;
    patentNumber: string;
    baselineEquipment: string;
    abstract: string;
    imageBase64?: string;
    imageMimeType?: string;
    pdfBase64?: string;
    pdfName?: string;
    diagrams?: Array<{ name: string; dataUri: string }>;
    requirePatentDiagrams: boolean;
  }) => Promise<void>;
}

export const NewAuditModal: React.FC<NewAuditModalProps> = ({
  open,
  onClose,
  defaultBaseline,
  defaultRequireDiagrams,
  onSubmitAudit,
}) => {
  const [title, setTitle] = useState('');
  const [patentNumber, setPatentNumber] = useState('');
  const [baselineEquipment, setBaselineEquipment] = useState(defaultBaseline);
  const [abstract, setAbstract] = useState('');
  const [diagrams, setDiagrams] = useState<Array<{ name: string; dataUri: string; mimeType: string }>>([]);
  const [pdfDataUri, setPdfDataUri] = useState<string | null>(null);
  const [pdfName, setPdfName] = useState<string | null>(null);
  const [requireDiagrams, setRequireDiagrams] = useState(defaultRequireDiagrams);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setBaselineEquipment(defaultBaseline);
      setRequireDiagrams(defaultRequireDiagrams);
    }
  }, [open, defaultBaseline, defaultRequireDiagrams]);

  if (!open) return null;

  const handleDiagramChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setErrorMsg(null);
    for (const file of files) {
      if (file.size > 6 * 1024 * 1024) {
        setErrorMsg(`Patent diagram "${file.name}" must be under 6 MB.`);
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setDiagrams((prev) => [
            ...prev,
            { name: file.name, dataUri: reader.result as string, mimeType: file.type || 'image/png' },
          ]);
        }
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const handlePdfChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('Patent PDF must be under 10 MB.');
      return;
    }
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPdfDataUri(reader.result);
        setPdfName(file.name);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!baselineEquipment.trim()) {
      setErrorMsg('Enter the baseline rocket or aerospace system you want to compare against.');
      return;
    }
    if (!abstract.trim() && diagrams.length === 0 && !pdfDataUri) {
      setErrorMsg('Upload a patent PDF, diagram image, or paste patent claims/abstract text.');
      return;
    }
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const primaryDiagram = diagrams[0];
      await onSubmitAudit({
        title: title.trim(),
        patentNumber: patentNumber.trim(),
        baselineEquipment: baselineEquipment.trim(),
        abstract: abstract.trim(),
        imageBase64: primaryDiagram?.dataUri,
        imageMimeType: primaryDiagram?.mimeType,
        pdfBase64: pdfDataUri ?? undefined,
        pdfName: pdfName ?? undefined,
        diagrams: diagrams.map(({ name, dataUri }) => ({ name, dataUri })),
        requirePatentDiagrams: requireDiagrams,
      });
      setTitle('');
      setPatentNumber('');
      setAbstract('');
      setDiagrams([]);
      setPdfDataUri(null);
      setPdfName(null);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process patent audit.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="audit-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <p className="font-mono text-xs font-medium uppercase tracking-wider text-blue-600">
              Multimodal Patent Ingestion
            </p>
            <h2 id="audit-modal-title" className="mt-0.5 font-display text-xl font-semibold text-slate-900">
              New Patent Figure &amp; Strategic Risk Audit
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="audit-title" className="block text-xs font-semibold text-slate-800 mb-1">
                Patent or Paper Title (Optional)
              </label>
              <input
                id="audit-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Variable-Downforce Seed Opener"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="audit-number" className="block text-xs font-semibold text-slate-800 mb-1">
                Patent ID or DOI (Optional)
              </label>
              <input
                id="audit-number"
                type="text"
                value={patentNumber}
                onChange={(e) => setPatentNumber(e.target.value)}
                placeholder="e.g., EP4183210A1"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="audit-baseline" className="block text-xs font-semibold text-slate-800 mb-1">
              Compare Against Baseline Rocket / Aerospace System (Any Type)
            </label>
            <input
              id="audit-baseline"
              type="text"
              list="equipment-suggestions"
              value={baselineEquipment}
              onChange={(e) => setBaselineEquipment(e.target.value)}
              placeholder="e.g., Combine Harvester, Boom Sprayer, Round Baler, Grain Cart"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
            <datalist id="equipment-suggestions">
              {EQUIPMENT_PRESETS.map((eq) => (
                <option key={eq.id} value={eq.name} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <span className="block text-xs font-semibold text-slate-800 mb-1">
                Original Patent PDF (Optional)
              </span>
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-center hover:border-blue-500 hover:bg-blue-50/40">
                {pdfDataUri ? (
                  <div className="space-y-1.5">
                    <FileText className="mx-auto h-6 w-6 text-blue-600" />
                    <span className="block max-w-[220px] truncate text-xs font-semibold text-slate-800">
                      {pdfName}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        setPdfDataUri(null);
                        setPdfName(null);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 hover:underline"
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove PDF
                    </button>
                  </div>
                ) : (
                  <>
                    <FileText className="h-6 w-6 text-slate-400" />
                    <span className="mt-1.5 text-xs font-medium text-slate-700">
                      Attach Patent Specification PDF
                    </span>
                    <span className="mt-0.5 text-[11px] text-slate-500">
                      Up to 10 MB · displayed in Patent tab
                    </span>
                  </>
                )}
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={handlePdfChange}
                  className="sr-only"
                />
              </label>
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-800 mb-1">
                Patent Technical Diagrams / Images
              </span>
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-center hover:border-blue-500 hover:bg-blue-50/40">
                <ImagePlus className="h-6 w-6 text-slate-400" />
                <span className="mt-1.5 text-xs font-medium text-slate-700">
                  {diagrams.length > 0
                    ? `${diagrams.length} diagram(s) attached · Add more`
                    : 'Upload PNG, JPG, or WEBP diagrams'}
                </span>
                <span className="mt-0.5 text-[11px] text-slate-500">
                  Used for 3D synthesis &amp; original diagram gallery
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  onChange={handleDiagramChange}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {diagrams.length > 0 && (
            <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              {diagrams.map((fig, idx) => (
                <div key={`${fig.name}-${idx}`} className="relative rounded border border-slate-200 bg-white p-1.5">
                  <img
                    src={fig.dataUri}
                    alt={fig.name}
                    className="h-20 w-full object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => setDiagrams((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label={`Remove ${fig.name}`}
                    className="absolute right-1 top-1 rounded bg-white/90 p-0.5 text-slate-500 hover:text-red-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                  <p className="mt-1 truncate text-[10px] font-mono text-slate-600">{fig.name}</p>
                </div>
              ))}
            </div>
          )}

          <div>
            <label htmlFor="audit-abstract" className="block text-xs font-semibold text-slate-800 mb-1">
              Patent Description / Claims / Journal Abstract
            </label>
            <textarea
              id="audit-abstract"
              rows={4}
              value={abstract}
              onChange={(e) => setAbstract(e.target.value)}
              placeholder="Paste the patent description, numbered claims, or technical summary here..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>

          <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={requireDiagrams}
              onChange={(e) => setRequireDiagrams(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded accent-blue-600"
            />
            <span>
              <span className="font-semibold text-slate-900">
                Guardrail: Require diagrams in patent or PDF for 3D rendering
              </span>
              <span className="mt-0.5 block text-[11px] text-slate-500">
                If no drawings exist in the uploaded PDF or patent registry, 3D rendering will not be created and the Strategic Risk Matrix will still be generated with a clear reason.
              </span>
            </span>
          </label>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Synthesizing 3D &amp; Risk Matrix...
                </>
              ) : (
                'Generate 3D Blueprint & Audit'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
