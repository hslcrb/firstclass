import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
    AssistantApiError,
    AssistantClient,
    assistantFailureMessage,
    assistantFailureState,
    buildRequestHistory,
    canRetryAssistantFailure,
    MAX_ASSISTANT_REQUEST_BYTES,
    normalizeEndpoint,
    parseAssistantResponse,
    resolveRelatedProjects,
    retryAfterText,
    serializeAssistantRequest
} from '../src/assistant.ts';
import { parsePublicCatalog } from '../src/catalog.ts';
import { sanitizeMessages, type ChatMessage } from '../src/storage.ts';

const catalog = parsePublicCatalog(
    JSON.parse(readFileSync(new URL('../shared/catalog.json', import.meta.url), 'utf8'))
);

test('assistant endpoint configuration permits secure origins and local development only', () => {
    assert.equal(normalizeEndpoint('https://guide.example.com/'), 'https://guide.example.com');
    assert.equal(normalizeEndpoint('http://localhost:8787'), 'http://localhost:8787');
    for (const value of [
        '',
        'not-a-url',
        '//guide.example.com',
        'http://guide.example.com',
        'javascript:alert(1)',
        'https://name:secret@guide.example.com',
        'https://guide.example.com/api',
        'https://guide.example.com?token=secret',
        'https://guide.example.com#fragment'
    ]) {
        assert.equal(normalizeEndpoint(value), null, value);
    }
});

test('request history transmits the four actual conversation messages used by the server', () => {
    const messages: ChatMessage[] = Array.from({ length: 10 }, (_, index) => ({
        id: `history-${index}`,
        role: index % 2 === 0 ? 'user' : 'assistant',
        content: `대화 ${index}`,
        createdAt: Date.UTC(2026, 11, 1) + index
    }));
    const history = buildRequestHistory(messages);
    assert.deepEqual(history, [
        { role: 'user', content: '대화 6' },
        { role: 'assistant', content: '대화 7' },
        { role: 'user', content: '대화 8' },
        { role: 'assistant', content: '대화 9' }
    ]);
    assert.equal(messages.length, 10);
    assert.deepEqual(buildRequestHistory([]), []);
});

test('long restored history stays within the server context budget', () => {
    const messages: ChatMessage[] = Array.from({ length: 9 }, (_, index) => ({
        id: `long-${index}`,
        role: index % 2 === 0 ? 'user' : 'assistant',
        content: '긴 대화 내용 '.repeat(1200),
        createdAt: Date.UTC(2026, 11, 1) + index
    }));
    const history = buildRequestHistory(messages);
    assert.equal(history.length, 4);
    assert.ok(history.every((item) => item.content.length <= 600));
    assert.ok(history.reduce((total, item) => total + item.content.length, 0) <= 2400);
});

test('full Korean questions and conversation history fit the actual UTF-8 HTTP body limit', async (context) => {
    let actualBody = '';
    context.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        const data =
            url === '/assets/portal/config.json'
                ? { assistantEndpoint: 'https://guide.example.com' }
                : url.endsWith('/api/status')
                  ? { configured: true }
                  : { answer: '공개 자료를 확인했어요.', sources: [] };
        if (url.endsWith('/api/assistant')) {
            actualBody = String(init?.body);
        }
        return new Response(JSON.stringify(data), { status: 200 });
    });
    const client = new AssistantClient(catalog);
    await client.checkStatus();
    const history = Array.from({ length: 8 }, (_, index) => ({
        role: index % 2 ? ('assistant' as const) : ('user' as const),
        content: `${index}번째 세종문화회관 이야기 `.repeat(100)
    }));
    const question = '한'.repeat(1200);
    await client.ask(question, history, 'sejong-renewal', new AbortController().signal);
    assert.ok(new TextEncoder().encode(actualBody).byteLength <= 16_384);
    const payload = JSON.parse(actualBody);
    assert.equal(payload.message, question);
    assert.equal(payload.history.length, 4);
    assert.deepEqual(
        payload.history.map((item: { content: string }) => item.content[0]),
        ['4', '5', '6', '7']
    );
    assert.ok(payload.history.every((item: { content: string }) => item.content.length <= 600));
});

