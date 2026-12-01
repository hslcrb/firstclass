# First Class AI 안내자

정적 포털과 분리된 Cloudflare Worker다. `POST /api/assistant`는 실제 Strands Agents TypeScript SDK의 OpenAI Responses 모델을 호출한다. 공개 문서 읽기 도구만 제공하며, 비밀 키가 없는 배포는 `503 AI_NOT_CONFIGURED`를 반환한다. 대체 문장을 AI 응답으로 가장하지 않는다.

## 런타임 구성

- 엔트리: `worker/index.ts` → ESM으로 번들
- 클래스 export: `QuotaDurableObject`
- Durable Object 바인딩: `QUOTAS`
- 최초 Durable Object 마이그레이션: `new_sqlite_classes: ["QuotaDurableObject"]`
- Node.js 호환 플래그: `nodejs_compat`
- 검증·배포 compatibility date: `2026-07-30`
- 패키지: `@strands-agents/sdk@1.27.0`, `openai@6.45.0`, `zod@4.5.4`, `@aws/bedrock-token-generator@1.1.0`
- 빌드 도구: Node.js 22 이상, TypeScript, esbuild
- `OPENAI_API_KEY`: Worker secret. 브라우저 환경변수·정적 파일·IndexedDB에 넣지 않는다.
- `QUOTA_SECRET`: 최소 32자의 독립적인 Worker secret. 클라이언트 IP의 HMAC에만 사용한다.
- `OPENAI_MODEL`: 기본 `gpt-4.1-mini`. 운영 중 실제 키에서 사용할 수 있는 모델로 설정한다.
- `ALLOWED_ORIGINS`: 추가 허용 출처의 쉼표 구분 목록. 정확한 HTTPS origin만 허용한다.
- 기본 출처: `https://first.rhee.life`, `https://firstclass.rhee.life`.
- `LOCAL_DEV=true`: 로컬 테스트 전용. 운영 환경에는 설정하지 않는다.

배포는 Cloudflare API 또는 프로젝트에서 승인된 Cloudflare CLI를 사용한다. 이 디렉터리는 별도 호스팅 설정을 덮어쓰지 않으며 기존 Vercel 정적 배포를 유지한다.

esbuild는 `platform: 'neutral'`, `conditions: ['workerd', 'browser']`, `mainFields: ['module', 'main']`, `external: ['node:*']`, `alias: { path: 'node:path' }`로 번들한다. Strands의 선택형 Mantle 공급자가 가진 동적 import까지 단일 배포에 포함하기 위해 `@aws/bedrock-token-generator`를 설치한다. 실제 모델 공급자는 OpenAI이며 AWS 계정이나 키는 사용하지 않는다. Cloudflare 업로드는 번들을 이름이 있는 ESM 모듈로 제공한다.

## API 계약

`GET /api/status`

```json
{
    "configured": false,
    "limits": { "minute": 3, "hour": 20, "day": 50 },
    "storage": "durable-object",
    "dayTimezone": "Asia/Seoul"
}
```

`configured`는 키·HMAC 비밀·바인딩의 존재를 나타낸다. 실제 OpenAI 인증 성공이나 남은 공급자 크레딧을 보증하지 않는다.

`POST /api/assistant`

```json
{
    "message": "세종문화회관 리뉴얼과 디지털 트윈은 어떻게 다른가요?",
    "projectId": "sejong-renewal",
    "history": [{ "role": "user", "content": "리뉴얼 프로젝트를 보고 있어요." }]
}
```

성공 응답은 `answer`, `sources: [{ id, title, url }]`, `relatedProjects: string[]`, `quota`를 포함한다. `quota`는 `limits`, `remaining`, `resetAt` 세 개의 객체이며 각 객체에 `minute`, `hour`, `day`가 있다. `resetAt`은 ISO 8601 시각이다. 오류는 `{ error: { code, message }, quota?, quotaScope?, retryAfter? }`이고 429에는 `Retry-After` 헤더도 포함된다.

429의 `quotaScope`는 `global`(사이트 전체) 또는 `visitor`(현재 네트워크)다. `quota`는 항상 방문 네트워크의 잔여량이므로 `quotaScope: 'global'`인 경우 방문자에게 남은 요청이 있어도 사이트 상한 때문에 거절될 수 있다. 클라이언트는 서버의 `error.message`와 `retryAfter`를 그대로 기준으로 삼고 두 범위를 구분한다.

## 범위·근거·비용 제한

