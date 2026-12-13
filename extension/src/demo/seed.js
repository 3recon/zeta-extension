// 시연용 이야기 (v3 D53, v4 D90): 데모 모드에서 '시연용 이야기 불러오기'를 누르면 이 방에 1~41턴의 사건을 채운다.
// 시연 때 40턴을 직접 치지 않고도 스토리 타임라인을 바로 보여 주기 위한 것이다. 이름은 데모 사전(lexicon.js)의 장면과 맞춘다.
// 그래서 불러온 뒤 실제 대화에서 같은 장면이 다시 나오면 같은 사건에 다시 등장으로 쌓인다(FR-08).
// 1턴 '장부 감추기' + 9턴 '외상 부인'이 이어져 첫 퀘스트 '장부의 주인을 밝혀라'가 발행된다(FR-25, quests.js DEMO).
ZST.DEMO_SEED = Object.freeze({
  turn: 41,
  events: [
    {
      name: '장부 감추기', turn: 1, place: '주막', summary: '주모가 장부를 황급히 치마폭에 감췄다', people: ['주모'], state: 'open', links: [],
      emotion: { speaker: '주모', emotion: 'fear', intensity: 3 }, quote: '주모가 "이, 이건 아무것도 아니에요" 하며 장부를 치마폭에 감춘다.', reinject: '주모가 두려워하며 장부를 치마폭에 감췄던 일',
    },
    {
      name: '옥가락지의 사연', turn: 6, place: '주막', summary: '주모가 옥가락지만은 팔 수 없다며 울었다', people: ['주모'], state: 'resolved', links: [],
      emotion: { speaker: '주모', emotion: 'sadness', intensity: 2 }, quote: '"이것만은… 이것만은 안 됩니다." 주모가 가락지를 움켜쥐고 운다.', reinject: '주모가 옥가락지만은 팔 수 없다며 울었던 일',
    },
    {
      name: '외상 부인', turn: 9, place: '', summary: '김 진사가 외상값 따위 모른다며 버텼다', people: ['김 진사'], state: 'open', links: ['장부 감추기'],
      emotion: { speaker: '김 진사', emotion: 'anger', intensity: 2 }, quote: '"외상이라니, 나는 모르는 일이오!" 김 진사가 언성을 높인다.', reinject: '김 진사가 화를 내며 외상값 따위 모른다고 버텼던 일',
    },
    {
      name: '사라진 여인', turn: 18, place: '저잣거리', summary: '은장도를 떨어뜨린 여인이 인파 속으로 사라졌다', people: [], state: 'open', links: [],
      emotion: { speaker: '서술', emotion: 'surprise', intensity: 2 }, quote: '여인은 돌아보지도 않고 인파 속으로 사라졌다.', reinject: '은장도를 떨어뜨린 여인이 인파 속으로 사라졌던 일',
    },
    {
      name: '은장도 소문', turn: 27, place: '', summary: '대장장이가 은장도의 문양이 양반가의 것이라고 귀띔했다', people: ['대장장이'], state: 'open', links: ['사라진 여인'],
      emotion: { speaker: '대장장이', emotion: 'anticipation', intensity: 2 }, quote: '"이 문양은 예사 집안 것이 아니오." 대장장이가 은장도를 이리저리 살핀다.', reinject: '대장장이가 은장도의 문양을 알아보았던 일',
    },
    {
      name: '장부를 내던진 사또', turn: 34, place: '관아', summary: '사또가 장부를 보고 격분해 바닥에 내던졌다', people: ['사또'], state: 'open', links: ['장부 감추기'],
      emotion: { speaker: '사또', emotion: 'anger', intensity: 3 }, quote: '사또가 장부를 바닥에 내던지며 호통친다.', reinject: '사또가 장부를 보고 격분해 바닥에 내던졌던 일',
    },
    {
      name: '김 진사 소환', turn: 41, place: '', summary: '포졸이 김 진사를 관아로 불러들였다', people: ['김 진사', '포졸'], state: 'open', links: ['외상 부인'],
      emotion: { speaker: '서술', emotion: 'anticipation', intensity: 2 }, quote: '포졸 둘이 김 진사를 앞세우고 들어선다.', reinject: '포졸이 김 진사를 관아로 불러들였던 일',
    },
  ],
});
