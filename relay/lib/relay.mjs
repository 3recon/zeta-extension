// 제작자 서버(중계 서버, D109): 확장 → 이 서버 → Google Gemini.
// 면접관처럼 API 키가 없는 사람도 확장을 실제 대화로 써 볼 수 있게, 제작자의 Gemini 키를 서버에만 두고 대신 부른다.
// 키는 환경 변수에만 있고, 응답·로그·오류 어디에도 내보내지 않는다. 대화 내용은 저장하지 않고 넘기기만 한다.
//
// 환경 변수
//   GEMINI_API_KEY   (필수) 제작자의 Gemini 키
//   REQUIRE_CODE     (선택) 'true'면 접속 코드를 검사한다. 기본은 검사하지 않는다(D111: 면접관이 설정 없이 바로 쓰게).
//                    남용되면 이 값을 true로 바꿔 다시 배포하면 코드 없는 요청을 바로 막는다.
//   RELAY_CODE       (REQUIRE_CODE가 true일 때 필수) 접속 코드.
//   DAILY_LIMIT      (선택) 하루 최대 요청 수, 기본 500. 한국 시간 자정에 다시 센다.
//   ALLOWED_MODELS   (선택) 쓸 수 있는 모델, 쉼표로 구분. 기본 gemini-flash-latest,gemini-flash-lite-latest
//   UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN (선택) 하루 한도를 서버 인스턴스 사이에서 정확히 세는 저장소.
//     없으면 인스턴스마다 따로 센다(대략적인 한도). 그래도 Google 쪽 결제 한도를 따로 걸어 두면 안전하다.

const GOOGLE = 'https://generativelanguage.googleapis.com/v1beta/models/';
const DEFAULT_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest'];
const MAX_BODY_BYTES = 300 * 1024; // 확장의 정상 요청은 30KB 안팎
const MAX_OUTPUT_TOKENS = 8192; // 확장과 같은 한도(D105). 더 큰 값은 줄인다
const UPSTREAM_TIMEOUT_MS = 55000; // Vercel 함수 한도(60초) 안에서 끝낸다

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, x-relay-code',
  'access-control-max-age': '86400',
};

const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...CORS } });
const fail = (status, code, message) => json(status, { error: { code: status, status: code, message } });

// 접속 코드 비교: 길이와 내용을 끝까지 비교해 맞힌 글자 수가 응답 시간으로 새지 않게 한다
function sameCode(a, b) {
  const x = String(a || '');
  const y = String(b || '');
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  return diff === 0;
}

// 한국 시간 기준 날짜(YYYYMMDD)
const dayKey = (now) => new Date(now + 9 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, '');

