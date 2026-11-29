# 0022. Every provider, free and paid, behind data-policy tiers

Status: accepted
Date: 2026-11-29 · Deciders: Eren

## Context

OD-4 asked for one initial cloud provider. The owner wants every AI to be available, free and paid. Providers differ in what they do with prompts, and free tiers in particular can keep or train on them (checked 2026-11):

- The Gemini API terms say that on unpaid services Google uses submitted data to provide, improve and develop its products and machine-learning technologies. Human reviewers may read API input and output. On paid services, prompts and responses are not used to improve products.
- OpenRouter publishes a data policy per provider and lets requests be restricted by it. An October 2026 analysis found that 9 of its 19 free models run on hosts whose policy says they may train on prompts.

The AI SDK has first-party providers for the large vendors and an OpenAI-compatible provider for any `/chat/completions` endpoint.

## Decision

1. **Providers are configuration, not code.** A provider registry holds, for each provider:
   - adapter: `ollama`, `anthropic`, `openai`, `google` or `openai-compatible`
   - base URL
   - key reference in the Secret Service store
   - models
   - cost tier: `free` or `paid`
   - **data tier**
   - spend cap and rate-limit hints

   Adding OpenRouter, Groq, DeepSeek, Mistral, xAI, LM Studio or any other compatible endpoint needs no code change.
2. **Data tiers** decide what a request may contain:

   | Tier | Meaning | May receive |
   | --- | --- | --- |
   | `local` | Runs on the host | Everything |
   | `no-train` | Paid or zero-retention terms; no training on prompts | Normal cloud policy (PLAN.md 12.6); never `work` unless the profile allows that provider |
   | `may-train` | Free or other tiers whose terms allow training or human review | Only the user's own text in a **clean** turn. No memory, no file or tool content, nothing tainted, nothing `sensitive`, never the `work` profile |
   | `unknown` | Policy not verified | Same as `may-train` |

   The tier is set by the user from the provider's terms, with the date checked. Mell never upgrades it on its own.
3. **Context assembly enforces the tier.** Stage 2 of the turn pipeline builds a context the target tier may receive. If the turn needs more (memory, files), the request goes to a higher tier or to the local model. It is never silently trimmed.
4. **Routing** (PLAN.md 7.5) can prefer free providers for clean, general questions when the user enables it. On a quota error or a 429 it falls back along a configured chain, within the same or a higher data tier.
5. **Adapters shipped:** Ollama, Anthropic, OpenAI and Google natively, and `@ai-sdk/openai-compatible` for everything else. Justification: one package covers most providers, so adding a provider adds no dependency.
6. OD-4 is closed. The first cloud providers are whatever the user enables, with no default vendor.

## Options

- One provider — simplest, but not what the owner wants.
- A hosted gateway only (OpenRouter or similar) — one key for many models, but every request passes one more third party; kept as one provider among others.
- **Registry with data tiers** — chosen.

## Consequences

- **+** Any model, free or paid, with a clear rule for what each may see.
- **+** Free models are useful for general questions without leaking memory or files.
- **−** More configuration. The UI shows each model's cost and data tier.
- **−** Free models come and go, and quotas vary, so fallback chains are needed.

## Risk

Medium: a wrongly tiered provider could receive private context. Mitigated by tiers set by the user with a checked date, `unknown` treated as `may-train`, and the context check in code (threat model S21).

## Rollback

Disable providers in the registry; local models remain.
