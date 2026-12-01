import catalogData from '../shared/catalog.json' with { type: 'json' };
import {
    ApiError,
    type Catalog,
    type DocumentRecord,
    type LoadedDocument,
    type Project,
    type Source
} from './types';

export const ALLOWED_REPOSITORIES = new Set([
    'hslcrb/firstclass',
    'hslcrb/frontend-lecture_hslcrb',
    'hslcrb/himedia-73days-academy-web',
    'hslcrb/hifive-himedia-sangse',
    'hslcrb/resejongnewpac-himedia',
    'hslcrb/blending_of_resejongnewpac'
]);

const DOCUMENT_PATHS: Record<string, Set<string>> = {
    'hslcrb/firstclass': new Set(['docs/agent-introduction.md']),
    'hslcrb/frontend-lecture_hslcrb': new Set(['README.md', 'modern/docs/REACT_D1_REBUILD.md']),
    'hslcrb/himedia-73days-academy-web': new Set(['README.txt', '사이트분석실습-rhee.txt']),
    'hslcrb/hifive-himedia-sangse': new Set(['README.md', 'docs/presentation.md']),
    'hslcrb/resejongnewpac-himedia': new Set(['README.md']),
    'hslcrb/blending_of_resejongnewpac': new Set(['README.md', 'docs/vworld-jongno.md'])
};

const MAX_DOCUMENTS = 6;
const MAX_DOCUMENT_CHARS = 5000;
const MAX_TOTAL_CHARS = 18_000;
const MAX_REMOTE_BYTES = 80_000;
const RETRYABLE_HTTP_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

export type PublicFetcher = (input: string, init?: RequestInit) => Promise<Response>;

/** Saved excerpts are available only for positively identified temporary upstream failures. */
function isRetryableResponse(response: Response, now: number): boolean {
    if (RETRYABLE_HTTP_STATUSES.has(response.status)) return true;
    if (response.status !== 403) return false;
    // Explicit authentication/SSO restrictions override incidental rate-limit headers.
    if (response.headers.has('www-authenticate') || response.headers.has('x-github-sso')) return false;
    const retryAfter = response.headers.get('retry-after');
    if (retryAfter) {
        const delay = /^\d+$/u.test(retryAfter.trim())
            ? Number(retryAfter)
            : (Date.parse(retryAfter) - now) / 1000;
        if (Number.isFinite(delay) && delay >= 0 && delay <= 86_400) return true;
    }
    const reset = response.headers.get('x-ratelimit-reset') || '';
    return (
        response.headers.get('x-ratelimit-remaining') === '0' &&
        /^\d+$/u.test(reset) &&
        Number(reset) > now / 1000 &&
        Number(reset) <= now / 1000 + 86_400
    );
}

function isTransientReadError(error: unknown): boolean {
    return error instanceof Error && ['AbortError', 'TimeoutError', 'TypeError'].includes(error.name);
}

export function documentIsAllowed(document: DocumentRecord): boolean {
    return Boolean(
        ALLOWED_REPOSITORIES.has(document.repo) &&
        DOCUMENT_PATHS[document.repo]?.has(document.path) &&
        document.id &&
        /^[a-z0-9-]{1,80}$/u.test(document.id) &&
        !document.path.split('/').some((part) => part === '..' || part === '.' || part === '')
    );
}

export function documentUrl(document: Pick<DocumentRecord, 'repo' | 'path'>): string {
    const path = document.path.split('/').map(encodeURIComponent).join('/');
    return `https://github.com/${document.repo}/blob/main/${path}`;
}

export const catalog = catalogData as unknown as Catalog;
export const projects: Project[] = catalog.projects.filter((project) =>
    ALLOWED_REPOSITORIES.has(project.repo)
);
export const documents: DocumentRecord[] = (catalog.documents || []).filter(
    (document) => documentIsAllowed(document) && projects.some((project) => project.id === document.projectId)
);

async function boundedText(response: Response, limit: number): Promise<string> {
    const advertised = Number(response.headers.get('content-length'));
    if (Number.isFinite(advertised) && advertised > limit) {
        throw new ApiError(502, 'SOURCE_TOO_LARGE', '자료 크기가 허용 범위를 넘어 읽지 않았어요.');
    }
    if (!response.body) return '';
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            total += value.byteLength;
            if (total > limit) {
                await reader.cancel().catch(() => {});
                throw new ApiError(502, 'SOURCE_TOO_LARGE', '자료 크기가 허용 범위를 넘어 읽지 않았어요.');
            }
            chunks.push(value);
        }
    } finally {
        reader.releaseLock();
    }
    const body = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        body.set(chunk, offset);
        offset += chunk.byteLength;
    }
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(body);
    } catch {
        throw new ApiError(502, 'INVALID_SOURCE', '공개 자료의 문자 형식을 확인할 수 없어요.');
    }
}

