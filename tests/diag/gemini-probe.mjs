// Gemini "서버가 바빠요"(500대 오류) 원인 진단 (D106).
// 확장과 똑같은 요청(지시문 + JSON 형식 + 긴 답변)을 여러 번 보내, 상태 코드·Google 메시지·걸린 시간·토큰 수를 표로 보여 준다.
// 비교용으로 "JSON 형식 없이", "짧은 입력", "다른 모델"도 같이 돌려, 무엇이 오류를 부르는지 가른다.
//
// 실행 (키는 환경 변수로만 받는다. 코드·파일·출력에 키를 남기지 않는다):
//   $env:GEMINI_API_KEY = '<내 키>'
//   node tests/diag/gemini-probe.mjs                      # 기본: gemini-flash-lite-latest, 변형마다 5번
//   node tests/diag/gemini-probe.mjs gemini-flash-lite-latest gemini-flash-latest 3
// 요청 1번에 Flash-Lite 기준 약 10원이 든다(기본 설정 전체 약 20번).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const KEY = process.env.GEMINI_API_KEY;
if (!KEY) {
  console.error('GEMINI_API_KEY 환경 변수에 키를 넣고 다시 실행해 주세요.');
  process.exit(1);
}
const args = process.argv.slice(2);
const N = /^\d+$/.test(args.at(-1) || '') ? Number(args.pop()) : 5;
const MODELS = args.length ? args : ['gemini-flash-lite-latest'];

