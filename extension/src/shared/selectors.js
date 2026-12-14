// 제타 DOM·URL 셀렉터는 이 파일 한 곳에만 둔다. 제타 화면이 바뀌면 여기만 고친다.
// 근거: docs/m0-results.md, docs/decisions/202612112301(실측셀렉터와M2감지저장설계).html (2026-12-11 실측)
ZST.SEL = Object.freeze({
  hosts: {
    top: /(^|\.)zeta-ai\.io$/,
    frame: 'frame.pingpong.ai',
  },
  top: {
    // /ko/rooms/<uuid>  (비주얼노벨 /ko/vn/rooms/<uuid> 는 범위 밖이라 맞지 않게 한다)
    roomPath: /^\/(?:[a-z]{2}(?:-[A-Za-z]{2,4})?\/)?rooms\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i,
    chatFrame: 'iframe[src*="frame.pingpong.ai/v2/index.html"]',
    // 채팅 위 제목 줄(뒤로가기·방 이름·메뉴). 클래스 이름 대신 위치로 찾는다: 채팅 가운데 위쪽 끝을 짚어,
    // 그 점을 덮는 요소 중 맨 위에 붙어 있고 높이가 이 범위인 것. 패널 머리를 이 줄에 맞춘다(D100).
    header: Object.freeze({ probeY: 2, maxTop: 4, minH: 36, maxH: 96 }),
  },
  frame: {
    chatPath: '/v2/index.html',
    log: '[role="log"][aria-label="Chat messages"]', // 스크롤 영역 (column-reverse, 가상 목록)
    message: '[data-key][data-index]', // data-index는 불러온 목록 기준이라 ID로 쓰지 않는다
    ignoreKey: /^first-guide$/, // 방 첫 안내문
    serverKey: /^message-MESSAGE-/, // 새로고침 뒤에도 유지되는 키
    localKey: /^(local-reply-|pending-)/, // 이번 세션에만 쓰이는 임시 키
    aiMarker: '.swiper', // AI 답변 (다시 생성한 답이 슬라이드로 붙는다)
    aiText: '.swiper-slide-active', // 지금 보이는 답
    aiBlock: ':scope > div > div', // 활성 슬라이드 안의 서술·대사 블록 (차례대로)
    blockSpeaker: '.caption1', // 대사 블록의 화자 이름 (서술 블록에는 없다)
    blockText: '.whitespace-pre-wrap', // 블록 본문
    userMarker: '.ml-auto', // 오른쪽 정렬된 사용자 메시지
    userText: '.chat',
    doneButtons: 'button[aria-label="Regenerate answers"], button[aria-label="Edit message"]', // 생성이 끝나야 붙는 버튼
    sendButton: '[data-testid="chat-send-button"]', // 생성 중에는 disabled
    input: 'textarea[name="message"]',
  },
});
