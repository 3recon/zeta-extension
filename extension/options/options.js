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
    .card[hidden] { display: none; }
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
    .status[data-tone="ok"] { color: ${t.success}; }
    .status[data-tone="error"] { color: ${t.danger}; }
  `;
  document.head.appendChild(style);

  const $ = (s) => document.querySelector(s);
  const state = { mode: 'demo', recallStyle: 'mix' };
  const HINT = {
    demo: 'API 키 없이 이 컴퓨터 안에서 찾아요. 감정은 확장에 들어 있는 작은 분류 모델이, 후보는 사전이 찾아요. 대화는 어디로도 전송되지 않아요.',
    claude: '새 AI 답변마다 Claude를 한 번 불러 후보 0~3개와 화자별 감정을 찾아요. API 사용료는 내 키로 청구돼요.',
  };

  const say = (sel, text, tone) => { const e = $(sel); e.textContent = text; e.dataset.tone = tone || ''; };

  const setMode = (mode) => {
    state.mode = mode;
    document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === mode)));
    $('[data-role="claude-box"]').hidden = mode !== 'claude';
    $('[data-role="mode-hint"]').textContent = HINT[mode];
    say('[data-role="save-status"]', '');
  };

  // 회상 문장 미리보기: 시연용 이야기의 장부(1턴 주막)
  const SAMPLE = {
    kind: 'item', name: '장부', turn: 1, quote: '"이, 이건 아무것도 아니에요"', reinject: '주모가 두려워하며 감추던 장부',
    summary: "'김 진사, 쌀 열 섬 외상'이 적힌 주막의 장부",
    appearances: [{ turn: 1, place: '주막', emotion: { emotion: 'fear', intensity: 2, speaker: '주모' } }],
    emotion: { emotion: 'fear', intensity: 2, speaker: '주모' },
  };
  const setRecall = (style) => {
    state.recallStyle = ZST.recall.STYLES.includes(style) ? style : 'mix';
    document.querySelectorAll('[data-recall]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.recall === state.recallStyle)));
    $('[data-role="recall-preview"]').textContent = `예) ${ZST.recall.build(SAMPLE, state.recallStyle).trim()}`;
    say('[data-role="save-status"]', '');
  };

  ZST.settings.MODELS.forEach((m) => $('#model').append(new Option(m.label, m.id)));

  async function load() {
    const s = await ZST.settings.get();
    $('#apiKey').value = s.apiKey;
    $('#model').value = s.model;
    $('#consent').checked = !!s.consent;
    setMode(s.mode);
    setRecall(s.recallStyle);
  }

  async function save() {
    const apiKey = $('#apiKey').value.trim();
    if (state.mode === 'claude') {
      if (!apiKey) return say('[data-role="save-status"]', 'API 키를 넣어 주세요.', 'error');
      if (!$('#consent').checked) return say('[data-role="save-status"]', '대화 전송에 동의해야 Claude API를 쓸 수 있어요.', 'error');
    }
    const consent = state.mode === 'claude' ? true : $('#consent').checked;
    const prev = await ZST.settings.get();
    await ZST.settings.set({
      mode: state.mode,
      apiKey,
      model: $('#model').value,
      consent,
      consentAt: consent ? prev.consentAt || new Date().toISOString() : null,
      recallStyle: state.recallStyle,
    });
    say('[data-role="save-status"]', state.mode === 'claude' ? '저장했어요. 다음 AI 답변부터 Claude로 찾아요.' : '저장했어요. 기본 모드(키 없이)로 찾아요.', 'ok');
  }

  async function test() {
    const apiKey = $('#apiKey').value.trim();
    if (!apiKey) return say('[data-role="test-status"]', 'API 키를 넣어 주세요.', 'error');
    $('#test').disabled = true;
    say('[data-role="test-status"]', '확인하는 중이에요…');
    try {
      const r = await ZST.llm.test({ apiKey, model: $('#model').value });
      say('[data-role="test-status"]', `연결됐어요 · ${r.name}`, 'ok');
    } catch (e) {
      say('[data-role="test-status"]', e.message || '연결에 실패했어요.', 'error');
    } finally {
      $('#test').disabled = false;
    }
  }

  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  document.querySelectorAll('[data-recall]').forEach((b) => b.addEventListener('click', () => setRecall(b.dataset.recall)));
  $('#save').addEventListener('click', save);
  $('#test').addEventListener('click', test);
  load();
})();
