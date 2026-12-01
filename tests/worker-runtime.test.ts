import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { build } from 'esbuild';
import { createFetchMock, Miniflare } from 'miniflare';

async function bundle(entry: string): Promise<string> {
    const result = await build({
        entryPoints: [entry],
        absWorkingDir: resolve('.'),
        bundle: true,
        write: false,
        format: 'esm',
        platform: 'neutral',
        conditions: ['workerd', 'browser'],
        mainFields: ['module', 'main'],
        target: 'es2022',
        external: ['node:*'],
        alias: { path: 'node:path' },
        legalComments: 'none',
        logLevel: 'silent'
    });
    return result.outputFiles[0].text;
}

function providerStream(text: string): string {
    const response = {
        id: 'resp_edge_test',
        status: 'completed',
        output: [],
        usage: { input_tokens: 100, output_tokens: 30, total_tokens: 130 }
    };
    return [
        { type: 'response.created', response },
        { type: 'response.output_text.delta', delta: text },
        { type: 'response.completed', response }
    ]
        .map((event) => `data: ${JSON.stringify(event)}\n\n`)
        .join('');
}

test(
    'real Worker bundle starts with Strands and returns honest missing-key/CORS states',
    { timeout: 40_000 },
    async () => {
        const script = await bundle('worker/index.ts');
        const options = {
            name: 'firstclass-api-runtime-test',
            modules: [{ type: 'ESModule' as const, path: 'worker.mjs', contents: script }],
            compatibilityDate: '2026-07-01',
            compatibilityFlags: ['nodejs_compat'],
            durableObjects: { QUOTAS: { className: 'QuotaDurableObject', useSQLite: true } },
            bindings: { QUOTA_SECRET: 'runtime-test-secret-at-least-thirty-two-characters' }
        };
        const mf = new Miniflare(options);
        try {
            const status = await mf.dispatchFetch('https://assistant.example/api/status');
            assert.equal(status.status, 200);
            assert.equal(((await status.json()) as { configured: boolean }).configured, false);
            const response = await mf.dispatchFetch('https://assistant.example/api/assistant', {
                method: 'POST',
                headers: {
                    origin: 'https://first.rhee.life',
                    'content-type': 'application/json',
                    'cf-connecting-ip': '203.0.113.20'
                },
                body: JSON.stringify({ message: '이 프로젝트 포털을 소개해 주세요.' })
            });
            assert.equal(response.status, 503);
            assert.equal(
                ((await response.json()) as { error: { code: string } }).error.code,
                'AI_NOT_CONFIGURED'
            );
            const rejected = await mf.dispatchFetch('https://assistant.example/api/status', {
                headers: { origin: 'https://evil.example' }
            });
            assert.equal(rejected.status, 403);
            assert.equal(rejected.headers.get('access-control-allow-origin'), null);

            // Verify a genuine Strands invocation in workerd, with provider transport simulated locally.
            const fetchMock = createFetchMock();
            fetchMock.disableNetConnect();
            const provider = fetchMock.get('https://api.openai.com');
            provider
                .intercept({ path: '/v1/responses', method: 'POST' })
                .reply(200, providerStream('{"inScope":true,"projectIds":[]}'), {
                    headers: { 'content-type': 'text/event-stream' }
                });
            provider.intercept({ path: '/v1/responses', method: 'POST' }).reply(
                200,
                providerStream(
                    JSON.stringify({
                        answer: 'First Class는 채용연계 프로젝트의 실제 화면과 공개 자료로 연결하는 포털이에요.',
                        citations: ['firstclass-catalog'],
                        relatedProjects: ['firstclass'],
                        grounded: true
                    })
                ),
                { headers: { 'content-type': 'text/event-stream' } }
            );
            await mf.setOptions({
                ...options,
                bindings: { ...options.bindings, OPENAI_API_KEY: 'test-key-never-sent-to-a-real-provider' },
                fetchMock
            });
            const generated = await mf.dispatchFetch('https://assistant.example/api/assistant', {
                method: 'POST',
                headers: {
                    origin: 'https://first.rhee.life',
                    'content-type': 'application/json',
                    'cf-connecting-ip': '203.0.113.20'
                },
                body: JSON.stringify({ message: '이 프로젝트 포털을 소개해 주세요.' })
            });
            const generatedBody = (await generated.json()) as {
                answer?: string;
                sources?: Array<{ id: string }>;
                quota?: { remaining: { minute: number } };
                error?: { code: string; message: string };
            };
            assert.equal(generated.status, 200, JSON.stringify(generatedBody));
            assert.equal(generatedBody.sources?.[0]?.id, 'firstclass-catalog');
            assert.equal(generatedBody.quota?.remaining.minute, 2);
            fetchMock.assertNoPendingInterceptors();
        } finally {
            await mf.dispose();
        }
    }
);

test(
    'SQLite Durable Object enforces simultaneous reservations and survives runtime restart',
    { timeout: 40_000 },
    async () => {
        const result = await build({
            stdin: {
                contents: `import { QuotaDurableObject } from './worker/quota.ts';
                export { QuotaDurableObject };
                export default { fetch(request, env) {
                    return env.QUOTAS.get(env.QUOTAS.idFromName('test-credential')).fetch(request);
                } };`,
                resolveDir: resolve('.'),
                sourcefile: 'quota-test-entry.ts',
                loader: 'ts'
            },
            bundle: true,
            write: false,
            format: 'esm',
            platform: 'neutral',
            conditions: ['workerd', 'browser'],
            target: 'es2022',
            logLevel: 'silent'
        });
        const persistPath = await mkdtemp(join(tmpdir(), 'firstclass-quota-'));
        const options = {
            name: 'firstclass-quota-persistence-test',
            modules: true as const,
            script: result.outputFiles[0].text,
            compatibilityDate: '2026-07-01',
            durableObjects: { QUOTAS: { className: 'QuotaDurableObject', useSQLite: true } },
            durableObjectsPersist: persistPath,
            // Daily limit makes this assertion independent of crossing a wall-clock minute boundary.
            bindings: { QUOTA_DAY: '3' }
        };
        let mf = new Miniflare(options);
        const send = async (id: string) => {
            const response = await mf.dispatchFetch('https://quota.test/reserve', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ visitor: id })
            });
            assert.equal(response.status, 200);
            return (await response.json()) as {
                allowed: boolean;
                quota: { remaining: { day: number } };
                scope?: string;
            };
        };
        try {
            const results = await Promise.all(Array.from({ length: 30 }, () => send('a'.repeat(64))));
            assert.equal(results.filter((result) => result.allowed).length, 3);
            assert.equal(results.filter((result) => !result.allowed).length, 27);
            await mf.dispose();
            mf = new Miniflare(options);
            const persisted = await send('a'.repeat(64));
            assert.equal(persisted.allowed, false);
            assert.equal(persisted.quota.remaining.day, 0);
            const otherVisitor = await send('b'.repeat(64));
            assert.equal(otherVisitor.allowed, true);
        } finally {
            await mf.dispose();
            await rm(persistPath, { recursive: true, force: true });
        }
    }
);
