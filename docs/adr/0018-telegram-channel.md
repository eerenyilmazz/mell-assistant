# 0018. Telegram as the remote channel

Status: accepted
Date: 2026-11-29 · Deciders: Eren

## Context

The owner wants to reach Mell away from the host: "do this", "what happened overnight". ADR 0013 removed remote devices, and PLAN.md 4.2 listed messaging channels as a non-goal. A mobile app is far away. The Telegram Bot API supports long polling (`getUpdates`), so the bot opens only outbound connections and the host still listens on no port.

## Decision

1. A `channel` module (Phase 6) connects one Telegram bot through **outbound long polling**. No webhook, no listening port.
2. Only the owner's chat id is accepted; any other sender is ignored and logged. The bot token is kept in the Secret Service store.
3. Telegram is a third-party transport:
   - messages pass through Telegram's servers
   - content from the `work` profile and anything marked `sensitive` is never sent; notifications from those carry only a title and a link to the host UI
4. **Approvals over Telegram:**
   - allowed for Launch, Control, Write and Delegate, using inline buttons bound to the same single-use approval (PLAN.md 9.4) plus a short PIN
   - External, Destructive and Financial approvals are accepted only on the host UI in v0.x
5. Messages from the channel are user input when they come from the owner's chat id. Forwarded content is treated as untrusted and taints the turn.

## Options

- Mobile app — much more work; still planned later.
- Remote web access over a private network (ADR 0009) — needs the host reachable; deferred.
- WhatsApp or others — no official bot API suitable for personal use without a business account; not planned.

## Consequences

- **+** Remote access without exposing the host.
- **−** A taken-over Telegram account could send commands; mitigated by the PIN for approvals, the class limits and the kill switch.
- **−** Message content is visible to Telegram; mitigated by the profile and sensitivity rules.

## Risk

Medium. Threat model S18.

## Rollback

Revoke the bot token and disable the channel.
