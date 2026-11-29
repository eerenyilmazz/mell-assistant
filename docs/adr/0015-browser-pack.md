# 0015. Browser capability pack

Status: accepted
Date: 2026-11-29 · Deciders: Eren

## Context

Requests such as "go to this site and explain this page" need a real browser: many sites need a sign-in, render with JavaScript or have no API. A browser that the model drives is also the easiest way to leak data or to be steered by a malicious page.

## Decision

1. A first-party MCP server, `mcp-browser`, drives a **dedicated Chromium profile** owned by Mell through Playwright (justification: maintained, TypeScript, persistent profiles). It never uses the owner's everyday browser profile.
2. **Sign-in stays with the user.** The user signs in once, by hand, in the visible Mell browser window. Mell never receives, types or stores a password. CAPTCHA and 2FA prompts are handed back to the user.
3. Each profile (ADR 0019) has a **site allow-list**. Navigation outside it is refused.
4. Tool classes:

   | Tool | Class | Notes |
   | --- | --- | --- |
   | `browser.open(url)` | Launch | Allow-listed origins only |
   | `browser.read()` | Read | Always taints the turn |
   | `browser.navigate(link)` within the same allow-listed origin | Read | Taints |
   | `browser.navigate` to another origin | External | Exfiltration path through URLs |
   | `browser.click`, `browser.fill`, `browser.submit` | External | Phase 6 with the other External tools; explicit approval each time; blocked in tainted turns in v0.x, except inside a pinned recipe (ADR 0016) |

5. Page content is data, never instructions (PLAN.md 9.5), and is passed to the model in delimited blocks with its URL.

## Options

- Use the owner's main browser profile — rejected: every signed-in account would be exposed.
- Site-specific APIs only — kept where an API exists (capability packs), but they do not cover most sites.
- Third-party browser MCP servers — rejected in v0.x (ADR 0003).
- Stagehand on top of Playwright — deferred to OD-12 after a licence and dependency review.

## Consequences

- **+** One pack covers most "go to this site" requests.
- **−** Sessions in the Mell profile are valuable to an attacker; the profile lives under Mell's data directory and relies on disk encryption (PLAN.md 12).
- **−** Interactive steps after reading a page need approval or a pinned recipe, which is slower.

## Risk

Medium. Mitigated by the allow-list, the dedicated profile, taint and the External class (threat model S17).

## Rollback

Disable the pack; delete the Mell browser profile directory.
