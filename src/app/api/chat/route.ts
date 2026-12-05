import { createAgentUIStreamResponse, type UIMessage } from 'ai';
import { metric } from '@vercel/functions';
import { z } from 'zod';
import {
  ensureGatewayConfiguredOrResponse,
  formatSafeGatewayError,
} from '@/lib/agent/http-helpers';
import { resolveModelId } from '@/lib/agent/models';
import {
  researchAgent,
  type ResearchAgentUIMessage,
} from '@/lib/agent/research-agent';
import { researchDepthSchema } from '@/lib/agent/schemas';

const chatRequestSchema = z.object({
  messages: z.array(z.custom<UIMessage>()).min(1, 'At least one message is required.'),
  model: z.string().optional(),
  depth: researchDepthSchema.default('quick'),
  citationStyle: z.enum(['concise', 'detailed']).default('concise'),
});

export async function POST(req: Request): Promise<Response> {
  const startedAt = performance.now();

  let jsonBody: unknown;
  try {
    jsonBody = await req.json();
  } catch {
    return Response.json(
      { error: 'Invalid JSON request payload.', code: 'invalid_request' },
      { status: 400 },
    );
  }

  const parsed = chatRequestSchema.safeParse(jsonBody);
  if (!parsed.success) {
    return Response.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid chat payload.',
        code: 'invalid_request',
      },
      { status: 400 },
    );
  }

  const authError = ensureGatewayConfiguredOrResponse();
  if (authError) {
    return authError;
  }

  const { messages, model, depth, citationStyle } = parsed.data;
  const resolvedModel = resolveModelId(model);
  const providerTag = resolvedModel.split('/')[0] ?? 'gateway';

  try {
    const response = await createAgentUIStreamResponse({
      agent: researchAgent,
      uiMessages: messages as ResearchAgentUIMessage[],
      options: {
        model: resolvedModel,
        depth,
        citationStyle,
      },
      sendReasoning: true,
      sendSources: true,
      messageMetadata: ({ part }) => {
        if (part.type === 'start') {
          return {
            createdAt: Date.now(),
            model: resolvedModel,
            depth,
          };
        }
        if (part.type === 'finish') {
          return {
            model: resolvedModel,
            depth,
            inputTokens: part.totalUsage.inputTokens,
            outputTokens: part.totalUsage.outputTokens,
            totalTokens: part.totalUsage.totalTokens,
            finishReason: part.finishReason,
          };
        }
        return undefined;
      },
      onError: (err) => {
        metric('research.chat.requests', 1, {
          outcome: 'stream_error',
          provider: providerTag,
          depth,
        });
        return formatSafeGatewayError(err).body.error;
      },
    });

    metric('research.chat.requests', 1, {
      outcome: 'success',
      provider: providerTag,
      depth,
    });
    return response;
  } catch (error) {
    metric('research.chat.requests', 1, {
      outcome: 'error',
      provider: providerTag,
      depth,
    });
    const safe = formatSafeGatewayError(error);
    return Response.json(safe.body, { status: safe.status });
  } finally {
    metric('research.chat.duration_ms', Math.round(performance.now() - startedAt), {
      depth,
    });
  }
}
