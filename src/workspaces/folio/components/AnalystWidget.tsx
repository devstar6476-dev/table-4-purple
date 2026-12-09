import React, { useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { askPortfolioAnalyst } from '../services/api';
import type { ResearchDocument } from '../types';

interface AnalystWidgetProps {
  documents: ResearchDocument[];
}

export function AnalystWidget({ documents }: AnalystWidgetProps) {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<Array<{ q: string; a: string }>>([]);
  const [isAsking, setIsAsking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || documents.length === 0) return;
    const currentQ = question.trim();
    setQuestion('');
    setIsAsking(true);
    setErrorMsg(null);
    try {
      const res = await askPortfolioAnalyst(currentQ, documents);
      setHistory((prev) => [{ q: currentQ, a: res.answer }, ...prev]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Analyst request failed.');
    } finally {
      setIsAsking(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-4">
      <div>
        <h3 className="text-base font-semibold text-slate-900">
          Portfolio Research Analyst
        </h3>
        <p className="text-xs text-slate-500 mt-0.5">
          Ask questions grounded in your {documents.length} active patents and journal papers
        </p>
      </div>

      <form onSubmit={handleAsk} className="flex items-center gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="e.g., How does US10617056B2 seed meter disc compare with the air-suction roller study?"
          className="flex-1 px-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-blue-600"
        />
        <button
          type="submit"
          disabled={isAsking || !question.trim() || documents.length === 0}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
        >
          {isAsking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          <span>Ask</span>
        </button>
      </form>

      {errorMsg && (
        <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
          {errorMsg}
        </p>
      )}

      {history.length > 0 && (
        <div className="space-y-3 max-h-[260px] overflow-y-auto pr-1">
          {history.map((item, idx) => (
            <div key={idx} className="border border-slate-200 rounded-md p-3.5 bg-slate-50/50 space-y-1.5">
              <div className="text-xs font-semibold text-slate-900">{item.q}</div>
              <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">{item.a}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