test('escaped control characters cannot expand JSON beyond the byte limit', () => {
    const question = '\u0001'.repeat(1200);
    const history = Array.from({ length: 4 }, (_, index) => ({
        role: index % 2 ? ('assistant' as const) : ('user' as const),
        content: `${index}${'\u0001'.repeat(599)}`
    }));
    const serialized = serializeAssistantRequest(question, history, 'hetras-detail', catalog);
    assert.ok(new TextEncoder().encode(serialized).byteLength <= MAX_ASSISTANT_REQUEST_BYTES);
    const payload = JSON.parse(serialized);
    assert.equal(payload.message, question);
    assert.ok(payload.history.length < 4);
    assert.equal(payload.history.at(-1).content[0], '3');
});

test('verified related projects retain exact published destinations after storage restoration', () => {
    const parsed = parseAssistantResponse(
        {
            answer: '아래 작업에서 확인할 수 있어요.',
            sources: [],
            relatedProjects: [
                'sejong-renewal',
                'invented-project',
                'hetras-detail',
                'sejong-renewal',
                'sejong-digital-twin'
            ]
        },
        catalog
    );
    const stored = sanitizeMessages([
        {
            id: 'related-project-answer',
            role: 'assistant',
            content: parsed.answer,
            createdAt: Date.now(),
            relatedProjects: parsed.relatedProjects
        }
    ]);
    assert.deepEqual(stored[0].relatedProjects, ['sejong-renewal', 'hetras-detail', 'sejong-digital-twin']);
    assert.deepEqual(
        resolveRelatedProjects(stored[0].relatedProjects, catalog).map((project) => project.url),
        [
            'https://renewsejongpac.rhee.life/',
            'https://first.sangse.rhee.life/',
            'https://live.renewsejongpac.rhee.life/'
        ]
    );
    const hostile = sanitizeMessages([
        {
            id: 'unsafe-navigation',
            role: 'assistant',
            content: '텍스트',
            createdAt: Date.now(),
            relatedProjects: ['javascript:alert(1)', 'invented-project', 'firstclass']
        }
    ]);
    assert.deepEqual(hostile[0].relatedProjects, ['firstclass']);
});

test('only approved source destinations survive an assistant response', () => {
    const response = parseAssistantResponse(
        {
            answer: '세종문화회관 리뉴얼은 공개 제작 기록에서 확인할 수 있어요.',
            sources: [
                {
                    id: 'readme',
                    title: '리뉴얼 제작 기록',
                    url: 'https://github.com/hslcrb/resejongnewpac-himedia/blob/main/README.md'
                },
                { id: 'live', title: '리뉴얼 보기', url: 'https://renewsejongpac.rhee.life/performances' },
                { id: 'javascript', title: '실행', url: 'javascript:alert(1)' },
                { id: 'data', title: '실행', url: 'data:text/html,malicious' },
                { id: 'http', title: '암호화 없음', url: 'http://renewsejongpac.rhee.life/' },
                {
                    id: 'lookalike',
                    title: '유사 도메인',
                    url: 'https://renewsejongpac.rhee.life.evil.example/'
                },
                { id: 'credential', title: '인증 URL', url: 'https://user:pass@renewsejongpac.rhee.life/' },
                { id: 'other-owner', title: '다른 소유자', url: 'https://github.com/someone/firstclass' },
                {
                    id: 'other-repo',
                    title: '다른 저장소',
                    url: 'https://github.com/hslcrb/not-in-this-collection'
                },
                {
                    id: 'subdomain',
                    title: '임의 서브도메인',
                    url: 'https://arbitrary.renewsejongpac.rhee.life/'
                }
            ]
        },
        catalog
    );
    assert.equal(response.answer, '세종문화회관 리뉴얼은 공개 제작 기록에서 확인할 수 있어요.');
    assert.deepEqual(
        response.sources.map((source) => source.id),
        ['readme', 'live']
    );
});

test('the response parser rejects absent or malformed answers instead of creating a synthetic reply', () => {
    for (const value of [
        null,
        [],
        {},
        { answer: '' },
        { answer: ' \n ' },
        { answer: 42 },
        { error: { code: 'UNCONFIGURED' } }
    ]) {
        assert.throws(() => parseAssistantResponse(value, catalog));
    }
});

