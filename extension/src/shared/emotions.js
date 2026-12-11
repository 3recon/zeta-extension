// FR-14 감정 분류(플루치크 기본 감정 8종, 강도 1~3)와 노드 종류(FR-02).
// 색은 제타 토큰에 없는 감정 전용 토큰이다 (D28: 어두운 배경에서 읽히는 채도로 플루치크 색상환을 따름).
ZST.EMO = Object.freeze({
  keys: ['joy', 'trust', 'fear', 'surprise', 'sadness', 'disgust', 'anger', 'anticipation'],
  info: Object.freeze({
    joy: { ko: '기쁨', adverb: '기뻐하며', adj: '기뻐하던', color: '#f5c84c' },
    trust: { ko: '신뢰', adverb: '믿고', adj: '믿음을 보이던', color: '#8fd16a' },
    fear: { ko: '두려움', adverb: '두려워하며', adj: '두려움에 떨던', color: '#3fbf8f' },
    surprise: { ko: '놀람', adverb: '놀라며', adj: '놀라던', color: '#46b3e6' },
    sadness: { ko: '슬픔', adverb: '슬퍼하며', adj: '슬퍼하던', color: '#6b8cff' },
    disgust: { ko: '혐오', adverb: '꺼리며', adj: '질색하던', color: '#b77ee0' },
    anger: { ko: '분노', adverb: '격분하며', adj: '격분하던', color: '#f05f5f' },
    anticipation: { ko: '기대', adverb: '기대하며', adj: '기대에 찬', color: '#f59a4c' },
  }),
  isKey: (k) => ZST.EMO.keys.includes(k),
  clampIntensity: (n) => Math.min(3, Math.max(1, Math.round(Number(n) || 1))),
});

ZST.KIND = Object.freeze({
  keys: ['object', 'place', 'person', 'event'],
  ko: Object.freeze({ object: '사물', place: '장소', person: '인물', event: '사건' }),
  verb: Object.freeze({ object: '다루던', place: '머물던', person: '마주한', event: '겪은' }),
  isKey: (k) => ZST.KIND.keys.includes(k),
});

ZST.NARRATOR = '서술'; // 대사가 아닌 서술 블록의 화자 이름

// 받침 유무로 이/가 고르기
ZST.josa = (word, withBatchim, without) => {
  const c = String(word).trim().slice(-1).charCodeAt(0);
  if (c < 0xac00 || c > 0xd7a3) return word + without;
  return word + ((c - 0xac00) % 28 ? withBatchim : without);
};
