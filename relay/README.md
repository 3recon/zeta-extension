# 제작자 서버 (Gemini 중계)

면접관처럼 API 키가 없는 사람도 확장을 실제 대화로 써 볼 수 있게, 제작자의 Gemini 키를 이 서버에만 두고 대신 부릅니다(판단 기록 D109).

```
확장(서비스 워커) ──────▶ 이 서버(Vercel) ──제작자 키──▶ Google Gemini
```

- 키는 Vercel 환경 변수에만 있습니다. 확장, 레포, 응답 어디에도 나오지 않습니다.
- 대화 내용은 저장하지 않고 넘기기만 합니다.
- 확장은 설치하자마자 이 서버를 씁니다(D111). 그래서 기본은 접속 코드를 검사하지 않습니다. 허용한 모델만 부르고, 하루 요청 수에 한도가 있습니다.
- 남용되면 `REQUIRE_CODE=true`로 코드 검사를 켜고 다시 배포하면, 코드 없는 요청은 바로 막힙니다. 그때는 확장 설정에서 접속 코드를 넣어야 쓸 수 있습니다.
- 결제를 등록하지 않은 무료 Gemini 키를 쓰면, 누가 마구 써도 돈이 나가지 않습니다.
- Google의 오류(503 과부하 등)는 그대로 확장에 돌려줍니다. 그래서 확장의 '다른 모델로 넘어가기'(D107)가 똑같이 동작합니다.

## 배포 (처음 한 번)

1. **Gemini 키 준비**
   - [Google AI Studio](https://aistudio.google.com)에서 키를 만듭니다.
   - 결제를 등록했다면 Google Cloud 콘솔에서 **예산 알림이나 한도**도 걸어 둡니다.
2. **Vercel에 프로젝트 만들기**
   - vercel.com에서 GitHub로 로그인합니다.
   - **Add New → Project**를 누르고 이 레포를 고릅니다.
   - **Root Directory**를 `relay`로 바꿉니다. Framework Preset은 `Other`로 두면 됩니다.
3. **Environment Variables 넣기** (배포 전에)

   | 이름 | 값 |
   |---|---|
   | `GEMINI_API_KEY` | 1에서 만든 키 |
   | `REQUIRE_CODE` | (선택) `true`면 접속 코드를 검사합니다. 기본은 검사하지 않습니다 |
   | `RELAY_CODE` | (`REQUIRE_CODE`가 `true`일 때 필수) 접속 코드. 영문·숫자·`-`만 씁니다 |
   | `DAILY_LIMIT` | (선택) 하루 최대 요청 수. 기본 500 |
   | `ALLOWED_MODELS` | (선택) 기본 `gemini-flash-latest,gemini-flash-lite-latest` |

4. **Deploy**를 누릅니다. 주소(예: `https://zeta-relay-xxxx.vercel.app`)가 나옵니다.
5. **동작 확인** (PowerShell)

   ```powershell
   Invoke-RestMethod -Uri https://<내 주소>/api/status
   ```

   `ok: True`, `remaining: 500`처럼 나오면 됩니다.
6. **확장에 주소 넣기**
   - `extension/src/shared/settings.js`의 `RELAY_URL`에 주소를 적고 커밋합니다.
   - 확장은 설치하자마자 이 주소로 동작합니다. 면접관은 따로 설정할 것이 없습니다.
   - 주소는 공개돼도 괜찮습니다. 코드 없이는 쓸 수 없습니다.

## 면접관 안내 문구 (예)

> 확장을 설치하고 제타 채팅방을 열면 바로 동작합니다.
> 하루 사용 횟수에 한도가 있습니다. 내 API 키가 있으면 Claude·Gemini API 방식으로도 쓸 수 있습니다.

## 하루 한도를 정확히 세려면 (선택)

Vercel은 요청이 많으면 서버 인스턴스를 여러 개 띄웁니다. 기본 설정에서는 인스턴스마다 따로 세서 한도가 대략적입니다. 정확히 세려면 아래처럼 합니다.

1. Vercel 프로젝트의 **Storage → Marketplace → Upstash (Redis)**를 무료로 연결합니다.
2. `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` 환경 변수가 생기면 다시 배포합니다.
3. `/api/status`에 `sharedCounter: true`가 보이면 됩니다.

## 테스트

```powershell
npm run test:relay
```

실제 Google과 Vercel은 부르지 않고, 코드 없이 쓰기와 코드 검사 켜기, 모델 제한, 하루 한도, 오류 전달, 키 노출 여부를 확인합니다.

## 끝낼 때

- 면접 기간이 끝나면 Vercel 프로젝트를 지우거나 `REQUIRE_CODE=true`로 막습니다.
- Google AI Studio에서 그 키를 삭제합니다.
