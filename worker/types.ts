import type { DurableObjectNamespace } from '@cloudflare/workers-types';

export interface Env {
    OPENAI_API_KEY?: string;
    OPENAI_MODEL?: string;
    QUOTA_SECRET?: string;
    ALLOWED_ORIGINS?: string;
    LOCAL_DEV?: string;
    QUOTAS?: DurableObjectNamespace;
    QUOTA_MINUTE?: string;
    QUOTA_HOUR?: string;
    QUOTA_DAY?: string;
    GLOBAL_QUOTA_MINUTE?: string;
    GLOBAL_QUOTA_HOUR?: string;
    GLOBAL_QUOTA_DAY?: string;
}

export type WindowName = 'minute' | 'hour' | 'day';
export type WindowValues = Record<WindowName, number>;

export interface Quota {
    limits: WindowValues;
    remaining: WindowValues;
    resetAt: Record<WindowName, string>;
}

export interface QuotaDecision {
    allowed: boolean;
    quota: Quota;
    retryAfter?: number;
    scope?: 'visitor' | 'site';
}

export interface ChatPayload {
    message: string;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    projectId?: string;
}

export interface Project {
    id: string;
    title: string;
    category: string;
    description: string;
    url: string;
    repo: string;
    tags: string[];
    featured: boolean;
}

export interface DocumentRecord {
    id: string;
    projectId: string;
    repo: string;
    path: string;
    title: string;
    url: string;
    snapshot?: string;
    retrievedAt?: string;
    snapshotKind?: string;
}

export interface Catalog {
    version: number;
    updatedAt: string;
    projects: Project[];
    documents?: DocumentRecord[];
}

export interface Source {
    id: string;
    title: string;
    url: string;
}

export interface LoadedDocument {
    source: Source;
    projectId: string;
    text: string;
    mode: 'live' | 'snapshot' | 'bundled';
    retrievedAt: string;
    truncated: boolean;
}

export interface ScopeDecision {
    inScope: boolean;
    projectIds: string[];
}

export interface AnswerDraft {
    answer: string;
    citations: string[];
    relatedProjects: string[];
    grounded: boolean;
}

export class ApiError extends Error {
    constructor(
        public readonly status: number,
        public readonly code: string,
        message: string
    ) {
        super(message);
        this.name = 'ApiError';
    }
}

export const SCOPE_MESSAGE =
    '이 안내자는 호세의 채용연계 프로젝트와 제작 과정만 설명해요. 모작, 상세페이지, 리뉴얼, 디지털 트윈에 관해 물어봐 주세요.';
