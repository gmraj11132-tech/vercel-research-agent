export interface GatewayModelOption {
  readonly id: string;
  readonly label: string;
  readonly provider: string;
  readonly contextWindow: string;
  readonly note: string;
}

/**
 * Curated language models verified against https://ai-gateway.vercel.sh/v1/models
 * with tool-use, structured-output, and reasoning support.
 */
export const RESEARCH_MODELS: readonly GatewayModelOption[] = [
  {
    id: 'google/gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    provider: 'Google',
    contextWindow: '1M',
    note: 'Default balanced speed, reasoning & tool accuracy',
  },
  {
    id: 'google/gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    provider: 'Google',
    contextWindow: '1M',
    note: 'Low-cost fast tool execution & caching',
  },
  {
    id: 'google/gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    provider: 'Google',
    contextWindow: '1M',
    note: 'Ultra-fast lightweight lookups',
  },
  {
    id: 'anthropic/claude-sonnet-5.5',
    label: 'Claude Sonnet 5.5',
    provider: 'Anthropic',
    contextWindow: '1M',
    note: 'High-precision research synthesis',
  },
  {
    id: 'openai/gpt-4.1-mini',
    label: 'GPT-4.1 mini',
    provider: 'OpenAI',
    contextWindow: '1.05M',
    note: 'Fast structured extraction & JSON adherence',
  },
  {
    id: 'openai/gpt-4.1',
    label: 'GPT-4.1',
    provider: 'OpenAI',
    contextWindow: '1.05M',
    note: 'Multi-step analytical reasoning',
  },
] as const;

export const FALLBACK_MODEL_ID = 'google/gemini-3.8-flash';

export function getDefaultModelId(): string {
  const configured = process.env.AI_GATEWAY_MODEL?.trim();
  return configured && isValidGatewayModelId(configured)
    ? configured
    : FALLBACK_MODEL_ID;
}

export function isValidGatewayModelId(modelId: string): boolean {
  return /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9._-]*$/i.test(modelId.trim());
}

export function resolveModelId(requested?: string | null): string {
  const candidate = requested?.trim();
  if (candidate && isValidGatewayModelId(candidate)) {
    return candidate;
  }
  return getDefaultModelId();
}
