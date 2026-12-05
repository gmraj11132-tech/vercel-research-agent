'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useChat } from '@ai-sdk/react';
import {
  DefaultChatTransport,
  isReasoningUIPart,
  isStaticToolUIPart,
  isToolOutputErrorUIPart,
} from 'ai';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  KeyRound,
  Loader2,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  User,
} from 'lucide-react';
import { RESEARCH_MODELS, type GatewayModelOption } from '@/lib/agent/models';
import type { ResearchAgentUIMessage } from '@/lib/agent/research-agent';
import type { ResearchBrief, ResearchDepth } from '@/lib/agent/schemas';
import { ResearchBriefPanel } from './ResearchBriefPanel';
import { ToolCallCard } from './ToolCallCard';

interface GatewayStatusPayload {
  authConfigured: boolean;
  authMode: 'api_key' | 'oidc' | 'missing';
  defaultModel: string;
  models: GatewayModelOption[];
}

const STARTER_PROMPTS = [
  {
    title: 'WebAssembly WASI 0.2 Research',
    prompt:
      'Research WebAssembly WASI 0.2 using Wikipedia and web search, explain why the Component Model matters, and publish a structured research brief with citations.',
  },
  {
    title: 'Quantitative Cloud Growth Brief',
    prompt:
      'Evaluate this quarterly revenue series [42.5, 49.1, 56.8, 67.4] in billions using calculateMetrics, compute overall growth and dispersion, and publish a concise executive brief.',
  },
  {
    title: 'Rust vs Go Async Runtime',
    prompt:
      'Compare Tokio in Rust vs Go goroutines using encyclopedic and engineering sources, then publish a structured comparison brief with open questions.',
  },
];

function extractReadableError(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed.error) return parsed.error;
  } catch {
    // Keep non-JSON message as-is.
  }
  return raw;
}