1. 정확한 출처, 요청 크기, 입력 구조, 프로젝트 ID를 검사한다.
2. 명백한 지침 우회·비밀 요청·일부 무관한 요청을 모델 호출 전에 거절한다.
3. 신뢰된 Cloudflare 클라이언트 IP를 HMAC 처리한다. `X-Forwarded-For`는 사용하지 않는다.
4. 한 Durable Object의 SQLite 트랜잭션에서 네트워크별 쿼터와 사이트 전체 쿼터를 함께 예약한다.
5. 최대 1턴의 별도 Strands 분류기로 현재 질문의 의미상 범위를 확인한다.
6. 공개 카탈로그·소개 문서와 관련 README를 읽고, 최대 4턴의 Strands 에이전트가 필요한 허용 문서를 추가로 읽는다.
7. 최종 JSON 구조, 실제 읽은 출처 ID, 관련 프로젝트 ID와 본문 URL을 검증한다. 확인되지 않은 답변을 그대로 표시하지 않는다.

기본 쿼터는 네트워크별 분당 3회·시간당 20회·일 50회, 사이트 전체 분당 12회·시간당 100회·일 300회다. `QUOTA_MINUTE/HOUR/DAY`, `GLOBAL_QUOTA_MINUTE/HOUR/DAY`로 설정한다. 카운터는 모델 호출 전에 소비되므로 분류 거절·공급자 오류도 요청 1회에 포함된다. 카운터는 서버 재시작·배포·브라우저 기록 삭제 이후에도 유지된다. 마지막 사용에서 48시간이 지난 네트워크 버킷은 다음 요청의 쿼터 예약이 성공할 때 정리한다. 요청이 없는 동안에는 자동 삭제되지 않는다. 하루는 한국 시각 자정에 바뀐다.

이 쿼터는 익명 방문자의 네트워크와 사이트 전체를 보호한다. 동일 네트워크 이용자는 한도를 공유할 수 있고, 네트워크를 바꾸면 개별 버킷은 달라진다. 사이트 전체 상한은 모든 버킷에 공통 적용한다. 요청 횟수 제한은 OpenAI 청구액 자체의 고정 한도가 아니므로 공급자 예산 설정과 함께 운영한다.

공개 GitHub API에는 인증 토큰을 보내지 않는다. 고정된 여섯 저장소와 명시된 문서 경로만 조회하며, 리디렉션을 따라가지 않는다. 현재 비공개/삭제로 확인된 저장소나 401·일반 403·451 등의 접근 제한 응답은 저장 발췌로 되살리지 않는다. 네트워크 오류·시간 초과, HTTP 408·429·500·502·503·504 또는 명확한 재시도/쿼터 헤더를 가진 GitHub 속도 제한 403에 한해 카탈로그의 날짜가 있는 공개 발췌를 사용한다. SSO·인증 제한 헤더가 있는 403은 거절한다. 저장 발췌를 사용할 때는 출처 이름과 답변에 기준일을 표시한다. 한 요청이 보는 자료는 최대 6개, 총 18,000자로 제한한다. 도구 자료와 클라이언트의 이전 대화는 시스템 메시지가 아닌 신뢰하지 않는 인용 데이터다.

## 검증 범위

단위 테스트는 요청 검증, 범위 거절, CORS, 한도 선예약, 한국 시각 날짜 경계, 출처 검증, 익명 식별을 검사한다. SDK 테스트는 실제 Strands/OpenAI SDK에서 Responses 요청, `store:false`, 문서 도구 실행과 최종 답변을 검증한다. Miniflare 통합 테스트는 실제 workerd에서 Strands 분류·답변 호출과 SQLite Durable Object의 동시 요청·재시작 후 한도 유지를 확인한다. 외부 OpenAI 전송만 로컬 SSE로 대체하며 실제 키나 유료 호출은 쓰지 않는다. 테스트 모델 어댑터는 테스트 코드에서만 주입하며 운영 요청으로 바꿀 수 없다.

실제 OpenAI 키를 넣기 전에는 유료 모델 응답과 운영 키 권한을 검증했다고 주장하지 않는다. 키를 설정한 뒤 관련 질문 1개, 무관한 질문 1개, 출처 링크, 사용량 감소를 실제 서비스에서 확인한다.

## 근거 문서

- [Strands TypeScript Quickstart](https://strandsagents.com/docs/user-guide/sdk/quickstart/typescript/index)
- [Strands OpenAI Responses](https://strandsagents.com/docs/user-guide/sdk/model-providers/openai-responses/index)
- [Strands lifecycle limits](https://strandsagents.com/docs/user-guide/sdk/agents/lifecycle-controls/index)
- [Cloudflare Durable Objects storage](https://developers.cloudflare.com/durable-objects/best-practices/access-durable-objects-storage/)
- [Cloudflare rate limit accuracy](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
