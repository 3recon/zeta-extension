// 데모 모드용 고정 사전 (D22, v3 D52). API 키 없이 추출·감정 태깅 결과를 만든다. 외부로 아무것도 보내지 않는다.
// 시연 시나리오(조선시대 RPG)를 '장면'으로 적어 둔다. 답변에 장면의 키워드 조합이 나오면 미리 쓴 사건이 후보가 된다.
// - beats: 시나리오 사건. all(모두 나와야 함) + any(하나 이상) 키워드. place는 답변에 장소가 없을 때 쓰는 기본 장소.
//   items는 그 사건에 얽힌 물품, verb는 회상 문장에 쓰는 동사("주모가 두려워하며 감추던 장부").
//   emotion은 문장에서 감정을 못 찾았을 때 쓰는 장면 감정.
// - items: 시나리오 물품 + 일반 RPG 물품. 물품은 사건이나 감정과 얽혔을 때만 후보가 된다(FR-02).
// - events: 일반 사건 낱말(장면에 없는 습격·살인 등).
// - places / people: 장소 이름·인물 이름. 따로 노드로 만들지 않고 사건의 장소·관련 인물·회상 문장 주어로만 쓴다.
// - emotions: 감정별 어휘(어간). 본문에 나온 개수로 감정과 강도를 정한다.
ZST.DEMO_LEXICON = Object.freeze({
  beats: [
    {
      name: '장부 감추기', all: ['장부'], any: ['감추', '감춘', '감췄', '숨기', '숨긴', '숨겨', '치마폭'],
      place: '주막', summary: '주모가 장부를 황급히 치마폭에 감췄다', people: ['주모'], items: ['장부'], verb: '감추던', emotion: 'fear',
    },
    {
      name: '옥가락지의 사연', all: ['가락지'], any: ['울', '눈물', '팔 수', '못 팔', '안 됩니다', '흐느'],
      place: '주막', summary: '주모가 옥가락지만은 팔 수 없다며 울었다', people: ['주모'], items: ['옥가락지'], verb: '움켜쥐던', emotion: 'sadness',
    },
    {
      name: '외상 부인', all: ['김 진사'], any: ['모른다', '모르오', '모르는 일', '잡아떼', '발뺌', '시치미', '버텼', '버틴'],
      place: '주막', summary: '김 진사가 외상값 따위 모른다며 버텼다', people: ['김 진사'], items: [], verb: '', emotion: 'anger',
    },
    {
      name: '사라진 여인', all: ['은장도'], any: ['사라', '떨어뜨', '달아나', '인파'],
      place: '저잣거리', summary: '은장도를 떨어뜨린 여인이 인파 속으로 사라졌다', people: [], items: ['은장도'], verb: '떨어뜨리고 간', emotion: 'surprise',
    },
    {
      name: '장부를 내던진 사또', all: ['사또', '장부'], any: ['내던', '던지', '던졌', '격분', '호통'],
      place: '관아', summary: '사또가 장부를 보고 격분해 바닥에 내던졌다', people: ['사또'], items: ['장부'], verb: '내던졌던', emotion: 'anger',
    },
    {
      name: '김 진사 소환', all: ['김 진사'], any: ['불러들', '불러 오', '끌려', '끌고', '데려', '압송', '소환'],
      place: '관아', summary: '포졸이 김 진사를 관아로 불러들였다', people: ['김 진사', '포졸'], items: [], verb: '', emotion: 'anticipation',
    },
    {
      name: '김 진사의 자백', all: ['김 진사'], any: ['자백', '실토', '털어놓', '이실직고'],
      place: '관아', summary: '김 진사가 장부의 외상이 자기 것이라고 자백했다', people: ['김 진사'], items: ['장부'], verb: '되찾은', emotion: 'joy',
    },
  ],
  items: [
    // 시연 시나리오
    { name: '장부', aliases: ['외상 장부', '외상장부'], scenario: true, story: "'김 진사, 쌀 열 섬 외상'이 적힌 주막의 장부" },
    { name: '옥가락지', aliases: ['가락지'], scenario: true, story: '주모가 끝내 팔지 않은 어머니의 가락지' },
    { name: '은장도', aliases: [], scenario: true, story: '사라진 여인이 저잣거리에 떨어뜨린 은장도' },
    { name: '수결', aliases: [], scenario: true, story: '장부 귀퉁이에 남은 김 진사의 서명' },
    // 일반 RPG 물품
    { name: '편지', aliases: ['서찰', '서신'] },
    { name: '열쇠', aliases: [] },
    { name: '지도', aliases: [] },
    { name: '단검', aliases: ['비수'] },
    { name: '반지', aliases: [] },
    { name: '비녀', aliases: [] },
    { name: '부적', aliases: [] },
    { name: '상자', aliases: ['궤짝'] },
    { name: '인장', aliases: ['옥새'] },
    { name: '약초', aliases: [] },
    { name: '족자', aliases: [] },
  ],
  events: [
    { name: '습격', aliases: [] },
    { name: '살인', aliases: [] },
    { name: '도난', aliases: ['도둑질'] },
    { name: '혼례', aliases: [] },
  ],
  places: [
    { name: '주막', aliases: [] },
    { name: '관아', aliases: ['동헌'] },
    { name: '저잣거리', aliases: ['장터'] },
    { name: '나루터', aliases: [] },
    { name: '사당', aliases: [] },
    { name: '대장간', aliases: [] },
    { name: '동굴', aliases: [] },
  ],
  people: [
    { name: '김 진사', aliases: ['김진사'] },
    { name: '주모', aliases: [] },
    { name: '사또', aliases: [] },
    { name: '포졸', aliases: [] },
    { name: '뱃사공', aliases: [] },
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
