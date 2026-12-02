/**
 * Configuración de Playwright (pruebas E2E y grabación de flujos para presentaciones).
 * Guía: docs/demos/FLUJOS_PLAYWRIGHT.md
 *
 * Variables (frontend/.env.e2e, ver .env.e2e.example):
 *   E2E_BASE_URL  URL del frontend (host: http://localhost:5173, Docker: http://frontend:5173)
 *   E2E_GRABAR=1  graba video, trace y capturas de todas las pruebas (si no, solo de las que fallan)
 *   E2E_SLOWMO    milisegundos de pausa entre acciones, para que el video se pueda seguir
 */
import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

if (existsSync('.env.e2e')) {
  process.loadEnvFile('.env.e2e');
}

const grabar = process.env.E2E_GRABAR === '1';
const slowMo = Number(process.env.E2E_SLOWMO ?? 0);
const resolucion = { width: 1920, height: 1080 };

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  // Los flujos de negocio comparten datos de la base: se ejecutan en orden, uno a la vez.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 120_000,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    locale: 'es-EC',
    timezoneId: 'America/Guayaquil',
    viewport: resolucion,
    actionTimeout: 15_000,
    video: grabar ? { mode: 'on', size: resolucion } : 'retain-on-failure',
    trace: grabar ? 'on' : 'retain-on-failure',
    screenshot: grabar ? 'on' : 'only-on-failure',
    launchOptions: { slowMo },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: resolucion },
    },
  ],
});
