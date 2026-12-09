import React from 'react';
import { ExternalLink } from 'lucide-react';
import { clampTrlLevel, getNasaTrlDefinition, NASA_TRL_REFERENCE_URL } from '../data/nasaTrl.ts';

interface TrlMeterProps {
  level: number;
  label?: string;
  rationale?: string;
  prefix?: string;
  compact?: boolean;
  showReferenceLink?: boolean;
}

export const TrlMeter: React.FC<TrlMeterProps> = ({
  level,
  label,
  rationale,
  prefix,
  compact = false,
  showReferenceLink = false,
}) => {
  const safeLevel = clampTrlLevel(level, 5);
  const def = getNasaTrlDefinition(safeLevel);
  const displayLabel = label || `TRL ${safeLevel} — ${def.shortTitle}`;

  return (
    <div className={compact ? 'space-y-1' : 'space-y-1.5'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {prefix && (
            <span className="font-semibold uppercase tracking-wider text-[11px] text-slate-500">
              {prefix}
            </span>
          )}
          <span className="font-mono font-semibold tabular-nums text-blue-700">
            TRL {safeLevel}/9
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="font-medium text-slate-800">{displayLabel.replace(/^TRL\s*\d+\s*[—:-]?\s*/i, '')}</span>
        </div>

        {showReferenceLink && (
          <a
            href={NASA_TRL_REFERENCE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-blue-600 whitespace-nowrap"
          >
            NASA TRL Scale
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>

      {/* 9-step NASA TRL bar */}
      <div
        className="grid grid-cols-9 gap-1"
        role="img"
        aria-label={`NASA Technology Readiness Level ${safeLevel} out of 9: ${def.shortTitle}`}
        title={`TRL ${safeLevel}: ${def.summary}`}
      >
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((step) => {
          const filled = step <= safeLevel;
          return (
            <div
              key={step}
              className={`h-1.5 rounded-xs ${
                filled
                  ? safeLevel >= 7
                    ? 'bg-emerald-600'
                    : safeLevel >= 4
                    ? 'bg-blue-600'
                    : 'bg-amber-500'
                  : 'bg-slate-200'
              }`}
            />
          );
        })}
      </div>

      {rationale && !compact && (
        <p className="text-xs leading-relaxed text-slate-600">{rationale}</p>
      )}
    </div>
  );
};