// 확장 코드(llm.js·gemini.js)를 그대로 불러 같은 지시문·형식을 쓴다
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../extension/src/shared');
const ctx = vm.createContext({ ZST: { NARRATOR: '나레이션', EVENT_STATE: { ko: { open: '진행 중', resolved: '해결됨' } } }, console: { ...console, warn() {} }, fetch, setTimeout, clearTimeout, AbortController });
for (const f of ['llm.js', 'gemini.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
const { llm, gemini } = ctx.ZST;

const LONG_REPLY = [
  '새벽 두 시, 신사동 교차로. 순찰차의 경광등이 젖은 아스팔트 위로 붉고 푸른 빛을 번갈아 흩뿌렸다.',
  '한도윤 경위가 무전기를 내려놓으며 말했다. "용의자 차량, 방금 가로수길 쪽으로 꺾었습니다. 번호판은 가려져 있었고요."',
  '당신은 조수석 문을 열고 내렸다. 교차로 한복판에는 박살 난 오토바이와 흩어진 서류 봉투가 남아 있었다. 봉투 겉면에는 "강남서 내부 감사 — 대외비"라는 붉은 도장이 찍혀 있었다.',
  '"이거… 우리 서 문서잖아요." 도윤의 목소리가 낮게 떨렸다. 그는 봉투를 집어 들다 말고 주위를 둘러봤다. 건너편 편의점 CCTV가 정확히 이쪽을 비추고 있었다.',
  '그때 무전이 다시 울렸다. "여기 상황실. 방금 그 차량, 서장 관용차 번호와 일치한다는 조회 결과가 나왔다. 반복한다, 서장 관용차다."',
  '도윤이 천천히 고개를 돌려 당신을 봤다. "선배, 이건 그냥 뺑소니가 아니에요. 누가 감사 문서를 빼돌리다가 사고를 낸 겁니다. 그리고 그게 서장 차라면—"',
  '멀리서 사이렌 소리가 가까워졌다. 지원 순찰차가 아니라, 감찰계 차량의 낮은 사이렌이었다. 누군가 이미 이 일을 알고 먼저 움직이고 있었다.',
  '"문서, 어떻게 하실 거예요? 지금 넘기면 증거가 사라질 수도 있어요." 도윤이 봉투를 당신 쪽으로 내밀었다. 빗방울이 봉투 위로 떨어져 붉은 도장이 조금씩 번지기 시작했다.',
].join(' ');
const memory = Array.from({ length: 20 }, (_, i) => ({ name: `지난 사건 ${i + 1}`, summary: '순찰 중 벌어진 일과 그 결과를 한두 문장으로 적은 요약입니다.', place: i % 2 ? '강남경찰서' : '신사동 교차로', turn: i * 3 + 1, state: 'resolved' }));
const quests = [{ id: 'q1', status: 'active', title: '사라진 감사 문서', materials: ['지난 사건 3', '지난 사건 7'], conds: [{ text: '감사 문서의 행방을 찾는다', done: false }, { text: '문서를 빼돌린 사람을 밝힌다', done: false }] }];
const fullInput = { segments: [{ speaker: '나레이션', text: LONG_REPLY }], userText: '도윤과 함께 사고 현장을 살펴본다. 흩어진 서류를 확인한다.', memory, place: '신사동 교차로', quests, questWait: 0 };
const shortInput = { segments: [{ speaker: '나레이션', text: LONG_REPLY.slice(0, 200) }], userText: '현장을 본다.', memory: [], place: '신사동 교차로', quests: [], questWait: 0 };

const body = (input, { schema = true } = {}) => ({
  systemInstruction: { parts: [{ text: llm.SYSTEM }] },
  contents: [{ role: 'user', parts: [{ text: llm.userContent(input) }] }],
  generationConfig: { responseMimeType: 'application/json', ...(schema ? { responseSchema: gemini.SCHEMA } : {}), maxOutputTokens: gemini.MAX_OUTPUT },
});
const API = 'https://generativelanguage.googleapis.com/v1beta/models/';
const headers = { 'content-type': 'application/json', 'x-goog-api-key': KEY };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function once(model, b) {
  const t0 = Date.now();
  try {
    const res = await fetch(`${API}${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers, body: JSON.stringify(b), signal: AbortSignal.timeout(120000) });
    const ms = Date.now() - t0;
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return { http: res.status, gstatus: (j.error || {}).status || '', msg: ((j.error || {}).message || '').slice(0, 120), ms };
    const c = (j.candidates || [])[0] || {};
    const u = j.usageMetadata || {};
    let json = 'ok';
    try { JSON.parse(((c.content || {}).parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('')); } catch { json = '깨짐'; }
    return { http: 200, finish: c.finishReason || '(없음)', json, ms, inTok: u.promptTokenCount, outTok: u.candidatesTokenCount, thinkTok: u.thoughtsTokenCount || 0, version: j.modelVersion };
  } catch (e) {
    return { http: 'ERR', msg: e.name === 'TimeoutError' ? '120초 안에 응답 없음' : String(e.message || e), ms: Date.now() - t0 };
  }
}

const variants = [
  ['확장과 같은 요청', fullInput, {}],
  ['JSON 형식 없이', fullInput, { schema: false }],
  ['짧은 입력', shortInput, {}],
];

const summary = [];
for (const model of MODELS) {
  const info = await fetch(`${API}${encodeURIComponent(model)}`, { headers }).then((r) => r.json()).catch(() => ({}));
  console.log(`\n=== ${model} → ${info.name || '(조회 실패)'} ${info.version ? 'v' + info.version : ''} ${info.error ? info.error.status + ': ' + info.error.message : ''}`);
  for (const [label, input, opt] of variants) {
    const rows = [];
    for (let i = 0; i < N; i++) {
      const r = await once(model, body(input, opt));
      rows.push(r);
      console.log(`  [${label}] ${i + 1}/${N}`, JSON.stringify(r));
      await sleep(1000);
    }
    const ok = rows.filter((r) => r.http === 200 && r.finish === 'STOP' && r.json === 'ok').length;
    const s5 = rows.filter((r) => typeof r.http === 'number' && r.http >= 500);
    summary.push({
      모델: model, 요청: label, 성공: `${ok}/${N}`,
      '500대': s5.length ? `${s5.length} (${[...new Set(s5.map((r) => `${r.http} ${r.gstatus}`))].join(', ')})` : 0,
      잘림: rows.filter((r) => r.finish === 'MAX_TOKENS').length,
      '평균 ms': Math.round(rows.reduce((a, r) => a + r.ms, 0) / rows.length),
      '최대 ms': Math.max(...rows.map((r) => r.ms)),
    });
  }
}
console.log('\n요약');
console.table(summary);
