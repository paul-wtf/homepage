import { defineConfig } from '@playwright/test';

const SCENE_SPECS = /[\\/](landscape[^\\/]*|preview-bundle)\.spec\.ts$/;

const browser = (...args: string[]) => ({
  launchOptions: { args, executablePath: process.env.BROWSER_BIN || undefined },
});

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: !!process.env.CI,
  use: { baseURL: 'http://localhost:4322' },
  projects: [
    // Without a graphics card the scene is drawn by the CPU, and slows down every test it runs in.
    { name: 'page', testIgnore: SCENE_SPECS, use: browser('--disable-3d-apis') },
    {
      name: 'scene',
      testMatch: SCENE_SPECS,
      timeout: 120_000,
      expect: { timeout: 40_000 },
      use: browser('--enable-unsafe-swiftshader'),
    },
  ],
  webServer: {
    command: process.env.CI
      ? 'pnpm preview --port 4322'
      : 'pnpm build && pnpm preview --port 4322',
    url: 'http://localhost:4322',
    env: {
      PROJECT_META_FILE: 'tests/fixtures/project-meta.json',
      CHANGELOG_FILE: 'tests/fixtures/changelog.json',
      TIL_FILE: 'tests/fixtures/til.json',
    },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
