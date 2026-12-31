import { z } from 'zod';

export const AdapterName = z.enum(['ollama', 'anthropic', 'openai', 'google', 'openai-compatible']);
export const CostTier = z.enum(['free', 'paid']);
/** Set by the user from the provider's terms; `unknown` is the strictest (ADR 0022). */
export const DataTier = z.enum(['local', 'no-train', 'may-train', 'unknown']);

export const Profile = z.object({ id: z.uuid(), name: z.string() });
export type Profile = z.infer<typeof Profile>;

/** Never includes the key reference or any credential. */
export const ProviderResponse = z.object({
  id: z.uuid(),
  adapter: AdapterName,
  baseUrl: z.string(),
  costTier: CostTier,
  dataTier: DataTier,
  termsCheckedAt: z.string().nullable(),
  enabled: z.boolean(),
  /** A key is stored; the key itself is never returned (secrets.md 1). */
  hasKey: z.boolean(),
});
export type ProviderResponse = z.infer<typeof ProviderResponse>;

export const CreateProviderRequest = z.object({
  adapter: AdapterName,
  baseUrl: z.url().max(500),
  costTier: CostTier,
  dataTier: DataTier.default('unknown'),
  termsCheckedAt: z.iso.date().optional(),
  /** A reference into the secret store, never the key itself. */
  keyRef: z.string().max(200).optional(),
});
export type CreateProviderRequest = z.infer<typeof CreateProviderRequest>;

/** `PUT /api/ai/providers/{id}/key`: write-only, replaces any stored key. */
export const ProviderKeyRequest = z.object({ key: z.string().trim().min(8).max(500) });
export type ProviderKeyRequest = z.infer<typeof ProviderKeyRequest>;

/** The model picker shows each model's cost tier and data tier (PLAN 7.6). */
export const ModelResponse = z.object({
  id: z.uuid(),
  providerId: z.uuid(),
  name: z.string(),
  contextLength: z.number().int().nullable(),
  toolsSupported: z.boolean(),
  enabled: z.boolean(),
  costTier: CostTier,
  dataTier: DataTier,
});
export type ModelResponse = z.infer<typeof ModelResponse>;

export const CreateModelRequest = z.object({
  providerId: z.uuid(),
  name: z.string().min(1).max(200),
  contextLength: z.number().int().positive().optional(),
  toolsSupported: z.boolean().default(false),
});
export type CreateModelRequest = z.infer<typeof CreateModelRequest>;

export const UsageSummary = z.object({
  modelId: z.uuid(),
  calls: z.number().int(),
  inputTokens: z.number().int(),
  outputTokens: z.number().int(),
});
export type UsageSummary = z.infer<typeof UsageSummary>;

export const ConversationResponse = z.object({
  id: z.uuid(),
  profileId: z.uuid(),
  modelId: z.uuid(),
  title: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ConversationResponse = z.infer<typeof ConversationResponse>;

/** A message of a conversation, oldest first. Only the last 200 are returned. */
export const MessageResponse = z.object({
  id: z.uuid(),
  turnId: z.uuid(),
  role: z.enum(['user', 'assistant', 'tool']),
  content: z.string(),
  tainted: z.boolean(),
  createdAt: z.string(),
});
export type MessageResponse = z.infer<typeof MessageResponse>;

export const CreateConversationRequest = z.object({
  profileId: z.uuid(),
  modelId: z.uuid(),
  title: z.string().max(200).default(''),
});
export type CreateConversationRequest = z.infer<typeof CreateConversationRequest>;
