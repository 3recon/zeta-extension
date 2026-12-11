// 데모 모드용 고정 사전 (D22). API 키 없이 추출·감정 태깅 결과를 만든다. 외부로 아무것도 보내지 않는다.
// - nodes: 시연 시나리오(조선시대 RPG)의 노드(scenario: true, 먼저 고른다)와 일반 RPG 사물. summary가 있으면 그대로 쓰고, 없으면 원문 문장으로 만든다.
//   배경 소품(등잔·탁자 등)은 다시 쓰일 일이 드물어 넣지 않는다.
// - emotions: 감정별 어휘(어간). 본문에 나온 개수로 감정과 강도를 정한다.
ZST.DEMO_LEXICON = Object.freeze({
  nodes: [
    // 시연 시나리오
    { name: '장부', kind: 'object', aliases: ['외상 장부', '외상장부'], scenario: true, summary: '김 진사의 쌀 열 섬 외상이 적힌 주막 장부. 주모가 감추려 했다.' },
    { name: '김 진사', kind: 'person', aliases: ['김진사'], scenario: true, summary: '주막에 쌀 열 섬을 외상으로 달아 둔 양반.' },
    { name: '주모', kind: 'person', aliases: [], scenario: true, summary: '주막을 꾸리는 여인. 장부에 대해 무언가 숨기고 있다.' },
    { name: '주막', kind: 'place', aliases: [], scenario: true, summary: '이야기가 시작된 주막. 장부가 처음 나온 곳.' },
    { name: '사또', kind: 'person', aliases: [], scenario: true, summary: '고을을 다스리는 수령. 관아에서 백성을 내려다본다.' },
    { name: '관아', kind: 'place', aliases: [], scenario: true, summary: '사또가 일을 보는 관청.' },
    { name: '포졸', kind: 'person', aliases: [], scenario: true, summary: '관아를 지키는 포졸들.' },
    { name: '나루터', kind: 'place', aliases: [], scenario: true, summary: '강을 건너는 배가 서는 나루터.' },
    { name: '뱃사공', kind: 'person', aliases: [], scenario: true, summary: '나루터의 뱃사공.' },
    { name: '외상', kind: 'event', aliases: [], scenario: true, summary: '김 진사가 주막에 쌀 열 섬을 외상으로 달아 둔 일.' },
    { name: '수결', kind: 'object', aliases: [], scenario: true, summary: '장부 귀퉁이에 남은 김 진사의 서명.' },
    // 일반 RPG 사물·장소·사건
    { name: '편지', kind: 'object', aliases: ['서찰', '서신'] },
    { name: '열쇠', kind: 'object', aliases: [] },
    { name: '지도', kind: 'object', aliases: [] },
    { name: '단검', kind: 'object', aliases: [] },
    { name: '반지', kind: 'object', aliases: ['가락지'] },
    { name: '비녀', kind: 'object', aliases: [] },
    { name: '부적', kind: 'object', aliases: [] },
    { name: '상자', kind: 'object', aliases: ['궤짝'] },
    { name: '인장', kind: 'object', aliases: ['옥새'] },
    { name: '약초', kind: 'object', aliases: [] },
    { name: '엽전', kind: 'object', aliases: [] },
    { name: '족자', kind: 'object', aliases: [] },
    { name: '사당', kind: 'place', aliases: [] },
    { name: '저잣거리', kind: 'place', aliases: ['장터'] },
    { name: '대장간', kind: 'place', aliases: [] },
    { name: '동굴', kind: 'place', aliases: [] },
    { name: '습격', kind: 'event', aliases: [] },
    { name: '살인', kind: 'event', aliases: [] },
    { name: '도난', kind: 'event', aliases: ['도둑질'] },
    { name: '혼례', kind: 'event', aliases: [] },
  ],
  emotions: {
    joy: ['웃', '기뻐', '기쁘', '반갑', '반가', '즐거', '미소', '환하게', '신이 나'],
    trust: ['믿', '끄덕', '안심', '고마', '감사', '의지'],
    fear: ['두려', '겁', '무서', '떨며', '떨리', '벌벌', '덜덜', '움찔', '창백', '숨을 죽', '질려'],
    surprise: ['놀라', '놀란', '깜짝', '휘둥그레', '어리둥절', '화들짝', '뜻밖'],
    sadness: ['눈물', '울음', '울먹', '울며', '울었', '흐느', '한숨', '슬프', '슬퍼', '서글'],
    disgust: ['역겹', '역겨', '경멸', '찡그', '혀를 차', '비웃', '불쾌'],
    anger: ['격분', '화가', '화를', '노려', '소리치', '호통', '분노', '성난', '언성', '고함', '내던', '버럭'],
    anticipation: ['기대', '설레', '궁금', '기다리', '눈을 빛', '꿍꿍이', '머뭇'],
  },
  intensifiers: ['몹시', '크게', '격하게', '와락', '버럭', '극도', '잔뜩', '너무', '목놓아', '사색이'],
});
