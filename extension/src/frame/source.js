// FR-10 원문 이동: 기억이 처음 나온 메시지로 스크롤하고 강조한다.
// - DOM에 있으면 scrollIntoView + 강조(CSS Custom Highlight, DOM 무변경)
// - 없으면(가상 스크롤로 빠졌거나 예전 페이지) 위로 자동 스크롤하며 예전 메시지를 불러와 ID·원문 해시가 맞을 때까지 찾는다. 진행 표시·취소.
// - 이동한 뒤에는 '최신 대화로' 버튼을 띄운다.
// 찾지 못하면 바깥 패널이 저장된 원문을 팝업으로 보여 준다(여기서는 결과만 돌려준다).
ZST.source = (() => {
  const S = ZST.SEL.frame;
  const HL = 'zst-src';
  const STEP_MS = 350; // 위로 한 번 스크롤한 뒤 기다리는 시간(예전 페이지 불러오기)
  const MAX_STEPS = 80;
  const STALL_STEPS = 6; // 이만큼 스크롤해도 새 메시지가 없으면 맨 위로 본다
  const SHOW_MS = 3200;
  const supported = typeof Highlight === 'function' && typeof CSS !== 'undefined' && !!CSS.highlights;

  let host = null, root = null, job = null, hlTimer = null;
  const stats = { last: null };

  const log = () => document.querySelector(S.log);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ── 화면(Shadow DOM: 진행 표시, 최신 대화로) ──────────
  const build = () => {
    host = document.createElement('div');
    host.id = 'zst-source';
    host.style.cssText = 'all: initial; position: fixed; top: 0; left: 0; width: 0; height: 0; z-index: 2147483002;';
    root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        * { box-sizing: border-box; }
        .bar, .latest {
          position: fixed; left: 50%; transform: translateX(-50%); display: none; align-items: center; gap: 10px;
          font: 500 13px/1.4 "Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; letter-spacing: -0.01em;
          color: #fff; background: #212122; border: 1px solid rgba(124, 103, 255, .35); border-radius: 9999px;
          box-shadow: 0 8px 24px rgba(0, 0, 0, .45); white-space: nowrap;
        }
        .bar { top: 12px; height: 40px; padding: 0 6px 0 16px; }
        .bar.on, .latest.on { display: inline-flex; }
        .spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid rgba(167, 153, 255, .3); border-top-color: #a799ff; animation: spin .8s linear infinite; }
        @keyframes spin { to { transform: rotate(360deg); } }
        .count { color: rgba(255, 255, 255, .5); font-size: 12px; }
        button { all: unset; cursor: pointer; height: 28px; padding: 0 12px; border-radius: 9999px; display: inline-flex; align-items: center; font-family: inherit; font-size: 12px; font-weight: 600; background: #3e3e41; color: #fff; }
        button:hover { filter: brightness(1.15); }
        button:focus-visible { outline: 2px solid #7c67ff; outline-offset: 2px; }
        .latest { bottom: 84px; height: 36px; padding: 0 16px; background: #6728ff; border-color: transparent; cursor: pointer; font-weight: 600; }
      </style>
      <div class="bar" role="status" aria-live="polite"><i class="spin"></i><span class="msg">원래 대화를 찾는 중이에요</span><span class="count"></span><button type="button" data-act="cancel">취소</button></div>
      <button type="button" class="latest" data-act="latest">↓ 최신 대화로</button>`;
    root.querySelector('[data-act="cancel"]').addEventListener('click', () => { if (job) job.cancelled = true; });
    root.querySelector('[data-act="latest"]').addEventListener('click', toLatest);
    document.documentElement.appendChild(host);
  };
  const ui = () => {
    if (!host || !document.documentElement.contains(host)) build();
    return root;
  };
  const showBar = (on, count) => {
    const bar = ui().querySelector('.bar');
    bar.classList.toggle('on', on);
    if (count != null) bar.querySelector('.count').textContent = `메시지 ${count}개 살펴봄`;
  };
  const showLatest = (on) => ui().querySelector('.latest').classList.toggle('on', on);

  // column-reverse 목록: scrollTop 0 = 맨 아래(최신), 위로 갈수록 음수
  function toLatest() {
    const l = log();
    if (l) l.scrollTo({ top: 0, behavior: 'smooth' });
    showLatest(false);
  }
  const nearLatest = () => { const l = log(); return !l || Math.abs(l.scrollTop) < 40; };

  // ── 찾기 ──────────────────────────────────────────────
  const findEl = (target) => ZST.msgs.all().find((el) => {
    const p = ZST.msgs.parse(el);
    return (target.id && p.id === target.id) || (target.hash && p.hash === target.hash);
  });

  function mark(el, quote) {
    if (!supported) return;
    const body = el.querySelector(S.aiText) || el.querySelector(S.userText) || el;
    const ranges = [];
    // 원문 문장이 있으면 그 문장만, 없으면 메시지 전체
    const q = ZST.norm(quote || '').replace(/^["'“‘]+|["'”’]+$/g, '').slice(0, 40);
    if (q.length >= 4) {
      const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
      for (let tn = walker.nextNode(); tn; tn = walker.nextNode()) {
        const i = tn.data.indexOf(q);
        if (i >= 0) {
          const r = new Range();
          r.setStart(tn, i);
          r.setEnd(tn, Math.min(tn.data.length, i + ZST.norm(quote).length));
          ranges.push(r);
          break;
        }
      }
    }
    if (!ranges.length) { const r = new Range(); r.selectNodeContents(body); ranges.push(r); }
    CSS.highlights.set(HL, new Highlight(...ranges));
    clearTimeout(hlTimer);
    hlTimer = setTimeout(() => CSS.highlights.delete(HL), SHOW_MS);
  }

  function reveal(el, quote) {
    el.scrollIntoView({ block: 'center', behavior: 'auto' });
    mark(el, quote);
    showLatest(!nearLatest());
  }

  // target: { id, hash, quote }. 반환: { ok, found, steps, reason }
  async function go(target) {
    if (!target || (!target.id && !target.hash)) return { ok: false, reason: 'no-source' };
    if (job) job.cancelled = true;
    const my = { cancelled: false };
    job = my;
    let el = findEl(target);
    let steps = 0;
    if (!el) {
      const l = log();
      if (!l) { job = null; return { ok: false, reason: 'no-log' }; }
      showBar(true, ZST.msgs.all().length);
      let seen = new Set(ZST.msgs.all().map((x) => x.getAttribute('data-key')));
      let stall = 0;
      while (!el && !my.cancelled && steps < MAX_STEPS && stall < STALL_STEPS) {
        steps++;
        l.scrollTop = -(l.scrollHeight); // 맨 위로 → 예전 페이지를 불러오게 한다
        l.dispatchEvent(new Event('scroll'));
        await sleep(STEP_MS);
        const keys = ZST.msgs.all().map((x) => x.getAttribute('data-key'));
        const fresh = keys.filter((k) => !seen.has(k));
        fresh.forEach((k) => seen.add(k));
        stall = fresh.length ? 0 : stall + 1;
        showBar(true, seen.size);
        el = findEl(target);
      }
      showBar(false);
      if (!el) {
        job = null;
        const reason = my.cancelled ? 'cancelled' : 'not-found';
        toLatest(); // 찾지 못했으면 보던 자리(최신 대화)로 돌아간다
        stats.last = { reason, steps };
        return { ok: false, reason, steps, scanned: seen.size };
      }
    }
    reveal(el, target.quote);
    job = null;
    stats.last = { reason: 'found', steps };
    return { ok: true, found: true, steps };
  }

  function start() {
    document.addEventListener('scroll', () => { if (nearLatest()) showLatest(false); }, true);
    if (supported) {
      const css = `::highlight(${HL}) { background-color: rgba(124, 103, 255, .38); color: #fff; }`;
      try {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(css);
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      } catch { /* noop */ }
    }
  }

  return { start, go, toLatest, stats };
})();
