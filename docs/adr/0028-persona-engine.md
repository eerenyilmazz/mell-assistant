# 0028. Persona engine separate from memory

Status: accepted
Date: 2026-11-29 · Deciders: Eren

## Context

Mell's character (its name, tone and way of speaking) has so far been a system prompt versioned in the repository (PLAN.md Phase 1). That gives no clear owner for three questions:

- Where does the persona live once there are several profiles and a voice?
- Can memory change it? A remembered "be more sarcastic" or an injected instruction in a memory entry could slowly rewrite the character (PLAN.md 10.6).
- Does it survive a model change? Different models drift in tone, and nothing measures it.

Assistants that let memory and character mix tend to drift and become hard to reason about. The persona should be a stable, inspectable configuration, not an emergent property of memory.

## Decision

1. **Persona is a versioned configuration**, owned by a `persona` component inside the `conversation` module. It holds:
   - name and short self-description
   - tone, formality and humour settings
   - register per language (Turkish and English)
   - boundaries: topics to avoid, things it never says or claims
   - voice settings: TTS voice id and speaking rate (used from the Phase 3 voice loop)
2. **Storage:** a `personas` table from Phase 1, one active persona per profile, with an immutable version per change. Every turn records the persona version it used.
3. **Context assembly:** stage 2 of the turn pipeline (PLAN.md 6.5) renders the persona as a fixed layer after the system policy and before history and memory. Memory blocks are data and cannot override it.
4. **Change path:** the persona changes only through settings, by the user, with a diff and a new version. Memory never changes it:
   - a "remember that you should talk like X" request is answered by pointing to persona settings, not stored as memory
   - memory candidates that look like persona or policy instructions are rejected at extraction (PLAN.md 10.3)
5. **Hard limits** that no persona can change:
   - the persona cannot alter policy, permissions, approvals or data tiers
   - it never claims to be human, and says it is an AI when asked
   - safety and honesty rules in the system policy always take precedence
6. **Model independence:** a persona-consistency evaluation set (`eval/persona/`) runs on every model, provider or persona change, next to the Turkish chat set. A change that fails it does not ship.

## Options

- **System prompt file only** (current state) — simple, but no per-profile persona, no version per turn and no test.
- **Persona learned into memory** — adapts by itself, but drifts, is open to injection through memory and cannot be reviewed.
- **Separate versioned persona configuration** — chosen.

## Consequences

- **+** The character is stable across sessions, models and voice, and every reply can be traced to a persona version.
- **+** Memory stays a store of facts about the user; a poisoned memory entry cannot rewrite Mell's character.
- **+** `work` and `personal` can sound different without sharing anything.
- **−** One more table and settings screen in Phase 1, and one more evaluation set to maintain.
- **−** Adaptation to the user's style is explicit (the user edits settings) rather than automatic.

## Risk

Low. A configuration layer with no new permissions; the main risk is tone drift on a model change, which the evaluation set catches.

## Rollback

Activate the previous persona version, or fall back to the repository system prompt; the table can stay unused.
