// E2E 실행기: specs/*.mjs 의 테스트를 순서대로 돌리고 artifacts/report.md 를 남긴다.
//   node tests/e2e/run.mjs            전체
//   node tests/e2e/run.mjs M1-03 M1-06 일부 ID만
//   HEADED=1 node tests/e2e/run.mjs   브라우저 창을 띄워서
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// 브라우저는 프로젝트 node_modules 안에 둔다 (%LOCALAPPDATA% 설치본은 이 환경에서 실행이 막힌다)
//   설치: PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install chromium
process.env.PLAYWRIGHT_BROWSERS_PATH ??= '0';
// 확장 서비스 워커의 네트워크 요청(Claude API)도 route로 가로챈다 (M3)
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS ??= '1';
const { launch, ARTIFACTS, resetState } = await import('./harness.mjs');

const here = path.dirname(fileURLToPath(import.meta.url));
const only = process.argv.slice(2);

const specFiles = fs.readdirSync(path.join(here, 'specs')).filter((f) => f.endsWith('.mjs')).sort();
const tests = [];
for (const f of specFiles) {
  const mod = await import(pathToFileURL(path.join(here, 'specs', f)).href);
  for (const t of mod.default) if (!only.length || only.includes(t.id)) tests.push({ ...t, file: f });
}

fs.rmSync(ARTIFACTS, { recursive: true, force: true });
fs.mkdirSync(ARTIFACTS, { recursive: true });

const env = await launch({ headless: !process.env.HEADED });
const consoleErrors = [];
const results = [];

for (const t of tests) {
  await resetState(env.ctx); // 테스트마다 저장소·모의 대화 기록을 비운다
  const page = await env.ctx.newPage();
  page.on('pageerror', (e) => consoleErrors.push(`[${t.id}] ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && /ZST|zst/.test(m.text())) consoleErrors.push(`[${t.id}] ${m.text()}`); });
  const t0 = Date.now();
  let status = 'PASS', note = '', detail;
  try {
    const r = await t.run({ ...env, page });
    if (r && r.skip) { status = 'SKIP'; note = r.skip; } else note = r && typeof r === 'object' ? JSON.stringify(r) : r || '';
  } catch (e) {
    status = 'FAIL';
    note = e.message;
    detail = e.detail ?? e.last;
    await page.screenshot({ path: path.join(ARTIFACTS, `FAIL-${t.id}.png`) }).catch(() => {});
  }
  await page.close();
  const ms = Date.now() - t0;
  results.push({ id: t.id, ref: t.ref, name: t.name, status, note: String(note), ms, detail });
  const icon = { PASS: '✓', FAIL: '✗', SKIP: '–' }[status];
  console.log(`${icon} ${t.id} [${t.ref}] ${t.name} (${ms}ms)${note ? ` — ${note}` : ''}`);
  if (detail !== undefined) console.log('    ', JSON.stringify(detail));
}

await env.close();

const count = (s) => results.filter((r) => r.status === s).length;
const summary = `PASS ${count('PASS')} · FAIL ${count('FAIL')} · SKIP ${count('SKIP')} / ${results.length}`;
console.log(`\n${summary}`);
if (consoleErrors.length) console.log('페이지 오류:\n' + consoleErrors.join('\n'));

const md = [
  `# E2E 결과 — ${new Date().toISOString()}`,
  '',
  summary,
  '',
  '| ID | 근거 | 테스트 | 결과 | 메모 |',
  '| --- | --- | --- | --- | --- |',
  ...results.map((r) => `| ${r.id} | ${r.ref} | ${r.name} | ${r.status} | ${r.note.replace(/\|/g, '\\|')} |`),
  '',
  consoleErrors.length ? `## 페이지 오류\n\n${consoleErrors.map((e) => `- ${e}`).join('\n')}` : '',
].join('\n');
fs.writeFileSync(path.join(ARTIFACTS, 'report.md'), md);
process.exitCode = count('FAIL') ? 1 : 0;