function cleanText(text: string): string {
    return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/gu, '').trim();
}

/** Each request has its own loaded-document set. No model can cite a document it never received. */
export class KnowledgeSession {
    readonly loaded = new Map<string, LoadedDocument>();
    private readonly visibility = new Map<string, Promise<'public' | 'unavailable' | 'transient'>>();
    private readonly pending = new Map<string, Promise<LoadedDocument>>();
    private usedCharacters = 0;

    constructor(
        private readonly fetcher: PublicFetcher = fetch,
        private readonly now: () => number = Date.now
    ) {}

    listProjects(): Project[] {
        this.loadCatalog();
        return projects;
    }

    private loadCatalog(): LoadedDocument {
        const existing = this.loaded.get('firstclass-catalog');
        if (existing) return existing;
        return this.record({
            source: {
                id: 'firstclass-catalog',
                title: `First Class · 프로젝트 목록 (${catalog.updatedAt})`,
                url: 'https://github.com/hslcrb/firstclass/blob/main/shared/catalog.json'
            },
            projectId: 'firstclass',
            text: JSON.stringify(
                projects.map(({ id, title, category, description, url, repo, tags }) => ({
                    id,
                    title,
                    category,
                    description,
                    url: new URL(url, 'https://first.rhee.life').href,
                    repo,
                    tags
                }))
            ),
            mode: 'bundled',
            retrievedAt: catalog.updatedAt,
            truncated: false
        });
    }

    search(
        query: string,
        projectId?: string
    ): Array<Pick<DocumentRecord, 'id' | 'projectId' | 'title' | 'path'>> {
        if (projectId && !projects.some((project) => project.id === projectId)) return [];
        const terms = query
            .toLocaleLowerCase()
            .split(/[\s,.;:!?]+/u)
            .filter((part) => part.length > 1)
            .slice(0, 8);
        return documents
            .filter((document) => !projectId || document.projectId === projectId)
            .map((document) => {
                const text =
                    `${document.title} ${document.path} ${document.snapshot || ''}`.toLocaleLowerCase();
                const score = terms.reduce((sum, term) => sum + (text.includes(term) ? 1 : 0), 0);
                return { document, score };
            })
            .sort((a, b) => b.score - a.score)
            .slice(0, 5)
            .map(({ document }) => ({
                id: document.id,
                projectId: document.projectId,
                title: document.title,
                path: document.path
            }));
    }

    async preload(projectIds: string[]): Promise<LoadedDocument[]> {
        this.loadCatalog();
        await this.read('firstclass-introduction');
        for (const id of [...new Set(projectIds)].slice(0, 2)) {
            const document = documents.find((item) => item.projectId === id && /^README\./iu.test(item.path));
            if (!document) continue;
            try {
                await this.read(document.id);
            } catch {
                // The model is told exactly which documents are available; absent sources are never invented.
            }
        }
        return [...this.loaded.values()];
    }

    async read(documentId: string): Promise<LoadedDocument> {
        if (documentId === 'firstclass-catalog') return this.loadCatalog();
        const cached = this.loaded.get(documentId);
        if (cached) return cached;
        const pending = this.pending.get(documentId);
        if (pending) return pending;
        const document = documents.find((item) => item.id === documentId);
        if (!document || !documentIsAllowed(document)) {
            throw new ApiError(400, 'DOCUMENT_NOT_ALLOWED', '허용된 공개 프로젝트 문서만 읽을 수 있어요.');
        }
        if (this.loaded.size + this.pending.size >= MAX_DOCUMENTS || this.usedCharacters >= MAX_TOTAL_CHARS) {
            throw new ApiError(
                400,
                'DOCUMENT_BUDGET_EXCEEDED',
                '한 번에 읽는 자료의 범위를 넘었어요. 특정 프로젝트로 질문을 좁혀 주세요.'
            );
        }
        const operation = this.load(document).finally(() => this.pending.delete(documentId));
        this.pending.set(documentId, operation);
        return operation;
    }

    private async repositoryVisibility(repo: string): Promise<'public' | 'unavailable' | 'transient'> {
        let pending = this.visibility.get(repo);
        if (!pending) {
            pending = (async () => {
                try {
                    const response = await this.fetcher(`https://api.github.com/repos/${repo}`, {
                        headers: {
                            accept: 'application/vnd.github+json',
                            'user-agent': 'firstclass-portal-assistant'
                        },
                        redirect: 'error',
                        signal: AbortSignal.timeout(5000)
                    });
                    if (!response.ok)
                        return isRetryableResponse(response, this.now())
                            ? ('transient' as const)
                            : ('unavailable' as const);
                    const metadata = JSON.parse(await boundedText(response, 32_000)) as {
                        private?: unknown;
                        full_name?: unknown;
                    } | null;
                    if (metadata && metadata.private === false && metadata.full_name === repo)
                        return 'public' as const;
                    return 'unavailable' as const;
                } catch (error) {
                    return isTransientReadError(error) ? ('transient' as const) : ('unavailable' as const);
                }
            })();
            this.visibility.set(repo, pending);
        }
        return pending;
    }

