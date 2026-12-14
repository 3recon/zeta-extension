// 제작자 서버(relay/lib/relay.mjs) 단위 테스트 (D109). 실제 Google·Vercel은 부르지 않는다.
// 실행: npm run test:relay
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle, makeCounter, _resetMemoryCounter } from '../../relay/lib/relay.mjs';

const ENV = { GEMINI_API_KEY: 'server-key-test', RELAY_CODE: 'open-sesame', REQUIRE_CODE: 'true', DAILY_LIMIT: '3' };
const BASE = 'https://zst-relay.test';
const genBody = (model = 'gemini-flash-latest', extra = {}) => JSON.stringify({
  model,
  body: { systemInstruction: { parts: [{ text: '지시문' }] }, contents: [{ role: 'user', parts: [{ text: '답변' }] }], generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 8192 }, ...extra },
});
const req = (path, { method = 'POST', code = 'open-sesame', body } = {}) => new Request(`${BASE}${path}`, {
  method, body, headers: { 'content-type': 'application/json', ...(code == null ? {} : { 'x-relay-code': code }) },
});
// Google 흉내: 받은 요청을 기록하고 정해 둔 응답을 돌려준다
function fakeGoogle(reply = { status: 200, json: { candidates: [{ content: { parts: [{ text: '{}' }] }, finishReason: 'STOP' }] } }) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: init && init.body ? JSON.parse(init.body) : null });
    const r = typeof reply === 'function' ? reply(calls.length) : reply;
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r.json), { status: r.status });
  };
  return { calls, fetchImpl };
}
const run = (r, env = ENV, g = fakeGoogle(), now = Date.UTC(2026, 11, 14, 3)) => handle(r, env, { fetchImpl: g.fetchImpl, now }).then(async (res) => ({ res, body: await res.text().then((t) => (t ? JSON.parse(t) : null)), g }));

test('미리 묻기(OPTIONS)에는 CORS 허용으로 답한다', async () => {
  const res = await handle(new Request(`${BASE}/api/generate`, { method: 'OPTIONS' }), ENV);
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.match(res.headers.get('access-control-allow-headers'), /x-relay-code/);
});

test('코드 검사를 켰는데 접속 코드가 설정되지 않은 서버는 아무 요청도 넘기지 않는다', async () => {
  _resetMemoryCounter();
  const g = fakeGoogle();
  const { res, body } = await run(req('/api/generate', { body: genBody() }), { GEMINI_API_KEY: 'k', REQUIRE_CODE: 'true' }, g);
  assert.equal(res.status, 500);
  assert.equal(body.error.status, 'NOT_CONFIGURED');
  assert.equal(g.calls.length, 0);
});

test('기본(REQUIRE_CODE 없음)은 접속 코드 없이 쓸 수 있다. 키가 없으면 여전히 막는다', async () => {
  _resetMemoryCounter();
  const open = { GEMINI_API_KEY: 'server-key-test', RELAY_CODE: 'open-sesame', DAILY_LIMIT: '3' };
  const g = fakeGoogle();
  const { res } = await run(req('/api/generate', { code: null, body: genBody() }), open, g);
  assert.equal(res.status, 200);
  assert.equal(g.calls.length, 1);
  const st = await run(req('/api/status', { method: 'GET', code: null }), { GEMINI_API_KEY: 'k' });
  assert.equal(st.res.status, 200, 'RELAY_CODE가 없어도 동작');
  const noKey = await run(req('/api/status', { method: 'GET', code: null }), {});
  assert.equal(noKey.res.status, 500);
});

test('REQUIRE_CODE=true면 접속 코드가 없거나 틀릴 때 401, Google로 보내지 않는다', async () => {
  _resetMemoryCounter();
  for (const code of [null, '', 'open-sesam', 'open-sesame!']) {
    const g = fakeGoogle();
    const { res, body } = await run(req('/api/generate', { code, body: genBody() }), ENV, g);
    assert.equal(res.status, 401, String(code));
    assert.equal(body.error.status, 'BAD_CODE');
    assert.equal(g.calls.length, 0);
  }
});

test('허용한 모델만 쓸 수 있다', async () => {
  _resetMemoryCounter();
  const g = fakeGoogle();
  const { res, body } = await run(req('/api/generate', { body: genBody('gemini-9-pro') }), ENV, g);
  assert.equal(res.status, 403);
  assert.equal(body.error.status, 'MODEL_NOT_ALLOWED');
  assert.equal(g.calls.length, 0);
  const custom = await run(req('/api/generate', { body: genBody('gemini-9-pro') }), { ...ENV, ALLOWED_MODELS: 'gemini-9-pro' });
  assert.equal(custom.res.status, 200);
});

