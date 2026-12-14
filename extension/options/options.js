// 옵션 화면 (D24): 추출 방식, API 키, 모델, 전송 동의. 디자인은 제타 토큰(ZST.theme.tokens)만 쓴다.
(() => {
  const t = ZST.theme.tokens;
  const style = document.createElement('style');
  style.textContent = `
    *, *::before, *::after { box-sizing: border-box; }
    html, body { margin: 0; background: ${t.bg}; color: ${t.text}; }
    body { font: 400 14px/1.6 ${t.font}; letter-spacing: -0.01em; }
    .wrap { max-width: 560px; margin: 0 auto; padding: 48px 20px 80px; display: flex; flex-direction: column; gap: 16px; }
    h1 { margin: 0; font-size: 20px; font-weight: 600; }
    h2 { margin: 0 0 12px; font-size: 15px; font-weight: 600; }
    .sub { margin: 6px 0 0; color: ${t.text3}; font-size: 14px; }
    .card { background: ${t.surface}; border: 1px solid ${t.line}; border-radius: ${t.radiusLg}; padding: 20px; }
    .card[hidden], .field[hidden], .consent[hidden] { display: none; }
    .seg { display: inline-flex; gap: 4px; padding: 4px; background: ${t.bg}; border-radius: ${t.radiusPill}; }
    .seg-btn {
      all: unset; cursor: pointer; height: 36px; padding: 0 16px; border-radius: ${t.radiusPill};
      font: 500 14px/36px ${t.font}; color: ${t.text2};
    }
    .seg-btn[aria-checked="true"] { background: ${t.primary}; color: #fff; }
    .seg-btn:focus-visible, .btn:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid ${t.accent}; outline-offset: 2px; }
    .hint { display: block; margin: 8px 0 0; color: ${t.text3}; font-size: 12px; word-break: keep-all; }
    .field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 16px; }
    .label { font-size: 12px; font-weight: 500; color: ${t.text2}; }
    input[type="password"], input[type="text"], select {
      height: 44px; padding: 0 14px; border: 1px solid ${t.line}; border-radius: ${t.radiusMd};
      background: ${t.elevated}; color: ${t.text}; font: 400 14px ${t.font};
    }
    select {
      appearance: none; cursor: pointer; padding-right: 40px;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%23ffffffb3' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
      background-repeat: no-repeat; background-position: right 14px center;
    }
    .consent { padding: 14px; border-radius: ${t.radiusMd}; background: ${t.accentSoft}; }
    .consent-text { margin: 0 0 10px; font-size: 12px; color: ${t.text2}; word-break: keep-all; }
    .consent-text strong { color: ${t.text}; font-weight: 600; }
    .check { display: flex; gap: 8px; align-items: flex-start; cursor: pointer; font-size: 14px; }
    .check input { width: 16px; height: 16px; margin: 3px 0 0; accent-color: ${t.primary}; }
    .row { display: flex; align-items: center; gap: 12px; margin-top: 16px; }
    .actions { display: flex; align-items: center; justify-content: flex-end; gap: 12px; }
    .btn { all: unset; cursor: pointer; height: 44px; padding: 0 20px; border-radius: ${t.radiusPill}; font: 600 14px/44px ${t.font}; }
    .btn.primary { background: ${t.primary}; color: #fff; }
    .btn.ghost { background: ${t.elevated}; color: ${t.text}; }
    .btn[disabled] { opacity: .5; cursor: default; }
    .preview { margin: 12px 0 0; padding: 12px 14px; border-radius: ${t.radiusMd}; background: ${t.elevated}; font-size: 13px; color: ${t.text}; word-break: keep-all; }
    .status { font-size: 12px; color: ${t.text3}; word-break: keep-all; }
    .usage-note { margin: 0 0 12px; }
    .usage-rate { margin: 0 0 8px; font-size: 13px; color: ${t.text2}; }
    .usage-rate b { color: ${t.accentText}; font-weight: 600; }
    .usage { width: 100%; border-collapse: collapse; font-size: 13px; }
    .usage td { padding: 6px 0; border-bottom: 1px solid ${t.line}; color: ${t.text2}; }
    .usage td:last-child { text-align: right; color: ${t.text}; font-variant-numeric: tabular-nums; }
    .usage tr.zero td { color: ${t.text3}; }
    .status[data-tone="ok"] { color: ${t.success}; }
    .status[data-tone="error"] { color: ${t.danger}; }
  `;
  document.head.appendChild(style);

  const $ = (s) => document.querySelector(s);
  // keys·models: 방식별로 따로 기억해, Claude와 Gemini를 오가도 입력한 키가 지워지지 않는다(D82)
  // relay(제작자 서버, D109): 키 칸에는 접속 코드가 들어간다
  const state = { mode: 'demo', recallStyle: 'mix', keys: { claude: '', gemini: '', relay: '' }, models: { claude: '', gemini: '', relay: '' }, relayUrl: '', consentFor: null, consent: false };
  const HINT = {
    demo: 'API 키 없이 이 컴퓨터 안에서 찾아요. 사건과 감정은 내장 사전이 찾아요. 대화는 어디로도 전송되지 않아요.',
    claude: '새 AI 답변마다 Claude를 한 번 불러 사건 기록·감정·퀘스트 발행·진행 판정을 함께 받아요. API 사용료는 내 키로 청구돼요.',
    gemini: '새 AI 답변마다 Gemini를 한 번 불러 사건 기록·감정·퀘스트 발행·진행 판정을 함께 받아요. 무료 등급은 호출 수 제한이 있고, 그 밖의 사용료는 내 키로 청구돼요.',
    relay: '설치하면 바로 이 방식으로 켜져 있어요. 제작자가 체험용으로 열어 둔 서버가 Gemini를 대신 불러서, 내 API 키 없이 실제 대화로 기록해요. 하루 사용 횟수에 한도가 있어요.',
  };
  const PROVIDER_UI = {
    claude: { title: 'Claude API', placeholder: 'sk-ant-로 시작하는 키', where: 'console.anthropic.com의 API Keys에서 만들 수 있어요.', company: 'Anthropic' },
    gemini: { title: 'Gemini API', placeholder: 'AIza로 시작하는 키', where: 'aistudio.google.com의 Get API key에서 만들 수 있어요. 무료 등급으로 보낸 내용은 Google이 서비스 개선에 쓸 수 있어요.', company: 'Google' },
    relay: {
      title: '제작자 서버', keyLabel: '접속 코드 (선택)', placeholder: '비워 두면 돼요',
      where: '지금은 코드 없이 쓸 수 있어요. 하루 한도를 다 쓰면 Claude·Gemini API에 내 키를 넣어 쓸 수 있어요.',
      store: '접속 코드는 이 브라우저의 확장 저장소(chrome.storage.local)에만 저장돼요.',
      company: '제작자의 중계 서버(Vercel)를 거쳐 Google', extra: ' 중계 서버는 내용을 저장하지 않고 넘기기만 해요.',
    },
  };
  const KEY_STORE = '키는 이 브라우저의 확장 저장소(chrome.storage.local)에만 저장돼요. 코드나 다른 곳으로 보내지 않아요.';
  const isLlm = (m) => m === 'claude' || m === 'gemini' || m === 'relay';
  const modelList = (p) => (p === 'gemini' ? state.geminiModels || ZST.settings.GEMINI_MODELS
    : p === 'relay' ? state.relayModels || ZST.settings.GEMINI_MODELS : ZST.settings.MODELS);

  const say = (sel, text, tone) => { const e = $(sel); e.textContent = text; e.dataset.tone = tone || ''; };

  // 지금 보이는 키·모델·동의 칸 값을 state에 담는다
  const stash = () => {
    if (!isLlm(state.mode)) return;
    state.keys[state.mode] = $('#apiKey').value.trim();
    state.models[state.mode] = $('#model').value;
    if (state.mode === 'relay') state.relayUrl = $('#relayUrl').value.trim();
    if ($('#consent').checked) state.consentFor = state.mode;
    else if (state.consentFor === state.mode) state.consentFor = null;
  };
  const fillModels = (p) => {
    const sel = $('#model');
    const list = modelList(p).slice();
    const want = state.models[p];
    if (want && !list.some((m) => m.id === want)) list.unshift({ id: want, label: want });
    sel.replaceChildren(...list.map((m) => new Option(m.label, m.id)));
    sel.value = want || list[0].id;
  };
  const setMode = (mode) => {
    stash();
    state.mode = mode;
    if (isLlm(mode)) {
      const ui = PROVIDER_UI[mode];
      $('#llm-title').textContent = ui.title;
      $('[data-role="key-label"]').textContent = ui.keyLabel || 'API 키';
      $('[data-role="key-store"]').textContent = ui.store || KEY_STORE;
      $('[data-role="relay-url-field"]').hidden = mode !== 'relay';
      $('#relayUrl').value = state.relayUrl;
      $('#apiKey').placeholder = ui.placeholder;
      $('#apiKey').value = state.keys[mode];
      $('[data-role="key-where"]').textContent = ui.where;
      fillModels(mode);
      $('#consent').checked = state.consentFor === mode;
      $('.consent').hidden = mode === 'relay'; // 제작자 서버는 동의 없이 바로 쓴다(D111)
      const ct = $('[data-role="consent-text"]');
      ct.replaceChildren(`${ui.title}를 쓰면 새 AI 답변이 끝날 때마다 `, Object.assign(document.createElement('strong'), { textContent: '그 답변과 직전 내 메시지' }),
        `, 타임라인에 기록된 사건 이름과 열린 퀘스트가 ${ui.company}로 전송돼요.${ui.extra || ''} 기본 모드에서는 아무것도 전송하지 않아요.`);
      say('[data-role="test-status"]', '');
    }
    document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === mode)));
    $('[data-role="llm-box"]').hidden = !isLlm(mode);
    $('[data-role="mode-hint"]').textContent = HINT[mode];
    say('[data-role="save-status"]', '');
  };

  // 회상 문장 미리보기: 시연용 이야기의 '장부 감추기'(1턴 주막)
  const SAMPLE = {
    kind: 'event', name: '장부 감추기', turn: 1, place: '주막', quote: '주모가 "이, 이건 아무것도 아니에요" 하며 장부를 치마폭에 감춘다.', reinject: '주모가 두려워하며 장부를 치마폭에 감췄던 일',
    summary: '주모가 장부를 황급히 치마폭에 감췄다',
    appearances: [{ turn: 1, place: '주막', emotion: { emotion: 'fear', intensity: 2, speaker: '주모' } }],
    emotion: { emotion: 'fear', intensity: 2, speaker: '주모' },
  };
  const setRecall = (style) => {
    state.recallStyle = ZST.recall.STYLES.includes(style) ? style : 'mix';
    document.querySelectorAll('[data-recall]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.recall === state.recallStyle)));
    $('[data-role="recall-preview"]').textContent = `예) ${ZST.recall.build(SAMPLE, state.recallStyle).trim()}`;
    say('[data-role="save-status"]', '');
  };

  async function load() {
    const s = await ZST.settings.get();
    state.keys = { claude: s.apiKey, gemini: s.geminiKey, relay: s.relayCode };
    state.models = { claude: s.model, gemini: s.geminiModel, relay: s.relayModel };
    state.relayUrl = s.relayUrl || ZST.settings.RELAY_URL;
    state.consentFor = s.consent ? s.consentFor || 'claude' : null;
    state.mode = 'demo';
    setMode(s.mode);
    setRecall(s.recallStyle);
  }

  async function save() {
    stash();
    const m = state.mode;
    if (isLlm(m)) {
      if (m === 'relay' && !/^https:\/\//.test(state.relayUrl)) return say('[data-role="save-status"]', '서버 주소를 https://로 시작하게 넣어 주세요.', 'error');
      if (m !== 'relay' && !state.keys[m]) return say('[data-role="save-status"]', 'API 키를 넣어 주세요.', 'error');
      if (m !== 'relay' && state.consentFor !== m) return say('[data-role="save-status"]', `대화 전송에 동의해야 ${PROVIDER_UI[m].title}를 쓸 수 있어요.`, 'error');
    }
    const consent = !!state.consentFor;
    const prev = await ZST.settings.get();
    const sameConsent = consent && prev.consent && (prev.consentFor || 'claude') === state.consentFor;
    await ZST.settings.set({
      mode: m,
      apiKey: state.keys.claude,
      model: state.models.claude || ZST.settings.MODELS[0].id,
      geminiKey: state.keys.gemini,
      geminiModel: state.models.gemini || ZST.settings.GEMINI_MODELS[0].id,
      relayUrl: state.relayUrl,
      relayCode: state.keys.relay,
      relayModel: state.models.relay || ZST.settings.GEMINI_MODELS[0].id,
      consent,
      consentFor: state.consentFor,
      consentAt: consent ? (sameConsent && prev.consentAt) || new Date().toISOString() : null,
      recallStyle: state.recallStyle,
    });
    const name = isLlm(m) ? ZST.settings.PROVIDERS[m].name : '';
    say('[data-role="save-status"]', name ? `저장했어요. 다음 AI 답변부터 ${name}로 찾아요.` : '저장했어요. 기본 모드(키 없이)로 찾아요.', 'ok');
  }

  async function test() {
    const apiKey = $('#apiKey').value.trim();
    const p = state.mode;
    if (!apiKey && p !== 'relay') return say('[data-role="test-status"]', 'API 키를 넣어 주세요.', 'error');
    $('#test').disabled = true;
    say('[data-role="test-status"]', '확인하는 중이에요…');
    try {
      if (p === 'relay') {
        const r = await ZST.gemini.test({ relay: { url: $('#relayUrl').value.trim(), code: apiKey }, model: $('#model').value });
        // 서버가 허용한 모델로 선택 칸을 다시 채운다
        if (r.models.length) {
          state.models.relay = r.models.includes($('#model').value) ? $('#model').value : r.models[0];
          state.relayModels = r.models.map((id) => ZST.settings.GEMINI_MODELS.find((d) => d.id === id) || { id, label: id });
          fillModels('relay');
        }
        say('[data-role="test-status"]', `연결됐어요 · ${r.name}`, 'ok');
        return;
      }
      const client = p === 'gemini' ? ZST.gemini : ZST.llm;
      const r = await client.test({ apiKey, model: $('#model').value });
      if (p === 'gemini') {
        // 이 키로 쓸 수 있는 모델로 선택 칸을 다시 채운다(목록을 못 받아도 연결 확인은 성공)
        const list = await ZST.gemini.listModels({ apiKey }).catch(() => []);
        if (list.length) {
          state.models.gemini = $('#model').value;
          state.geminiModels = [...ZST.settings.GEMINI_MODELS, ...list.filter((m) => !ZST.settings.GEMINI_MODELS.some((d) => d.id === m.id))];
          fillModels('gemini');
        }
      }
      say('[data-role="test-status"]', `연결됐어요 · ${r.name}`, 'ok');
    } catch (e) {
      say('[data-role="test-status"]', e.message || '연결에 실패했어요.', 'error');
    } finally {
      $('#test').disabled = false;
    }
  }

  // FR-19 사용 기록: 요약·내보내기·지우기
  async function renderUsage() {
    const u = await ZST.usage.read();
    const sum = ZST.usage.summary(u);
    const since = new Date(sum.since);
    const rate = $('[data-role="usage-rate"]');
    rate.replaceChildren();
    const b = document.createElement('b');
    b.textContent = sum.rate == null ? '기록 유지율 아직 없음' : `기록 유지율 ${sum.rate}%`;
    rate.append(b, ` · 채팅에 넣기 ${sum.recall}번 · ${since.getMonth() + 1}월 ${since.getDate()}일부터`);
    $('[data-role="usage-rows"]').replaceChildren(...sum.rows.map((r) => {
      const tr = document.createElement('tr');
      if (!r.n) tr.className = 'zero';
      const a = document.createElement('td'); a.textContent = r.label;
      const c = document.createElement('td'); c.textContent = String(r.n);
      tr.append(a, c);
      return tr;
    }));
  }
  async function exportUsage() {
    const u = await ZST.usage.read();
    const out = { app: 'zeta-story-timeline', version: chrome.runtime.getManifest().version, exportedAt: new Date().toISOString(), labels: ZST.usage.LABELS, ...u };
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `zeta-story-timeline-usage-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    say('[data-role="usage-status"]', '내보냈어요.', 'ok');
  }
  async function resetUsage() {
    if (!window.confirm('사용 기록을 모두 지울까요? 되돌릴 수 없어요.')) return;
    await ZST.usage.reset();
    await renderUsage();
    say('[data-role="usage-status"]', '기록을 지웠어요.', 'ok');
  }
  $('#usage-export').addEventListener('click', exportUsage);
  $('#usage-reset').addEventListener('click', resetUsage);
  chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch[ZST.usage.KEY]) renderUsage(); });
  renderUsage();

  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  document.querySelectorAll('[data-recall]').forEach((b) => b.addEventListener('click', () => setRecall(b.dataset.recall)));
  $('#save').addEventListener('click', save);
  $('#test').addEventListener('click', test);
  load();
})();
