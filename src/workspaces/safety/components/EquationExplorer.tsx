import React, { useMemo, useState } from 'react';
import { AlertTriangle, Calculator, RotateCcw } from 'lucide-react';
import type { DecodedEquation } from '../types/research';
import { evaluateMathExpression } from '../lib/mathEval';

interface EquationExplorerProps {
  equations?: DecodedEquation[];
}

const SingleEquationCard: React.FC<{ eq: DecodedEquation }> = ({ eq }) => {
  const initialValues = useMemo(() => {
    const map: Record<string, number> = {};
    for (const v of eq.variables ?? []) {
      map[v.symbol] = Number.isFinite(Number(v.defaultValue)) ? Number(v.defaultValue) : 1;
    }
    return map;
  }, [eq]);

  const [values, setValues] = useState<Record<string, number>>(initialValues);

  const computed = useMemo(
    () => evaluateMathExpression(eq.evaluableFormula, values),
    [eq.evaluableFormula, values],
  );

  const hasThreshold = typeof eq.safeThreshold === 'number' && Number.isFinite(eq.safeThreshold);
  const isSafe = useMemo(() => {
    if (computed === null || !hasThreshold) return null;
    if (eq.thresholdDirection === 'above_is_safe') {
      return computed >= (eq.safeThreshold as number);
    }
    return computed <= (eq.safeThreshold as number);
  }, [computed, hasThreshold, eq.safeThreshold, eq.thresholdDirection]);

  return (
    <div className="border border-slate-200 rounded-xl bg-slate-50/40 p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold text-slate-900">{eq.title}</h4>
          <p className="text-xs text-slate-600 mt-0.5">{eq.whyItMatters}</p>
        </div>
        <div className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 font-mono text-xs font-semibold text-slate-900">
          {eq.formulaDisplay}
        </div>
      </div>

      {/* Plain-English Translation */}
      <div className="rounded-lg bg-white border border-blue-200 p-3 text-xs text-slate-800 leading-relaxed">
        <span className="font-mono text-[10px] font-semibold text-blue-700 uppercase block mb-1">
          In Plain English
        </span>
        {eq.everydayExplanation}
      </div>

      {eq.missingConstantWarning && (
        <div className="rounded-lg bg-amber-50/70 border border-amber-200 p-3 text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Missing / Uncalibrated Constant: </span>
            {eq.missingConstantWarning}
          </div>
        </div>
      )}

      {/* Variable Breakdown & Live Sliders */}
      {eq.variables && eq.variables.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <div className="lg:col-span-2 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Variables & What-If Sliders
              </span>
              <button
                type="button"
                onClick={() => setValues(initialValues)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            </div>

            {eq.variables.map((v) => {
              const min = Number.isFinite(Number(v.minValue)) ? Number(v.minValue) : 0;
              const max = Number.isFinite(Number(v.maxValue)) && Number(v.maxValue) > min ? Number(v.maxValue) : min + 100;
              const current = values[v.symbol] ?? v.defaultValue ?? min;
              const step = Math.max(0.01, Number(((max - min) / 100).toPrecision(2)));

              return (
                <div
                  key={v.symbol}
                  className={`p-2.5 rounded-lg border text-xs space-y-1.5 ${
                    v.isMissingConstant
                      ? 'bg-amber-50/50 border-amber-200'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono font-bold text-slate-900 px-1.5 py-0.5 rounded bg-slate-100">
                        {v.symbol}
                      </span>
                      <span className="font-medium text-slate-800 truncate">{v.plainName}</span>
                      {v.isMissingConstant && (
                        <span className="font-mono text-[10px] font-semibold text-amber-700 shrink-0">
                          ESTIMATED / OMITTED
                        </span>
                      )}
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                      {Number(current).toLocaleString(undefined, { maximumFractionDigits: 3 })}{' '}
                      <span className="text-slate-400 font-normal">{v.units}</span>
                    </span>
                  </div>

                  <input
                    type="range"
                    min={min}
                    max={max}
                    step={step}
                    value={current}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, [v.symbol]: Number(e.target.value) }))
                    }
                    className={`w-full cursor-pointer ${v.isMissingConstant ? 'accent-amber-600' : 'accent-blue-600'}`}
                  />
                  <p className="text-[11px] text-slate-500">{v.roleNote}</p>
                </div>
              );
            })}
          </div>

          {/* Live Calculated Output Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
            <div className="text-[11px] font-mono uppercase text-slate-500">
              Calculated {eq.outputName}
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {computed !== null
                ? computed.toLocaleString(undefined, { maximumFractionDigits: 3 })
                : '—'}
              <span className="text-xs font-normal text-slate-500 ml-1.5">{eq.outputUnits}</span>
            </div>

            {hasThreshold && isSafe !== null && (
              <div
                className={`rounded-lg px-3 py-2 text-xs font-medium border ${
                  isSafe
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                {isSafe ? 'Within Public Safety Threshold' : 'Exceeds Safety Threshold'} (
                {eq.thresholdDirection === 'above_is_safe' ? '≥' : '≤'} {eq.safeThreshold}{' '}
                {eq.outputUnits})
              </div>
            )}
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Move the sliders on the left to test how changing inputs or missing constants shifts the result.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export const EquationExplorer: React.FC<EquationExplorerProps> = ({ equations }) => {
  if (!equations || equations.length === 0) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calculator className="h-4 w-4 text-blue-600" />
          <h3 className="text-base font-semibold text-slate-900">
            Equation & Math Decoder (Plain Language)
          </h3>
        </div>
        <span className="font-mono text-xs text-slate-500">
          {equations.length} {equations.length === 1 ? 'model' : 'models'} decoded
        </span>
      </div>

      <p className="text-xs text-slate-600 leading-relaxed">
        When public reports or academic journals explain a safety pattern with mathematics instead of hardware drawings, each symbol is translated below into everyday terms—and any omitted empirical constants are flagged.
      </p>

      <div className="space-y-4">
        {equations.map((eq) => (
          <SingleEquationCard key={eq.id} eq={eq} />
        ))}
      </div>
    </div>
  );
};
