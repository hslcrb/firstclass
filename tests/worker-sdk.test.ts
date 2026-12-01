import assert from 'node:assert/strict';
import test from 'node:test';
import {
    answerQuestion,
    classifyAgentFailure,
    classifyQuestion,
    validateGroundedAnswer
} from '../worker/agent';
import { KnowledgeSession } from '../worker/knowledge';

/** Simulates provider transport only: the real Strands/OpenAI SDK and tool loop run unchanged. */
function responseStream(text: string | null, call?: { name: string; arguments: string }): Response {
    const response = {
        id: 'resp_test',
        object: 'response',
        model: 'gpt-4.1-mini',
        status: 'completed',
        output: [],
        usage: { input_tokens: 100, output_tokens: 30, total_tokens: 130 }
    };
    const events: unknown[] = [
        { type: 'response.created', response: { ...response, status: 'in_progress' } }
    ];
    if (text !== null)
        events.push({
            type: 'response.output_text.delta',
            delta: text,
            item_id: 'message_test',
            output_index: 0,
            content_index: 0
        });
    if (call) {
        events.push({
            type: 'response.output_item.added',
            output_index: 0,
            item: {
                id: 'function_test',
                type: 'function_call',
                call_id: 'call_test',
                name: call.name,
                arguments: ''
            }
        });
        events.push({
            type: 'response.function_call_arguments.done',
            item_id: 'function_test',
            output_index: 0,
            arguments: call.arguments
        });
    }
    events.push({ type: 'response.completed', response });
    return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
        headers: { 'content-type': 'text/event-stream', 'x-request-id': 'mock-provider-request' }
    });
}

test('real Strands provider errors retain status through wrappers without hidden retries', async (context) => {
    for (const [status, code, expected] of [
        [401, 'invalid_api_key', 'AI_AUTH_FAILED'],
        [403, 'permission_denied', 'AI_PERMISSION_DENIED'],
        [400, 'invalid_request_error', 'AI_PROVIDER_REQUEST_REJECTED'],
        [429, 'insufficient_quota', 'AI_PROVIDER_QUOTA'],
        [429, 'rate_limit_exceeded', 'AI_PROVIDER_RATE_LIMIT']
    ] as const) {
        let calls = 0;
        const mocked = context.mock.method(globalThis, 'fetch', async () => {
            calls += 1;
            assert.equal(calls, 1, 'Neither OpenAI nor Strands may automatically retry this request');
            return Response.json({ error: { code, message: 'DO_NOT_RETURN_key_or_prompt' } }, { status });
        });
        await assert.rejects(
            () =>
                classifyQuestion(
                    { message: '세종 리뉴얼을 소개해 주세요.' },
                    { OPENAI_API_KEY: 'test-openai-key' }
                ),
            (error: unknown) => {
                const result = classifyAgentFailure(error);
                assert.equal(result.failure.code, expected);
                assert.equal(result.providerStatus, status);
                assert.doesNotMatch(result.failure.message, /DO_NOT_RETURN/u);
                return true;
            }
        );
        assert.equal(calls, 1);
        mocked.mock.restore();
    }
});

test('HTTP 200 streamed billing failure stays non-retryable through the actual Strands adapter', async (context) => {
    let calls = 0;
    context.mock.method(globalThis, 'fetch', async () => {
        calls += 1;
        assert.equal(calls, 1);
        const event = {
            type: 'response.failed',
            response: {
                id: 'resp_failed_test',
                status: 'failed',
                error: { code: 'insufficient_quota', message: 'DO_NOT_RETURN_secret_or_account' }
            }
        };
        return new Response(`data: ${JSON.stringify(event)}\n\n`, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' }
        });
    });
    await assert.rejects(
        () =>
            classifyQuestion(
                { message: '세종 리뉴얼을 소개해 주세요.' },
                { OPENAI_API_KEY: 'test-openai-key' }
            ),
        (error: unknown) => {
            const result = classifyAgentFailure(error);
            assert.equal(result.failure.code, 'AI_PROVIDER_QUOTA');
            assert.equal(result.failure.status, 503);
            assert.equal(result.providerStatus, undefined);
            assert.doesNotMatch(result.failure.message, /DO_NOT_RETURN/u);
            return true;
        }
    );
    assert.equal(calls, 1);
});

test('real Strands classifier uses OpenAI Responses with stateless storage and bounded output', async (context) => {
    const requests: Record<string, unknown>[] = [];
    context.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
        assert.equal(new URL(String(input)).origin, 'https://api.openai.com');
        assert.equal(new URL(String(input)).pathname, '/v1/responses');
        requests.push(JSON.parse(String(init?.body)));
        return responseStream('{"inScope":true,"projectIds":["hetras-detail"]}');
    });
    const result = await classifyQuestion(
        { message: '헤트라스 상세페이지는 어떻게 만들었나요?' },
        {
            OPENAI_API_KEY: 'test-openai-key'
        }
    );
    assert.deepEqual(result, { inScope: true, projectIds: ['hetras-detail'] });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].store, false);
    assert.equal(requests[0].stream, true);
    assert.equal(requests[0].max_output_tokens, 200);
    assert.equal(requests[0].model, 'gpt-4.1-mini');
});

test('real Strands answer loop executes an allowlisted document tool and cites its actual result', async (context) => {
    const requests: Record<string, unknown>[] = [];
    context.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
        assert.equal(new URL(String(input)).origin, 'https://api.openai.com');
        const body = JSON.parse(String(init?.body));
        requests.push(body);
        if (requests.length === 1) {
            return responseStream(null, {
                name: 'read_project_document',
                arguments: '{"documentId":"hetras-readme"}'
            });
        }
        assert.equal(requests.length, 2);
        assert.match(JSON.stringify(body.input), /hetras-readme/u);
        assert.match(JSON.stringify(body.input), /snapshot/u);
        return responseStream(
            JSON.stringify({
                answer: '헤트라스 상세페이지는 프로젝트 북과 최종 상세를 함께 볼 수 있는 디자인 스터디예요.',
                citations: ['hetras-readme'],
                relatedProjects: ['hetras-detail'],
                grounded: true
            })
        );
    });
    const knowledge = new KnowledgeSession(async () => new Response('', { status: 503 }));
    await knowledge.preload([]);
    const draft = await answerQuestion(
        { message: '헤트라스 상세페이지를 소개해 주세요.' },
        {
            OPENAI_API_KEY: 'test-openai-key'
        },
        knowledge
    );
    const verified = validateGroundedAnswer(draft, knowledge);
    assert.equal(requests.length, 2);
    assert.equal(
        requests.every((request) => request.store === false),
        true
    );
    assert.equal(verified.sources[0].id, 'hetras-readme');
    assert.match(verified.answer, /2026-12-01/u);
    const tools = requests[0].tools as Array<{ name: string }>;
    assert.deepEqual(tools.map((tool) => tool.name).sort(), [
        'list_projects',
        'read_project_document',
        'search_project_documents'
    ]);
});