export function ResearchWorkbench() {
  const [models, setModels] = useState<readonly GatewayModelOption[]>(RESEARCH_MODELS);
  const [selectedModel, setSelectedModel] = useState<string>(RESEARCH_MODELS[0].id);
  const [depth, setDepth] = useState<ResearchDepth>('quick');
  const [citationStyle, setCitationStyle] = useState<'concise' | 'detailed'>('concise');
  const [statusInfo, setStatusInfo] = useState<GatewayStatusPayload | null>(null);
  const [input, setInput] = useState('');
  const [manualBrief, setManualBrief] = useState<ResearchBrief | null>(null);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [synthesisError, setSynthesisError] = useState<string | null>(null);

  const bottomAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/status')
      .then((res) => res.json())
      .then((data: GatewayStatusPayload) => {
        if (!active) return;
        setStatusInfo(data);
        if (data.models?.length > 0) setModels(data.models);
        if (data.defaultModel) setSelectedModel(data.defaultModel);
      })
      .catch(() => {
        // Status indicator degrades cleanly if offline.
      });
    return () => {
      active = false;
    };
  }, []);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: '/api/chat',
      }),
    [],
  );

  const {
    messages,
    sendMessage,
    status,
    stop,
    error,
    regenerate,
    setMessages,
    clearError,
  } = useChat<ResearchAgentUIMessage>({
    transport,
  });

  useEffect(() => {
    bottomAnchorRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, status]);

  const latestToolBrief = useMemo<ResearchBrief | null>(() => {
    for (let mIdx = messages.length - 1; mIdx >= 0; mIdx--) {
      const parts = messages[mIdx].parts;
      for (let pIdx = parts.length - 1; pIdx >= 0; pIdx--) {
        const part = parts[pIdx];
        if (
          part.type === 'tool-publishResearchBrief' &&
          part.state === 'output-available' &&
          part.output &&
          typeof part.output === 'object' &&
          'brief' in part.output
        ) {
          return part.output.brief as ResearchBrief;
        }
      }
    }
    return null;
  }, [messages]);

  const activeBrief = manualBrief ?? latestToolBrief;
  const isBusy = status === 'submitted' || status === 'streaming';

  const handleSubmitPrompt = (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || isBusy) return;
    setSynthesisError(null);
    clearError();
    sendMessage(
      { text: trimmed },
      {
        body: {
          model: selectedModel,
          depth,
          citationStyle,
        },
      },
    );
    setInput('');
  };

  const handleSynthesizeBrief = async () => {
    if (messages.length === 0 || isSynthesizing) return;
    setIsSynthesizing(true);
    setSynthesisError(null);
    try {
      const response = await fetch('/api/brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages, model: selectedModel }),
      });
      const payload = (await response.json()) as { brief?: ResearchBrief; error?: string };
      if (!response.ok || !payload.brief) {
        setSynthesisError(payload.error ?? `Brief synthesis failed (HTTP ${response.status}).`);
        return;
      }
      setManualBrief(payload.brief);
    } catch {
      setSynthesisError('Network error while contacting /api/brief.');
    } finally {
      setIsSynthesizing(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/15 text-sky-300">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold tracking-tight text-zinc-50 sm:text-base">
                  Vercel AI SDK Research Agent
                </h1>
                <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                  ai@7 • ToolLoopAgent
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Multi-step tool calling, AI Gateway routing &amp; structured research briefs
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {statusInfo && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                  statusInfo.authConfigured
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                }`}
              >
                {statusInfo.authConfigured ? (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Gateway {statusInfo.authMode === 'oidc' ? 'OIDC Ready' : 'API Key Ready'}
                  </>
                ) : (
                  <>
                    <KeyRound className="h-3.5 w-3.5" />
                    Gateway Key Needed
                  </>
                )}
              </span>
            )}

            <label className="sr-only" htmlFor="gateway-model-select">
              AI Gateway Model
            </label>
            <select
              id="gateway-model-select"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              disabled={isBusy}
              className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 outline-none focus:border-sky-500"
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.provider} • {m.label}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-900 p-0.5 text-xs">
              {(['quick', 'deep'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  disabled={isBusy}
                  onClick={() => setDepth(mode)}
                  className={`rounded-md px-2.5 py-1 capitalize transition ${
                    depth === mode
                      ? 'bg-sky-500/20 font-medium text-sky-200'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                setCitationStyle((prev) => (prev === 'concise' ? 'detailed' : 'concise'))
              }
              className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 transition hover:bg-zinc-800 disabled:opacity-50"
              title="Toggle citation verbosity"
            >
              Citations: {citationStyle}
            </button>

            {messages.length > 0 && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setMessages([]);
                  setManualBrief(null);
                  setSynthesisError(null);
                  clearError();
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-5 px-4 py-5 sm:px-6 lg:grid-cols-12">
        <section className="flex min-h-[76vh] flex-col rounded-2xl border border-zinc-800 bg-zinc-900/50 lg:col-span-7">
          {statusInfo && !statusInfo.authConfigured && (
            <div className="border-b border-amber-500/25 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div>
                  <p className="font-semibold">
                    Vercel AI Gateway credentials are not set in this local environment yet.
                  </p>
                  <p className="mt-1 leading-relaxed text-amber-200/90">
                    Add <code className="rounded bg-black/30 px-1 py-0.5">AI_GATEWAY_API_KEY</code>{' '}
                    to <code className="rounded bg-black/30 px-1 py-0.5">.env.local</code> or run{' '}
                    <code className="rounded bg-black/30 px-1 py-0.5">
                      vercel link &amp;&amp; vercel env pull .env.local
                    </code>{' '}
                    to stream live responses from <code className="rounded bg-black/30 px-1 py-0.5">{selectedModel}</code>.
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
            {messages.length === 0 ? (
              <div className="flex h-full min-h-[380px] flex-col justify-center">
                <div className="mb-6 max-w-lg">
                  <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-xs font-medium text-sky-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    5 Live Research Tools Enabled
                  </div>
                  <h2 className="text-xl font-semibold tracking-tight text-zinc-50">
                    Investigate topics &amp; generate verified briefs
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                    Runs a multi-step <code className="text-zinc-200">ToolLoopAgent</code> over
                    Wikipedia, DuckDuckGo, Hacker News, public URL extraction, quantitative math
                    analysis, and structured <code className="text-zinc-200">ResearchBrief</code>{' '}
                    synthesis.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {STARTER_PROMPTS.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => handleSubmitPrompt(item.prompt)}
                      className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5 text-left transition hover:border-sky-500/50 hover:bg-zinc-900"
                    >
                      <div className="text-xs font-semibold text-zinc-100">{item.title}</div>
                      <p className="mt-1.5 line-clamp-3 text-[11px] leading-relaxed text-zinc-400">
                        {item.prompt}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message) => (
                <div
                  key={message.id}
                  className={`flex gap-3 ${
                    message.role === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  {message.role !== 'user' && (
                    <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/15 text-sky-300">
                      <Bot className="h-4 w-4" />
                    </div>
                  )}

                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm ${
                      message.role === 'user'
                        ? 'border border-sky-500/30 bg-sky-500/15 text-zinc-50'
                        : 'w-full border border-zinc-800 bg-zinc-950/75 text-zinc-100'
                    }`}
                  >
                    <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                      <span className="font-semibold text-zinc-300">
                        {message.role === 'user' ? 'You' : 'BenchmarkResearch'}
                      </span>
                      {message.metadata?.model && (
                        <span className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                          {message.metadata.model}
                        </span>
                      )}
                      {typeof message.metadata?.totalTokens === 'number' && (
                        <span className="font-mono text-[10px] text-zinc-500">
                          {message.metadata.totalTokens} tokens
                        </span>
                      )}
                    </div>

                    <div className="space-y-2">
                      {message.parts.map((part, idx) => {
                        if (part.type === 'text') {
                          return (
                            <div
                              key={`${message.id}-${idx}`}
                              className="whitespace-pre-wrap leading-relaxed text-zinc-100"
                            >
                              {part.text}
                            </div>
                          );
                        }

                        if (isReasoningUIPart(part)) {
                          return (
                            <details
                              key={`${message.id}-${idx}`}
                              className="rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2 text-xs text-zinc-400"
                            >
                              <summary className="cursor-pointer font-medium text-zinc-300">
                                Model Reasoning
                              </summary>
                              <div className="mt-1.5 whitespace-pre-wrap leading-relaxed">
                                {part.text}
                              </div>
                            </details>
                          );
                        }

                        if (part.type === 'source-url') {
                          return (
                            <a
                              key={`${message.id}-${part.sourceId}-${idx}`}
                              href={part.url}
                              target="_blank"
                              rel="noreferrer"
                              className="mr-1.5 inline-flex items-center rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] text-sky-300 hover:border-sky-500/50"
                            >
                              {part.title ?? part.url}
                            </a>
                          );
                        }

                        if (isToolOutputErrorUIPart(part) && !isStaticToolUIPart(part)) {
                          return (
                            <div
                              key={`${message.id}-${idx}`}
                              role="alert"
                              className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-xs text-rose-200"
                            >
                              Tool error: {part.errorText}
                            </div>
                          );
                        }

                        if (isStaticToolUIPart(part)) {
                          return (
                            <ToolCallCard
                              key={`${part.toolCallId}-${idx}`}
                              part={part}
                              onSelectBrief={(brief) => setManualBrief(brief)}
                            />
                          );
                        }

                        return null;
                      })}
                    </div>
                  </div>

                  {message.role === 'user' && (
                    <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 text-zinc-200">
                      <User className="h-4 w-4" />
                    </div>
                  )}
                </div>
              ))
            )}

            {isBusy && (
              <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2 text-xs text-zinc-300">
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                  {status === 'submitted'
                    ? 'Dispatching prompt to Vercel AI Gateway...'
                    : 'Agent is reasoning and streaming tool steps...'}
                </span>
                <button
                  type="button"
                  onClick={() => stop()}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                >
                  <Square className="h-3 w-3" />
                  Stop
                </button>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200"
              >
                <div className="min-w-0 flex-1">
                  <span className="font-semibold">Request Error: </span>
                  {extractReadableError(error.message)}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    regenerate({
                      body: {
                        model: selectedModel,
                        depth,
                        citationStyle,
                      },
                    })
                  }
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 font-medium text-rose-100 hover:bg-rose-500/30"
                >
                  <RotateCcw className="h-3 w-3" />
                  Retry
                </button>
              </div>
            )}

            <div ref={bottomAnchorRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmitPrompt(input);
            }}
            className="border-t border-zinc-800 p-3.5"
          >
            <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 p-1.5 focus-within:border-sky-500/70">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={isBusy}
                placeholder="Ask a research question or paste metrics/URLs to investigate..."
                className="flex-1 bg-transparent px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={isBusy || !input.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                Run Agent
              </button>
            </div>
          </form>
        </section>

        <div className="lg:col-span-5">
          <ResearchBriefPanel
            brief={activeBrief}
            isSynthesizing={isSynthesizing}
            canSynthesize={messages.length > 0 && !isBusy}
            synthesisError={synthesisError}
            onSynthesize={handleSynthesizeBrief}
          />
        </div>
      </main>
    </div>
  );
}