// 하루 요청 수 세기. Upstash가 있으면 그곳에서, 없으면 이 인스턴스 메모리에서 센다.
const memory = new Map();
export function makeCounter(env, fetchImpl = fetch) {
  const url = env.UPSTASH_REDIS_REST_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    const cmd = async (...parts) => {
      const res = await fetchImpl(`${url.replace(/\/$/, '')}/${parts.map(encodeURIComponent).join('/')}`, { headers: { authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error(`counter ${res.status}`);
      return (await res.json()).result;
    };
    return {
      shared: true,
      async incr(day) { const n = Number(await cmd('incr', `relay:${day}`)); if (n === 1) await cmd('expire', `relay:${day}`, String(2 * 86400)); return n; },
      async get(day) { return Number((await cmd('get', `relay:${day}`)) || 0); },
    };
  }
  return {
    shared: false,
    async incr(day) { const n = (memory.get(day) || 0) + 1; memory.clear(); memory.set(day, n); return n; },
    async get(day) { return memory.get(day) || 0; },
  };
}
export const _resetMemoryCounter = () => memory.clear();

// 확장이 보낸 Gemini 요청에서 허용한 부분만 남긴다(도구 호출·검색 등 비용이 드는 기능은 막는다)
function cleanBody(body) {
  if (!body || typeof body !== 'object' || !Array.isArray(body.contents) || !body.contents.length) return null;
  const out = { contents: body.contents };
  if (body.systemInstruction) out.systemInstruction = body.systemInstruction;
  const g = body.generationConfig && typeof body.generationConfig === 'object' ? { ...body.generationConfig } : {};
  g.maxOutputTokens = Math.min(Number(g.maxOutputTokens) || MAX_OUTPUT_TOKENS, MAX_OUTPUT_TOKENS);
  out.generationConfig = g;
  return out;
}

export async function handle(request, env = {}, { fetchImpl = fetch, now = Date.now(), counter } = {}) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const path = new URL(request.url).pathname.replace(/\/+$/, '');
  const route = path.endsWith('/status') ? 'status' : path.endsWith('/generate') ? 'generate' : null;
  if (!route) return fail(404, 'NOT_FOUND', '없는 주소예요.');

  const requireCode = /^(1|true|yes)$/i.test(String(env.REQUIRE_CODE || '').trim());
  if (!env.GEMINI_API_KEY || (requireCode && !env.RELAY_CODE)) return fail(500, 'NOT_CONFIGURED', '서버 설정이 끝나지 않았어요(GEMINI_API_KEY·RELAY_CODE).');
  if (requireCode && !sameCode(request.headers.get('x-relay-code'), env.RELAY_CODE)) return fail(401, 'BAD_CODE', '접속 코드가 올바르지 않아요.');

  const models = (env.ALLOWED_MODELS || '').split(',').map((m) => m.trim()).filter(Boolean);
  const allowed = models.length ? models : DEFAULT_MODELS;
  const limit = Math.max(0, Number(env.DAILY_LIMIT) || 500);
  const count = counter || makeCounter(env, fetchImpl);
  const day = dayKey(now);

  if (route === 'status') {
    if (request.method !== 'GET') return fail(405, 'METHOD', 'GET으로 불러 주세요.');
    const used = await count.get(day).catch(() => null);
    return json(200, { ok: true, models: allowed, limit, remaining: used == null ? null : Math.max(0, limit - used), sharedCounter: count.shared });
  }

  if (request.method !== 'POST') return fail(405, 'METHOD', 'POST로 불러 주세요.');
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return fail(413, 'TOO_LARGE', '요청이 너무 커요.');
  let req;
  try { req = JSON.parse(raw); } catch { return fail(400, 'BAD_JSON', '요청 형식이 올바르지 않아요.'); }
  const model = String((req && req.model) || '').replace(/^models\//, '');
  if (!allowed.includes(model)) return fail(403, 'MODEL_NOT_ALLOWED', `이 서버에서는 ${allowed.join(', ')}만 쓸 수 있어요.`);
  const body = cleanBody(req.body);
  if (!body) return fail(400, 'BAD_BODY', '요청 내용이 비어 있어요.');

  let used;
  try { used = await count.incr(day); } catch { used = 0; } // 세기에 실패해도 서비스는 막지 않는다(Google 쪽 한도가 남는다)
  if (used > limit) return fail(429, 'DAILY_LIMIT', '오늘 쓸 수 있는 횟수를 다 썼어요. 내일 다시 쓰거나 내 API 키를 넣어 주세요.');

  let res;
  try {
    res = await fetchImpl(`${GOOGLE}${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (e) {
    return e && e.name === 'TimeoutError' ? fail(504, 'DEADLINE_EXCEEDED', 'Gemini 응답이 너무 늦어요.') : fail(502, 'UPSTREAM_UNREACHABLE', 'Gemini에 연결하지 못했어요.');
  }
  // Google의 상태 코드와 본문을 그대로 돌려준다. 확장이 같은 방식(503이면 다른 모델로 넘어가기 등)으로 처리한다.
  const text = await res.text();
  // 키가 잘못됐을 때 Google 메시지에 'API key'가 들어 있어, 확장이 '내 키가 틀렸다'로 오해하지 않게 서버 문제로 바꾼다
  if (res.status === 400 && /API key/i.test(text)) return fail(502, 'SERVER_KEY', '서버의 Gemini 키에 문제가 있어요. 제작자에게 알려 주세요.');
  if (res.status === 401 || res.status === 403) return fail(502, 'SERVER_KEY', '서버의 Gemini 키에 문제가 있어요. 제작자에게 알려 주세요.');
  return new Response(text, { status: res.status, headers: { 'content-type': 'application/json; charset=utf-8', ...CORS } });
}
