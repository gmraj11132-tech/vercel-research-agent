import { metric } from '@vercel/functions';
import { getGatewayAuthStatus } from './auth';

export interface ApiErrorBody {
  error: string;
  code:
    | 'missing_gateway_auth'
    | 'invalid_request'
    | 'gateway_insufficient_funds'
    | 'gateway_quota_exceeded'
    | 'gateway_verification_required'
    | 'gateway_rate_limited'
    | 'upstream_error';
  hint?: string;
}

export function missingGatewayAuthResponse(): Response {
  metric('research.gateway.auth_missing', 1);
  const body: ApiErrorBody = {
    error:
      'Vercel AI Gateway authentication is not configured. Add AI_GATEWAY_API_KEY to .env.local or run `vercel link && vercel env pull .env.local`.',
    code: 'missing_gateway_auth',
    hint: 'On Vercel deployments, VERCEL_OIDC_TOKEN is provisioned automatically with zero manual keys.',
  };
  return Response.json(body, { status: 401 });
}

export function ensureGatewayConfiguredOrResponse(): Response | null {
  if (!getGatewayAuthStatus().authConfigured) {
    return missingGatewayAuthResponse();
  }
  return null;
}

export function formatSafeGatewayError(error: unknown): {
  status: number;
  body: ApiErrorBody;
} {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const lower = rawMessage.toLowerCase();

  if (lower.includes('customer_verification_required')) {
    return {
      status: 403,
      body: {
        error: 'Vercel AI Gateway requires team payment verification before using credits.',
        code: 'gateway_verification_required',
      },
    };
  }
  if (lower.includes('insufficient_funds')) {
    return {
      status: 402,
      body: {
        error: 'Insufficient AI Gateway credit balance for this request.',
        code: 'gateway_insufficient_funds',
      },
    };
  }
  if (lower.includes('quota_for_entity_exceeded')) {
    return {
      status: 402,
      body: {
        error: 'AI Gateway budget quota reached for this project or API key.',
        code: 'gateway_quota_exceeded',
      },
    };
  }
  if (lower.includes('429') || lower.includes('rate limit')) {
    return {
      status: 429,
      body: {
        error: 'AI Gateway or model provider rate limit exceeded. Please retry shortly.',
        code: 'gateway_rate_limited',
      },
    };
  }
  if (lower.includes('401') || lower.includes('unauthorized') || lower.includes('api key')) {
    return {
      status: 401,
      body: {
        error: 'AI Gateway rejected authentication credentials. Refresh VERCEL_OIDC_TOKEN or AI_GATEWAY_API_KEY.',
        code: 'missing_gateway_auth',
      },
    };
  }

  return {
    status: 500,
    body: {
      error: 'The research agent encountered an error completing this request.',
      code: 'upstream_error',
    },
  };
}
