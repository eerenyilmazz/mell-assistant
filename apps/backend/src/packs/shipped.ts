/**
 * Manifests of the packs Mell ships (PLAN 6.3). Each tool needs a reviewed action class (SEC-12)
 * in the pull request that adds it; the device server implements the tools.
 */
export const SHIPPED_PACKS: readonly unknown[] = [
  {
    name: 'apps',
    version: 1,
    description:
      'Open installed applications (with a file or project folder) and links in the browser.',
    tools: [
      // App names come from .desktop files on disk: not first-party text, so the list taints.
      { name: 'apps.list', actionClass: 'Read', structuredOnly: false },
      { name: 'apps.launch', actionClass: 'Launch', structuredOnly: true },
      // The URL leaves the machine: free text, blocked in a tainted turn (9.8, threat AB13).
      { name: 'urls.open', actionClass: 'Launch', structuredOnly: true, freeTextArgs: ['url'] },
    ],
  },
  {
    name: 'media',
    version: 1,
    description:
      'Play music on Spotify, open or search YouTube, and play, pause or skip in the active player.',
    tools: [
      // The query goes to Spotify or YouTube: free text, blocked in a tainted turn (9.8, AB13).
      {
        name: 'media.spotify',
        actionClass: 'Launch',
        structuredOnly: true,
        freeTextArgs: ['query'],
      },
      {
        name: 'media.youtube',
        actionClass: 'Launch',
        structuredOnly: true,
        freeTextArgs: ['query'],
      },
      // A fixed set of actions, no free text: structured Control (9.1).
      { name: 'media.control', actionClass: 'Control', structuredOnly: true },
    ],
  },
];
