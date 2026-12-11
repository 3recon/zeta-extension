// 공용 도구
ZST.norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// FNV-1a 32비트 → 8자리 16진수. 메시지 본문 식별용(보안 용도 아님)
ZST.hash = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
};
