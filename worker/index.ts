import { answerQuestion, classifyAgentFailure, classifyQuestion, validateGroundedAnswer } from './agent';
import { KnowledgeSession, projects, type PublicFetcher } from './knowledge';
import {
    enforceDeterministicScope,
    isConfigured,
    readBoundedJson,
    requireOrigin,
    validatePayload,
    visitorHash
} from './policy';
import { quotaLimits, reserveRemoteQuota } from './quota';
import { ApiError, SCOPE_MESSAGE, type Env, type Quota } from './types';

export { QuotaDurableObject } from './quota';

export interface HandlerDependencies {
    classify?: typeof classifyQuestion;
    answer?: typeof answerQuestion;
    publicFetcher?: PublicFetcher;
    now?: () => number;
}

type RequestStage = 'request' | 'quota' | 'classification' | 'retrieval' | 'answer' | 'validation';

function jsonResponse(
    body: unknown,
    status: number,
    origin: string | null,
    requestId: string,
    retryAfter?: number
): Response {
    const headers: Record<string, string> = {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'x-request-id': requestId,
        vary: 'Origin'
    };
    if (origin) headers['access-control-allow-origin'] = origin;
    if (retryAfter) headers['retry-after'] = String(retryAfter);
    return new Response(JSON.stringify(body), { status, headers });
}

/** Adapters are server-owned dependencies, never accepted from a request. */
export function createHandler(dependencies: HandlerDependencies = {}) {
    return async (request: Request, env: Env): Promise<Response> => {
        const requestId = crypto.randomUUID();
        let origin: string | null = null;
        let quota: Quota | undefined;
        let stage: RequestStage = 'request';
        try {
            origin = requireOrigin(request, env);
            const path = new URL(request.url).pathname;
            if (request.method === 'OPTIONS') {
                if (path !== '/api/assistant' && path !== '/api/status') {
                    throw new ApiError(404, 'NOT_FOUND', '요청한 경로를 찾을 수 없어요.');
                }
                return new Response(null, {
                    status: 204,
                    headers: {
                        ...(origin ? { 'access-control-allow-origin': origin } : {}),
                        'access-control-allow-methods': 'GET, POST, OPTIONS',
                        'access-control-allow-headers': 'Content-Type',
                        'access-control-max-age': '600',
                        'cache-control': 'no-store',
                        vary: 'Origin'
                    }
                });
            }
            if (path === '/api/status' && request.method === 'GET') {
                return jsonResponse(
                    {
                        configured: isConfigured(env),
                        limits: quotaLimits(env),
                        storage: 'durable-object',
                        dayTimezone: 'Asia/Seoul'
                    },
                    200,
                    origin,
                    requestId
                );
            }
            if (path !== '/api/assistant')
                throw new ApiError(404, 'NOT_FOUND', '요청한 경로를 찾을 수 없어요.');
            if (request.method !== 'POST')
                throw new ApiError(400, 'INVALID_METHOD', '질문은 POST 요청으로 보내 주세요.');

            const payload = validatePayload(await readBoundedJson(request), projects);
            enforceDeterministicScope(payload.message);
            if (!isConfigured(env)) {
                throw new ApiError(
                    503,
                    'AI_NOT_CONFIGURED',
                    'AI 안내자가 아직 연결되지 않았어요. 프로젝트 목록과 공개 자료는 바로 둘러볼 수 있어요.'
                );
            }
            const visitor = await visitorHash(request, env);
            stage = 'quota';
            const reservation = await reserveRemoteQuota(env, visitor);
            quota = reservation.quota;
            if (!reservation.allowed) {
                return jsonResponse(
                    {
                        error: {
                            code: 'QUOTA_EXCEEDED',
                            message:
                                reservation.scope === 'site'
                                    ? '지금은 사이트의 AI 사용량을 모두 사용했어요. 안내된 시간 뒤 다시 질문해 주세요.'
                                    : '이 기기·네트워크의 질문 한도에 도달했어요. 안내된 시간 뒤 다시 질문해 주세요.'
                        },
                        quota,
                        quotaScope: reservation.scope === 'site' ? 'global' : 'visitor',
                        retryAfter: reservation.retryAfter
                    },
                    429,
                    origin,
                    requestId,
                    reservation.retryAfter
                );
            }

            // No model call, including scope classification, happens before the persisted reservation.
            stage = 'classification';
            const scope = await (dependencies.classify || classifyQuestion)(payload, env);
            if (!scope.inScope) throw new ApiError(403, 'OUT_OF_SCOPE', SCOPE_MESSAGE);
            stage = 'retrieval';
            const knowledge = new KnowledgeSession(dependencies.publicFetcher, dependencies.now);
            await knowledge.preload([...(payload.projectId ? [payload.projectId] : []), ...scope.projectIds]);
            stage = 'answer';
            const draft = await (dependencies.answer || answerQuestion)(payload, env, knowledge);
            stage = 'validation';
            const answer = validateGroundedAnswer(draft, knowledge);
            return jsonResponse({ ...answer, quota }, 200, origin, requestId);
        } catch (error) {
            const { failure, providerStatus } = classifyAgentFailure(error);
            return jsonResponse(
                {
                    error: {
                        code: failure.code,
                        message: failure.message,
                        requestId,
                        stage,
                        ...(providerStatus !== undefined ? { providerStatus } : {})
                    },
                    ...(quota ? { quota } : {})
                },
                failure.status,
                origin,
                requestId
            );
        }
    };
}

export default { fetch: createHandler() };
