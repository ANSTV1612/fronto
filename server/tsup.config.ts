import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/bots.ts'],
  format: ['esm'],
  target: 'node22',
  clean: true,
  noExternal: ['@fronto/shared'],
});
