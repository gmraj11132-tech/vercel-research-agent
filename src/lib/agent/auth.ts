export type GatewayAuthMode = 'api_key' | 'oidc' | 'missing';

export interface GatewayAuthStatus {
  authConfigured: boolean;
  authMode: GatewayAuthMode;
}

/**
 * Inspect whether AI Gateway authentication credentials exist in the runtime
 * environment without ever returning or logging secret values.
 */
export function getGatewayAuthStatus(
  env: NodeJS.ProcessEnv = process.env,
): GatewayAuthStatus {
  if (Boolean(env.AI_GATEWAY_API_KEY?.trim())) {
    return { authConfigured: true, authMode: 'api_key' };
  }
  if (Boolean(env.VERCEL_OIDC_TOKEN?.trim())) {
    return { authConfigured: true, authMode: 'oidc' };
  }
  return { authConfigured: false, authMode: 'missing' };
}
