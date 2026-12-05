'use client';

import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  HelpCircle,
  ListChecks,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { briefToMarkdown, type ResearchBrief } from '@/lib/agent/schemas';

const CONFIDENCE_STYLES: Record<ResearchBrief['overallConfidence'], string> = {
  high: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  medium: 'border-amber-500/30 bg-amber-500/15 text-amber-300',
  low: 'border-rose-500/30 bg-rose-500/15 text-rose-300',
};

export function ResearchBriefPanel({
  brief,
  isSynthesizing,
  canSynthesize,
  synthesisError,
  onSynthesize,
}: {
  brief: ResearchBrief | null;
  isSynthesizing: boolean;
  canSynthesize: boolean;
  synthesisError: string | null;
  onSynthesize: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopyMarkdown = async () => {
    if (!brief) return;
    await navigator.clipboard.writeText(briefToMarkdown(brief));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadJson = () => {
    if (!brief) return;
    const blob = new Blob([JSON.stringify(brief, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'research-brief.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside className="flex h-full flex-col rounded-2xl border border-zinc-800 bg-zinc-900/60">
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <FileCheck2 className="h-4 w-4 text-violet-400" />
          <h2 className="text-sm font-semibold text-zinc-100">Structured Research Brief</h2>
        </div>
        <button
          type="button"
          disabled={!canSynthesize || isSynthesizing}
          onClick={onSynthesize}
          className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1.5 text-xs font-medium text-violet-200 transition hover:bg-violet-500/25 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isSynthesizing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          Synthesize Brief
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {synthesisError && (
          <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
            {synthesisError}
          </div>
        )}

        {!brief ? (
          <div className="flex h-full min-h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-950/40 p-6 text-center">
            <FileCheck2 className="mb-3 h-8 w-8 text-zinc-600" />
            <p className="text-sm font-medium text-zinc-300">No structured brief yet</p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-zinc-500">
              Ask the research agent a question. It can publish a structured brief inline via{' '}
              <code className="text-zinc-300">publishResearchBrief</code>, or click{' '}
              <span className="text-zinc-300">Synthesize Brief</span> to generate one with{' '}
              <code className="text-zinc-300">Output.object()</code>.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h3 className="text-base font-semibold leading-snug text-zinc-50">
                {brief.title}
              </h3>
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase ${CONFIDENCE_STYLES[brief.overallConfidence]}`}
              >
                {brief.overallConfidence} confidence
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied Markdown' : 'Copy Markdown'}
              </button>
              <button
                type="button"
                onClick={handleDownloadJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5" />
                Download JSON
              </button>
            </div>

            <section className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Executive Summary
              </div>
              <p className="text-xs leading-relaxed text-zinc-300">{brief.executiveSummary}</p>
            </section>

            <section className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Verified Findings ({brief.keyFindings.length})
              </div>
              {brief.keyFindings.map((finding, idx) => (
                <div
                  key={`${idx}-${finding.claim.slice(0, 20)}`}
                  className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-medium text-zinc-100">{finding.claim}</p>
                    <span
                      className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${CONFIDENCE_STYLES[finding.confidence]}`}
                    >
                      {finding.confidence}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">
                    {finding.evidence}
                  </p>
                </div>
              ))}
            </section>

            {brief.citations.length > 0 && (
              <section className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  Citations ({brief.citations.length})
                </div>
                {brief.citations.map((cite, idx) => (
                  <a
                    key={`${idx}-${cite.url}`}
                    href={cite.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-start justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-2.5 text-xs transition hover:border-zinc-700"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-sky-300">{cite.title}</div>
                      <div className="mt-0.5 text-[11px] text-zinc-400">{cite.relevance}</div>
                    </div>
                    <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" />
                  </a>
                ))}
              </section>
            )}

            {brief.openQuestions.length > 0 && (
              <section className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  <HelpCircle className="h-3.5 w-3.5" />
                  Open Questions
                </div>
                <ul className="list-disc space-y-1 pl-4 text-xs text-zinc-300">
                  {brief.openQuestions.map((q, idx) => (
                    <li key={idx}>{q}</li>
                  ))}
                </ul>
              </section>
            )}

            {brief.recommendedNextSteps.length > 0 && (
              <section className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  <ListChecks className="h-3.5 w-3.5" />
                  Recommended Next Steps
                </div>
                <ul className="list-decimal space-y-1 pl-4 text-xs text-zinc-300">
                  {brief.recommendedNextSteps.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
