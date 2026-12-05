'use client';

import { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  Globe,
  Loader2,
  Sparkles,
} from 'lucide-react';
import type { ResearchAgentUIMessage } from '@/lib/agent/research-agent';
import type { ResearchBrief } from '@/lib/agent/schemas';

type MessagePart = ResearchAgentUIMessage['parts'][number];
type ToolPart = Extract<MessagePart, { type: `tool-${string}` }>;

const TOOL_LABELS: Record<
  ToolPart['type'],
  { title: string; icon: typeof Globe; accent: string }
> = {
  'tool-searchWikipedia': {
    title: 'Wikipedia Search',
    icon: BookOpen,
    accent: 'text-sky-400 border-sky-500/30 bg-sky-500/10',
  },
  'tool-searchWebTopics': {
    title: 'Web & Tech Search',
    icon: Globe,
    accent: 'text-indigo-400 border-indigo-500/30 bg-indigo-500/10',
  },
  'tool-fetchWebPage': {
    title: 'Fetch Web Page',
    icon: FileText,
    accent: 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10',
  },
  'tool-calculateMetrics': {
    title: 'Metrics & Math Engine',
    icon: Calculator,
    accent: 'text-amber-400 border-amber-500/30 bg-amber-500/10',
  },
  'tool-publishResearchBrief': {
    title: 'Publish Structured Brief',
    icon: Sparkles,
    accent: 'text-violet-400 border-violet-500/30 bg-violet-500/10',
  },
};

function summarizeInput(part: ToolPart): string {
  const input = 'input' in part ? part.input : undefined;
  if (!input || typeof input !== 'object') return '';
  if ('query' in input && typeof input.query === 'string') return `"${input.query}"`;
  if ('url' in input && typeof input.url === 'string') return input.url;
  if ('expression' in input && typeof input.expression === 'string') return input.expression;
  if ('label' in input && typeof input.label === 'string') return input.label;
  if ('title' in input && typeof input.title === 'string') return input.title;
  return '';
}

function renderStatusPill(state: ToolPart['state']) {
  switch (state) {
    case 'input-streaming':
    case 'input-available':
    case 'approval-requested':
    case 'approval-responded':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-300">
          <Loader2 className="h-3 w-3 animate-spin" />
          Running
        </span>
      );
    case 'output-available':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
          <CheckCircle2 className="h-3 w-3" />
          Done
        </span>
      );
    case 'output-error':
    case 'output-denied':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-300">
          <AlertCircle className="h-3 w-3" />
          {state === 'output-denied' ? 'Denied' : 'Error'}
        </span>
      );
  }
}

export function ToolCallCard({
  part,
  onSelectBrief,
}: {
  part: ToolPart;
  onSelectBrief?: (brief: ResearchBrief) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const meta = TOOL_LABELS[part.type];
  const Icon = meta.icon;
  const inputSummary = summarizeInput(part);

  const publishedBrief =
    part.type === 'tool-publishResearchBrief' &&
    part.state === 'output-available' &&
    part.output &&
    typeof part.output === 'object' &&
    'brief' in part.output
      ? (part.output.brief as ResearchBrief)
      : null;

  return (
    <div className="my-2 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/70">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-zinc-800/50"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${meta.accent}`}>
            <Icon className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-zinc-100">{meta.title}</span>
              {renderStatusPill(part.state)}
            </div>
            {inputSummary && (
              <p className="truncate font-mono text-[11px] text-zinc-400">{inputSummary}</p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {publishedBrief && onSelectBrief && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onSelectBrief(publishedBrief);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  onSelectBrief(publishedBrief);
                }
              }}
              className="rounded-md border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 text-[11px] font-medium text-violet-200 hover:bg-violet-500/25"
            >
              Inspect Brief
            </span>
          )}
          {expanded ? (
            <ChevronDown className="h-4 w-4 text-zinc-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-zinc-400" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-zinc-800 bg-zinc-950/70 px-3 py-2.5 text-xs">
          {part.state === 'output-error' && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-rose-200">
              {part.errorText}
            </div>
          )}
          {part.state === 'output-denied' && (
            <div className="text-rose-300">Tool execution was denied.</div>
          )}
          {'input' in part && part.input !== undefined && (
            <div className="mb-2">
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Input
              </div>
              <pre className="max-h-40 overflow-auto rounded-lg bg-zinc-900 p-2 font-mono text-[11px] text-zinc-300">
                {JSON.stringify(part.input, null, 2)}
              </pre>
            </div>
          )}
          {part.state === 'output-available' && (
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Output
              </div>
              <pre className="max-h-60 overflow-auto rounded-lg bg-zinc-900 p-2 font-mono text-[11px] text-zinc-200">
                {JSON.stringify(part.output, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
