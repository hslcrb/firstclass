# Firstclass interactive portal design

## Purpose and authorization

The user's December 1 request authorizes implementation of the existing `hslcrb/firstclass` project as an intermediate portal for approximately four months of recruitment-linked learning and project work. It is a directory with a grounded project guide, not a replacement for the linked projects. Only this repository is edited. Existing static routes and project files remain available. The user explicitly says to implement all of the requested work; implementation proceeds without another design approval round.

## Verified starting point

- Baseline commit: `7cdb90e` on `main` (fresh isolated clone, no preexisting changes or test runner).
- Production `https://first.rhee.life/` is an existing Vercel static deployment.
- Public starred collection: five public repositories verified on December 1. The separately requested digital twin is a sixth public source. Only public sources enter the catalog and agent.
- Local replica suites: 25 Burger King groups × 11 screens plus 25 Paris Baguette groups × 10 screens = 525 screens. All 50 groups belong to 모작.
- Specified destinations: `https://first.sangse.rhee.life/`, `https://renewsejongpac.rhee.life/`, and `https://live.renewsejongpac.rhee.life/`.

## Chosen architecture

Keep the static host and directories. Use semantic Korean HTML, locally hosted Pretendard, authored TypeScript, compiled browser JS/CSS, and a shared catalog. A standalone Cloudflare Worker runs the real Strands TypeScript SDK and OpenAI Responses provider. A SQLite Durable Object atomically maintains network and global quotas. The static frontend calls the API's explicit configured origin with exact CORS. IndexedDB retains bounded conversation and preference data on the user's device. Keys never reach the static build.

Alternative considered: moving the whole site into a React/Next application would complicate the existing 525 static routes. Vercel functions alone would require an additional persistent datastore for strict quotas. The selected design preserves the actual hosting arrangement and separates the only component needing a persistent execution environment.

## Visual design

Use a warm off-white workspace, deep ink typography, periwinkle interaction accents, a small persistent category rail, generous editorial headings, and actual project captures. Generated tactile clay folder and speech-bubble assets add a small physical accent. Framer's supplied pages inform typographic hierarchy and concise project presentation, without copying its branding. Main content remains Korean. Motion serves selection, focus, continuity, and feedback: short staggered entrance, card pointer depth, responsive command suggestions, and transitions that honor reduced-motion preferences.

## Functional contracts

1. Categories are visible from the first screen. Search filters the eight project entries; no-result text offers a real reset. Selected category is preserved across reload and browser history.
2. The replica explorer selects brand, one of 25 real style directories, and the selected brand's 10 or 11 real screen states. It shows an iframe preview and a normal same-tab destination link. No route is renamed.
3. All new/affected navigation and source links use the current tab. The existing style explorer's explicit new-tab actions are corrected.
4. AI dialogs support keyboard opening/closing, IME-safe submission, waiting, cancellation, quota errors, unconfigured service, upstream failure, sources, and clearing local history. Never fabricate an AI reply when the API is unavailable.
5. API validates bounded input/history, checks scope before answering, only reads server-owned public document IDs, treats retrieved text as untrusted, and returns source links tied to documents actually retrieved.
6. Quotas are reserved before any paid call: defaults per network 3/minute, 20/hour, 50/Korea calendar day; global 12/minute, 100/hour, 300/day. The values are implementer defaults and configurable. Raw IPs are not persisted. A quota-store error fails closed.
7. OpenAI secrets are absent at the starting point. A real paid response is only claimed after an actual key-backed check. Missing configuration is an honest service state.

## Expected states and evidence

Check desktop 1440, intermediate 768, and mobile 390 px; keyboard navigation and dialog focus; empty search; both replica brands including Burger King Flex; same-tab routes; IndexedDB reload and clear; timeout/cancellation; reduced motion; quota windows/concurrency and source constraints. Save relevant screenshots and test results. No GitHub Actions workflow is introduced.
