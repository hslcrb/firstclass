# 2026-12-02 · First Class 운영 역할 전환

## 배경과 목적
채용연계형 현장실습 결과물의 공개 진입점 역할을 Iris 제3 포트폴리오 한국어판으로 이관한다. 기존 포털을 별도로 탐색하거나 버튼을 누르지 않고 최초 HTTP 응답에서 새 주소로 이동하도록 한다.

## 대상과 범위
- 저장소: hslcrb/firstclass, 운영 브랜치 main.
- Vercel 프로젝트: firstclass. 연결 도메인 first.rhee.life, firstclass.rhee.life 및 firstclass-sandy.vercel.app.
- 고정 목적지: https://iristheme.rhee.life/third-portfolio/ko/ .
- 루트 및 모든 하위 경로에 308 Permanent Redirect 적용. 기존 경로를 목적지에 덧붙이지 않는다.
- 기존 525개 화면, UI 소스, 카탈로그, Worker는 삭제하거나 변경하지 않는다. 다만 이전 포털의 공개 URL에서 직접 제공되지 않는다.

## 실제 작업 절차
1. 저장소의 vercel.json, package.json, 정적 빌드 스크립트, 배포 문서와 개발기 디렉터리를 확인했다. 기존 설치·빌드·출력과 캐시 헤더는 보존한다.
2. Vercel 프로젝트의 세 도메인과 기존 프로젝트 라우팅 규칙이 비어 있음을 확인했다. Bulk Redirects 조회는 현재 요금제에서 403 upgrade_required로 제한되어 사용하지 않았다. 유료 업그레이드는 하지 않았다.
3. 프로젝트 수준 라우팅에 정규식 `^/.*$`, 상태 308, 고정 Location 헤더를 갖는 규칙을 추가하고 버전 `bb677278-a144-4ece-9cf5-2599a84edf6f`를 운영으로 승격했다. 규칙 ID는 `d888b445-3134-490a-9596-e20d9d442f3b`이다. 재빌드 없이 적용되는 방식이다.
4. GitHub에서도 재현되도록 vercel.json의 redirects에 `/:path*`, 고정 destination, `permanent: true`를 추가했다. 커밋: `7a394d5acc2ab6fbab0f78f426be674d35471ed0`.
5. README에 새 공식 진입점과 기존 문서의 역사적 성격을 명시했다.

## 검증 기록
- Vercel 라우팅 버전 조회에서 `isLive: true` 확인.
- 2026-12-02 10:02 KST: https://first.rhee.life/ 응답 308 Permanent Redirect 확인.
- 같은 시각: https://firstclass.rhee.life/archive.html 응답 308 Permanent Redirect 확인.
- Vercel 인증 조회 도구가 붙이는 임시 공유 쿼리를 제외한 Location의 호스트와 경로가 고정 목적지와 일치한다. 인증 쿼리 값은 기록하지 않는다.
- 비인증 HTTP 헤더의 정확한 값, 제3의 연결 도메인 응답 및 전체 빌드 테스트는 이 기록 작성 시점에 별도 확인하지 못했다.

## 운영과 복원
GitHub Actions를 추가하지 않는다. 기존 Git 연동을 유지한다. 복원하려면 Vercel 프로젝트 라우팅의 해당 규칙을 비활성화하거나 제거하고 운영에 승격한 후, Git의 redirects 변경도 되돌려야 한다. 308은 클라이언트에서 캐시될 수 있어 이미 방문한 브라우저에는 즉시 복원이 보장되지 않는다. Worker는 기존 운영 상태를 유지하며 별도 종료 작업은 이번 범위에 포함하지 않는다.
