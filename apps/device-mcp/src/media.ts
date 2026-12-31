import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);

/**
 * The link for "open this YouTube video" or "find X on YouTube": a YouTube link is opened as it
 * is (https only, no credentials); anything else becomes a search on YouTube. The link is built
 * here, so the model cannot send the browser anywhere else.
 */
export function youtubeLink(input: string): string {
  const text = input.trim();
  try {
    const url = new URL(text);
    if (
      url.protocol === 'https:' &&
      url.username === '' &&
      url.password === '' &&
      YOUTUBE_HOSTS.has(url.hostname)
    ) {
      return url.href;
    }
  } catch {
    // Not a URL: a search.
  }
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(text)}`;
}

/** Spotify search: the desktop app's `spotify:` link when the app is installed, else the web player. */
export function spotifyLink(query: string, appInstalled: boolean): string {
  const q = encodeURIComponent(query.trim());
  return appInstalled ? `spotify:search:${q}` : `https://open.spotify.com/search/${q}`;
}

export const MEDIA_ACTIONS = ['play', 'pause', 'toggle', 'next', 'previous'] as const;
export type MediaAction = (typeof MEDIA_ACTIONS)[number];

/** Media keys for whatever player is active; the Linux adapter is the real one (ADR 0029: host). */
export interface MediaControl {
  control(action: MediaAction): Promise<void>;
}

const PLAYERCTL: Record<MediaAction, string> = {
  play: 'play',
  pause: 'pause',
  toggle: 'play-pause',
  next: 'next',
  previous: 'previous',
};

/** Linux adapter: MPRIS through `playerctl` (Spotify, browsers and most players speak it). */
export const playerctl: MediaControl = {
  async control(action) {
    await run('playerctl', [PLAYERCTL[action]], { timeout: 5_000 });
  },
};
