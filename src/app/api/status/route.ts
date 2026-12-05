import { connection } from 'next/server';
import { getGatewayAuthStatus } from '@/lib/agent/auth';
import { RESEARCH_MODELS, getDefaultModelId } from '@/lib/agent/models';

export async function GET(): Promise<Response> {
  await connection();
  const auth = getGatewayAuthStatus();

  return Response.json({
    ...auth,
    defaultModel: getDefaultModelId(),
    models: RESEARCH_MODELS,
  });
}
