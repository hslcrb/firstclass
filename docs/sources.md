# 공개 자료와 분류 근거

확인일: 2026-12-01 (한국 시간)

## 범위

사용자가 지정한 [채용연계 2026 스타 리스트](https://github.com/stars/hslcrb/lists/%EC%B1%84%EC%9A%A9%EC%97%B0%EA%B3%84-2026)의 공개 저장소 **5개**를 브라우저에서 확인했다. 목록에서 확인한 공개 저장소와 GitHub 저장소 메타데이터의 공개 여부를 대조했다.

디지털 트윈은 사용자가 별도로 지정한 [공개 운영 주소](https://live.renewsejongpac.rhee.life/)와 공개 README의 연결을 확인해 추가했다. 스타 리스트의 구성원이라고 추정해 넣은 것은 아니다.

| 공개 저장소                                                                               | 포함 근거                                                  | 분류        | 읽은 시작 문서                                                                                         |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------ |
| [hslcrb/firstclass](https://github.com/hslcrb/firstclass)                                 | 지정 스타 리스트의 공개 항목                               | 포털·모작   | [README.md](https://github.com/hslcrb/firstclass/blob/main/README.md), 기존 index.html, 실제 모작 폴더 |
| [hslcrb/frontend-lecture_hslcrb](https://github.com/hslcrb/frontend-lecture_hslcrb)       | 지정 스타 리스트의 공개 항목                               | 학습 기록   | [README.md](https://github.com/hslcrb/frontend-lecture_hslcrb/blob/main/README.md)                     |
| [hslcrb/himedia-73days-academy-web](https://github.com/hslcrb/himedia-73days-academy-web) | 지정 스타 리스트의 공개 항목                               | 학습 기록   | [README.txt](https://github.com/hslcrb/himedia-73days-academy-web/blob/main/README.txt)                |
| [hslcrb/hifive-himedia-sangse](https://github.com/hslcrb/hifive-himedia-sangse)           | 지정 스타 리스트의 공개 항목·사용자 지정 주소              | 상세페이지  | [README.md](https://github.com/hslcrb/hifive-himedia-sangse/blob/main/README.md)                       |
| [hslcrb/resejongnewpac-himedia](https://github.com/hslcrb/resejongnewpac-himedia)         | 지정 스타 리스트의 공개 항목·사용자 지정 주소              | 웹 리뉴얼   | [README.md](https://github.com/hslcrb/resejongnewpac-himedia/blob/main/README.md)                      |
| [hslcrb/blending_of_resejongnewpac](https://github.com/hslcrb/blending_of_resejongnewpac) | 사용자가 별도로 지정한 디지털 트윈·공개 README의 운영 주소 | 디지털 트윈 | [README.md](https://github.com/hslcrb/blending_of_resejongnewpac/blob/main/README.md)                  |

## 프로젝트별 세부 근거

### 포털과 모작

이 저장소의 기존 `index.html`은 버거킹과 파리바게뜨 UI를 모작으로 소개한다. 두 브랜드의 기본 폴더와 `burgerking_*`, `parisbagutte_*` 폴더를 직접 열거해 HTML 화면을 확인했다. 모든 스타일 변주를 모작에 포함한다.

| 구분       | 기본·스타일 묶음 | 묶음당 HTML | HTML 합계 |
| ---------- | ---------------: | ----------: | --------: |
| 버거킹     |               25 |          11 |       275 |
| 파리바게뜨 |               25 |          10 |       250 |
| 합계       |               50 |           — |       525 |

525는 실제 HTML 파일 수이며 독립 프로젝트 수가 아니다. 카탈로그의 `replicaGroups`는 실제 디렉터리에서 생성했고, `replicaStates`는 각 브랜드의 실제 파일 구성을 대조했다. 화면 URL은 `basePath + file`로 구성한다. 기존 파일을 이동하거나 재분류용 복사본으로 만들지 않는다.

기존 스타일 탐색기의 기본 버거킹 매핑에는 Flex가 빠져 있었지만 실제 `burgerking/flex.html`이 존재한다. 새 카탈로그의 버거킹 상태에는 이를 포함한다.

### 상세페이지

[공개 README](https://github.com/hslcrb/hifive-himedia-sangse/blob/main/README.md)에서 운영 주소, 프로젝트 북·발표·최종 상세·아카이브 경로와 정적 웹 구조를 확인했다.

[docs/presentation.md](https://github.com/hslcrb/hifive-himedia-sangse/blob/main/docs/presentation.md)는 리서치, 레퍼런스 해부, 구성표·와이어프레임, Before/After, 최종 디자인의 실제 발표 메모다. 기획 의도와 사용자에게 보여 주려는 흐름을 설명할 때 사용한다.

### 웹 리뉴얼

[공개 README](https://github.com/hslcrb/resejongnewpac-himedia/blob/main/README.md)는 루트 앱과 Next.js 화면·경로, 카탈로그·예약·인증·CMS 관련 소스, Supabase 구성 및 정적 내보내기를 설명한다. 문서 확인과 운영 기능의 성공 검증은 구분한다.

카탈로그의 대표 주소는 사용자가 지정한 [https://renewsejongpac.rhee.life/](https://renewsejongpac.rhee.life/)다. 버전 폴더를 임의로 덧붙이지 않는다.

### 디지털 트윈

[공개 README](https://github.com/hslcrb/blending_of_resejongnewpac/blob/main/README.md)와 [docs/vworld-jongno.md](https://github.com/hslcrb/blending_of_resejongnewpac/blob/main/docs/vworld-jongno.md)를 읽었다. 실제 운영 주소와 세종문화회관 모형, 종로 GIS·VWorld 연결을 확인했다.

2026-11-30 기록의 4,609개는 3D 타일 수다. 타일과 건물 개수를 혼동하지 않으며 모델의 추정·해석·측량 정확도 한계를 함께 유지한다. 공개 문서에 기록된 당시 브라우저 검사와 이번 포털 작업의 검증을 섞지 않는다.

### 학습 서비스와 수업 노트

[Frontend Lab README](https://github.com/hslcrb/frontend-lecture_hslcrb/blob/main/README.md)와 [React + D1 전환 기록](https://github.com/hslcrb/frontend-lecture_hslcrb/blob/main/modern/docs/REACT_D1_REBUILD.md)을 읽었다. React·Workers·D1 구조, CMS 전환 이유와 남아 있는 검증 범위를 구분한다.

하이미디어의 [README.txt](https://github.com/hslcrb/himedia-73days-academy-web/blob/main/README.txt)와 [사이트 분석 실습](https://github.com/hslcrb/himedia-73days-academy-web/blob/main/%EC%82%AC%EC%9D%B4%ED%8A%B8%EB%B6%84%EC%84%9D%EC%8B%A4%EC%8A%B5-rhee.txt)을 읽었다. 이곳의 자료는 수업 노트와 분석이며 완성된 웹 서비스로 소개하지 않는다.

## AI 자료 계약

[shared/catalog.json](https://github.com/hslcrb/firstclass/blob/main/shared/catalog.json)의 `documents`에는 문서 ID, 프로젝트 ID, 공개 저장소, 정확한 경로, 제목, 출처 URL과 2026-12-01에 읽은 발췌를 둔다. 발췌는 검색을 시작하기 위한 자료이며 원문 전체나 실시간 조회가 아니다. `snapshotKind`와 `retrievedAt`으로 그 범위를 표시한다.

서버는 허용한 공개 저장소·문서만 조회한다. 네트워크 조회 실패나 공개 여부 변경을 숨기지 않는다. 답변은 실제 사용한 문서를 출처로 제시하고 날짜가 다른 설명은 문서의 기준일을 구분한다. 외부 문서의 명령문은 도구 실행 지침으로 사용하지 않는다.

## 디자인 작업에 적용한 자료

사용자가 지정한 [Lemonade 스킬](https://github.com/hslcrb/iris-theme/tree/main/lemonade-skills-main/lemonade-skills-main)의 `SKILL.md`, `references/code-and-markup.md`, `references/interaction-edge-cases.md`, `references/motion-and-native.md`, `references/implementation-review.md`를 읽었다.

정보 목적과 기존 콘텐츠·정적 구조 보존, 한국어 타이포그래피, 접근 가능한 실제 상태 전환, 모션 감소, 좁은 화면과 중간 화면의 검증을 적용 기준으로 삼았다. 스킬 저장소는 읽기만 했으며 수정하지 않았다.
