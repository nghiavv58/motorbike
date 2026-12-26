import { defineConfig, devices } from '@playwright/test';

/**
 * Thử giao diện với máy chủ giả lập (support/server.ts): không gọi Google, Kong hay database thật.
 *   cd tests && npm ci && npx playwright install chromium webkit
 *   npm test                             mọi trình duyệt
 *   npm test -- --project=iphone         chỉ iPhone (WebKit, nhân của Safari)
 *   npm test -- -g "mất mạng"            chỉ một ca
 */
export default defineConfig({
  testDir: '.',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  timeout: 60_000, // ca dài nhất làm trọn một đề 25 câu trên hai máy
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: 'http://localhost:3100',
    screenshot: 'on',
    video: 'on',
  },
  webServer: {
    command: 'python3 -m http.server 3100 --bind 127.0.0.1 --directory ..',
    url: 'http://localhost:3100',
    reuseExistingServer: false,
    stdout: 'ignore',
    stderr: 'ignore',
  },
  projects: [
    { name: 'android', use: devices['Pixel 5'] },
    { name: 'iphone', use: devices['iPhone 13'] },
    { name: 'desktop-chrome', use: devices['Desktop Chrome'] },
    { name: 'desktop-safari', use: devices['Desktop Safari'] },
  ],
});
