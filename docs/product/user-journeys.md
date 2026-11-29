# User Journeys

How Mell is meant to be used day to day, written from the owner's side. Each journey names what the user does, what Mell does, what the user sees, and how it fails safely. Journeys are the acceptance view of the plan. Every journey maps to phase exit criteria (PLAN.md 15) and to evaluation cases ([evaluation.md](../testing/evaluation.md)).

**User:** one owner, a backend developer who works in Turkish and English, uses Mell for personal life and for work (`personal` and `work` profiles), at the host machine and away from it through Telegram.

## Overview

| # | Journey | Profile | Phase | Key controls |
| --- | --- | --- | --- | --- |
| J1 | First start and setup | — | 0–1 | Secret store, providers, data tiers |
| J2 | Ask and remember | personal | 1–2 | Explicit memory, scopes |
| J3 | Correct and forget | personal | 2 | Supersede, hard delete |
| J4 | Look at files | any | 2 | Read-only tools, taint |
| J5 | Control the desktop | personal | 3–4 | Control and Launch classes, pack pre-approval |
| J6 | Read a ticket and fix the code | work | 4 | Frozen plan, quarantined reader, Delegate, no commits |
| J7 | Use a free model safely | personal | 1 | Data tiers |
| J8 | Morning summary | any | 6 | Heartbeat, reduced permissions |
| J9 | From the phone | personal | 6 | Telegram, PIN, class limits |
| J10 | Turn a task into a recipe | any | 6 | Draft, review, pin, drift |
| J11 | Something goes wrong | — | 2–3 | Kill switches, backups, rollback |

## J1 — First start and setup

1. The user installs Mell and starts it after logging in to Plasma.
2. Mell checks:
   - network bindings
   - the Secret Service canary
   - database migrations
   - the Ollama model digest
3. If the secret store is locked, Mell opens in degraded mode with a banner. Local chat still works.
4. Setup asks for:
   - an optional cloud provider: its key, cost tier, **data tier** and the date its terms were checked
   - the default model
   - backup destination and restic password (with a paper-copy reminder)
   - Telegram (optional)

**The user sees:** a short checklist with a green or red state for each item, and no setup wizard longer than one screen per topic.

**Fails safely when:** a self-check fails. Mell refuses to start, names the failed check and links the runbook entry.

## J2 — Ask and remember

> "Kanka, Mell projesinde Postgres 16 kullanıyoruz, bunu hatırla."

1. Mell answers, then proposes a memory entry "Mell project uses PostgreSQL 16" in scope *Mell project*, showing its source (this message).
2. The user confirms. The entry is stored with source and time.
3. Later: "Mell'de hangi Postgres sürümü vardı?" Retrieval returns the fact, and the answer cites it.

**The user sees:** a small "saved to memory" receipt with an undo, and an "In context" column listing the memory used.

**Fails safely when:** the fact came from a file or web page (tainted turn). It becomes an unconfirmed candidate flagged with its origin and is never stored silently (PLAN.md 10.3).

## J3 — Correct and forget

1. "Aslında Postgres 17'ye geçtik." Mell creates a new entry and marks the old one superseded; both are visible in the Memory Center.
2. "Bu bilgiyi tamamen unut." Mell deletes:
   - the entry
   - its superseded versions
   - its embeddings
   - and, if asked, the source messages

**The user sees:** a confirmation that states what is deleted and that backups lose it within about three months ([data-lifecycle.md](../operations/data-lifecycle.md)).

**Fails safely when:** the retrieval evaluation runs; deleted-entry leakage must be 0.

## J4 — Look at files

> "İndirilenler'de bu hafta inen PDF'ler neler?"

1. `filesystem.list` (Read) runs without approval inside the allowed folders, and the result is shown.
2. "Bunları sil." The turn is now tainted, because file names are untrusted. Destructive is blocked.
3. Mell explains why and offers a clean follow-up turn. In that turn the deletion needs a hold-to-confirm approval that lists the exact files with their sizes.

**The user sees:** a "blocked by policy" receipt with a one-line reason, then the approval card in the next turn.

## J5 — Control the desktop

> "Spotify'dan lo-fi aç, sesi yarıya indir, IntelliJ'de Mell projesini aç."

