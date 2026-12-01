# First Class 배포·운영 안내

이 저장소의 정적 포털은 기존 Vercel 배포를 유지하고, AI API는 별도 Cloudflare Worker에서 실행합니다.
코드를 배포하는 일과 실제 OpenAI 응답을 확인하는 일은 각각 검증합니다.

## 배포 대상

| 구분                | 설정                                                                                                     |
| ------------------- | -------------------------------------------------------------------------------------------------------- |
| Vercel 프로젝트     | `firstclass`                                                                                             |
| 운영 브랜치·주소    | `main` · [https://first.rhee.life/](https://first.rhee.life/)                                            |
| 정적 설치·빌드·출력 | `npm ci` · `npm run build` · `dist`                                                                      |
| Node.js             | 로컬 22 이상, 현재 Vercel 설정 24                                                                        |
| Cloudflare Worker   | `firstclass-assistant`                                                                                   |
| API 주소            | [https://firstclass-assistant.dlghtp581.workers.dev](https://firstclass-assistant.dlghtp581.workers.dev) |
| API 번들            | `.worker/index.mjs` → 업로드 모듈 이름 `worker.mjs`                                                      |
| Worker 호환 설정    | `compatibility_date: 2026-07-30`, `nodejs_compat`                                                        |
| Durable Object      | `QUOTAS` 바인딩 → `QuotaDurableObject` 클래스                                                            |

GitHub Actions를 추가하지 않습니다. 코드 검증과 Worker 빌드는 아래 명령으로 수행합니다.

## 1. 빌드와 정적 확인

```sh
npm ci
npm run check
npm run dev
```

`npm run check`는 타입 검사·전체 테스트·정적 빌드·Worker 빌드를 순서대로 실행합니다.
정적 미리보기 주소는 [http://localhost:4176](http://localhost:4176)입니다.
소스 변경 뒤에는 `npm run build`를 직접 실행합니다. 개발 서버는 `dist`만 제공하며 자동으로 다시 빌드하지 않습니다.

정적 배포 전에 모작 50묶음·525개 화면 경로와 `archive.html`의 전체 링크를 확인합니다.
TypeScript는 `assets/portal/app.js`, 스타일은 `assets/portal/app.css`로 빌드합니다.
공개 카탈로그 `shared/catalog.public.json`에는 원본의 `documents` 항목이 포함되지 않습니다.
`worker/`, 원본 카탈로그, 서버 의존성·비밀 파일을 정적 배포에 추가하지 않습니다.

## 2. Vercel 배포

기존 `firstclass` 프로젝트에서 저장소·`main` 연결과 Node 24, 위 설치·빌드·출력 설정을 유지합니다.
리뷰한 변경을 반영한 다음 기존 Git 연결의 배포 결과 또는 Vercel의 재배포 결과를 확인합니다.
프로젝트·도메인을 새로 만들거나 525개 정적 경로를 다른 라우터로 옮길 필요가 없습니다.
프리뷰 URL에서 UI와 링크를 확인한 뒤 운영 주소에서도 같은 결과를 점검합니다.

다음 세 목적지는 정확한 HTTPS 주소를 사용하고 현재 탭에서 열어야 합니다.

- [상세페이지](https://first.sangse.rhee.life/)
- [세종문화회관 리뉴얼](https://renewsejongpac.rhee.life/)
- [세종·종로 디지털 트윈](https://live.renewsejongpac.rhee.life/)

## 3. Worker 배포

```sh
npm run build:worker
```

생성된 `.worker/index.mjs`를 **명명된 ESM 모듈 `worker.mjs`**로 업로드합니다.
Cloudflare API의 multipart 업로드에서 JS 모듈의 MIME 타입은 `application/javascript+module`을 사용합니다.
최초 생성에 필요한 메타데이터의 핵심은 다음과 같습니다.

```json
{
    "main_module": "worker.mjs",
    "compatibility_date": "2026-07-30",
    "compatibility_flags": ["nodejs_compat"],
    "bindings": [
        { "type": "durable_object_namespace", "name": "QUOTAS", "class_name": "QuotaDurableObject" },
        { "type": "plain_text", "name": "OPENAI_MODEL", "text": "gpt-4.1-mini" }
    ],
    "migrations": { "new_tag": "v1", "new_sqlite_classes": ["QuotaDurableObject"] },
    "keep_bindings": ["secret_text"]
}
```

`v1`은 최초 SQLite 클래스 생성용입니다. 이후 코드 배포에서는 이미 적용한 생성 마이그레이션을 반복하지 않습니다.
기존 `QUOTAS` 네임스페이스와 비밀 바인딩을 유지합니다. 클래스나 네임스페이스를 삭제·재생성하지 않습니다.
업로드 형식은 [Cloudflare Upload Worker API](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/methods/update/)를 따릅니다.
기존 Worker의 추가 설정이 있다면 위 최소 예시로 덮어쓰지 말고 함께 보존합니다.

## 4. 비밀 키와 모델

[Cloudflare 대시보드](https://dash.cloudflare.com/)에서 **Workers & Pages → firstclass-assistant → Settings → Variables and Secrets**를 엽니다.
다음 값을 각각 **Type: Secret**으로 등록하고 적용합니다.

| 비밀             | 용도                                                           |
| ---------------- | -------------------------------------------------------------- |
| `OPENAI_API_KEY` | 실제 OpenAI 모델 호출                                          |
| `QUOTA_SECRET`   | 신뢰된 클라이언트 IP를 HMAC으로 바꾸는 독립적인 최소 32자 비밀 |

`QUOTA_SECRET`은 배포 담당자가 생성하며 이미 등록돼 있다면 일반 배포 때 바꾸지 않습니다.
`OPENAI_API_KEY`는 최초 구현 검증 후 소유자가 Secret으로 등록했습니다. 등록 후 운영 상태 API의 `configured:true`와 기존 쿼터 바인딩 유지를 확인했습니다.
키를 채팅에 보내거나 Git·정적 JS·공개 JSON·IndexedDB에 넣지 않습니다. API 토큰도 문서·명령 기록에 하드코딩하지 않습니다.
`OPENAI_MODEL`은 일반 변수이며 기본값은 `gpt-4.1-mini`입니다. 등록한 키에서 실제 이용 가능한지 확인합니다.
`configured:true`는 비밀과 바인딩의 존재 확인입니다. 공급자 인증·모델 권한·사용 가능 크레딧은 실제 요청으로 확인해야 합니다.

공개 엔드포인트는 `assets/portal/config.json`의 `assistantEndpoint`로 연결합니다.
기본 허용 출처는 `https://first.rhee.life`, `https://firstclass.rhee.life`입니다.
프리뷰에서 AI를 검사하려면 정확한 HTTPS origin을 `ALLOWED_ORIGINS`에 추가합니다. 와일드카드는 사용하지 않습니다.
운영 Worker에는 `LOCAL_DEV=true`를 설정하지 않습니다.

## 5. 배포 후 확인

```sh
curl --fail-with-body --silent --show-error \
  'https://firstclass-assistant.dlghtp581.workers.dev/api/status'
```

키가 없다면 `configured:false`가 정상이며 질문은 `503 AI_NOT_CONFIGURED`로 처리합니다.
키 등록 후 허용된 운영 화면에서 “이 포털은 어떤 곳인가요?”를 보내 실제 답변·출처·관련 결과물 링크를 확인합니다.
키 없이 진행한 SDK·workerd 테스트는 외부 전송을 로컬로 대체한 검증이며 유료 운영 응답의 증거가 아닙니다.

**2026-12-01 운영 검증 완료:** 실제 리뉴얼·디지털트윈 비교 답변, 공개 출처 3개, 관련 목적지 2개의 현재 탭 이동,
서버 사용량 차감, 새로고침 뒤 답변·출처 복원, 프로젝트 이름을 섞은 무관한 질문의 의미 기반 거절을 확인했습니다.
해당 답변의 README 근거는 날짜를 표시한 저장 발췌였습니다. 이 결과를 원격 문서의 실시간 조회 성공이나 모든 질문의 정확성을 보장하는 것으로 해석하지 않습니다.
구체적인 입력·결과·화면 증거는 [개발 기록](development/2026-12-01-portal.md)을 참고합니다.

1. 525개 기존 모작 경로, 검색·필터·스타일/상태 선택과 세 대표 목적지를 확인합니다.
2. AI 출처가 허용된 공개 문서이고 관련 프로젝트 링크가 현재 탭에서 열리는지 확인합니다.
3. 무관한 질문 거절, 요청 취소, 네트워크 오류·근거 부족·사용량 초과의 서로 다른 안내를 확인합니다.
4. 답변 후 서버 잔여량이 감소하는지 확인합니다. 운영 한도를 소진하는 부하 검사는 로컬에서 수행합니다.
5. 두 탭에서 대화를 열고 한 탭에서 삭제한 뒤 다른 탭이 지운 내용을 다시 저장하지 않는지 확인합니다.
6. 확인한 배포 버전·커밋·시각과 실제 검증 범위를 개발 기록에 남깁니다. 미확인 항목은 완료로 쓰지 않습니다.

### 공급자 오류를 확인할 때

포털 자체 질문 한도 초과는 `429 QUOTA_EXCEEDED`입니다. 공급자의 실패와 구분합니다.

| API 오류 코드 | 운영자 확인 사항 |
| --- | --- |
| `AI_AUTH_FAILED` | 해당 Secret의 인증과 OpenAI 프로젝트 연결 |
| `AI_PERMISSION_DENIED` | 키·프로젝트의 사용 권한과 접근 제한 |
| `AI_PROVIDER_QUOTA` | OpenAI 크레딧, 프로젝트·조직 사용 예산과 한도 |
| `AI_MODEL_UNAVAILABLE` | 설정한 모델의 존재와 이용 가능 여부 |
| `AI_PROVIDER_REQUEST_REJECTED` | 모델과 요청 설정의 호환성 |
| `AI_PROVIDER_RATE_LIMIT` | 공급자의 일시적 요청 제한; 포털 사용량 제한과 별개 |
| `AI_CONNECTION_FAILED` / `AI_TIMEOUT` | 공급자 연결 또는 응답 시간 |
| `AI_RUNTIME_ERROR` | SDK·런타임 실행 경로 |

인증·권한·예산·모델·요청 설정 오류에는 반복 재시도를 안내하지 않습니다.
공급자 429가 크레딧·예산 오류인지 일시적 제한인지는 구조화된 고정 코드로 구분합니다.
HTTP 200 이후 스트림에서 발생한 예산 오류도 같은 방식으로 처리합니다.
계정별 원인 확인은 [OpenAI 오류 안내](https://developers.openai.com/api/docs/guides/error-codes)를 따릅니다.
사이트 요청 한도를 늘리거나 저장소를 지우는 조치로 공급자 설정 오류를 해결하려 하지 않습니다.

오류 응답의 `requestId`, `stage`, 있는 경우 숫자 `providerStatus`를 확인할 수 있습니다.
공급자 오류 원문·API 키·프롬프트·헤더·스택은 공개 응답이나 로그에 넣지 않습니다.
OpenAI 클라이언트의 `maxRetries:0`과 Strands Agent의 `retryStrategy:null`을 함께 적용해
SDK 내부의 별도 자동 재시도가 첫 실패를 가리거나 요청을 늘리지 않도록 합니다.

## 6. 사용량과 로컬 기록

| 범위          | 분당 | 시간당 | 하루 |
| ------------- | ---: | -----: | ---: |
| 방문 네트워크 |    3 |     20 |   50 |
| 사이트 전체   |   12 |    100 |  300 |

하루는 한국 시각 자정에 초기화합니다. `QUOTA_MINUTE/HOUR/DAY`, `GLOBAL_QUOTA_MINUTE/HOUR/DAY`로 조정합니다.
분류기 호출 전에 두 범위를 SQLite 트랜잭션으로 예약합니다. 모델 단계까지 접수된 거절·오류도 요청 횟수에 포함됩니다.
한 질문에 여러 모델 호출이 발생할 수 있으므로 이 수치는 청구 금액 상한이 아닙니다. 공급자 예산도 별도로 관리합니다.
429의 `quotaScope`가 `global`이면 방문자 잔여량이 있어도 사이트 상한에 도달한 상태입니다. 서버 문구와 `retryAfter`를 따릅니다.
마지막 사용 후 48시간이 지난 HMAC 버킷은 **다음 성공한 쿼터 예약 때** 정리합니다. 유휴 상태에서는 자동 삭제되지 않습니다.

브라우저는 IndexedDB `firstclass-portal` v2에 최대 60개 메시지와 탐색 설정을 저장합니다.
세대 번호와 트랜잭션으로 여러 탭의 대화 삭제를 처리하며, 계정·기기 간 동기화는 하지 않습니다.
브라우저 기록을 지워도 서버 쿼터가 초기화되지는 않습니다.

## 7. 자료 갱신과 롤백

프로젝트를 바꿀 때는 `shared/catalog.json`, [소개 문서](agent-introduction.md), [출처 목록](sources.md)을 함께 갱신합니다.
새 문서는 `worker/knowledge.ts`의 저장소·경로 허용 목록에도 추가하고 실제 공개 여부·기준일을 확인합니다.
소개 문서를 고치면 카탈로그의 `firstclass-introduction.snapshot`도 같은 내용으로 갱신합니다. 이 발췌가 배포에 포함되는 안내 자료입니다.
`npm run check` 후 정적 사이트와 Worker를 함께 갱신합니다. `catalog.public.json`은 직접 편집하지 않습니다.
접근 제한·삭제된 문서를 장애로 취급해 오래된 발췌를 되살리지 않습니다. 자세한 조건은 [Worker 안내](../worker/README.md)를 참고합니다.

정적 UI 문제는 Vercel에서 이전 정상 배포를 운영으로 복원합니다. Worker 문제는 호환되는 이전 정상 코드 버전으로 되돌립니다.
롤백 중에도 **기존 `QUOTAS` 저장소·클래스·`QUOTA_SECRET`·OpenAI 비밀을 보존**합니다. 데이터를 삭제해 한도를 초기화하지 않습니다.
현재 마이그레이션과 API 계약이 이전 코드와 호환되는지 확인하고 복원 뒤 상태·출처·쿼터를 다시 검사합니다.
AI만 잠시 숨겨야 하면 공개 엔드포인트 설정을 비우고 정적 빌드를 갱신할 수 있습니다. 프로젝트 탐색은 계속 유지합니다.
