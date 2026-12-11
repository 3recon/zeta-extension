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
    .list[hidden], .empty[hidden] { display: none; }
    .item {
      padding: 12px; border-radius: ${t.radiusMd};
      background: ${t.bg}; border: 1px solid ${t.line};
      border-left: 3px solid var(--emo);
    }
    .item-top { display: flex; align-items: center; gap: 6px; min-width: 0; }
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
  `;

  return { tokens: t, css };
})();
