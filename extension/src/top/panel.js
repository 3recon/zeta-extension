// 채팅 열 좌우의 패널 (FR-05 뼈대). 왼쪽 = 타임라인, 오른쪽 = 제안 노드.
// Shadow DOM으로 제타 CSS와 분리한다. 위치는 채팅 iframe의 실제 위치를 따라간다.
ZST.panel = (() => {
  const GAP = 12; // 채팅 열·창 가장자리와의 간격
  const MAX_W = 320;
  const MIN_W = 160; // 이보다 좁으면 숨긴다 (접기 UI는 M4)

  const STATUS_TEXT = {
    connecting: '연결 중',
    connected: '연결됨',
    error: '새로고침 필요',
  };

  const ICON_TIMELINE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="6" y1="3" x2="6" y2="21"/><circle cx="6" cy="7" r="2" fill="currentColor"/><circle cx="6" cy="17" r="2" fill="currentColor"/><line x1="11" y1="7" x2="19" y2="7"/><line x1="11" y1="17" x2="17" y2="17"/></svg>';
  const ICON_SPARK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 17l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/></svg>';

  let host, root, left, right, timer;

  const build = () => {
    host = document.createElement('div');
    host.id = 'zst-root';
    host.style.cssText = 'all: initial; position: fixed; top: 0; left: 0; width: 0; height: 0; z-index: 2147483000;';
    root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>${ZST.theme.css}</style>
      <aside class="panel" data-side="left" hidden aria-label="스토리 타임라인">
        <header class="head">
          <span class="title">타임라인</span>
          <span class="chip" data-role="status" data-state="connecting"><i class="dot"></i><span data-role="status-text">연결 중</span></span>
        </header>
        <div class="body">
          <div class="empty">
            <div class="empty-icon">${ICON_TIMELINE}</div>
            <div class="empty-title">아직 노드가 없어요</div>
            <div class="empty-desc">대화에 나온 사물·장소·인물·사건이 여기에 시간순으로 쌓여요.</div>
          </div>
        </div>
        <footer class="foot" data-role="room"></footer>
      </aside>
      <aside class="panel" data-side="right" hidden aria-label="제안 노드">
        <header class="head">
          <span class="title">제안 노드</span>
          <span class="chip count" data-role="count">0</span>
        </header>
        <div class="body">
          <div class="empty" data-role="suggest-empty">
            <div class="empty-icon">${ICON_SPARK}</div>
            <div class="empty-title">제안을 기다리는 중이에요</div>
            <div class="empty-desc">AI 답변이 끝나면 기억해 둘 만한 후보가 여기에 떠요.</div>
          </div>
          <ul class="list" data-role="suggest-list" hidden></ul>
        </div>
        <footer class="foot foot-row">
          <span class="extract" data-role="extract"></span>
          <button type="button" class="link" data-role="options">설정</button>
        </footer>
      </aside>
    `;
    left = root.querySelector('[data-side="left"]');
    right = root.querySelector('[data-side="right"]');
    document.documentElement.appendChild(host);
  };

  // 채팅 iframe 기준으로 좌우 빈 공간에 맞춘다
  const layout = () => {
    if (!host) return;
    if (!document.documentElement.contains(host)) document.documentElement.appendChild(host);
    const frame = document.querySelector(ZST.SEL.top.chatFrame);
    const r = frame && frame.getBoundingClientRect();
    const active = !!ZST.room.id && r && r.width > 0;
    if (!active) { left.hidden = true; right.hidden = true; return; }

    const gapLeft = r.left - GAP * 2;
    const gapRight = window.innerWidth - r.right - GAP * 2;
    const w = Math.min(MAX_W, gapLeft, gapRight);
    const show = w >= MIN_W;
    left.hidden = !show;
    right.hidden = !show;
    if (!show) return;
    left.style.width = right.style.width = `${w}px`;
    left.style.left = `${r.left - GAP - w}px`;
    right.style.left = `${r.right + GAP}px`;
  };

  const mount = () => {
    if (!host) build();
    layout();
    window.addEventListener('resize', layout);
    clearInterval(timer);
    timer = setInterval(layout, 500); // iframe이 늦게 생기거나 교체되는 경우 대비
  };

  const setStatus = (state, detail) => {
    if (!root) return;
    const chip = root.querySelector('[data-role="status"]');
    chip.dataset.state = state;
    chip.title = detail || '';
    root.querySelector('[data-role="status-text"]').textContent = STATUS_TEXT[state] || state;
    document.documentElement.dataset.zstStatus = state; // 자동화 검증용
  };

  const foot = { roomId: null, saved: null };
  const renderFoot = () => {
    if (!root) return;
    const parts = [];
    if (foot.roomId) parts.push(`채팅방 ${foot.roomId.slice(0, 8)}`);
    if (foot.roomId && foot.saved !== null) parts.push(`저장한 답변 ${foot.saved}개`);
    if (foot.roomId) parts.push(`v${ZST.version}`);
    root.querySelector('[data-role="room"]').textContent = parts.join(' · ');
  };

  const setRoom = (roomId) => {
    foot.roomId = roomId;
    foot.saved = null;
    renderFoot();
    layout();
  };

  // FR-07: 이 채팅방에 저장된 AI 답변 수
  const setSaved = (n) => {
    foot.saved = n;
    renderFoot();
    document.documentElement.dataset.zstSaved = String(n); // 자동화 검증용
  };

  // FR-02·FR-14 결과 표시 (M3: 간단한 목록. 확정·무시 카드는 M4 FR-03)
  // 본문은 채팅·LLM에서 온 글이므로 innerHTML을 쓰지 않고 textContent로만 넣는다.
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  const nodeItem = (n) => {
    const info = ZST.EMO.info[n.emotion.emotion];
    const li = el('li', 'item');
    li.dataset.nodeId = n.id;
    li.dataset.emotion = n.emotion.emotion;
    li.style.setProperty('--emo', info.color);
    const top = el('div', 'item-top');
    top.append(el('span', 'kind', ZST.KIND.ko[n.kind]), el('span', 'name', n.name), el('span', 'turn', `${n.turn}턴`));
    const emo = el('div', 'emo');
    emo.append(el('i', 'emo-dot'), el('span', 'emo-label', `${info.ko} ${n.emotion.intensity}`), el('span', 'emo-who', n.emotion.speaker));
    li.append(top, emo, el('div', 'summary', n.summary));
    li.title = n.reinject;
    return li;
  };

  const setSuggestions = (nodes) => {
    if (!root) return;
    const list = root.querySelector('[data-role="suggest-list"]');
    list.replaceChildren(...nodes.map(nodeItem));
    list.hidden = !nodes.length;
    root.querySelector('[data-role="suggest-empty"]').hidden = !!nodes.length;
    root.querySelector('[data-role="count"]').textContent = String(nodes.length);
    document.documentElement.dataset.zstSuggest = String(nodes.length); // 자동화 검증용
  };

  const setExtractState = (st) => {
    if (!root) return;
    const box = root.querySelector('[data-role="extract"]');
    box.dataset.state = st ? st.state : '';
    if (!st) box.textContent = '';
    else if (st.state === 'running') box.textContent = '후보를 찾는 중이에요…';
    else if (st.state === 'error') box.textContent = `추출 실패 · ${st.error}`;
    else box.textContent = `${{ claude: 'Claude', local: '온디바이스' }[st.source] || '사전'} · 후보 ${st.count}개 찾음`;
    document.documentElement.dataset.zstExtract = st ? st.state : ''; // 자동화 검증용
  };

  const onOpenOptions = (fn) => {
    if (!root) build();
    root.querySelector('[data-role="options"]').addEventListener('click', fn);
  };

  return { mount, layout, setStatus, setRoom, setSaved, setSuggestions, setExtractState, onOpenOptions };
})();
