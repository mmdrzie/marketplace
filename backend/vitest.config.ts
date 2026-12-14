import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['tests/setup.ts'],
    include: ['tests/**/*.test.ts'],
    // Integration tests need a live, migrated test database. Keep them out of
    // the unit run (and CI) so `npm test` can never touch production data.
    exclude: ['tests/integration/**'],
    pool: 'forks',
    fileParallelism: false,
  },
});
