/** Architecture rules (PLAN.md 8: api -> application -> domain <- infrastructure). */
module.exports = {
  forbidden: [
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
    { name: 'no-orphans', severity: 'warn', from: { orphan: true, pathNot: ['\.d\.ts$'] }, to: {} },
    {
      name: 'domain-is-pure',
      severity: 'error',
      comment: 'domain must not import api, application or infrastructure',
      from: { path: '/domain/' },
      to: { path: '/(api|application|infrastructure)/' },
    },
    {
      name: 'application-not-to-api-or-infrastructure',
      severity: 'error',
      from: { path: '/application/' },
      to: { path: '/(api|infrastructure)/' },
    },
    {
      name: 'no-dev-deps-in-apps',
      severity: 'error',
      // The UI is compiled by Svelte and Vite, which SvelteKit keeps in devDependencies.
      from: { path: '^(apps|packages)/', pathNot: ['\\.(test|spec)\\.', '^apps/ui/'] },
      to: { dependencyTypes: ['npm-dev'] },
    },
  ],
  options: {
    exclude: { path: '/(dist|build|\\.svelte-kit)/' },
    tsConfig: { fileName: 'tsconfig.json' },
    doNotFollow: { path: 'node_modules' },
  },
};
