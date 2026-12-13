// FR-15 회상 문장: 지난 장면을 대화에 다시 엮는 문장을 만든다. 모델을 부르지 않는다.
// 방식(설정 recallStyle):
//   mix(기본) (회상: 1턴, 주막) '이, 이건 아무것도 아니에요' — 주모가 두려워하며 감추던 장부.
//   summary   (회상: 1턴, 주막) 주모가 두려워하며 감추던 장부.
//   quote     (회상: 1턴, 주막) 주모: "이, 이건 아무것도 아니에요"   (서술이면 *여인은 인파 속으로 사라졌다.*)
// 원문은 따옴표로, 문장 전체는 '(회상: …)' 표시로 감싸 사용자의 말과 구분한다. 끝에 공백을 두어 지금의 행동을 이어 쓰게 한다.
// 구절에 당시 감정이 드러나지 않으면 표시에 '화자의 감정'을 붙인다(US-07).
ZST.recall = (() => {
  const STYLES = Object.freeze(['mix', 'summary', 'quote']);
  const LABEL = Object.freeze({ mix: '혼합', summary: '요약', quote: '원문' });
  const MAX_QUOTE = 60;

  const strip = (s) => ZST.norm(s).replace(/^["'“‘(（]+|["'”’)）]+$/g, '').trim();
  const sentences = (s) => s.split(/(?<=[.!?…。]["'”’)]?)\s+/).map((x) => x.trim()).filter(Boolean);
  const clip = (s) => (s.length > MAX_QUOTE ? `${s.slice(0, MAX_QUOTE - 1)}…` : s);

  // 원문 핵심: 대사가 들어 있으면 그 대사, 아니면 서술 1~2문장. { text, dialogue }
  const core = (quote) => {
    const raw = ZST.norm(quote);
    if (!raw) return { text: '', dialogue: false };
    const inner = raw.match(/["“]([^"”]{2,})["”]/);
    if (inner) return { text: clip(strip(inner[1])), dialogue: true };
    const dialogue = /^["“'‘]/.test(raw);
    const q = strip(raw);
    const ss = sentences(q);
    let out = ss[0] || q;
    if (ss[1] && out.length + ss[1].length + 1 <= MAX_QUOTE) out = `${out} ${ss[1]}`;
    return { text: clip(strip(out)), dialogue };
  };

  // 대사는 따옴표, 서술은 *별표*(롤플레이 서술 표기)로 감싼다
  const wrap = (c, who) => (c.dialogue ? `${who ? `${who}: ` : ''}"${c.text}"` : `*${c.text}*`);

  // 장소: 사건은 자기 장소(없으면 앞 사건의 장소). 아래 물품 분기는 v3에서 저장된 기록(kind: item)을 읽을 때만 쓴다(D85).
  const placeOf = (node, events = []) => {
    if (node.kind === 'event') {
      if (node.place) return node.place;
      const before = events.filter((e) => e.turn <= node.turn && e.id !== node.id && e.place);
      return before.length ? before[before.length - 1].place : '';
    }
    const first = (node.appearances || [])[0];
    if (first && first.place) return first.place;
    const linked = events.find((e) => (node.links || []).some((l) => ZST.memKey(l) === ZST.memKey(e.name)) && e.place);
    return linked ? linked.place : '';
  };

  const hasEmotion = (text, key) => {
    const info = ZST.EMO.info[key];
    if (!info) return true;
    const stem = info.adverb.slice(0, 2); // '두려워하며' → '두려'
    return [info.ko, info.adj, info.adverb, stem].some((w) => w && text.includes(w));
  };

  function build(node, style = 'mix', { events = [] } = {}) {
    if (!STYLES.includes(style)) style = 'mix';
    const place = placeOf(node, events);
    const first = (node.appearances || [])[0] || { emotion: node.emotion, turn: node.turn };
    const emo = first.emotion || node.emotion || {};
    const who = emo.speaker && emo.speaker !== ZST.NARRATOR ? emo.speaker : '';
    const phrase = ZST.norm(node.reinject || node.summary || node.name).replace(/[.。]$/, '');
    const c = core(node.quote);
    const parts = [`${node.turn || first.turn}턴`];
    if (place) parts.push(place);
    let tag = parts.join(', ');
    const shown = style === 'quote' && c.text ? c.text : phrase;
    if (emo.emotion && !hasEmotion(shown, emo.emotion)) tag += ` · ${who ? `${who}의 ` : ''}${ZST.EMO.info[emo.emotion].ko}`;
    const head = `(회상: ${tag})`;

    if (style === 'quote' && c.text) return `${head} ${wrap(c, who)} `;
    if (style === 'mix' && c.text && ZST.memKey(c.text) !== ZST.memKey(phrase)) {
      return `${head} ${c.dialogue ? `'${c.text}'` : `*${c.text}*`} — ${phrase}. `;
    }
    return `${head} ${phrase}. `;
  }

  return { STYLES, LABEL, build, placeOf, core };
})();
