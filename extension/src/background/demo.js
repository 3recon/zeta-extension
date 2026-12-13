// 데모 추출기 (D22, v3 D52, v4 D84): 고정 사전으로 사건(중요도 포함)과 화자별 감정 태그를 만든다. 네트워크를 쓰지 않는다.
ZST.demo = (() => {
  const L = ZST.DEMO_LEXICON;
  const NARR = () => ZST.NARRATOR;
  const PARTICLE = '(?:을|를|이|가|은|는|의|에|에서|에게|께|께서|도|와|과|로|으로|만|까지|부터|처럼|이다|였|이었|이라|라)';

  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 다른 단어의 일부(예: '약속'의 '약')에 걸리지 않도록 앞뒤 경계를 본다
  const wordRe = (w) => new RegExp(`(^|[^가-힣])${esc(w)}(?=$|[^가-힣]|${PARTICLE}(?:$|[^가-힣]))`);
  const mentions = (text, entry) => [entry.name, ...(entry.aliases || [])].some((w) => wordRe(w).test(text));

  // 문장 끝 부호 뒤에 닫는 따옴표가 와도 나눈다: '"아니에요!" 주모가…' → '"아니에요!"', '주모가…'
  const sentences = (text) => text.split(/(?<=[.!?…。]["'”’)]?)\s+|(?<=[다요죠네])\s+(?=[가-힣"'“‘])/).map((s) => s.trim()).filter(Boolean);

  const scoreEmotion = (text) => {
    let best = null;
    for (const key of ZST.EMO.keys) {
      const hits = L.emotions[key].reduce((n, w) => n + (text.includes(w) ? 1 : 0), 0);
      if (hits && (!best || hits > best.hits)) best = { key, hits };
    }
    if (!best) return null;
    const boost = L.intensifiers.some((w) => text.includes(w)) ? 1 : 0;
    return { emotion: best.key, intensity: ZST.EMO.clampIntensity(best.hits + boost) };
  };

  const placeIn = (text) => (L.places.find((p) => mentions(text, p)) || {}).name || '';
  const actorIn = (text) => (L.people.find((p) => mentions(text, p)) || {}).name || null;
  const beatHit = (b, text) => b.all.every((w) => text.includes(w)) && b.any.some((w) => text.includes(w));
  // "주모가 장부를 치마폭에 감췄다" → "주모가 장부를 치마폭에 감췄던 일"
  const eventPhrase = (summary) => (/다$/.test(summary) ? `${summary.slice(0, -1)}던 일` : summary);

  const prepare = ({ segments, text }) => {
    const segs = (segments && segments.length ? segments : [{ speaker: null, text }]).map((s) => ({ speaker: s.speaker || NARR(), text: s.text }));
    const full = segs.map((s) => (s.speaker !== NARR() ? `${s.speaker} ` : '') + s.text).join('\n');
    const sents = segs.flatMap((s, si) => sentences(s.text).map((t) => ({ text: t, speaker: s.speaker, order: si * 1000 + s.text.indexOf(t) })));
    return { segs, full, sents };
  };

  // score: 문장(또는 블록) → { emotion, intensity } | null. 기본은 사전, 온디바이스 모델이 있으면 모델 결과(D34)
  const extract = (input, score = scoreEmotion) => {
    const { segs, full, sents } = prepare(input);

    // 화자별 감정 태그 (FR-14). 한 화자에 여러 블록이면 가장 강한 것.
    const bySpeaker = new Map();
    segs.forEach((s) => {
      const e = score(s.text);
      if (!e) return;
      const prev = bySpeaker.get(s.speaker);
      if (!prev || e.intensity > prev.intensity) bySpeaker.set(s.speaker, { speaker: s.speaker, ...e });
    });
    const emotions = [...bySpeaker.values()];
    if (!emotions.length) emotions.push({ speaker: segs[0].speaker, emotion: 'anticipation', intensity: 1 }); // 메시지마다 최소 1개

    // 문장의 감정. 서술 문장이면 문장 속 인물을 감정의 주인으로 본다. 문장에 감정이 없으면 장면 감정 → 블록 감정 순.
    const emoOf = (sent, sceneKey) => {
      const own = score(sent.text);
      if (own) return { speaker: sent.speaker !== NARR() ? sent.speaker : actorIn(sent.text) || NARR(), ...own };
      if (sceneKey) return { speaker: sent.speaker !== NARR() ? sent.speaker : actorIn(sent.text) || NARR(), emotion: sceneKey, intensity: 2 };
      const blk = bySpeaker.get(sent.speaker);
      if (blk) return { ...blk };
      return { speaker: sent.speaker, emotion: 'anticipation', intensity: 1 };
    };
    const msgPlace = placeIn(full);
    const nodes = [];

    // 1) 시나리오 장면 → 사건(중요도 3: 바로 기록, D84)
    L.beats.forEach((b) => {
      if (!beatHit(b, full)) return;
      const sent = sents.find((s) => b.any.some((w) => s.text.includes(w)) && b.all.some((w) => s.text.includes(w)))
        || sents.find((s) => b.any.some((w) => s.text.includes(w))) || sents[0];
      const e = emoOf(sent, b.emotion);
      const place = placeIn(sent.text) || msgPlace || b.place;
      nodes.push({
        kind: 'event', name: b.name, aliases: [], summary: b.summary, place, people: [...b.people], state: 'open',
        links: [...(b.links || [])], quote: sent.text, emotion: e, reinject: eventPhrase(b.summary), importance: 3, order: sent.order,
      });
    });

    // 2) 일반 사건 낱말(중요도 1: 대기열, 10턴 안에 다시 나오면 기록)
    L.events.forEach((ev) => {
      const sent = sents.find((s) => mentions(s.text, ev));
      if (!sent) return;
      nodes.push({
        kind: 'event', name: ev.name, aliases: [...ev.aliases], summary: sent.text.slice(0, 80), place: placeIn(sent.text) || msgPlace,
        people: [], state: 'open', links: [], quote: sent.text, emotion: emoOf(sent), reinject: sent.text.slice(0, 80), importance: 1, order: 100000 + sent.order,
      });
    });

    return { emotions, nodes };
  };

  // FR-04 직접 기억하기: 사용자가 고른 글 → 사건 1개 초안. 사전 장면이면 그 장면, 아니면 고른 글로 만든다.
  // 고른 글이 물건·사람 이름처럼 짧으면 그 글을 이름으로, 그 글이 든 문장을 사연으로 쓴다.
  const manual = ({ selection, segments, text, place }, score = scoreEmotion) => {
    const sel = ZST.norm(selection);
    const { segs, full } = prepare({ segments, text });
    const seg = segs.find((s) => s.text.includes(sel.slice(0, 30))) || { speaker: NARR(), text: sel };
    const sentence = sentences(seg.text).find((t) => t.includes(sel.slice(0, 20)) || sel.includes(t)) || sel;
    const r = extract({ segments: [{ speaker: seg.speaker === NARR() ? null : seg.speaker, text: sel.length < sentence.length ? sentence : sel }] }, score);
    const pick = r.nodes[0];
    const own = score(sel) || score(sentence);
    const speaker = seg.speaker !== NARR() ? seg.speaker : actorIn(sentence) || NARR();
    const emotion = own ? { speaker, ...own } : { speaker, emotion: 'anticipation', intensity: 1 };
    if (pick) {
      return {
        ...pick,
        place: pick.place || placeIn(full) || place || '',
        quote: sentence.length > sel.length ? sentence : pick.quote,
        importance: 3,
      };
    }
    const where = placeIn(sentence) || placeIn(full) || place || '';
    const short = sel.length <= 12 && !/[.!?…]/.test(sel);
    const name = short ? sel : sel.split(/\s+/).slice(0, 3).join(' ').slice(0, 16);
    const summary = (short ? sentence : sel).slice(0, 80);
    return {
      kind: 'event', name, aliases: [], summary, place: where, people: actorIn(sentence) ? [actorIn(sentence)] : [], state: 'open',
      links: [], quote: sentence, emotion, reinject: summary, importance: 3,
    };
  };

  return { extract, manual, scoreEmotion, sentences, placeIn };
})();