test('assistant output is bounded plain text and missing citations remain missing', () => {
    const plain = '<script>alert("x")</script>는 실행하지 않고 텍스트로 표시합니다.';
    const response = parseAssistantResponse({ answer: plain, sources: [] }, catalog);
    assert.equal(response.answer, plain);
    assert.deepEqual(response.sources, []);
    const long = parseAssistantResponse({ answer: '가'.repeat(30_000), sources: [] }, catalog);
    assert.ok(long.answer.length <= 8000);
});

test('an unconfigured assistant returns an unavailable state without generating a substitute answer', async (context) => {
    const requests: string[] = [];
    context.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
        requests.push(String(input));
        return new Response(JSON.stringify({ assistantEndpoint: '' }), { status: 200 });
    });
    const client = new AssistantClient(catalog);
    assert.equal(await client.checkStatus(), false);
    await assert.rejects(
        client.ask('프로젝트를 소개해 주세요.', [], undefined, new AbortController().signal),
        (error: unknown) => error instanceof AssistantApiError && error.code === 'AI_NOT_CONFIGURED'
    );
    assert.deepEqual(requests, ['/assets/portal/config.json']);
});

test('the assistant client sends a real bounded conversation request to the configured origin', async (context) => {
    const requests: { url: string; init?: RequestInit }[] = [];
    context.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        requests.push({ url, init });
        const data =
            url === '/assets/portal/config.json'
                ? { assistantEndpoint: 'https://guide.example.com' }
                : url.endsWith('/api/status')
                  ? { configured: true }
                  : { answer: '공개된 자료를 바탕으로 안내합니다.', sources: [] };
        return new Response(JSON.stringify(data), { status: 200 });
    });
    const client = new AssistantClient(catalog);
    assert.equal(await client.checkStatus(), true);
    const history = [{ role: 'user' as const, content: '어떤 프로젝트인가요?' }];
    const response = await client.ask(
        '제작 과정을 알려 주세요.',
        history,
        'hetras-detail',
        new AbortController().signal
    );
    assert.equal(response.answer, '공개된 자료를 바탕으로 안내합니다.');
    assert.deepEqual(
        requests.map((request) => request.url),
        [
            '/assets/portal/config.json',
            'https://guide.example.com/api/status',
            'https://guide.example.com/api/assistant'
        ]
    );
    const request = requests[2].init;
    assert.equal(request?.method, 'POST');
    assert.equal(request?.credentials, 'omit');
    assert.equal(request?.redirect, 'error');
    assert.deepEqual(JSON.parse(String(request?.body)), {
        message: '제작 과정을 알려 주세요.',
        history,
        projectId: 'hetras-detail'
    });
});

test('cancelling a pending assistant request propagates cancellation instead of an invented answer', async (context) => {
    context.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        if (url === '/assets/portal/config.json') {
            return new Response(JSON.stringify({ assistantEndpoint: 'https://guide.example.com' }), {
                status: 200
            });
        }
        if (url.endsWith('/api/status')) {
            return new Response(JSON.stringify({ configured: true }), { status: 200 });
        }
        return new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), {
                once: true
            });
        });
    });
    const client = new AssistantClient(catalog);
    assert.equal(await client.checkStatus(), true);
    const controller = new AbortController();
    const pending = client.ask('리뉴얼을 설명해 주세요.', [], 'sejong-renewal', controller.signal);
    controller.abort();
    await assert.rejects(
        pending,
        (error: unknown) => error instanceof DOMException && error.name === 'AbortError'
    );
});

test('quota responses retain their retry information and are never parsed as successful answers', async (context) => {
    context.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
        const url = String(input);
        if (url === '/assets/portal/config.json') {
            return new Response(JSON.stringify({ assistantEndpoint: 'https://guide.example.com' }), {
                status: 200
            });
        }
        if (url.endsWith('/api/status')) {
            return new Response(JSON.stringify({ configured: true }), { status: 200 });
        }
        return new Response(
            JSON.stringify({
                error: { code: 'RATE_LIMITED', message: '잠시 뒤 다시 질문해 주세요.' },
                quota: {
                    limits: { minute: 3, hour: 20, day: 50 },
                    remaining: { minute: 0, hour: 17, day: 47 }
                }
            }),
            { status: 429, headers: { 'Retry-After': '42' } }
        );
    });
    const client = new AssistantClient(catalog);
    assert.equal(await client.checkStatus(), true);
    await assert.rejects(
        client.ask('질문입니다.', [], undefined, new AbortController().signal),
        (error: unknown) => {
            assert.ok(error instanceof AssistantApiError);
            assert.equal(error.code, 'RATE_LIMITED');
            assert.equal(error.retryAfter, 42);
            assert.equal(error.quota?.remaining.minute, 0);
            assert.equal(error.message, '잠시 뒤 다시 질문해 주세요.');
            assert.equal(assistantFailureState(error), 'limited');
            assert.match(retryAfterText(error.retryAfter), /42초 뒤/);
            return true;
        }
    );
});

