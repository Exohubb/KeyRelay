/**
 * Registry of providers the API gateway can forward to.
 *
 * Every provider here exposes an OpenAI-compatible HTTP API with bearer-token authentication.
 * Base URLs and routes are verified against each provider's official documentation (see
 * docs/product-scope.md). The gateway only ever calls these fixed base URLs: clients cannot
 * choose a host, which is the core of its protection against server-side request forgery.
 */
export const GATEWAY_PROVIDER_IDS = ['gemini', 'openai', 'groq', 'openrouter'] as const;
export type GatewayProviderId = (typeof GATEWAY_PROVIDER_IDS)[number];

export interface GatewayRoute {
  method: 'GET' | 'POST';
  /** Path relative to the provider base URL. */
  path: string;
}

/** What a provider integration can do. The UI and API read this instead of assuming. */
export interface ProviderCapabilities {
  gateway: boolean;
  verify: boolean;
  provision: boolean;
  revoke: boolean;
}

export interface GatewayProvider {
  id: GatewayProviderId;
  label: string;
  baseUrl: string;
  capabilities: ProviderCapabilities;
  routes: readonly GatewayRoute[];
  /** True when the upstream response means the company credential was refused. */
  isCredentialFailure(status: number, body: string): boolean;
}

const CHAT: GatewayRoute = { method: 'POST', path: '/chat/completions' };
const EMBEDDINGS: GatewayRoute = { method: 'POST', path: '/embeddings' };
const MODELS: GatewayRoute = { method: 'GET', path: '/models' };

const gatewayOnly: ProviderCapabilities = {
  gateway: true,
  verify: true,
  provision: false,
  revoke: false,
};
const refusesWith401or403 = (status: number) => status === 401 || status === 403;

export const GATEWAY_PROVIDERS: Record<GatewayProviderId, GatewayProvider> = {
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    capabilities: gatewayOnly,
    routes: [CHAT, MODELS],
    // Observed against the live API: an invalid key returns HTTP 400 ("Please pass a valid API key"),
    // not 401, so the body is checked as well.
    isCredentialFailure: (status, body) =>
      refusesWith401or403(status) ||
      (status === 400 && /api key/i.test(body) && /valid|invalid/i.test(body)),
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    capabilities: gatewayOnly,
    routes: [CHAT, EMBEDDINGS, MODELS],
    isCredentialFailure: refusesWith401or403,
  },
  groq: {
    id: 'groq',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    capabilities: gatewayOnly,
    routes: [CHAT, MODELS],
    isCredentialFailure: refusesWith401or403,
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    capabilities: gatewayOnly,
    routes: [CHAT, EMBEDDINGS, MODELS],
    isCredentialFailure: refusesWith401or403,
  },
};

export const findRoute = (provider: GatewayProvider, method: string, path: string) =>
  provider.routes.find((route) => route.method === method && route.path === path);

export interface TokenUsage {
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
}

/** Reads OpenAI-style `usage` from a response or stream chunk. */
export function extractUsage(json: unknown): TokenUsage | null {
  const usage = (json as { usage?: Record<string, unknown> } | null)?.usage;
  if (!usage || typeof usage !== 'object') return null;
  const read = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) ? value : null;
  return {
    promptTokens: read(usage.prompt_tokens),
    completionTokens: read(usage.completion_tokens),
    totalTokens: read(usage.total_tokens),
  };
}
