// 채팅 iframe의 메시지 요소를 읽는다: 화자, 보이는 본문, 해시, ID.
ZST.msgs = (() => {
  const S = ZST.SEL.frame;
  const HASH_CHARS = 300;

  const all = () => [...document.querySelectorAll(S.message)].filter((el) => !S.ignoreKey.test(el.getAttribute('data-key')));

  const roleOf = (el) => {
    if (el.querySelector(S.aiMarker)) return 'ai';
    if (el.querySelector(S.userMarker)) return 'user';
    return 'other';
  };

  const textOf = (el, role = roleOf(el)) => {
    const node = role === 'ai' ? el.querySelector(S.aiText) : role === 'user' ? el.querySelector(S.userText) : el;
    return ZST.norm(node ? node.innerText : '');
  };

  // AI 답변을 서술·대사 블록으로 나눈다: [{ speaker(null=서술), text }]
  const segmentsOf = (el) => {
    const slide = el.querySelector(S.aiText);
    if (!slide) return [];
    const out = [];
    for (const block of slide.querySelectorAll(S.aiBlock)) {
      const body = block.querySelector(S.blockText);
      const text = ZST.norm(body ? body.innerText : '');
      if (!text) continue;
      const sp = block.querySelector(S.blockSpeaker);
      out.push({ speaker: sp ? ZST.norm(sp.innerText) || null : null, text });
    }
    if (!out.length) {
      const text = textOf(el, 'ai');
      if (text) out.push({ speaker: null, text });
    }
    return out;
  };

  // ID: 서버 키가 있으면 그대로, 임시 키면 본문 해시 (data-index는 바뀌므로 쓰지 않는다)
  const parse = (el) => {
    const key = el.getAttribute('data-key');
    const role = roleOf(el);
    const text = textOf(el, role);
    const hash = ZST.hash(text.slice(0, HASH_CHARS));
    return {
      el,
      key,
      index: Number(el.getAttribute('data-index')),
      role,
      text,
      hash,
      id: S.serverKey.test(key) ? key : `h-${hash}`,
      done: role === 'ai' ? !!el.querySelector(S.doneButtons) : true,
    };
  };

  // el 바로 앞(화면상 위)의 사용자 메시지
  const userBefore = (el) => {
    const idx = Number(el.getAttribute('data-index'));
    const prev = all()
      .filter((x) => Number(x.getAttribute('data-index')) < idx)
      .sort((a, b) => Number(b.getAttribute('data-index')) - Number(a.getAttribute('data-index')))[0];
    return prev && roleOf(prev) === 'user' ? parse(prev) : null;
  };

  const sendBusy = () => {
    const b = document.querySelector(S.sendButton);
    return !!b && (b.disabled || b.getAttribute('aria-disabled') === 'true');
  };

  return { all, parse, roleOf, textOf, segmentsOf, userBefore, sendBusy };
})();