test('site-wide quota errors preserve their message and stay connected despite positive visitor allowance', async (context) => {
    const message = '지금은 사이트의 AI 사용량을 모두 사용했어요. 안내된 시간 뒤 다시 질문해 주세요.';
    context.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
        const url = String(input);
        if (url === '/assets/portal/config.json') {
            return new Response(JSON.stringify({ assistantEndpoint: 'https://guide.example.com' }));
        }
        if (url.endsWith('/api/status')) {
            return new Response(JSON.stringify({ configured: true }));
        }
        return new Response(
            JSON.stringify({
                error: { code: 'QUOTA_EXCEEDED', message },
                quotaScope: 'global',
                quota: {
                    limits: { minute: 3, hour: 20, day: 50 },
                    remaining: { minute: 3, hour: 20, day: 50 }
                },
                retryAfter: 62
            }),
            { status: 429 }
        );
    });
    const client = new AssistantClient(catalog);
    await client.checkStatus();
    await assert.rejects(
        client.ask('리뉴얼을 소개해 주세요.', [], undefined, new AbortController().signal),
        (error: unknown) => {
            assert.ok(error instanceof AssistantApiError);
            assert.equal(error.message, message);
            assert.equal(error.quotaScope, 'global');
            assert.equal(error.quota?.remaining.minute, 3);
            assert.equal(assistantFailureState(error), 'limited');
            assert.match(retryAfterText(error.retryAfter), /1분 2초 뒤/);
            return true;
        }
    );
});

test('missing evidence preserves the server explanation and asks for a narrower question without an offline retry loop', async (context) => {
    const message = '확인한 공개 자료만으로는 이 질문에 충분한 근거를 찾지 못했어요.';
    context.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
        const url = String(input);
        if (url === '/assets/portal/config.json') {
            return new Response(JSON.stringify({ assistantEndpoint: 'https://guide.example.com' }));
        }
        if (url.endsWith('/api/status')) {
            return new Response(JSON.stringify({ configured: true }));
        }
        return new Response(JSON.stringify({ error: { code: 'INSUFFICIENT_EVIDENCE', message } }), {
            status: 502
        });
    });
    const client = new AssistantClient(catalog);
    await client.checkStatus();
    await assert.rejects(
        client.ask('리뉴얼의 확인되지 않은 세부 사항은요?', [], undefined, new AbortController().signal),
        (error: unknown) => {
            assert.ok(error instanceof AssistantApiError);
            assert.equal(error.message, message);
            assert.equal(assistantFailureState(error), 'ready');
            assert.equal(canRetryAssistantFailure(error), false);
            return true;
        }
    );
});

