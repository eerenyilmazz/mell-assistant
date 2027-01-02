import type { BrowserContext, Route } from 'playwright-core';
import { type BrowserPage, Refused, type SiteList, checkTarget } from './browser.js';

/**
 * The Playwright side of the Mell browser. Every main-frame navigation goes through a route:
 * - to an unlisted site (a link, a script, a meta refresh) it is aborted before any request;
 * - it is fetched without following redirects, and a redirect is handed back to `open`, which
 *   checks the next address against the list before requesting it. Playwright does not route the
 *   request after a redirect, so letting the browser follow it would reach unlisted sites.
 */
export async function playwrightPage(
  context: BrowserContext,
  sites: SiteList,
  httpLoopback = false,
): Promise<BrowserPage> {
  const page = context.pages()[0] ?? (await context.newPage());
  let redirect: string | undefined;

  await context.route('**/*', async (route: Route) => {
    const req = route.request();
    if (!req.isNavigationRequest() || req.frame() !== page.mainFrame()) return route.continue();
    try {
      checkTarget(req.url(), sites, httpLoopback);
    } catch {
      return route.abort('blockedbyclient');
    }
    try {
      const res = await route.fetch({ maxRedirects: 0 });
      const location = res.headers()['location'];
      if (res.status() >= 300 && res.status() < 400 && location !== undefined) {
        redirect = new URL(location, req.url()).href;
        await route.fulfill({ status: 200, contentType: 'text/html', body: '' });
        return;
      }
      await route.fulfill({ response: res });
    } catch {
      // No DNS, no answer, a malformed redirect: the navigation fails. An error thrown here is
      // unhandled and would end the server; the page may also be gone already.
      await route.abort('failed').catch(() => undefined);
    }
  });

  return {
    goto: async (url) => {
      redirect = undefined;
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20_000 });
      } catch (e) {
        if (String(e).includes('ERR_BLOCKED_BY_CLIENT'))
          throw new Refused('That site is not on the site list.');
        throw e;
      }
      return redirect;
    },
    url: () => page.url(),
    title: () => page.title(),
    text: () => page.innerText('body', { timeout: 5_000 }),
    blank: async () => {
      await page.goto('about:blank');
    },
  };
}