test('정상 요청: 서버 키를 헤더로 붙여 Google에 넘기고, 허용한 필드만 보내며 출력 한도를 줄인다', async () => {
  _resetMemoryCounter();
  const g = fakeGoogle();
  const { res, body } = await run(req('/api/generate', { body: genBody('gemini-flash-lite-latest', { tools: [{ googleSearch: {} }], generationConfig: { maxOutputTokens: 999999 } }) }), ENV, g);
  assert.equal(res.status, 200);
  assert.equal(body.candidates[0].finishReason, 'STOP');
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  const c = g.calls[0];
  assert.equal(c.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent');
  assert.equal(c.init.headers['x-goog-api-key'], 'server-key-test');
  assert.ok(!('tools' in c.body), '검색 같은 도구는 넘기지 않음');
  assert.equal(c.body.generationConfig.maxOutputTokens, 8192);
  assert.deepEqual(Object.keys(c.body).sort(), ['contents', 'generationConfig', 'systemInstruction']);
});

test('응답 어디에도 서버 키가 나오지 않는다', async () => {
  _resetMemoryCounter();
  const g = fakeGoogle({ status: 400, json: { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } } });
  const { res, body } = await run(req('/api/generate', { body: genBody() }), ENV, g);
  assert.equal(res.status, 502);
  assert.equal(body.error.status, 'SERVER_KEY');
  assert.ok(!JSON.stringify(body).includes('server-key-test'));
  const st = await run(req('/api/status', { method: 'GET' }));
  assert.ok(!JSON.stringify(st.body).includes('server-key-test'));
});

test('Google의 503·429는 상태 코드와 본문을 그대로 돌려준다(확장이 다른 모델로 넘어가도록)', async () => {
  for (const [status, s] of [[503, 'UNAVAILABLE'], [429, 'RESOURCE_EXHAUSTED'], [500, 'INTERNAL']]) {
    _resetMemoryCounter();
    const g = fakeGoogle({ status, json: { error: { code: status, message: 'x', status: s } } });
    const { res, body } = await run(req('/api/generate', { body: genBody() }), ENV, g);
    assert.equal(res.status, status);
    assert.equal(body.error.status, s);
  }
});

test('Google에 닿지 못하면 502, 너무 늦으면 504', async () => {
  _resetMemoryCounter();
  const down = await run(req('/api/generate', { body: genBody() }), ENV, fakeGoogle(() => new TypeError('fetch failed')));
  assert.equal(down.res.status, 502);
  const slow = await run(req('/api/generate', { body: genBody() }), ENV, fakeGoogle(() => Object.assign(new Error('t'), { name: 'TimeoutError' })));
  assert.equal(slow.res.status, 504);
});

test('하루 한도를 넘으면 429 DAILY_LIMIT, 한국 시간 자정에 다시 센다', async () => {
  _resetMemoryCounter();
  const g = fakeGoogle();
  const day1 = Date.UTC(2026, 11, 14, 14, 59); // 한국 23:59
  const day2 = Date.UTC(2026, 11, 14, 15, 1); // 한국 다음 날 00:01
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await run(req('/api/generate', { body: genBody() }), ENV, g, day1)).res.status);
  assert.deepEqual(codes, [200, 200, 200, 429]);
  assert.equal(g.calls.length, 3, '한도를 넘은 요청은 Google로 보내지 않음');
  const st = await run(req('/api/status', { method: 'GET' }), ENV, g, day1);
  assert.equal(st.body.remaining, 0);
  const next = await run(req('/api/generate', { body: genBody() }), ENV, g, day2);
  assert.equal(next.res.status, 200);
});

test('상태 확인: 접속 코드가 맞으면 쓸 수 있는 모델과 오늘 남은 횟수를 알려 준다', async () => {
  _resetMemoryCounter();
  const { res, body } = await run(req('/api/status', { method: 'GET' }));
  assert.equal(res.status, 200);
  assert.deepEqual(body.models, ['gemini-flash-latest', 'gemini-flash-lite-latest']);
  assert.equal(body.remaining, 3);
  assert.equal(body.sharedCounter, false);
  const bad = await run(req('/api/status', { method: 'GET', code: 'nope' }));
  assert.equal(bad.res.status, 401);
});

test('너무 큰 요청·잘못된 JSON·빈 내용은 거절한다', async () => {
  _resetMemoryCounter();
  const big = await run(req('/api/generate', { body: JSON.stringify({ model: 'gemini-flash-latest', body: { contents: [{ parts: [{ text: '가'.repeat(120000) }] }] } }) }));
  assert.equal(big.res.status, 413);
  assert.equal((await run(req('/api/generate', { body: '{oops' }))).res.status, 400);
  assert.equal((await run(req('/api/generate', { body: JSON.stringify({ model: 'gemini-flash-latest', body: { contents: [] } }) }))).res.status, 400);
});

test('Upstash가 설정되면 여러 서버 인스턴스가 한 곳에서 센다', async () => {
  const cmds = [];
  let n = 0;
  const fetchImpl = async (url, init) => {
    cmds.push({ url, auth: init.headers.authorization });
    if (url.includes('/incr/')) n += 1;
    return new Response(JSON.stringify({ result: url.includes('/get/') ? String(n) : n }), { status: 200 });
  };
  const c = makeCounter({ UPSTASH_REDIS_REST_URL: 'https://redis.test/', UPSTASH_REDIS_REST_TOKEN: 'tok' }, fetchImpl);
  assert.equal(c.shared, true);
  assert.equal(await c.incr('20261214'), 1);
  assert.equal(await c.incr('20261214'), 2);
  assert.equal(await c.get('20261214'), 2);
  assert.equal(cmds[0].url, 'https://redis.test/incr/relay%3A20261214');
  assert.equal(cmds[1].url, 'https://redis.test/expire/relay%3A20261214/172800', '첫 요청에만 만료를 건다');
  assert.ok(cmds.every((x) => x.auth === 'Bearer tok'));
});
