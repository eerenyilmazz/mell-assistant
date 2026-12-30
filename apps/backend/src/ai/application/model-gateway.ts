import { tierViolation, DataTierViolation } from '../domain/data-tier.js';
import type {
  AdapterFactory,
  Adapter,
  ChatChunk,
  ChatModelPort,
  ChatRequest,
  ProviderConfig,
} from '../domain/ports.js';

/**
 * Provider registry plus the single place a model is called. Providers are configuration:
 * adding one needs a `ProviderConfig`, and a factory only for a new adapter kind.
 */
export class ModelGateway {
  private readonly providers = new Map<string, ProviderConfig>();
  private readonly instances = new Map<string, ChatModelPort>();

  constructor(private readonly factories: Partial<Record<Adapter, AdapterFactory>>) {}

  register(provider: ProviderConfig): void {
    this.providers.set(provider.id, provider);
    this.instances.delete(provider.id);
  }

  chat(providerId: string, request: ChatRequest, signal: AbortSignal): AsyncIterable<ChatChunk> {
    const provider = this.providers.get(providerId);
    if (provider?.enabled !== true) throw new Error(`Provider not available: ${providerId}`);

    // Checked before any adapter is created or called: a violation sends nothing anywhere.
    const reason = tierViolation(
      provider.dataTier,
      request.profile,
      request.messages.map((m) => m.source),
      provider.workAllowed,
    );
    if (reason !== null) throw new DataTierViolation(reason);

    let port = this.instances.get(providerId);
    if (port === undefined) {
      const factory = this.factories[provider.adapter];
      if (factory === undefined) throw new Error(`No adapter for ${provider.adapter}`);
      port = factory(provider);
      this.instances.set(providerId, port);
    }
    return port.chat(request, signal);
  }
}