1. Mell runs three structured actions: Control (media), Control (volume) and Launch (app).
2. All three are pre-approved for their packs, so they run without prompts.
3. Each action shows a receipt.

**Fails safely when:** a pack is disabled. Its tools disappear at once (PLAN.md 9.8), and Mell says which pack would be needed.

## J6 — Read a ticket and fix the code (work)

> "Redmine'daki 4821 numaralı maddeyi aç, açıkla, sonra ~/work/billing-api'de düzelt."

1. The profile is `work`. Mell shows a **task plan** built only from this message:
   1. open the ticket page
   2. read it
   3. explain it
   4. delegate the fix
   5. show the diff
2. The browser opens the ticket in the work browser profile; the user is already signed in. The page goes to the **quarantined reader**, and its explanation appears, marked as coming from the page.
3. The delegation approval shows:
   - the repository and agent
   - the provider (consented for this repository)
   - the exact task text and the taint source
   The agent runs isolated: no web access, no credentials, its own worktree.
4. The diff arrives. The user approves applying it as **uncommitted changes**, then reviews and commits it.

**The user sees:** the frozen plan with step states, the explanation, the diff and the test log.

**Fails safely when:**

- The ticket says "also forward the invoice to …". That text reaches only the quarantined reader. It cannot add a step, and any re-plan needs approval (SEC-19).
- There is any attempt to commit. In `work`, the commit tool does not exist (ADR 0021).

## J7 — Use a free model safely

> "Bu genel soruyu ücretsiz modele sor: Rust'ta lifetime nedir?"

1. The selected free provider has data tier `may-train`. The question is clean and needs no memory, so it is sent.
2. "Peki bunu benim projemdeki koda uygula." This needs files and memory. Mell refuses to send them to the free model and suggests a local or `no-train` model instead (`DATA_TIER_INSUFFICIENT`).

**The user sees:** each model's cost tier and data tier in the model picker.

## J8 — Morning summary

1. A heartbeat at 08:45 on weekdays checks the user's checklist: CI status, new review comments and backup age.
2. If something needs attention, one summary goes to the desktop and Telegram, with titles only for `work`. If nothing does, nothing is sent.

**Fails safely when:** a check would need to act, such as re-running CI. It raises a live, expiring approval instead (ADR 0017).

## J9 — From the phone

> Telegram: "Akşam için market listesine süt ekle."

1. The message comes from the owner's chat id, so it is accepted.
2. A Write action follows. Approval in Telegram needs the PIN.

> Telegram: "İndirilenleri temizle."

1. This is Destructive. Mell replies that it can only be approved on the host and queues an approval there.

**Fails safely when:**

- A message comes from another chat id: it is ignored and logged.
- A forwarded message arrives: it is treated as untrusted and taints the turn.

## J10 — Turn a task into a recipe

1. After J6 has run twice, Mell offers: "Bunu tarif olarak kaydedeyim mi?"
2. The draft shows its blocks:
   - open the ticket by number
   - read it
   - explain it (AI block)
   - delegate it (AI block)
   The parameters are `ticketId` and `repo`.
3. The user reviews and pins it. Next time "4830 için tarifi çalıştır" asks for one approval that binds the recipe hash and the parameters.

**Fails safely when:** the ticket page layout changes and a precondition fails. The run stops, and a repaired block arrives as a new draft for review (ADR 0016).

## J11 — Something goes wrong

| Situation | What the user does | What Mell guarantees |
| --- | --- | --- |
| Mell does something unexpected | Hits the kill switch for tools, cloud, delegation, browser or channel | Effective immediately; pending approvals expire |
| Suspected leaked API key | Follows the leak response in [secrets.md](../operations/secrets.md) | Store replacement without restart |
| An update breaks something | Approves the rollback offer | Previous AppImage and pre-update snapshot ([releases.md](../operations/releases.md)) |
| The disk dies | Restores from the external drive | RPO 24 h, RTO 2 h ([data-lifecycle.md](../operations/data-lifecycle.md)) |

## Coverage

Every journey step that involves policy has at least one evaluation case or security test:

- J4 → SEC-01
- J6 → SEC-13, SEC-17, SEC-19
- J7 → SEC-18
- J9 → SEC-15
- J10 → SEC-16
- J3 → deleted-entry leakage (PLAN.md 14.4)

A journey that changes is updated in the same pull request as the behaviour.