    private async load(document: DocumentRecord): Promise<LoadedDocument> {
        // This introduction is part of the same reviewed build, not a claim of a fresh remote read.
        if (document.id === 'firstclass-introduction') return this.snapshot(document, 'bundled');
        const visibility = await this.repositoryVisibility(document.repo);
        if (visibility === 'unavailable') {
            throw new ApiError(502, 'SOURCE_NOT_PUBLIC', '이 자료의 현재 공개 상태를 확인할 수 없어요.');
        }
        if (visibility === 'public') {
            try {
                const path = document.path.split('/').map(encodeURIComponent).join('/');
                const response = await this.fetcher(
                    `https://api.github.com/repos/${document.repo}/contents/${path}?ref=main`,
                    {
                        headers: {
                            accept: 'application/vnd.github.raw+json',
                            'user-agent': 'firstclass-portal-assistant'
                        },
                        redirect: 'error',
                        signal: AbortSignal.timeout(6500)
                    }
                );
                if (response.status === 404 || response.status === 410) {
                    throw new ApiError(502, 'SOURCE_NOT_FOUND', '현재 공개 문서 경로를 찾을 수 없어요.');
                }
                if (!response.ok && !isRetryableResponse(response, this.now())) {
                    throw new ApiError(
                        502,
                        'SOURCE_ACCESS_RESTRICTED',
                        '공개 자료에 대한 접근이 제한되어 해당 자료를 사용하지 않았어요.'
                    );
                }
                if (response.ok) {
                    const text = cleanText(await boundedText(response, MAX_REMOTE_BYTES));
                    if (!text)
                        throw new ApiError(502, 'INVALID_SOURCE', '공개 문서의 본문을 확인할 수 없어요.');
                    return this.record({
                        source: { id: document.id, title: document.title, url: documentUrl(document) },
                        projectId: document.projectId,
                        text,
                        mode: 'live',
                        retrievedAt: new Date(this.now()).toISOString(),
                        truncated: false
                    });
                }
            } catch (error) {
                if (error instanceof ApiError) throw error;
                if (!isTransientReadError(error)) {
                    throw new ApiError(
                        502,
                        'SOURCE_UNAVAILABLE',
                        '공개 문서를 확인하지 못해 해당 자료를 사용하지 않았어요.'
                    );
                }
            }
        }
        return this.snapshot(document, 'snapshot');
    }

    private snapshot(document: DocumentRecord, mode: 'snapshot' | 'bundled'): LoadedDocument {
        if (!document.snapshot?.trim()) {
            throw new ApiError(
                502,
                'SOURCE_UNAVAILABLE',
                '공개 자료를 불러오지 못했어요. 잠시 후 다시 질문해 주세요.'
            );
        }
        const date = document.retrievedAt || catalog.updatedAt;
        return this.record({
            source: {
                id: document.id,
                title: `${document.title} · ${date} ${mode === 'snapshot' ? '저장 발췌' : '소개 문서'}`,
                url: documentUrl(document)
            },
            projectId: document.projectId,
            text: cleanText(document.snapshot),
            mode,
            retrievedAt: date,
            truncated: document.snapshotKind === 'excerpt'
        });
    }

    private record(document: LoadedDocument): LoadedDocument {
        const existing = this.loaded.get(document.source.id);
        if (existing) return existing;
        const remaining = MAX_TOTAL_CHARS - this.usedCharacters;
        if (remaining <= 0 || this.loaded.size >= MAX_DOCUMENTS) {
            throw new ApiError(
                400,
                'DOCUMENT_BUDGET_EXCEEDED',
                '자료 읽기 범위를 넘었어요. 질문을 조금 좁혀 주세요.'
            );
        }
        const length = Math.min(remaining, MAX_DOCUMENT_CHARS);
        const saved = {
            ...document,
            text: document.text.slice(0, length),
            truncated: document.truncated || document.text.length > length
        };
        this.usedCharacters += saved.text.length;
        this.loaded.set(saved.source.id, saved);
        return saved;
    }

    resolveSources(ids: string[]): Source[] {
        if (!ids.length || ids.length > MAX_DOCUMENTS) {
            throw new ApiError(
                502,
                'UNGROUNDED_RESPONSE',
                '답변의 근거를 확인하지 못했어요. 특정 프로젝트를 골라 다시 질문해 주세요.'
            );
        }
        return [...new Set(ids)].map((id) => {
            const document = this.loaded.get(id);
            if (!document)
                throw new ApiError(
                    502,
                    'UNGROUNDED_RESPONSE',
                    '읽은 자료와 답변의 출처가 일치하지 않아 답변을 표시하지 않았어요.'
                );
            return document.source;
        });
    }
}
