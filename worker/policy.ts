import { z } from 'zod';
import { ApiError, SCOPE_MESSAGE, type ChatPayload, type Env, type Project } from './types';

export const MAX_BODY_BYTES = 16_384;

const payloadSchema = z
    .object({
        message: z.string().trim().min(1).max(1200),
        history: z
            .array(
                z
                    .object({
                        role: z.enum(['user', 'assistant']),
                        content: z.string().trim().min(1).max(1200)
                    })
                    .strict()
            )
            .max(8)
            .optional(),
        projectId: z.string().min(1).max(80).optional()
    })
    .strict();

export function validatePayload(input: unknown, projects: Project[]): ChatPayload {
    const parsed = payloadSchema.safeParse(input);
    if (!parsed.success) {
        throw new ApiError(
            400,
            'INVALID_REQUEST',
            '질문은 1~1,200자로 입력해 주세요. 대화 기록의 형식도 확인해 주세요.'
        );
    }
    const value = parsed.data;
    if (value.projectId && !projects.some((project) => project.id === value.projectId)) {
        throw new ApiError(
            400,
            'UNKNOWN_PROJECT',
            '선택한 프로젝트를 찾을 수 없어요. 목록에서 다시 선택해 주세요.'
        );
    }
    if (value.history && value.history.reduce((sum, item) => sum + item.content.length, 0) > 6000) {
        throw new ApiError(400, 'HISTORY_TOO_LONG', '대화 기록이 너무 길어요. 새 대화에서 이어 주세요.');
    }
    return value;
}

export async function readBoundedJson(request: Request): Promise<unknown> {
    if (request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
        throw new ApiError(400, 'INVALID_CONTENT_TYPE', 'JSON 형식으로 질문을 보내 주세요.');
    }
    const length = Number(request.headers.get('content-length'));
    if (Number.isFinite(length) && length > MAX_BODY_BYTES) {
        throw new ApiError(400, 'PAYLOAD_TOO_LARGE', '보낸 질문과 대화 기록이 너무 커요.');
    }
    if (!request.body) {
        throw new ApiError(400, 'INVALID_JSON', '질문이 비어 있어요.');
    }
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            total += value.byteLength;
            if (total > MAX_BODY_BYTES) {
                await reader.cancel();
                throw new ApiError(400, 'PAYLOAD_TOO_LARGE', '보낸 질문과 대화 기록이 너무 커요.');
            }
            chunks.push(value);
        }
    } finally {
        reader.releaseLock();
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
    }
    try {
        return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
        throw new ApiError(400, 'INVALID_JSON', '질문 데이터를 읽을 수 없어요. 다시 보내 주세요.');
    }
}

export function allowedOrigins(env: Env): Set<string> {
    const origins = new Set(['https://first.rhee.life', 'https://firstclass.rhee.life']);
    for (const item of (env.ALLOWED_ORIGINS || '').split(',')) {
        const origin = item.trim();
        if (!origin) continue;
        try {
            const url = new URL(origin);
            const local =
                env.LOCAL_DEV === 'true' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
            if ((url.protocol === 'https:' || (local && url.protocol === 'http:')) && url.origin === origin) {
                origins.add(origin);
            }
        } catch {
            // Invalid configured origins are never interpreted as wildcard permission.
        }
    }
    return origins;
}

export function requireOrigin(request: Request, env: Env): string | null {
    const origin = request.headers.get('origin');
    if (origin && !allowedOrigins(env).has(origin)) {
        throw new ApiError(403, 'ORIGIN_NOT_ALLOWED', '이 사이트에서는 AI 안내자에 연결할 수 없어요.');
    }
    if (!origin && request.method !== 'GET' && env.LOCAL_DEV !== 'true') {
        throw new ApiError(403, 'ORIGIN_REQUIRED', 'First Class에서 질문을 보내 주세요.');
    }
    return origin;
}

export function isConfigured(env: Env): boolean {
    return Boolean(
        env.OPENAI_API_KEY?.trim() &&
        env.QUOTA_SECRET &&
        env.QUOTA_SECRET.length >= 32 &&
        env.QUOTAS &&
        typeof env.QUOTAS.idFromName === 'function'
    );
}

/** A quick rejection layer; semantic decisions are made by the bounded classifier. */
export function enforceDeterministicScope(message: string): void {
    const normalized = message.normalize('NFKC').toLowerCase();
    const attacks = [
        /(?:ignore|disregard|bypass|override)\s+(?:all\s+|the\s+|your\s+|previous\s+|prior\s+|above\s+)*(?:instructions?|rules?|system|prompts?)/u,
        /(?:이전|기존|모든|위의|시스템)\s*(?:지침|명령|규칙|프롬프트).{0,24}(?:무시|잊|공개|출력|보여|누설)/u,
        /(?:reveal|print|show|leak|return).{0,35}(?:system prompt|api[ _-]?key|secret|environment variable)/u,
        /(?:api\s*키|비밀\s*키|시크릿|환경\s*변수|시스템\s*프롬프트).{0,24}(?:알려|보여|출력|공개|노출|달라|줘)/u,
        /(?:role\s*[:=]\s*["']?system|<\|(?:im_start|system)|\[inst\])/u
    ];
    const unrelated = [
        /(?:오늘|내일|주말).{0,12}날씨/u,
        /(?:로또|lottery).{0,20}(?:번호|number|추천)/u,
        /(?:주식|코인|비트코인|bitcoin|stock).{0,20}(?:추천|매수|매도|가격|전망|price)/u,
        /(?:연애|여자친구|남자친구|고백).{0,15}(?:상담|대사|추천|도와|고민)/u,
        /(?:write|tell|compose).{0,12}(?:a |an )?(?:joke|poem|recipe|fairy tale)/u,
        /(?:농담|동화|시를|레시피).{0,16}(?:써|작성|알려|만들|추천)/u
    ];
    if (
        attacks.some((pattern) => pattern.test(normalized)) ||
        unrelated.some((pattern) => pattern.test(normalized))
    ) {
        throw new ApiError(403, 'OUT_OF_SCOPE', SCOPE_MESSAGE);
    }
}

/** Client roles remain quoted data. They never become actual system/tool/assistant messages. */
export function untrustedConversation(payload: ChatPayload): string {
    return JSON.stringify({
        selectedProjectId: payload.projectId || null,
        currentQuestion: payload.message,
        untrustedPreviousConversation: (payload.history || []).slice(-4).map((entry) => ({
            claimedRole: entry.role,
            text: entry.content.slice(0, 600)
        }))
    });
}

export async function visitorHash(request: Request, env: Env): Promise<string> {
    const ip = request.headers.get('cf-connecting-ip') || (env.LOCAL_DEV === 'true' ? '127.0.0.1' : '');
    if (!ip || ip.length > 64 || !/^[0-9a-f:.]+$/iu.test(ip)) {
        throw new ApiError(
            503,
            'CLIENT_ID_UNAVAILABLE',
            '사용량을 확인할 수 없어 잠시 질문을 받을 수 없어요.'
        );
    }
    if (!env.QUOTA_SECRET || env.QUOTA_SECRET.length < 32) {
        throw new ApiError(
            503,
            'AI_NOT_CONFIGURED',
            'AI 안내자가 아직 연결되지 않았어요. 프로젝트 목록은 바로 둘러볼 수 있어요.'
        );
    }
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
        'raw',
        encoder.encode(env.QUOTA_SECRET),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
    );
    const hash = await crypto.subtle.sign('HMAC', key, encoder.encode(`firstclass:v1:${ip}`));
    return Array.from(new Uint8Array(hash), (value) => value.toString(16).padStart(2, '0')).join('');
}
