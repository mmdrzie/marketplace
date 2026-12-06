import { defineConfig } from 'tsup';

export default defineConfig({
  // app.ts is what Vercel's api/index.ts imports; index.ts boots the standalone
  // Node server (`npm start`) for Render/Railway/Fly/VPS deployments.
  entry: ['src/app.ts', 'src/index.ts'],
  format: 'esm',
  outDir: 'dist',
  clean: true,
  target: 'node20',
  splitting: false,
});