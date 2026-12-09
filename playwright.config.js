import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  timeout: 90000,
  expect: { timeout: 12000 },
  reporter: [['list'],['html',{open:'never'}]],
  use: {
    baseURL: process.env.GATHER_BASE_URL || 'http://localhost:3000',
    proxy:process.env.GATHER_PROXY ? {server:process.env.GATHER_PROXY} : undefined,
    trace:'retain-on-failure',screenshot:'only-on-failure',
    launchOptions: process.env.CHROMIUM_EXECUTABLE ? {
      executablePath:process.env.CHROMIUM_EXECUTABLE,
      args:['--no-sandbox','--no-zygote','--single-process','--disable-gpu',
        ...(process.env.GATHER_PROXY_CA_SPKI ? ['--ignore-certificate-errors-spki-list='+process.env.GATHER_PROXY_CA_SPKI] : [])]
    } : {}
  },
  projects: [{name:'chromium',use:{...devices['Desktop Chrome']}}]
});
