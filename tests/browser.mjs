import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import checkPortal from './playwright.mjs';
import checkAssistant from './playwright-chat.mjs';
import checkRecovery from './playwright-recovery.mjs';
import checkCoursework from './playwright-coursework.mjs';

const tempRoot = await realpath(tmpdir());
const outDir = await mkdtemp(join(tempRoot, 'adamia-browser-'));
const host = '127.0.0.1';
process.env.ADAM_TEST_SUPABASE_URL = 'https://adamia-qa.supabase.co';
process.env.VITE_SUPABASE_URL = process.env.ADAM_TEST_SUPABASE_URL;
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test_fixture';
process.env.VITE_ADAM_AI_ENABLED = 'true';
process.env.VITE_ADAM_AI_LOCAL = 'false';

let server;
let browser;
try {
  await build({ build: { outDir, emptyOutDir: false } });
  server = await preview({ build: { outDir }, preview: { host, port: 5196, strictPort: true } });
  browser = await chromium.launch({ executablePath: process.env.ADAM_TEST_CHROMIUM });
  const app = `http://${host}:5196`;
  const portal = await checkPortal(await browser.newPage(), app);
  assert.equal(portal.issue, undefined, portal.issue);
  assert.deepEqual(portal.alerts, []);
  console.log(portal.checks);
  const assistant = await checkAssistant(await browser.newPage(), app);
  assert.equal(assistant.ok, true, JSON.stringify(assistant));
  console.log(assistant);
  await checkRecovery(browser, app);
  console.log('Perfil y recuperación verificados en ambos portales.');
  await checkCoursework(browser, app);
  console.log('Interfaz con API de prueba: tarea docente publicada, editada y eliminada, calendario de solo lectura y nota ponderada.');
} finally {
  await browser?.close();
  if (server) await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
  if (dirname(await realpath(outDir)) === tempRoot) await rm(outDir, { recursive: true, force: true });
}
