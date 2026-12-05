import type { UIMessage } from 'ai';
import { z } from 'zod';
import { generateResearchBrief } from '@/lib/agent/brief-generator';
import {
  ensureGatewayConfiguredOrResponse,
  formatSafeGatewayError,
} from '@/lib/agent/http-helpers';

const briefRequestSchema = z.object({
  messages: z.array(z.custom<UIMessage>()).min(1, 'Conversation messages are required to synthesize a brief.'),
  model: z.string().optional(),
});

export async function POST(req: Request): Promise<Response> {
  let jsonBody: unknown;
  try {
    jsonBody = await req.json();
  } catch {
    return Response.json(
      { error: 'Invalid JSON request payload.', code: 'invalid_request' },
      { status: 400 },
    );
  }

  const parsed = briefRequestSchema.safeParse(jsonBody);
  if (!parsed.success) {
    return Response.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid brief synthesis payload.',
        code: 'invalid_request',
      },
      { status: 400 },
    );
  }

  const authError = ensureGatewayConfiguredOrResponse();
  if (authError) {
    return authError;
  }

  try {
    const synthesis = await generateResearchBrief({
      messages: parsed.data.messages,
      modelId: parsed.data.model,
    });
    return Response.json(synthesis);
  } catch (error) {
    const safe = formatSafeGatewayError(error);
    return Response.json(safe.body, { status: safe.status });
  }
}
