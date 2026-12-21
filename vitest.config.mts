import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // TAPP must behave the same on a UTC server and a Lagos phone.
    env: { TZ: 'UTC' },
  },
});
