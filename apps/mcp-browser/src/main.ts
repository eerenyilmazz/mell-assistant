#!/usr/bin/env node
import { homedir } from 'node:os';
import { join } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { type BrowserContext, chromium } from 'playwright-core';
import { type BrowserPage, SiteList } from './browser.js';
import { playwrightPage } from './playwright-page.js';
import { buildBrowserServer } from './server.js';

// ADR 0015: a dedicated Chromium profile owned by Mell, never the user's own browser profile.
// The user signs in by hand in this visible window; Mell never types a password.
const profileDir =
  process.env['MELL_BROWSER_PROFILE_DIR'] ??
  join(homedir(), '.local', 'share', 'mell', 'browser', 'personal');
const sites = new SiteList((process.env['MELL_BROWSER_SITES'] ?? '').split(','));
const headless = process.env['MELL_BROWSER_HEADLESS'] === '1';

let context: BrowserContext | undefined;
let current: Promise<BrowserPage> | undefined;

/** The browser starts on the first browser call, not with Mell. */
function page(): Promise<BrowserPage> {
  // A failed start is tried again on the next call.
  current ??= start().catch((e: unknown) => {
    current = undefined;
    throw e;
  });
  return current;
}

async function start(): Promise<BrowserPage> {
  context = await chromium.launchPersistentContext(profileDir, {
    headless,
    // No downloads, no permission prompts granted on Mell's behalf.
    acceptDownloads: false,
    permissions: [],
  });
  // A closed window ends the server; the backend's supervisor restarts it.
  context.on('close', () => process.exit(0));
  return playwrightPage(context, sites);
}

process.on('SIGTERM', () => {
  void context?.close().finally(() => process.exit(0));
});

await buildBrowserServer({ page, sites }).connect(new StdioServerTransport());
