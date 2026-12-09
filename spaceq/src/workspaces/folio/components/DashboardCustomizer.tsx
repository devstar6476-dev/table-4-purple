import { ArrowDown, ArrowUp, Columns2, Eye, EyeOff, RotateCcw, Square } from 'lucide-react';
import { DASHBOARD_WIDGETS, DEFAULT_WIDGET_ORDER, DEFAULT_WIDE_WIDGETS } from '../data/samplePortfolio';
import type { WidgetId } from '../types';

interface DashboardCustomizerProps {
  widgetOrder: WidgetId[];
  hiddenWidgets: WidgetId[];
  wideWidgets: WidgetId[];
  onChangeLayout: (next: {
    widgetOrder: WidgetId[];
    hiddenWidgets: WidgetId[];
    wideWidgets: WidgetId[];
  }) => void;
  onClose: () => void;
}

export function DashboardCustomizer({
  widgetOrder,
  hiddenWidgets,
  wideWidgets,
  onChangeLayout,
  onClose,
}: DashboardCustomizerProps) {
  const widgetMap = new Map(DASHBOARD_WIDGETS.map((w) => [w.id, w]));

  const toggleVisible = (id: WidgetId) => {
    const isHidden = hiddenWidgets.includes(id);
    const nextHidden = isHidden
      ? hiddenWidgets.filter((h) => h !== id)
      : [...hiddenWidgets, id];
    onChangeLayout({ widgetOrder, hiddenWidgets: nextHidden, wideWidgets });
  };

  const toggleWide = (id: WidgetId) => {
    const isWide = wideWidgets.includes(id);
    const nextWide = isWide ? wideWidgets.filter((w) => w !== id) : [...wideWidgets, id];
    onChangeLayout({ widgetOrder, hiddenWidgets, wideWidgets: nextWide });
  };

  const moveWidget = (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= widgetOrder.length) return;
    const nextOrder = [...widgetOrder];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(targetIdx, 0, moved);
    onChangeLayout({ widgetOrder: nextOrder, hiddenWidgets, wideWidgets });
  };

  const resetDefault = () => {
    onChangeLayout({
      widgetOrder: DEFAULT_WIDGET_ORDER,
      hiddenWidgets: [],
      wideWidgets: DEFAULT_WIDE_WIDGETS,
    });
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Customize Dashboard Layout
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Show or hide analysis tools, reorder panels, and toggle half-width vs. full-width spans
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={resetDefault}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Default</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>

      <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
        {widgetOrder.map((id, idx) => {
          const meta = widgetMap.get(id);
          if (!meta) return null;
          const isHidden = hiddenWidgets.includes(id);
          const isWide = wideWidgets.includes(id);

          return (
            <div
              key={id}
              className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 bg-white"
            >
              <div className="min-w-[220px]">
                <div className={`text-xs font-medium ${isHidden ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                  {meta.title}
                </div>
                <div className="text-[11px] text-slate-500">{meta.description}</div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleWide(id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded cursor-pointer"
                  title="Toggle widget width"
                >
                  {isWide ? <Square className="w-3 h-3" /> : <Columns2 className="w-3 h-3" />}
                  <span>{isWide ? 'Full Width' : 'Half Width'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => moveWidget(idx, -1)}
                  disabled={idx === 0}
                  aria-label={`Move ${meta.title} up`}
                  className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => moveWidget(idx, 1)}
                  disabled={idx === widgetOrder.length - 1}
                  aria-label={`Move ${meta.title} down`}
                  className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => toggleVisible(id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border cursor-pointer ${
                    isHidden
                      ? 'text-slate-500 bg-slate-50 border-slate-200'
                      : 'text-blue-700 bg-blue-50 border-blue-200'
                  }`}
                >
                  {isHidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  <span>{isHidden ? 'Hidden' : 'Visible'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
