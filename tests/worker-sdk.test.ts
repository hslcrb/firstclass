import assert from 'node:assert/strict';
import test from 'node:test';
import { answerQuestion, classifyQuestion, validateGroundedAnswer } from '../worker/agent';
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
