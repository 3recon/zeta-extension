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
    /* 퀘스트 (FR-25~FR-28) */
    .sec { font-size: 12px; font-weight: 600; color: ${t.text3}; margin: 4px 2px 8px; display: flex; align-items: center; gap: 6px; }
    .sec:not(:first-child) { margin-top: 16px; }
    .sec-note { font-weight: 500; color: ${t.muted}; }
    [data-role="quests"] { display: flex; flex-direction: column; }
    [data-role="quests"][hidden], .qpin[hidden] { display: none; }
    .qpin { position: sticky; top: -16px; z-index: 2; margin: -16px -16px 12px; padding: 12px 16px; background: ${t.surface}; border-bottom: 1px solid ${t.line}; display: flex; flex-direction: column; gap: 8px; }
    .quest {
      border: 1px solid rgba(124, 103, 255, .35); border-radius: ${t.radiusMd}; padding: 12px; margin-bottom: 10px;
      background: linear-gradient(160deg, rgba(103, 40, 255, .22), rgba(103, 40, 255, .04) 60%), ${t.bg};
    }
    .quest.in { animation: slide .45s ${t.ease}; }
    .qpin .quest { margin-bottom: 0; }
    .quest.pinned { border-color: rgba(167, 153, 255, .6); }
    .q-k { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; color: ${t.accentText}; }
    .q-k .x { margin-left: auto; }
    .q-count { margin-left: auto; font-size: 11px; font-weight: 600; color: ${t.text3}; }
    .star { all: unset; cursor: pointer; width: 24px; height: 24px; border-radius: 8px; display: grid; place-items: center; color: ${t.muted}; }
    .star:hover { color: ${t.text}; background: ${t.elevated}; }
    .star.on { color: #f5c84c; }
    .star.on svg { fill: currentColor; }
    .star:focus-visible { outline: 2px solid ${t.accent}; }
    .q-title { font-size: 14px; font-weight: 600; margin-top: 6px; word-break: keep-all; }
    .q-title.fold { cursor: pointer; }
    .q-title.fold::after { content: ' ▾'; font-size: 10px; color: ${t.muted}; }
    .quest.open .q-title.fold::after { content: ' ▴'; }
    .q-desc { font-size: 12px; color: ${t.text2}; margin-top: 6px; word-break: keep-all; }
    .from { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }
    .conds { list-style: none; margin: 10px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
    .conds li { display: flex; gap: 8px; align-items: flex-start; font-size: 12px; color: ${t.text2}; word-break: keep-all; cursor: pointer; border-radius: 6px; }
    .conds li:hover { color: ${t.text}; }
    .conds li:focus-visible { outline: 2px solid ${t.accent}; outline-offset: 2px; }
    .conds .box { flex: none; width: 16px; height: 16px; border-radius: 5px; border: 1.5px solid ${t.muted}; display: grid; place-items: center; margin-top: 1px; }
    .conds li.ok .cond-text { color: ${t.text3}; text-decoration: line-through; }
    .conds li.ok .box { background: ${t.success}; border-color: ${t.success}; }
    .conds li.ok .box::after { content: ""; width: 8px; height: 4px; border: 2px solid #0b2a1f; border-top: 0; border-right: 0; transform: rotate(-45deg) translate(1px, -1px); }
    .cond-turn { margin-left: auto; flex: none; font-size: 10px; color: ${t.muted}; }
    .bar { height: 4px; border-radius: 2px; background: ${t.elevated}; margin-top: 10px; overflow: hidden; }
    .bar i { display: block; height: 100%; background: ${t.accent}; border-radius: 2px; transition: width .6s ${t.ease}; }
    .later-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
    .later { display: flex; align-items: center; gap: 6px; padding: 8px 10px; border-radius: ${t.radiusMd}; background: ${t.bg}; border: 1px dashed ${t.line2 || 'rgba(255,255,255,.1)'}; }
    .later-title { flex: 1; min-width: 0; font-size: 12px; color: ${t.text2}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .btn.xs { height: 24px; padding: 0 10px; font-size: 11px; }
    .btn.wide { width: 100%; }

    /* 클리어 카드 */
    .overlay { position: fixed; inset: 0; z-index: 3; background: rgba(0, 0, 0, .6); display: grid; place-items: center; backdrop-filter: blur(2px); pointer-events: auto; animation: fade .3s ${t.ease}; }
    .overlay[hidden] { display: none; }
    .clear {
      width: min(420px, calc(100vw - 32px)); background: ${t.surface}; border: 1px solid rgba(124, 103, 255, .4); border-radius: 20px; padding: 24px; text-align: center;
      box-shadow: 0 20px 60px rgba(103, 40, 255, .25); animation: rise .5s ${t.ease}; color: ${t.text}; font: 400 14px/1.5 ${t.font};
    }
    .clear .badge { display: inline-flex; height: 26px; padding: 0 12px; border-radius: ${t.radiusPill}; align-items: center; background: ${t.accentSoft}; color: ${t.accentText}; font-size: 12px; font-weight: 700; letter-spacing: .04em; }
    .clear h2 { margin: 12px 0 4px; font-size: 20px; font-weight: 600; }
    .clear .sub { color: ${t.text3}; font-size: 13px; }
    .journey { display: flex; align-items: flex-start; justify-content: space-around; margin: 22px 4px 6px; position: relative; }
    .journey::before { content: ""; position: absolute; left: 40px; right: 40px; top: 13px; height: 2px; background: var(--grad); opacity: .6; }
    .jstep { position: relative; flex: 1; max-width: 100px; display: flex; flex-direction: column; align-items: center; gap: 6px; }
    .jstep .d { width: 28px; height: 28px; border-radius: 50%; background: ${t.surface}; border: 3px solid var(--emo); display: grid; place-items: center; font-size: 11px; font-weight: 700; color: var(--emo); }
    .jstep b { font-size: 12px; color: var(--emo); }
    .jstep span { font-size: 11px; color: ${t.text3}; word-break: keep-all; }
    .clear .reward { margin: 18px 0; padding: 12px; border-radius: 12px; background: ${t.bg}; font-size: 13px; color: ${t.text2}; display: flex; gap: 10px; align-items: center; text-align: left; }
    .clear .reward b { color: ${t.text}; }
    .clear .proof { list-style: none; margin: 0 0 14px; padding: 10px 12px; border-radius: 12px; background: ${t.bg}; text-align: left; display: flex; flex-direction: column; gap: 8px; }
    .clear .proof li { display: flex; flex-direction: column; gap: 2px; font-size: 12px; }
    .clear .proof b { color: ${t.text}; font-weight: 600; }
    .clear .proof span { color: ${t.text3}; word-break: keep-all; }
    .clear .btn.undo { margin-top: 6px; }
    @keyframes slide { from { transform: translateY(-8px); opacity: 0; } to { transform: none; opacity: 1; } }
    @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
    @keyframes rise { from { transform: translateY(16px) scale(.97); opacity: 0; } to { transform: none; opacity: 1; } }

    /* 원문 보기 (FR-10) */
    .card-acts { flex: none; display: inline-flex; align-items: center; gap: 4px; }
    .src-btn, .edit-btn {
      all: unset; cursor: pointer; width: 22px; height: 22px; border-radius: ${t.radiusPill}; display: inline-grid; place-items: center;
      color: ${t.text3}; opacity: .55; transition: opacity .15s ${t.ease}, background .15s ${t.ease};
    }
    .ev:hover .src-btn, .mem:hover .src-btn, .src-btn:focus-visible, .ev:hover .edit-btn, .mem:hover .edit-btn, .edit-btn:focus-visible { opacity: 1; }
    .src-btn:hover, .edit-btn:hover { background: ${t.elevated}; color: ${t.text}; }
    .src-btn:focus-visible, .edit-btn:focus-visible { outline: 2px solid ${t.accent}; outline-offset: 1px; }
    .srcpop {
      width: min(400px, calc(100vw - 32px)); max-height: calc(100vh - 64px); overflow-y: auto; background: ${t.surface};
      border: 1px solid ${t.line}; border-radius: ${t.radiusLg}; padding: 20px; color: ${t.text}; font: 400 14px/1.6 ${t.font}; animation: rise .3s ${t.ease};
    }
    .src-head { display: flex; align-items: center; justify-content: space-between; }
    .srcpop .badge { display: inline-flex; height: 24px; padding: 0 10px; border-radius: ${t.radiusPill}; align-items: center; background: ${t.accentSoft}; color: ${t.accentText}; font-size: 12px; font-weight: 600; }
    .src-name { margin-top: 10px; font-size: 16px; font-weight: 600; }
    .src-meta { font-size: 12px; color: ${t.text3}; }
    .src-text { margin: 12px 0; padding: 12px; border-radius: ${t.radiusMd}; background: ${t.bg}; font-size: 13px; color: ${t.text2}; white-space: pre-wrap; word-break: keep-all; }
    .src-text mark { background: rgba(124, 103, 255, .3); color: ${t.text}; border-radius: 3px; padding: 0 2px; }
    .src-why { font-size: 12px; color: ${t.text3}; margin-bottom: 14px; word-break: keep-all; }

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

    /* M8: 고치기·지우기 (FR-11) */
    .edited-tag { flex: none; height: 18px; padding: 0 6px; border-radius: ${t.radiusPill}; display: inline-flex; align-items: center; background: ${t.elevated}; color: ${t.text3}; font-size: 10px; font-weight: 600; }
    .kind-tag { height: 20px; padding: 0 8px; border-radius: ${t.radiusPill}; display: inline-flex; align-items: center; background: ${t.accentSoft}; color: ${t.accentText}; font-size: 11px; font-weight: 600; margin-right: auto; }
    .edit-note { font-size: 11px; color: ${t.text3}; word-break: keep-all; }
    .acts .grow { flex: 1; }
    .btn.danger { color: ${t.danger}; }
    .btn.danger.armed { background: rgba(240, 68, 56, 0.15); }

    /* M8: 채팅방 설정 (FR-12) */
    .foot-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .room-settings {
      flex: none; margin: 0 12px 8px; padding: 12px; border-radius: ${t.radiusMd}; background: ${t.bg}; border: 1px solid ${t.line};
      display: flex; flex-direction: column; gap: 4px; animation: slide .18s ${t.ease};
    }
    .rs-head { display: flex; align-items: center; justify-content: space-between; font-size: 13px; color: ${t.text}; margin-bottom: 4px; }
    .rs-row {
      all: unset; cursor: pointer; display: flex; align-items: center; gap: 10px; padding: 6px 4px; border-radius: ${t.radiusSm};
    }
    .rs-row:hover { background: ${t.surface}; }
    .rs-row:focus-visible { outline: 2px solid ${t.accent}; }
    .rs-row[disabled] { opacity: .4; cursor: default; }
    .rs-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
    .rs-label { font-size: 13px; font-weight: 500; color: ${t.text2}; }
    .rs-desc { font-size: 11px; color: ${t.text3}; word-break: keep-all; }
    .sw { flex: none; position: relative; width: 30px; height: 18px; border-radius: ${t.radiusPill}; background: ${t.elevated}; transition: background .15s ${t.ease}; }
    .sw::after { content: ""; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: ${t.text}; transition: transform .15s ${t.ease}; }
    .rs-row[aria-checked="true"] .sw { background: ${t.primary}; }
    .rs-row[aria-checked="true"] .sw::after { transform: translateX(12px); }
    .room-off { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 24px 16px; text-align: center; }
    .room-off[hidden], .room-settings[hidden], .tabs[hidden], .body[hidden] { display: none; }

    /* M8: 지난 이야기 (FR-29) */
    .recap {
      margin-bottom: 12px; padding: 14px; border-radius: ${t.radiusMd}; background: ${t.bg}; border: 1px solid ${t.accentSoft};
      display: flex; flex-direction: column; gap: 8px; animation: slide .25s ${t.ease};
    }
    .recap[hidden] { display: none; }
    .recap .q-k { display: flex; align-items: center; gap: 6px; color: ${t.accentText}; font-size: 12px; font-weight: 600; }
    .recap .q-k .recap-title { flex: 1; }
    .recap-list { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 6px; }
    .recap-ev { display: flex; flex-direction: column; gap: 1px; padding: 6px 8px; border-radius: ${t.radiusSm}; background: ${t.surface}; cursor: pointer; font-size: 13px; color: ${t.text}; word-break: keep-all; }
    .recap-ev:hover, .recap-ev:focus-visible { outline: 1px solid ${t.accent}; }
    .recap-turn { font-size: 11px; color: ${t.text3}; }
    .recap-here, .recap-q { display: flex; align-items: center; gap: 6px; font-size: 12px; color: ${t.text2}; word-break: keep-all; }
    .recap-q { color: ${t.accentText}; }
    .ico-s { display: inline-flex; flex: none; }
    .ico-s svg { width: 13px; height: 13px; }

    /* M8: 좁은 창의 중요 퀘스트 배지 (FR-27) */
    .edge {
      position: fixed; right: 0; top: 96px; z-index: 2147483000; max-width: 220px; pointer-events: auto;
      display: flex; flex-direction: column; gap: 6px; font-family: ${t.font};
    }
    .edge[hidden] { display: none; }
    .edge-q {
      display: flex; align-items: center; gap: 6px; padding: 8px 10px 8px 12px; border-radius: ${t.radiusMd} 0 0 ${t.radiusMd};
      background: ${t.surface}; border: 1px solid ${t.accentSoft}; border-right: none; box-shadow: 0 4px 16px rgba(0, 0, 0, .4);
      color: ${t.text}; font-size: 12px; font-weight: 500;
    }
    .edge-q .ico-s { color: ${t.accentText}; }
    .edge-q { cursor: default; outline: none; }
    .edge-title { min-width: 0; max-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; transition: max-width .2s ${t.ease}; }
    .edge-q:hover .edge-title, .edge-q:focus-visible .edge-title { max-width: 180px; }
    .edge-n { flex: none; color: ${t.accentText}; font-weight: 600; }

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
