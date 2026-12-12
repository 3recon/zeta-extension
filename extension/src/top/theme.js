// 제타 디자인 토큰 (2026-12-11 zeta-ai.io 실측). 사용자에게 보이는 UI는 모두 이 값만 쓴다.
// 근거와 쓰임: docs/decisions/202612110113(M0결과와M1설계).html D7
ZST.theme = (() => {
  const t = Object.freeze({
    font: '"Pretendard Variable", "Pretendard JP Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    bg: '#151516',
    surface: '#212122',
    elevated: '#3e3e41',
    primary: '#6728ff',
    accent: '#7c67ff',
    accentText: '#a799ff',
    accentSoft: 'rgba(124, 103, 255, 0.15)',
    danger: '#f04438',
    success: '#34d399',
    text: '#ffffff',
    text2: 'rgba(255, 255, 255, 0.7)',
    text3: 'rgba(255, 255, 255, 0.5)',
    muted: '#595b63',
    line: 'rgba(255, 255, 255, 0.05)',
    radiusSm: '6px',
    radiusMd: '12px',
    radiusLg: '16px',
    radiusPill: '9999px',
    ease: 'cubic-bezier(.4, 0, .2, 1)',
  });

  const css = `
    :host { all: initial; }
    *, *::before, *::after { box-sizing: border-box; }
    .panel {
      position: fixed; top: 12px; bottom: 12px; width: 280px;
      display: flex; flex-direction: column;
      background: ${t.surface}; color: ${t.text};
      border: 1px solid ${t.line}; border-radius: ${t.radiusLg};
      font: 400 14px/1.5 ${t.font}; letter-spacing: -0.01em;
      overflow: hidden; pointer-events: auto;
      transition: opacity .15s ${t.ease};
      container-type: inline-size;
    }
    .panel[hidden] { display: none; }
    .head {
      flex: none; height: 52px; padding: 0 12px 0 16px;
      display: flex; align-items: center; gap: 8px;
      border-bottom: 1px solid ${t.line};
    }
    .title { flex: 1; min-width: 0; font-size: 15px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .chip {
      flex: none; height: 24px; padding: 0 10px; border-radius: ${t.radiusPill};
      display: inline-flex; align-items: center; gap: 6px;
      background: ${t.elevated}; color: ${t.text2};
      font-size: 12px; font-weight: 500; white-space: nowrap;
    }
    .chip.count { background: ${t.accentSoft}; color: ${t.accentText}; }
    .dot { width: 6px; height: 6px; border-radius: 50%; background: ${t.text3}; }
    .chip[data-state="connected"] .dot { background: ${t.success}; }
    .chip[data-state="error"] .dot { background: ${t.danger}; }
    .chip[data-state="connecting"] .dot { animation: pulse 1.2s ${t.ease} infinite; }
    @keyframes pulse { 50% { opacity: .3; } }
    .body { flex: 1; min-height: 0; overflow-y: auto; padding: 16px; }
    .empty {
      height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center;
      gap: 8px; text-align: center; padding: 0 8px;
    }
    .empty-icon {
      width: 40px; height: 40px; border-radius: ${t.radiusMd};
      display: grid; place-items: center; background: ${t.accentSoft}; color: ${t.accentText};
    }
    .empty-title { font-size: 14px; font-weight: 500; color: ${t.text2}; word-break: keep-all; }
    .empty-desc { font-size: 12px; color: ${t.text3}; word-break: keep-all; }
    .foot {
      flex: none; padding: 10px 16px; border-top: 1px solid ${t.line};
      font-size: 10px; font-weight: 500; color: ${t.muted};
      word-break: keep-all;
    }
    .foot-row { display: flex; align-items: center; gap: 8px; }
    .extract { flex: 1; min-width: 0; }
    .extract[data-state="error"] { color: ${t.danger}; }
    .extract[data-state="running"] { color: ${t.text3}; }
    .link {
      all: unset; cursor: pointer; flex: none;
      font: 500 12px/1 ${t.font}; color: ${t.accentText};
      padding: 6px 10px; border-radius: ${t.radiusPill};
    }
    .link:hover { background: ${t.accentSoft}; }
    .link:focus-visible { outline: 2px solid ${t.accent}; outline-offset: 1px; }
    .list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
    .list[hidden], .empty[hidden], [hidden] { display: none !important; }
    button { font-family: ${t.font}; }
    .ico-s { display: inline-grid; place-items: center; }
    .ico-s svg { width: 11px; height: 11px; }

    /* 버튼 */
    .btn {
      all: unset; cursor: pointer; box-sizing: border-box;
      height: 32px; padding: 0 14px; border-radius: ${t.radiusPill};
      display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      font: 600 13px/1 ${t.font}; background: ${t.elevated}; color: ${t.text}; white-space: nowrap;
      transition: filter .15s ${t.ease};
    }
    .btn:hover { filter: brightness(1.15); }
    .btn:focus-visible { outline: 2px solid ${t.accent}; outline-offset: 2px; }
    .btn.primary { background: ${t.primary}; }
    .btn.ghost { background: transparent; color: ${t.text3}; }
    .btn.sm { height: 28px; padding: 0 12px; font-size: 12px; }
    .x {
      all: unset; cursor: pointer; flex: none; width: 22px; height: 22px; border-radius: ${t.radiusPill};
      display: grid; place-items: center; color: ${t.text3};
    }
    .x:hover { background: ${t.elevated}; color: ${t.text}; }
    .x:focus-visible { outline: 2px solid ${t.accent}; }

    /* 탭 */
    .tabs { flex: none; display: flex; gap: 6px; padding: 10px 12px; border-bottom: 1px solid ${t.line}; }
    .tab {
      all: unset; cursor: pointer; height: 30px; padding: 0 14px; border-radius: ${t.radiusPill};
      display: inline-flex; align-items: center; gap: 6px;
      font: 600 13px/1 ${t.font}; color: ${t.text3};
    }
    .tab:hover { color: ${t.text2}; }
    .tab.on { background: ${t.primary}; color: ${t.text}; }
    .tab:focus-visible { outline: 2px solid ${t.accent}; outline-offset: 1px; }
    .tab .n { font-size: 11px; opacity: .8; }
    .body[data-tab] { padding: 14px 14px 20px; }
    .body::-webkit-scrollbar { width: 6px; }
    .body::-webkit-scrollbar-thumb { background: ${t.elevated}; border-radius: 3px; }

    /* 감정·상태 칩 */
    .emo-chip {
      height: 20px; padding: 0 8px; border-radius: ${t.radiusPill};
      display: inline-flex; align-items: center; gap: 4px; flex: none;
      font-size: 11px; font-weight: 600; color: var(--emo);
      background: color-mix(in srgb, var(--emo) 14%, transparent);
    }
    .emo-chip::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: var(--emo); }
    .st {
      height: 20px; padding: 0 8px; border-radius: ${t.radiusPill}; flex: none;
      display: inline-flex; align-items: center; font-size: 11px; font-weight: 600;
      background: ${t.elevated}; color: ${t.text2};
    }
    .st-open { background: rgba(245, 154, 76, .14); color: #f8b77a; }
    .st-quest { background: ${t.accentSoft}; color: ${t.accentText}; }
    .st-resolved { background: rgba(52, 211, 153, .12); color: ${t.success}; }
    .itemchip, .evchip {
      all: unset; cursor: pointer; box-sizing: border-box; max-width: 100%;
      height: 20px; padding: 0 8px; border-radius: ${t.radiusSm};
      display: inline-flex; align-items: center; gap: 4px;
      font: 500 11px/1 ${t.font}; background: ${t.elevated}; color: ${t.text2};
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .itemchip:hover, .evchip:hover { color: ${t.text}; filter: brightness(1.15); }
    .itemchip:focus-visible, .evchip:focus-visible { outline: 2px solid ${t.accent}; }

    /* 사건 노선도 (FR-22) */
    .filter { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 2px 12px; font-size: 12px; color: ${t.text3}; }
    .toggle {
      all: unset; cursor: pointer; flex: none; height: 24px; padding: 0 10px; border-radius: ${t.radiusPill};
      font: 500 12px/24px ${t.font}; background: ${t.elevated}; color: ${t.text2};
    }
    .toggle.on { background: ${t.accentSoft}; color: ${t.accentText}; }
    .toggle:focus-visible { outline: 2px solid ${t.accent}; }
    .line { position: relative; list-style: none; margin: 0; padding: 0 0 0 22px; }
    .line::before { content: ""; position: absolute; left: 7px; top: 8px; bottom: 8px; width: 2px; background: ${t.elevated}; border-radius: 1px; }
    .stop { position: relative; padding-bottom: 16px; }
    .stop:last-child { padding-bottom: 0; }
    .pin {
      position: absolute; left: -22px; top: 3px; width: 16px; height: 16px; border-radius: 50%;
      background: ${t.surface}; border: 2px solid ${t.muted};
    }
    .stop.done .pin { border-color: ${t.success}; }
    .stop.cur .pin { border-color: ${t.accent}; background: ${t.accent}; box-shadow: 0 0 0 4px ${t.accentSoft}; }
    .place { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; font-size: 13px; font-weight: 600; }
    .place-name.inherited { color: ${t.text3}; font-weight: 500; }
    .place .turn { font-size: 11px; font-weight: 500; color: ${t.text3}; }
    .place .here { font-size: 11px; font-weight: 600; color: ${t.accentText}; }
    .ev {
      margin-top: 6px; padding: 9px 10px; border-radius: 10px;
      background: ${t.bg}; border: 1px solid ${t.line}; border-left: 3px solid var(--emo, ${t.muted});
    }
    .ev-name { font-size: 11px; font-weight: 600; color: ${t.text3}; }
    .ev-text { font-size: 13px; color: ${t.text}; word-break: keep-all; margin-top: 2px; }
    .meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
    .empty-note { font-size: 12px; color: ${t.muted}; padding: 10px 2px; word-break: keep-all; }

    /* 물품 도감 (FR-23) */
    .dex-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin: 0 2px 12px; }
    .dex-head b { font-size: 13px; font-weight: 600; flex: none; }
    .dex-head span { font-size: 12px; color: ${t.text3}; text-align: right; word-break: keep-all; }
    .mem { background: ${t.bg}; border: 1px solid ${t.line}; border-radius: ${t.radiusMd}; padding: 12px; margin-bottom: 10px; }
    .mem.complete { border-color: rgba(52, 211, 153, .35); }
    .mem-top { display: flex; gap: 10px; align-items: center; min-width: 0; }
    .ico { flex: none; width: 36px; height: 36px; border-radius: 10px; display: grid; place-items: center; background: ${t.accentSoft}; color: ${t.accentText}; }
    .ico svg { width: 18px; height: 18px; }
    .mem-text { min-width: 0; }
    .nm { font-size: 14px; font-weight: 600; }
    .ctx { font-size: 12px; color: ${t.text3}; word-break: keep-all; }
    .quote {
      margin-top: 10px; padding: 8px 10px; border-radius: 8px; background: ${t.surface};
      font-size: 12px; color: ${t.text2}; word-break: keep-all;
    }
    .quote::before { content: "“"; }
    .quote::after { content: "”"; }
    .flow { display: flex; align-items: center; gap: 4px; margin-top: 10px; flex-wrap: wrap; }
    .step { display: inline-flex; align-items: center; gap: 4px; }
    .step-turn, .arrow { color: ${t.muted}; font-size: 11px; }
    .complete-tag { margin-left: auto; font-size: 11px; font-weight: 600; color: ${t.success}; }
    .links { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 10px; }
    .links-label { font-size: 11px; color: ${t.text3}; }
    .mem.locked {
      display: flex; align-items: center; gap: 10px; color: ${t.muted};
      border: 1px dashed rgba(255, 255, 255, .1); background: transparent;
    }
    .mem.locked .ico { background: ${t.surface}; color: ${t.muted}; }
    .locked-text { font-size: 12px; word-break: keep-all; }
    /* 회상 넣기 (FR-06, FR-15) */
    .ev-head, .nm-row { display: flex; align-items: center; gap: 6px; justify-content: space-between; min-width: 0; }
    .ev-head .ev-name, .nm-row .nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .recall-btn {
      all: unset; flex: none; cursor: pointer; height: 22px; padding: 0 8px; border-radius: ${t.radiusPill};
      display: inline-flex; align-items: center; gap: 4px;
      background: ${t.accentSoft}; color: ${t.accent}; font: 600 11px/1 ${t.font};
      opacity: .55; transition: opacity .15s ${t.ease}, filter .15s ${t.ease};
    }
    .ev:hover .recall-btn, .mem:hover .recall-btn, .recall-btn:focus-visible { opacity: 1; }
    .recall-btn:hover { filter: brightness(1.2); }
    .recall-btn:focus-visible { outline: 2px solid ${t.accent}; outline-offset: 1px; }
    .ev[draggable="true"], .mem[draggable="true"] { cursor: grab; }
    .dragging { opacity: .5; }
    .hot { box-shadow: 0 0 0 2px ${t.accent}; transition: box-shadow .15s ${t.ease}; }
    .toast {
      position: absolute; left: 12px; right: 12px; bottom: 44px; padding: 10px 12px; border-radius: ${t.radiusMd};
      background: ${t.elevated}; color: ${t.text}; font: 500 12px/1.4 ${t.font}; text-align: center;
      box-shadow: 0 8px 24px rgba(0,0,0,.45); opacity: 0; transform: translateY(6px); pointer-events: none;
      transition: opacity .2s ${t.ease}, transform .2s ${t.ease}; word-break: keep-all;
    }
    .toast.on { opacity: 1; transform: none; }
    .toast[data-tone="error"] { color: ${t.danger}; }
    @container (max-width: 250px) { .recall-btn { padding: 0 6px; } }
    .flash { animation: flash ${1.6}s ${t.ease}; }
    @keyframes flash {
      0%, 60% { box-shadow: 0 0 0 2px ${t.accent}; }
      100% { box-shadow: 0 0 0 2px transparent; }
    }

    /* 새 기억 후보 (FR-03) */
    .cand {
      padding: 12px; border-radius: ${t.radiusMd}; cursor: pointer;
      background: ${t.bg}; border: 1px dashed rgba(255, 255, 255, .1);
      border-left: 3px solid var(--emo);
      opacity: .6; transition: opacity .15s ${t.ease};
    }
    .cand:hover, .cand:focus-visible { opacity: .95; outline: none; }
    .cand:focus-visible { box-shadow: 0 0 0 2px ${t.accent}; }
    .cand-top { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .kind {
      flex: none; height: 20px; padding: 0 8px; border-radius: ${t.radiusPill};
      display: inline-flex; align-items: center;
      background: ${t.elevated}; color: ${t.text2}; font-size: 10px; font-weight: 500;
    }
    .name { flex: 1; min-width: 0; font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .turn { flex: none; font-size: 10px; color: ${t.text3}; }
    .emo { display: flex; align-items: center; gap: 6px; margin-top: 6px; font-size: 12px; color: ${t.text2}; }
    .emo-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--emo); }
    .emo-who { color: ${t.text3}; }
    .summary {
      margin-top: 4px; font-size: 12px; color: ${t.text3}; word-break: keep-all;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    }
    .cand-foot { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-top: 8px; }
    .expire { font-size: 10px; color: ${t.muted}; }

    /* 기억하기 확인 카드 (FR-04) */
    .draft {
      margin-bottom: 12px; padding: 12px; border-radius: ${t.radiusMd};
      background: linear-gradient(160deg, rgba(103, 40, 255, .2), rgba(103, 40, 255, .04) 60%), ${t.bg};
      border: 1px solid rgba(124, 103, 255, .35);
      display: flex; flex-direction: column; gap: 10px;
    }
    .draft-head { display: flex; align-items: center; justify-content: space-between; }
    .draft-title { font-size: 13px; font-weight: 600; color: ${t.accentText}; }
    .draft-src { font-size: 12px; color: ${t.text3}; word-break: keep-all; }
    .draft-loading { font-size: 12px; color: ${t.text2}; animation: pulse 1.2s ${t.ease} infinite; }
    .draft-err { font-size: 12px; color: ${t.danger}; word-break: keep-all; }
    .field { display: flex; flex-direction: column; gap: 4px; font-size: 11px; font-weight: 500; color: ${t.text3}; }
    .field input, .field textarea, .field select {
      all: unset; box-sizing: border-box; width: 100%;
      padding: 8px 10px; border-radius: ${t.radiusSm}; background: ${t.surface};
      border: 1px solid ${t.line}; font: 400 13px/1.4 ${t.font}; color: ${t.text}; letter-spacing: -0.01em;
      white-space: pre-wrap; word-break: keep-all;
    }
    .field select {
      cursor: pointer; flex: 1; min-width: 0; padding-right: 28px;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23ffffff80' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");
      background-repeat: no-repeat; background-position: right 10px center;
    }
    .field select option { background: ${t.surface}; color: ${t.text}; }
    .field input:focus, .field textarea:focus, .field select:focus { border-color: ${t.accent}; }
    .field input::placeholder, .field textarea::placeholder { color: ${t.muted}; }
    .emo-row { display: flex; gap: 6px; align-items: center; }
    .seg { display: inline-flex; gap: 2px; padding: 2px; border-radius: ${t.radiusPill}; background: ${t.surface}; flex: none; }
    .seg-btn {
      all: unset; cursor: pointer; height: 24px; padding: 0 10px; border-radius: ${t.radiusPill};
      font: 600 12px/24px ${t.font}; color: ${t.text3};
    }
    .seg-btn[aria-checked="true"] { background: ${t.primary}; color: ${t.text}; }
    .seg-btn:focus-visible { outline: 2px solid ${t.accent}; }
    .acts { display: flex; justify-content: flex-end; gap: 6px; }

    /* 좁은 패널(노트북 창: 채팅 열 480px 옆 약 180~240px) */
    .t-short { display: none; }
    @container (max-width: 250px) {
      .t-long { display: none; }
      .t-short { display: inline; }
      .head { padding: 0 8px 0 12px; gap: 6px; }
      [data-role="status-text"] { display: none; }
      [data-role="status"] { padding: 0 8px; }
      .tabs { padding: 8px; }
      .tab { padding: 0 10px; }
      .body, .body[data-tab] { padding: 12px 10px 16px; }
      .dex-head span, .filter > span { display: none; }
      .filter { justify-content: flex-end; }
      .ico { width: 28px; height: 28px; border-radius: 8px; }
      .ico svg { width: 15px; height: 15px; }
      .mem { padding: 10px; }
    }
  `;

  return { tokens: t, css };
})();
