# 0030. The desktop window loads the UI from the backend's origin

Status: accepted
Date: 2026-12-31 · Deciders: Eren

## Context

PLAN.md 6.3 and 15 (Phase 3) wrap the UI in Tauri 2. A Tauri window normally shows bundled files from its own origin (`tauri://localhost`). The API, however, is built for one origin: the session cookie is `HttpOnly; SameSite=Strict`, every mutating request carries a CSRF token, and the backend checks Host and Origin (conventions 1). A window on `tauri://localhost` calling `http://127.0.0.1:3000` is cross-site: the cookie would not be sent, and making it work would need CORS with credentials and a looser cookie, which weakens PLAN.md 9 and 12.

The shell also has to sign in without the user pasting the launch token, which the backend prints on stdout and which works once within 5 minutes.

## Decision

1. **The backend serves the built UI** when `MELL_UI_DIR` is set. Only files under the real path of that folder are served, unknown paths get `index.html`, `/api` paths are never answered by it, and the Host check applies. The backend's own origin is then added to the allowed UI origins. No cookie, CSRF or origin rule changes.
2. **The window loads `http://127.0.0.1:3000/`.** It is the same origin as the API, so the browser UI and the desktop UI behave the same.
3. **The shell starts the backend as a child process** (`MELL_BACKEND_ENTRY`), reads the launch token from its stdout, keeps it in memory only and stops the backend when it quits. Without `MELL_BACKEND_ENTRY` the shell uses a backend started elsewhere and the UI shows the sign-in form.
4. **The page may call one shell command**: `take_launch_token`, which returns the token once and then nothing. The Tauri capability allows only that command, only for `http://127.0.0.1:3000/*`, only in the main window. The page gets no file, shell or other native access.

## Options

- **Bundled UI on `tauri://localhost` with CORS and a looser cookie** — the usual Tauri layout, but it weakens the session rules and gives the desktop a different security model from the browser.
- **A local proxy inside the shell** — keeps one origin, but adds a second listening port and code that duplicates the backend's checks.
- **The backend serves the UI** — chosen.

## Consequences

- **+** One origin and one set of session rules for browser and desktop.
- **+** The shell stays small: a window, a tray icon, a hotkey and the child process.
- **−** The backend now serves static files; that code is kept small and tested against path escapes.
- **−** The window shows an error page if the backend does not start; the shell prints why on stderr.

## Risk

A page on the backend's origin can ask the shell for the launch token. Only the UI is served there, the token works once, and the shell hands it out once per start, so a later page gets nothing.

## Rollback

Unset `MELL_UI_DIR` and run the UI with Vite as before; the shell is not needed for the browser UI. Reverting to a bundled UI needs a new ADR that settles the cookie and CORS questions above.
