# First Class · 작업의 출발점

> **2026-12-02 운영 역할 전환:** First Class는 독립 공개 포털 운영을 종료하고 [Iris 제3 포트폴리오 한국어판](https://iristheme.rhee.life/third-portfolio/ko/)으로 모든 공개 경로를 HTTP 308로 영구 이동합니다. 아래 내용은 전환 이전의 구현 및 보존 기록입니다. 기존 화면은 GitHub와 로컬 빌드에서 보존되지만 운영 도메인에서는 직접 열리지 않습니다. [전환 개발기](docs/development/2026-12-02-portfolio-redirect.md)

[First Class](https://first.rhee.life/)는 이호세의 2026년도 채용연계형 현장실습 AI 활용 웹 콘텐츠 실무양성교육 작업을 둘러보는 **중간 길잡이 포털**입니다.
약 4개월의 작업에서 상세페이지·웹 리뉴얼·디지털 트윈을 먼저 보여 주고, 실제 화면과 공개 코드·제작 문서로 연결합니다.
개별 프로젝트의 목적지를 찾고 차이를 이해하는 것이 이 사이트의 역할입니다.

## 먼저 둘러보기

| 분류        | 대표 목적지                                                                                                                    | 공개 코드                                                                          |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| 상세페이지  | [향을 고르는 상세페이지](https://first.sangse.rhee.life/)                                                                      | [hifive-himedia-sangse](https://github.com/hslcrb/hifive-himedia-sangse)           |
| 웹 리뉴얼   | [세종문화회관 리뉴얼](https://renewsejongpac.rhee.life/)                                                                       | [resejongnewpac-himedia](https://github.com/hslcrb/resejongnewpac-himedia)         |
| 디지털 트윈 | [세종·종로 디지털 트윈](https://live.renewsejongpac.rhee.life/)                                                                | [blending_of_resejongnewpac](https://github.com/hslcrb/blending_of_resejongnewpac) |
| 프로젝트 포털 | [First Class · 작업의 출발점](https://github.com/hslcrb/firstclass) | 이 저장소 |

포털의 프로젝트·문서·AI 출처 링크는 **현재 탭**에서 엽니다.
강사 피드백에 따라 Frontend Lab·UI 모작 두 개·수업 노트 카드는 공개 포털에서 제외했습니다.
학습 산출물인 [전체 정적 화면 목록](archive.html)과 [디자인 스타일 탐색기](style-explorer/)는 기존 주소에 보존합니다.

## 카탈로그의 범위

기준 자료는 [채용연계 2026 스타 리스트](https://github.com/stars/hslcrb/lists/%EC%B1%84%EC%9A%A9%EC%97%B0%EA%B3%84-2026)와 직접 지정한 디지털 트윈입니다.
2026-12-01에 확인한 스타 리스트의 공개 저장소는 다음 다섯 개입니다.

| 저장소                                                                             | 원본 카탈로그에 보존한 내용                          |
| ---------------------------------------------------------------------------------- | --------------------------------------------- |
| [firstclass](https://github.com/hslcrb/firstclass)                                 | 포털, 버거킹·파리바게뜨 UI 모작과 스타일 변주 |
| [frontend-lecture_hslcrb](https://github.com/hslcrb/frontend-lecture_hslcrb)       | Frontend Lab과 Blue Renaissance CMS           |
| [himedia-73days-academy-web](https://github.com/hslcrb/himedia-73days-academy-web) | AI 기반 웹 수업·사이트 분석 기록              |
| [hifive-himedia-sangse](https://github.com/hslcrb/hifive-himedia-sangse)           | 헤트라스 상세페이지와 프로젝트 북             |
| [resejongnewpac-himedia](https://github.com/hslcrb/resejongnewpac-himedia)         | 세종문화회관 웹 리뉴얼                        |

[blending_of_resejongnewpac](https://github.com/hslcrb/blending_of_resejongnewpac)는 지정된 디지털 트윈 목적지의 공개 저장소로 별도 포함합니다.
원본 카탈로그 항목은 **8개**, 현재 공개 카드는 **4개**이며 저장소 개수와 같지 않습니다.
`showInPortal: false`로 지정한 항목은 빌드 시 공개 카드에서 제외하고 원본 기록은 보존합니다.
피드백 해석·카드별 변경·마이크로 커밋과 PR·검증 결과는 [강사 피드백 반영 개발기](docs/development/2026-12-01-teacher-feedback.md)에 기록합니다.
모작은 브랜드별 기본형 1개와 스타일 변주 24개, 합계 **50묶음**입니다.
버거킹 275개와 파리바게뜨 250개를 합친 **525개 HTML 화면 경로**를 정적 배포에 보존합니다.
525개는 로그인·약관·설정 등의 상태별 화면 수이며 독립 프로젝트 수를 뜻하지 않습니다.

## 화면과 상호작용

- 분류·검색으로 작업을 좁히고 결과물을 바로 엽니다.
- 보존된 모작 스타일 탐색기는 기존 직접 주소에서 열 수 있습니다.
- 프로젝트에서 AI 질문으로 이어지고, 답변의 출처와 관련 결과물로 이동합니다.
- 움직임 감소 설정을 존중하고 키보드 탐색·모바일 화면을 지원합니다.
- 정적 HTML 경로와 자바스크립트 없이 읽을 수 있는 전체 화면 목록을 유지합니다.

## 로컬에서 실행

Node.js **22 이상**을 사용합니다. 기존 Vercel 프로젝트의 Node 설정은 24입니다.

```sh
npm ci
npm run check
npm run dev
```

[http://localhost:4176](http://localhost:4176)에서 정적 결과를 확인합니다.
`dev`는 `dist`를 제공하는 서버이며 자동 빌드나 HMR을 수행하지 않습니다.
소스를 바꾸면 다른 터미널에서 `npm run build`를 실행하고 브라우저를 새로고침합니다.
로컬 정적 미리보기만으로 운영 AI 키나 모델 응답이 검증되지는 않습니다.

| 명령                   | 하는 일                                      |
| ---------------------- | -------------------------------------------- |
| `npm run typecheck`    | 브라우저·Worker TypeScript 검사              |
| `npm test`             | 카탈로그·대화 저장·API·SDK·workerd 회귀 검사 |
| `npm run build`        | 브라우저 JS/CSS와 `dist` 정적 사이트 생성    |
| `npm run build:worker` | `.worker/index.mjs` 서버 번들 생성           |
| `npm run check`        | 타입 검사 → 테스트 → 정적 빌드 → Worker 빌드 |

GitHub Actions 워크플로는 사용하지 않습니다. 검증은 위 명령으로 수행하고 기존 배포 연결을 유지합니다.

## 소스와 빌드 결과

| 경로                                            | 역할                                                |
| ----------------------------------------------- | --------------------------------------------------- |
| `index.html`                                    | 포털 진입 화면                                      |
| `src/app.ts`, `src/portal.css`                  | 인터랙션과 화면 스타일                              |
| `src/assistant.ts`, `src/storage.ts`            | AI 연결, 응답 UI, 로컬 대화 저장                    |
| `shared/catalog.json`                           | 프로젝트·모작·에이전트 문서 발췌의 기준 자료        |
| `shared/catalog.public.json`                    | 빌드가 생성하는 브라우저 카탈로그; `documents` 제외 |
| `assets/portal/app.js`, `assets/portal/app.css` | TypeScript와 CSS를 빌드한 정적 자산                 |
| `assets/portal/config.json`                     | 공개 AI 엔드포인트 주소; 비밀 키를 넣지 않음        |
| `worker/`                                       | Strands 에이전트, 문서 도구, 서버 쿼터              |
| `dist/`                                         | 기존 525개 모작 경로를 포함한 정적 배포 결과        |

브라우저 배포에는 `worker/`, 서버 의존성, 원본 `shared/catalog.json`을 포함하지 않습니다.
에이전트의 근거 자료는 [소개 문서](docs/agent-introduction.md)와 [공개 출처 목록](docs/sources.md)에서 관리합니다.
자료 갱신 시 카탈로그·소개·출처·서버 허용 목록을 함께 확인하고 두 빌드를 다시 수행합니다.

## 실제 AI 안내자

Strands Agents TypeScript SDK와 OpenAI Responses API를 사용합니다.
서버가 질문 범위를 분류하고 허용된 공개 문서를 읽은 뒤, 실제 읽은 출처를 검증해 답변합니다.
프로젝트와 무관한 질문은 제한하며 키 미설정 상태에서 AI 답변을 가장하지 않습니다.

API 설정 주소는 [firstclass-assistant.dlghtp581.workers.dev](https://firstclass-assistant.dlghtp581.workers.dev)입니다.
최초 구현 검증 후 소유자가 `OPENAI_API_KEY`를 등록했으며 운영 상태 API의 `configured:true`를 확인했습니다.
2026-12-01 운영 화면에서 실제 모델 답변, 공개 문서 출처, 관련 결과물의 현재 탭 이동, 사용량 차감과 새로고침 뒤 대화 복원을 확인했습니다.
이번 비교 답변은 2026-12-01 저장 발췌를 사용했고 기준일을 표시했습니다. 세부 증거와 검증 범위는 [개발 기록](docs/development/2026-12-01-portal.md)에 남겼습니다.
키는 Cloudflare의 해당 Worker **Settings → Variables and Secrets → Type: Secret**에 등록합니다.
채팅·브라우저 설정·IndexedDB·Git에 키를 입력하지 않습니다.
`/api/status`의 `configured:true`는 설정 존재를 뜻하며 실제 키 인증·모델 권한·잔여 크레딧의 검증 결과는 아닙니다.
인증·권한·이용 예산·모델 설정 오류는 일반 연결 오류와 구분하며, 설정 확인이 필요한 경우 반복 재시도 버튼을 표시하지 않습니다.

기본 네트워크별 한도는 **분당 3회·시간당 20회·일 50회**, 전체 사이트 한도는 **12회·100회·300회**입니다.
하루는 한국 시각 자정에 초기화하며 한 질문에 분류·도구·답변을 위한 여러 모델 호출이 발생할 수 있습니다.
요청 횟수 제한은 금액 상한과 다릅니다. 상세한 설정·확인은 [배포 안내](docs/deployment.md)를 따릅니다.

## 브라우저에 남는 기록

IndexedDB `firstclass-portal` 버전 2에 탐색 설정과 최대 **60개 메시지**를 저장합니다.
대화 삭제는 세대 번호와 트랜잭션으로 처리해 다른 탭의 오래된 내용이 다시 저장되지 않도록 합니다.
저장소를 사용할 수 없으면 현재 탭의 메모리로 동작하며 저장 상태를 화면에 표시합니다.
이 기록은 해당 브라우저의 로컬 데이터이며 계정·기기 간 동기화나 모델의 영구 기억이 아닙니다.
대화 삭제는 서버의 사용량 카운터를 초기화하지 않습니다.

## 배포와 유지보수

기존 Vercel `firstclass` 프로젝트가 `main`의 정적 결과를 [first.rhee.life](https://first.rhee.life/)에 제공합니다.
Cloudflare Worker는 AI API만 담당합니다. 두 배포의 책임과 비밀 키를 분리합니다.
[배포·키 등록·검증·롤백](docs/deployment.md), [백엔드 API와 제한](worker/README.md), [시각 자산 출처](docs/assets.md)를 참고합니다.
작업 목적과 화면 구조는 [설계 문서](docs/superpowers/specs/2026-12-01-interactive-portal-design.md)에 기록합니다.
