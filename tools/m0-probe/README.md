# M0 Probe (개발용 점검 확장)

채팅 iframe(`frame.pingpong.ai`) 안쪽은 바깥 페이지에서 읽을 수 없다. 이 확장은 iframe 안에서 점검 명령을 실행하고, 결과를 바깥 페이지로 돌려준다.
그래서 Claude in Chrome이나 콘솔에서 바깥 페이지 JS로 점검을 돌릴 수 있다. 결과에는 대화 원문이 들어가지 않는다(구조·길이·해시만).

**개발 중에만 로드하고, 점검이 끝나면 제거한다.** 제타 페이지의 어떤 스크립트든 명령을 보낼 수 있는 구조이기 때문이다.

## 로드

1. `chrome://extensions` → 오른쪽 위 **개발자 모드** 켜기
2. **압축해제된 확장 프로그램 로드** → 이 폴더(`tools/m0-probe`) 선택
3. 이미 열려 있던 제타 탭은 새로고침

## 사용 (바깥 페이지 콘솔 / 자동화)

```js
await m0probe('ping')                          // iframe 연결 확인
await m0probe('inspect')                       // 메시지·입력창·스크롤 구조
await m0probe('skeleton', { selector: 'body', depth: 8 })
await m0probe('query', { selector: '[data-key]', limit: 5 })
await m0probe('snapshotSave')                  // 새로고침 전
await m0probe('snapshotCompare')               // 새로고침 후
await m0probe('scrollTest')
await m0probe('watchStart') / ('watchGet') / ('watchStop')
await m0probe('dropListen', { mode: 'native' | 'manual' }) → 드래그 → ('dropResult')
await m0probe('insertTest') → ('clearInput')
await m0probe('status', {}, { target: 'ext' })
await m0probe('reload', {}, { target: 'ext' })     // 프로브 자신을 다시 읽기 → 페이지 새로고침
await m0probe('reloadMain', {}, { target: 'ext' }) // 본 확장을 껐다 켬. 디스크의 새 파일은 다시 읽지 않으니 코드 변경은 chrome://extensions 새로고침 필요
await m0probe('listExt', {}, { target: 'ext' })    // 로드된 확장의 이름·버전·사용 여부 (어느 사본이 로드됐는지 확인)
```
