import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const sharedSource = fileURLToPath(new URL('./packages/shared/src/index.ts', import.meta.url));

export default defineConfig({
  resolve: {
    // Tests always run against TypeScript sources, never stale dist output.
    alias: { '@ironclad/shared': sharedSource },
  },
  test: {
    projects: [
      ...['shared', 'server', 'client'].map((name) => ({
        extends: true as const,
        test: { name, root: `packages/${name}`, environment: 'node' as const },
      })),
      // Repository-level checks (Jenkinsfile, release tooling).
      { extends: true, test: { name: 'repo', include: ['scripts/test/**/*.test.ts'] } },
    ],
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**'],
      reporter: ['text', 'html', 'lcov', 'cobertura'],
      thresholds: {
        // SPEC.md "Testing Strategy" coverage gates.
        'packages/shared/src/**': { lines: 90, branches: 90, functions: 90, statements: 90 },
        'packages/server/src/**': { lines: 80 },
      },
    },
  },
});
