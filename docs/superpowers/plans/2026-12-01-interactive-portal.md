# Firstclass Interactive Portal Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development or superpowers:executing-plans to implement the scoped tasks. The user explicitly authorizes immediate full implementation.

**Goal:** Turn the existing static link index into a responsive, interactive project portal with a real source-grounded Strands guide.

**Architecture:** Static HTML with compiled TypeScript/CSS and shared catalog; separate API Worker with atomic persisted quotas; bounded IndexedDB conversations. Existing host and static paths remain intact.

**Tech Stack:** Node 22+, TypeScript, esbuild, Strands SDK 1.27.0, OpenAI Responses, Cloudflare Durable Objects, IndexedDB, Lucide.

**Spec:** `docs/superpowers/specs/2026-12-01-interactive-portal-design.md`

## Global Constraints

- Modify only `hslcrb/firstclass`; read public reference repositories without editing them.
- Preserve all 525 existing replica screens and classify all 50 groups as 모작.
- Use the three exact user-provided project addresses; affected links open in the current tab.
- Author TypeScript and produce static JavaScript; Korean UI, four-space authored indentation, kebab-case CSS classes.
- Do not expose keys, private repository content, or invented AI success. Do not create GitHub Actions workflows.

## Review Focus

- A private/unavailable source must not be silently retrieved or published.
- Concurrent requests cannot bypass minute/hour/day or site-wide quotas.
- Korean IME Enter, cancellation, reload, and clear-history must preserve truthful state.
- Long content and open dialogs remain usable at 390 px and with keyboard navigation.
- A valid mock/fixture response is not evidence that the live OpenAI key is configured.

## Task 1: Verified catalog and introduction

**Files:** `shared/catalog.json`, `docs/agent-introduction.md`, `docs/sources.md`.
**Interface:** projects with stable IDs and categories; 50 replica groups; two screen-state lists; allowlisted public documents with excerpt provenance.

- [x] Verify public list membership and repository visibility.
- [x] Generate groups from real directories and check all 525 paths.
- [x] Write a source-grounded introduction for the agent.
- [x] Review and commit the data foundation.

## Task 2: Static TypeScript portal

**Files:** `index.html`, `src/portal.css`, `src/app.ts`, `src/storage.ts`, `src/assistant.ts`, `scripts/build.mjs`, `scripts/dev.mjs`, `tests/portal*.test.ts`, assets.
**Interface:** DOM controls specified in `index.html`; static `assets/portal/app.js` and `app.css`; API endpoint configured in `assets/portal/config.json`.

- [x] Build the semantic shell, category rail, search/AI composer, cards, replica explorer, and native dialog.
- [x] Wire filtering, browser history, keyboard controls, source rendering, and real request states.
- [x] Persist bounded conversations/preferences with an honest in-memory fallback.
- [x] Check catalog routing, build/typecheck, and actual browser behaviors at requested widths.
- [x] Commit the portal and its generated assets.

## Task 3: Genuine grounded assistant

**Files:** `worker/**`, `scripts/build-worker.mjs`, `tests/worker*.test.ts`.
**Interface:** `GET /api/status`; `POST /api/assistant` accepts message, bounded history, optional project ID; returns answer, retrieved sources, and quota, or a typed error.

- [x] Add boundary/quota tests covering both accepted and rejected requests.
- [x] Add Strands/OpenAI model, independent semantic scope gate, and public document tools.
- [x] Add HMAC network identity and atomic persisted quotas with KST day reset.
- [x] Verify input/CORS/allowlist failures, quota rollover and concurrency, and missing-key behavior.
- [x] Bundle and exercise the Worker runtime without a paid model call.
- [x] Deploy only this project's API and verify its truthful unconfigured status.

## Task 4: Integration, review, delivery

**Files:** `README.md`, `docs/development/2026-12-01-portal.md`, `docs/deployment.md`, verification captures.

- [x] Check desktop/mobile, same-tab navigation, filter empty state, replica preview, chat history, and errors.
- [x] Run a focused independent code review and fix material findings.
- [x] Record commits, tests, visual decisions, and exact remaining configuration.
- [x] Publish detailed scoped PRs and integrate authorized changes; verify the production URL.

## Live provider verification

- [x] The owner registers `OPENAI_API_KEY` as a Cloudflare Worker Secret. The deployed status endpoint reports `configured:true`; secret values were not read or copied into the repository.
- [x] Verify quota reservation and deterministic off-topic refusal on the production portal.
- [x] Distinguish safe provider failure categories, disable hidden SDK retries, and verify the deployed failure classification without reading secrets.
- [x] Verify a successful real model answer on production, three reviewed sources, both exact same-tab destination links, quota decrement and persisted answer/source restoration after reload. Completed on 2026-12-01 after the owner confirmed provider access; the README evidence used explicitly dated saved excerpts.
- [x] Verify semantic rejection of an unrelated dinner request that includes a project name and passes the deterministic keyword layer. The classifier rejected it before answer generation.
