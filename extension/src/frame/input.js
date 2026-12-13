// FR-06 회상 넣기(입력창). 바깥 패널이 보낸 회상 문장을 채팅 입력창의 마지막 커서 위치에 넣는다.
// 입력창(React) 값은 네이티브 setter로 바꾸고 input 이벤트를 보낸다. 제타 DOM에 요소를 끼우지 않는다.
// v4(D87): 채팅 속 밑줄·사연 툴팁(FR-24)을 빼면서 marks.js에서 이 부분만 떼어 냈다.
ZST.input = (() => {
  const S = ZST.SEL.frame;
  let lastCaret = null;

  const input = () => document.querySelector(S.input);
  const setNative = (ta, v) => {
    const proto = ta instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(ta, v);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  };

  // 마지막 커서 위치에 넣는다. 앞 글자가 공백이 아니면 띄어 쓴다.
  function insert(text) {
    const ta = input();
    if (!ta || !text) return { ok: false, error: 'no-input' };
    const v = ta.value;
    const focused = document.activeElement === ta;
    const start = focused ? ta.selectionStart : lastCaret ? Math.min(lastCaret.start, v.length) : v.length;
    const end = focused ? ta.selectionEnd : lastCaret ? Math.min(lastCaret.end, v.length) : v.length;
    const before = v.slice(0, start);
    const after = v.slice(end);
    let piece = before && !/\s$/.test(before) ? ` ${text}` : text;
    if (/^\s/.test(after)) piece = piece.replace(/\s+$/, ''); // 뒤에 이미 공백이 있으면 두 칸이 되지 않게
    const next = before + piece + after;
    setNative(ta, next.slice(0, ta.maxLength > 0 ? ta.maxLength : undefined));
    const caret = Math.min(start + piece.length, ta.value.length);
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(caret, caret);
    lastCaret = { start: caret, end: caret };
    return { ok: true, length: ta.value.length };
  }

  const trackCaret = (ev) => {
    const ta = ev.target;
    if (!(ta instanceof HTMLTextAreaElement) || !ta.matches(S.input)) return;
    lastCaret = { start: ta.selectionStart, end: ta.selectionEnd };
  };

  function start() {
    ['keyup', 'click', 'select', 'input', 'focusout'].forEach((t) => document.addEventListener(t, trackCaret, true));
  }

  return { start, insert };
})();
