import type { CreateProviderRequest } from '@mell/contracts';

export type AdapterName = CreateProviderRequest['adapter'];

/**
 * Suggested endpoint per adapter. The data tier always starts at the strictest value: the user
 * sets it after reading the provider's terms (PLAN 7.6, ADR 0022), so a new cloud provider never
 * sees memory or files by default.
 */
export const ADAPTER_DEFAULTS: Readonly<
  Record<
    AdapterName,
    { label: string; baseUrl: string; costTier: 'free' | 'paid'; needsKey: boolean }
  >
> = {
  ollama: {
    label: 'Ollama (local)',
    baseUrl: 'http://127.0.0.1:11434',
    costTier: 'free',
    needsKey: false,
  },
  anthropic: {
    label: 'Anthropic',
    baseUrl: 'https://api.anthropic.com',
    costTier: 'paid',
    needsKey: true,
  },
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    costTier: 'paid',
    needsKey: true,
  },
  google: {
    label: 'Google (Gemini)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    costTier: 'paid',
    needsKey: true,
  },
  'openai-compatible': {
    label: 'OpenAI-compatible',
    baseUrl: '',
    costTier: 'free',
    needsKey: false,
  },
};

/** What the form sends; the data tier is `unknown` unless the user chose another. */
export function newProvider(
  adapter: AdapterName,
  baseUrl: string,
  dataTier: CreateProviderRequest['dataTier'] = 'unknown',
): CreateProviderRequest {
  return {
    adapter,
    baseUrl: baseUrl.trim(),
    costTier: ADAPTER_DEFAULTS[adapter].costTier,
    dataTier: adapter === 'ollama' ? 'local' : dataTier,
  };
}

/** Cloud endpoints must use https; only a local server may use plain http. */
export function endpointProblem(baseUrl: string): string | undefined {
  let url: URL;
  try {
    url = new URL(baseUrl.trim());
  } catch {
    return 'Enter a full URL, for example https://api.example.com/v1.';
  }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !local) return 'Use https for a provider on another machine.';
  return undefined;
}