test('provider setup failures preserve distinct safe explanations without suggesting a timed retry', async (context) => {
    const failures = [
        {
            code: 'AI_AUTH_FAILED', status: 503, providerStatus: 401,
            message: 'AI 연결 인증을 확인해야 해요. 지금은 프로젝트 목록과 공개 자료를 둘러봐 주세요.'
        },
        {
            code: 'AI_PERMISSION_DENIED', status: 503, providerStatus: 403,
            message: 'AI 연결의 사용 권한을 확인해야 해요. 프로젝트 목록과 공개 자료는 볼 수 있어요.'
        },
        {
            code: 'AI_PROVIDER_QUOTA', status: 503, providerStatus: 429,
            message: 'AI 서비스의 사용 예산을 확인해야 해요. 지금은 프로젝트 목록과 공개 자료를 둘러봐 주세요.'
        },
        {
            code: 'AI_MODEL_UNAVAILABLE', status: 503, providerStatus: 404,
            message: 'AI 모델 연결을 확인해야 해요. 프로젝트 목록과 공개 자료는 볼 수 있어요.'
        },
        {
            code: 'AI_PROVIDER_REQUEST_REJECTED', status: 502, providerStatus: 400,
            message: 'AI 응답 설정을 확인해야 해요. 지금은 프로젝트 목록과 공개 자료를 둘러봐 주세요.'
        }
    ];
    let current = failures[0];
    let submitted = 0;
    context.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
        const url = String(input);
        if (url === '/assets/portal/config.json') {
            return new Response(JSON.stringify({ assistantEndpoint: 'https://guide.example.com' }));
        }
        if (url.endsWith('/api/status')) {
            return new Response(JSON.stringify({ configured: true }));
        }
        submitted += 1;
        return new Response(JSON.stringify({
            error: {
                code: current.code,
                message: current.message,
                requestId: 'safe-request-identifier',
                stage: 'scope',
                providerStatus: current.providerStatus
            },
            quota: {
                limits: { minute: 3, hour: 20, day: 50 },
                remaining: { minute: 2, hour: 19, day: 49 }
            },
            retryAfter: 60
        }), { status: current.status });
    });
    const client = new AssistantClient(catalog);
    assert.equal(await client.checkStatus(), true);
    for (const failure of failures) {
        current = failure;
        await assert.rejects(
            client.ask('프로젝트를 설명해 주세요.', [], undefined, new AbortController().signal),
            (error: unknown) => {
                assert.ok(error instanceof AssistantApiError);
                assert.equal(error.code, failure.code);
                assert.equal(assistantFailureState(error), 'setup-required');
                assert.equal(canRetryAssistantFailure(error), false);
                assert.equal(assistantFailureMessage(error), failure.message);
                assert.doesNotMatch(assistantFailureMessage(error), /다시 시도|잠시 뒤|1분 뒤|safe-request-identifier|scope/);
                return true;
            }
        );
    }
    assert.equal(submitted, failures.length);
});

test('missing configuration and provider setup fallbacks retain a non-retry state', () => {
    const missing = new AssistantApiError('AI_NOT_CONFIGURED', undefined, 120);
    assert.equal(assistantFailureState(missing), 'unconfigured');
    assert.equal(canRetryAssistantFailure(missing), false);
    assert.equal(assistantFailureMessage(missing), missing.message);
    const expectedReasons = [
        ['AI_AUTH_FAILED', '인증'],
        ['AI_PERMISSION_DENIED', '권한'],
        ['AI_PROVIDER_QUOTA', '예산'],
        ['AI_MODEL_UNAVAILABLE', '연결'],
        ['AI_PROVIDER_REQUEST_REJECTED', '요청 설정']
    ];
    for (const [code, reason] of expectedReasons) {
        const failure = new AssistantApiError(code);
        assert.equal(assistantFailureState(failure), 'setup-required');
        assert.equal(canRetryAssistantFailure(failure), false);
        assert.ok(assistantFailureMessage(failure).includes(reason));
        assert.doesNotMatch(assistantFailureMessage(failure), /잠시 뒤|다시 시도/);
    }
});

test('temporary provider throttling is retryable service congestion rather than the portal question quota', async (context) => {
    const message = 'AI 서비스에 요청이 몰리고 있어요. 잠시 기다린 뒤 다시 질문해 주세요.';
    context.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
        const url = String(input);
        if (url === '/assets/portal/config.json') {
            return new Response(JSON.stringify({ assistantEndpoint: 'https://guide.example.com' }));
        }
        if (url.endsWith('/api/status')) {
            return new Response(JSON.stringify({ configured: true }));
        }
        return new Response(JSON.stringify({
            error: { code: 'AI_PROVIDER_RATE_LIMIT', message, providerStatus: 429 }
        }), { status: 503 });
    });
    const client = new AssistantClient(catalog);
    await client.checkStatus();
    await assert.rejects(
        client.ask('프로젝트를 설명해 주세요.', [], undefined, new AbortController().signal),
        (error: unknown) => {
            assert.ok(error instanceof AssistantApiError);
            assert.equal(assistantFailureState(error), 'service-busy');
            assert.notEqual(assistantFailureState(error), 'limited');
            assert.equal(canRetryAssistantFailure(error), true);
            assert.equal(assistantFailureMessage(error), message);
            assert.equal(error.quotaScope, undefined);
            return true;
        }
    );
});
