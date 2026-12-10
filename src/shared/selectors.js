// 제타 DOM·URL 셀렉터는 이 파일 한 곳에만 둔다. 제타 화면이 바뀌면 여기만 고친다.
// 근거: docs/m0-results.md (2026-12-11 실측)
ZST.SEL = Object.freeze({
  hosts: {
    top: /(^|\.)zeta-ai\.io$/,
    frame: 'frame.pingpong.ai',
  },
  top: {
    // /ko/rooms/<uuid>  (비주얼노벨 /ko/vn/rooms/<uuid> 는 범위 밖이라 맞지 않게 한다)
    roomPath: /^\/(?:[a-z]{2}(?:-[A-Za-z]{2,4})?\/)?rooms\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i,
    chatFrame: 'iframe[src*="frame.pingpong.ai/v2/index.html"]',
  },
  frame: {
    chatPath: '/v2/index.html',
    // 아래는 요구사항 문서 기준 추정값. M2에서 m0-probe 실측으로 확정한다.
    message: '[data-key]',
    messageIndex: '[data-index]',
    loading: '[class*="message-loading"]',
    input: 'textarea',
  },
});
