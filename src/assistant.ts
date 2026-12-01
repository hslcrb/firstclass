import {
    boundedText,
    isRecord,
    sanitizeSources,
    sanitizeProjectIds,
    type Project,
    type PublicCatalog,
    type Source
} from './catalog';
import { PortalStorage, sanitizeMessages, type ChatMessage } from './storage';

type QuotaWindow = 'minute' | 'hour' | 'day';
type QuotaCounts = Record<QuotaWindow, number>;

export interface AssistantQuota {
    limits: QuotaCounts;
    remaining: QuotaCounts;
    resetAt?: Partial<Record<QuotaWindow, string | number>>;
}

export interface AssistantResponse {
    answer: string;
    sources: Source[];
    quota?: AssistantQuota;
    relatedProjects?: string[];
}

export interface RequestMessage {
    role: 'user' | 'assistant';
    content: string;
}

export type AssistantConnection =
    | 'checking'
    | 'ready'
    | 'unconfigured'
    | 'offline'
    | 'waiting'
    | 'limited'
    | 'setup-required'
    | 'service-busy';
export type QuotaScope = 'global' | 'visitor';

export const MAX_ASSISTANT_REQUEST_BYTES = 16_384;

const connectionLabels: Record<AssistantConnection, string> = {
    checking: '안내자 연결을 확인하고 있어요.',
    ready: '공개된 프로젝트 자료를 바탕으로 답해요.',
    unconfigured: '지금은 AI 안내를 준비하고 있어요.',
    offline: '연결이 잠시 어려워요. 다시 시도할 수 있어요.',
    waiting: '질문에 맞는 답변을 준비하고 있어요.',
    limited: '안내자는 연결되어 있어요. 질문은 잠시 기다려 주세요.',
    'setup-required': '안내자 연결 설정을 확인하고 있어요.',
    'service-busy': '안내자 응답이 잠시 밀리고 있어요.'
};

const setupRequiredCodes = new Set([
    'AI_AUTH_FAILED',
    'AI_PERMISSION_DENIED',
    'AI_PROVIDER_QUOTA',
    'AI_MODEL_UNAVAILABLE',
    'AI_PROVIDER_REQUEST_REJECTED'
]);

const errorLabels: Record<string, string> = {
    AI_NOT_CONFIGURED: '지금은 AI 안내를 준비하고 있어요. 프로젝트 카드와 공개 자료는 바로 둘러볼 수 있어요.',
    AI_AUTH_FAILED: '안내자의 연결 인증을 확인해야 해요. 프로젝트와 공개 자료는 계속 둘러볼 수 있어요.',
    AI_PERMISSION_DENIED: '안내자 이용 권한을 확인해야 해요. 프로젝트와 공개 자료는 계속 둘러볼 수 있어요.',
    AI_PROVIDER_QUOTA: '안내자의 이용 예산을 확인해야 해요. 프로젝트와 공개 자료는 계속 둘러볼 수 있어요.',
    AI_MODEL_UNAVAILABLE: '선택한 안내자 연결을 사용할 수 없어요. 연결 설정을 확인해야 해요.',
    AI_PROVIDER_REQUEST_REJECTED:
        '안내자의 요청 설정을 확인해야 해요. 프로젝트와 공개 자료는 계속 둘러볼 수 있어요.',
    AI_PROVIDER_RATE_LIMIT: '안내자에 질문이 몰리고 있어요. 질문은 남겨 두었으니 다시 시도할 수 있어요.',
    AI_TIMEOUT: '답변을 기다리는 시간이 길어졌어요. 질문은 남겨 두었으니 다시 시도할 수 있어요.',
    AI_CONNECTION_FAILED: '안내자 연결이 원활하지 않아요. 질문은 남겨 두었으니 다시 시도할 수 있어요.',
    AI_RUNTIME_ERROR: '안내자가 답변을 마무리하지 못했어요. 질문은 남겨 두었으니 다시 시도할 수 있어요.',
    OUT_OF_SCOPE:
        '이 안내자는 이곳의 프로젝트와 제작 과정에 관해서만 답해요. 궁금한 작업을 골라 다시 물어봐 주세요.',
    RATE_LIMITED: '지금은 질문을 잠시 쉬어 갈 시간이에요. 아래에 표시된 사용량을 확인해 주세요.',
    QUOTA_EXCEEDED: '지금은 질문을 잠시 쉬어 갈 시간이에요. 아래에 표시된 사용량을 확인해 주세요.',
    INVALID_REQUEST: '질문을 1,200자 안으로 적어 주세요.',
    INVALID_INPUT: '질문을 1,200자 안으로 적어 주세요.',
    UPSTREAM_ERROR: '답변을 끝까지 받지 못했어요. 질문은 남겨 두었으니 잠시 뒤 다시 시도해 주세요.',
    AGENT_FAILED: '답변을 끝까지 받지 못했어요. 질문은 남겨 두었으니 잠시 뒤 다시 시도해 주세요.',
    QUOTA_UNAVAILABLE: '지금은 안내자에 연결할 수 없어요. 잠시 뒤 다시 시도해 주세요.',
    TIMEOUT: '답변을 기다리는 시간이 길어졌어요. 질문은 남겨 두었으니 다시 시도할 수 있어요.',
    NETWORK_ERROR: '연결을 확인하지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.',
    INVALID_RESPONSE: '답변을 읽지 못했어요. 질문은 남겨 두었으니 다시 시도해 주세요.'
};

export function normalizeEndpoint(value: string): string | null {
    if (!value.trim()) {
        return null;
    }
    try {
        const url = new URL(value.trim());
        const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
        if (
            (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
            url.username ||
            url.password ||
            url.pathname !== '/' ||
            url.search ||
            url.hash
        ) {
            return null;
        }
        return url.origin;
    } catch {
        return null;
    }
}

function parseQuota(value: unknown): AssistantQuota | undefined {
    if (!isRecord(value) || !isRecord(value.limits) || !isRecord(value.remaining)) {
        return undefined;
    }
    const windows: QuotaWindow[] = ['minute', 'hour', 'day'];
    const counts = (input: Record<string, unknown>): QuotaCounts | null => {
        if (
            !windows.every(
                (key) =>
                    typeof input[key] === 'number' && Number.isFinite(input[key]) && Number(input[key]) >= 0
            )
        ) {
            return null;
        }
        return {
            minute: Math.floor(Number(input.minute)),
            hour: Math.floor(Number(input.hour)),
            day: Math.floor(Number(input.day))
        };
    };
    const limits = counts(value.limits);
    const remaining = counts(value.remaining);
    if (!limits || !remaining) {
        return undefined;
    }
    const resetAt: Partial<Record<QuotaWindow, string | number>> = {};
    if (isRecord(value.resetAt)) {
        for (const key of windows) {
            const reset = value.resetAt[key];
            if (
                (typeof reset === 'number' && Number.isFinite(reset)) ||
                (typeof reset === 'string' && reset.length <= 40)
            ) {
                resetAt[key] = reset;
            }
        }
    }
    return { limits, remaining, resetAt };
}

export function parseAssistantResponse(value: unknown, catalog: PublicCatalog): AssistantResponse {
    if (!isRecord(value)) {
        throw new AssistantApiError('INVALID_RESPONSE');
    }
    const answer = boundedText(value.answer, 8000);
    if (!answer) {
        throw new AssistantApiError('INVALID_RESPONSE');
    }
    return {
        answer,
        sources: sanitizeSources(value.sources, catalog),
        quota: parseQuota(value.quota),
        relatedProjects: sanitizeProjectIds(value.relatedProjects, catalog)
    };
}

export function buildRequestHistory(messages: ChatMessage[]): RequestMessage[] {
    return messages
        .filter(
            (message) => (message.role === 'user' || message.role === 'assistant') && message.content.trim()
        )
        .slice(-4)
        .map((message) => ({ role: message.role, content: boundedText(message.content, 600) }));
}

export function serializeAssistantRequest(
    message: string,
    history: RequestMessage[],
    projectId: string | undefined,
    catalog: PublicCatalog
): string {
    const payload = {
        message: boundedText(message, 1200),
        history: history
            .filter((item) => (item.role === 'user' || item.role === 'assistant') && item.content.trim())
            .slice(-4)
            .map((item) => ({ role: item.role, content: boundedText(item.content, 600) })),
        ...(projectId && catalog.projects.some((project) => project.id === projectId) ? { projectId } : {})
    };
    const encoder = new TextEncoder();
    let serialized = JSON.stringify(payload);
    while (
        encoder.encode(serialized).byteLength > MAX_ASSISTANT_REQUEST_BYTES &&
        payload.history.length > 0
    ) {
        payload.history.shift();
        serialized = JSON.stringify(payload);
    }
    if (encoder.encode(serialized).byteLength > MAX_ASSISTANT_REQUEST_BYTES) {
        throw new AssistantApiError('INVALID_REQUEST');
    }
    return serialized;
}

export function resolveRelatedProjects(ids: unknown, catalog: PublicCatalog): Project[] {
    return sanitizeProjectIds(ids, catalog).flatMap((id) => {
        const project = catalog.projects.find((item) => item.id === id);
        return project ? [project] : [];
    });
}

export class AssistantApiError extends Error {
    constructor(
        readonly code: string,
        readonly quota?: AssistantQuota,
        readonly retryAfter?: number,
        serverMessage?: string,
        readonly quotaScope?: QuotaScope,
        readonly status?: number
    ) {
        super(
            boundedText(serverMessage, 600) ||
                errorLabels[code] ||
                '답변을 받지 못했어요. 질문은 남겨 두었으니 잠시 뒤 다시 시도해 주세요.'
        );
        this.name = 'AssistantApiError';
    }
}

export function assistantFailureState(error: AssistantApiError): AssistantConnection {
    if (setupRequiredCodes.has(error.code)) {
        return 'setup-required';
    }
    if (error.code === 'AI_PROVIDER_RATE_LIMIT') {
        return 'service-busy';
    }
    if (error.status === 429 || error.code === 'QUOTA_EXCEEDED' || error.code === 'RATE_LIMITED') {
        return 'limited';
    }
    if (error.code === 'AI_NOT_CONFIGURED') {
        return 'unconfigured';
    }
    if (
        [
            'OUT_OF_SCOPE',
            'INSUFFICIENT_EVIDENCE',
            'INVALID_REQUEST',
            'INVALID_INPUT',
            'BODY_TOO_LARGE'
        ].includes(error.code)
    ) {
        return 'ready';
    }
    return 'offline';
}

export function canRetryAssistantFailure(error: AssistantApiError): boolean {
    if (setupRequiredCodes.has(error.code) || error.code === 'AI_NOT_CONFIGURED') {
        return false;
    }
    return ![
        'OUT_OF_SCOPE',
        'INSUFFICIENT_EVIDENCE',
        'INVALID_REQUEST',
        'INVALID_INPUT',
        'BODY_TOO_LARGE'
    ].includes(error.code);
}

export function assistantFailureMessage(error: AssistantApiError): string {
    if (setupRequiredCodes.has(error.code) || error.code === 'AI_NOT_CONFIGURED') {
        // Keep the server's distinct, safe explanation; a timed retry cannot fix these settings.
        return error.message;
    }
    const evidenceHint =
        error.code === 'INSUFFICIENT_EVIDENCE'
            ? '궁금한 화면이나 기능 하나를 골라 조금 더 구체적으로 물어봐 주세요.'
            : '';
    return [error.message, retryAfterText(error.retryAfter), evidenceHint].filter(Boolean).join(' ');
}

export function retryAfterText(seconds: number | undefined): string {
    if (!seconds || !Number.isFinite(seconds) || seconds <= 0) {
        return '';
    }
    const remaining = Math.ceil(seconds);
    const minutes = Math.floor(remaining / 60);
    const duration =
        minutes > 0 ? `${minutes}분${remaining % 60 ? ` ${remaining % 60}초` : ''}` : `${remaining}초`;
    const time = new Date(Date.now() + remaining * 1000).toLocaleTimeString('ko-KR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
    });
    return `${duration} 뒤 (${time}) 다시 질문할 수 있어요.`;
}

async function fetchJson(
    url: string,
    init: RequestInit,
    timeoutMs: number
): Promise<{ response: Response; data: unknown }> {
    const controller = new AbortController();
    let timedOut = false;
    const timeout = setTimeout(() => {
        timedOut = true;
        controller.abort();
    }, timeoutMs);
    const abort = (): void => controller.abort(init.signal?.reason);
    init.signal?.addEventListener('abort', abort, { once: true });
    if (init.signal?.aborted) {
        abort();
    }
    try {
        const response = await fetch(url, {
            ...init,
            signal: controller.signal,
            credentials: 'omit',
            cache: 'no-store',
            redirect: 'error'
        });
        let data: unknown;
        try {
            data = await response.json();
        } catch {
            throw new AssistantApiError('INVALID_RESPONSE');
        }
        return { response, data };
    } catch (error) {
        if (timedOut) {
            throw new AssistantApiError('TIMEOUT');
        }
        if (init.signal?.aborted || error instanceof AssistantApiError) {
            throw error;
        }
        throw new AssistantApiError('NETWORK_ERROR');
    } finally {
        clearTimeout(timeout);
        init.signal?.removeEventListener('abort', abort);
    }
}

export class AssistantClient {
    private endpoint: string | null = null;

    constructor(private readonly catalog: PublicCatalog) {}

    async checkStatus(signal?: AbortSignal): Promise<boolean> {
        if (!this.endpoint) {
            const { response, data } = await fetchJson('/assets/portal/config.json', { signal }, 8000);
            if (!response.ok || !isRecord(data)) {
                throw new AssistantApiError('NETWORK_ERROR');
            }
            this.endpoint =
                typeof data.assistantEndpoint === 'string' ? normalizeEndpoint(data.assistantEndpoint) : null;
            if (!this.endpoint) {
                return false;
            }
        }
        const { response, data } = await fetchJson(`${this.endpoint}/api/status`, { signal }, 8000);
        if (!response.ok || !isRecord(data) || typeof data.configured !== 'boolean') {
            throw new AssistantApiError('NETWORK_ERROR');
        }
        return data.configured;
    }

    async ask(
        message: string,
        history: RequestMessage[],
        projectId: string | undefined,
        signal: AbortSignal
    ): Promise<AssistantResponse> {
        if (!this.endpoint) {
            throw new AssistantApiError('AI_NOT_CONFIGURED');
        }
        const { response, data } = await fetchJson(
            `${this.endpoint}/api/assistant`,
            {
                method: 'POST',
                signal,
                headers: { 'Content-Type': 'application/json' },
                body: serializeAssistantRequest(message, history, projectId, this.catalog)
            },
            85000
        );
        if (!response.ok) {
            const error = isRecord(data) && isRecord(data.error) ? data.error : {};
            const code = typeof error.code === 'string' ? error.code : 'UPSTREAM_ERROR';
            const retry = isRecord(data) ? data.retryAfter : undefined;
            const headerRetry = Number(response.headers.get('Retry-After'));
            const retryAfter =
                typeof retry === 'number' && Number.isFinite(retry)
                    ? retry
                    : Number.isFinite(headerRetry) && headerRetry > 0
                      ? headerRetry
                      : undefined;
            const quotaScope =
                isRecord(data) && (data.quotaScope === 'global' || data.quotaScope === 'visitor')
                    ? data.quotaScope
                    : undefined;
            throw new AssistantApiError(
                code,
                isRecord(data) ? parseQuota(data.quota) : undefined,
                retryAfter,
                typeof error.message === 'string' ? error.message : undefined,
                quotaScope,
                response.status
            );
        }
        return parseAssistantResponse(data, this.catalog);
    }
}

interface AssistantControllerOptions {
    catalog: PublicCatalog;
    storage: PortalStorage;
    messages: ChatMessage[];
    onConnection: (state: AssistantConnection, label: string) => void;
    toast: (message: string) => void;
}

function element<T extends HTMLElement>(id: string): T {
    const found = document.getElementById(id);
    if (!found) {
        throw new Error(`Missing portal element: ${id}`);
    }
    return found as T;
}

function node<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className: string,
    text?: string
): HTMLElementTagNameMap[K] {
    const result = document.createElement(tag);
    result.className = className;
    if (text !== undefined) {
        result.textContent = text;
    }
    return result;
}

export class AssistantController {
    private readonly dialog = element<HTMLDialogElement>('assistant-dialog');
    private readonly input = element<HTMLTextAreaElement>('assistant-input');
    private readonly form = element<HTMLFormElement>('assistant-form');
    private readonly list = element<HTMLDivElement>('assistant-messages');
    private readonly sendButton = element<HTMLButtonElement>('assistant-send');
    private readonly cancelButton = element<HTMLButtonElement>('assistant-cancel');
    private readonly clearButton = element<HTMLButtonElement>('clear-history');
    private readonly status = element<HTMLParagraphElement>('assistant-status');
    private readonly quota = element<HTMLParagraphElement>('assistant-quota');
    private readonly client: AssistantClient;
    private messages: ChatMessage[];
    private connection: AssistantConnection = 'checking';
    private lastStableConnection: AssistantConnection = 'checking';
    private initialStatusError: AssistantApiError | null = null;
    private activeRequest: AbortController | null = null;
    private preparing = false;
    private clearing = false;
    private returnFocus: HTMLElement | null = null;
    private currentProjectId: string | undefined;
    private composing = false;
    private compositionEndedAt = 0;
    private pending: HTMLElement | null = null;
    private failure: HTMLElement | null = null;
    private retryMessageId: string | null = null;
    private statusRequest: Promise<boolean> | null = null;
    private readonly options: AssistantControllerOptions;

    constructor(options: AssistantControllerOptions) {
        this.options = options;
        this.messages = sanitizeMessages(options.messages).map((message) => ({
            ...message,
            sources: sanitizeSources(message.sources, options.catalog),
            relatedProjects: sanitizeProjectIds(message.relatedProjects, options.catalog)
        }));
        this.client = new AssistantClient(options.catalog);
        this.renderHistory();
        this.bind();
        options.storage.onStatusChange((persistent) => {
            element('storage-status').textContent = persistent
                ? '대화는 이 기기에 저장되며, 질문할 때 최근 맥락이 AI에 전달됩니다.'
                : '이 환경에서는 대화가 현재 화면에만 남아요. 질문할 때 최근 맥락이 AI에 전달됩니다.';
        });
        options.storage.onHistoryCleared((messages) => {
            if (this.activeRequest) {
                this.activeRequest.abort();
                this.activeRequest = null;
                this.setWaiting(false);
                this.setConnection(this.lastStableConnection);
            }
            this.messages = sanitizeMessages(messages);
            this.retryMessageId = null;
            this.currentProjectId = undefined;
            this.renderHistory();
            this.options.toast('다른 탭에서 대화 기록을 지웠어요. 새 질문부터 이어갈 수 있어요.');
        });
    }

    initialize(): Promise<boolean> {
        if (this.statusRequest) {
            return this.statusRequest;
        }
        this.setConnection('checking');
        this.initialStatusError = null;
        this.statusRequest = this.client
            .checkStatus()
            .then((configured) => {
                this.lastStableConnection = configured ? 'ready' : 'unconfigured';
                if (!this.activeRequest) {
                    this.setConnection(configured ? 'ready' : 'unconfigured');
                }
                return configured;
            })
            .catch((error: unknown) => {
                this.initialStatusError =
                    error instanceof AssistantApiError ? error : new AssistantApiError('NETWORK_ERROR');
                this.lastStableConnection = 'offline';
                if (!this.activeRequest) {
                    this.setConnection('offline');
                }
                return false;
            })
            .finally(() => {
                this.statusRequest = null;
            });
        return this.statusRequest;
    }

    open(question?: string, projectId?: string, submit = false): void {
        if (!this.dialog.open) {
            this.returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            this.dialog.showModal();
            document.body.classList.add('has-dialog');
        }
        this.currentProjectId = projectId;
        if (question) {
            this.input.value = question.slice(0, 1200);
        }
        this.input.focus({ preventScroll: true });
        if (submit && question) {
            void this.send(question, projectId);
        }
    }

    private setConnection(state: AssistantConnection): void {
        this.connection = state;
        if (state !== 'waiting') {
            this.lastStableConnection = state;
        }
        this.status.textContent = connectionLabels[state];
        this.dialog.dataset.connection = state;
        this.options.onConnection(state, connectionLabels[state]);
    }

    private bind(): void {
        element<HTMLButtonElement>('close-assistant').addEventListener('click', () => this.dialog.close());
        this.dialog.addEventListener('click', (event) => {
            if (event.target !== this.dialog) {
                return;
            }
            const rect = this.dialog.getBoundingClientRect();
            if (
                event.clientX < rect.left ||
                event.clientX > rect.right ||
                event.clientY < rect.top ||
                event.clientY > rect.bottom
            ) {
                this.dialog.close();
            }
        });
        this.dialog.addEventListener('close', () => {
            this.cancel();
            document.body.classList.remove('has-dialog');
            const fallback = document.getElementById('open-assistant');
            (this.returnFocus?.isConnected ? this.returnFocus : fallback)?.focus({ preventScroll: true });
        });
        this.input.addEventListener('compositionstart', () => {
            this.composing = true;
        });
        this.input.addEventListener('compositionend', () => {
            this.composing = false;
            this.compositionEndedAt = performance.now();
        });
        this.input.addEventListener('keydown', (event) => {
            if (
                event.key === 'Enter' &&
                !event.shiftKey &&
                !event.altKey &&
                !event.ctrlKey &&
                !event.metaKey
            ) {
                if (
                    event.isComposing ||
                    this.composing ||
                    event.keyCode === 229 ||
                    performance.now() - this.compositionEndedAt < 80
                ) {
                    return;
                }
                event.preventDefault();
                this.form.requestSubmit();
            }
        });
        this.form.addEventListener('submit', (event) => {
            event.preventDefault();
            if (!this.composing && performance.now() - this.compositionEndedAt >= 80) {
                void this.send(this.input.value, this.currentProjectId);
            }
        });
        this.cancelButton.addEventListener('click', () => this.cancel());
        this.clearButton.addEventListener('click', () => void this.clearHistory());
    }

    private renderGuide(): HTMLElement {
        const guide = node('div', 'assistant-guide');
        guide.append(node('span', 'guide-label', '시작 안내'));
        guide.append(node('h3', '', '작업의 맥락을 함께 살펴봐요.'));
        guide.append(
            node(
                'p',
                'message-text',
                '어떤 작업이 궁금하세요? 공개된 프로젝트의 목적과 디자인, 사용 기술과 제작 과정을 물어볼 수 있어요.'
            )
        );
        const suggestions = node('div', 'assistant-suggestions');
        const prompts = [
            '대표 프로젝트를 어떤 순서로 살펴보면 좋을까요?',
            '세종문화회관 리뉴얼과 디지털트윈은 어떻게 다른가요?',
            '헤트라스 상세페이지의 디자인 과정을 알려 주세요.'
        ];
        for (const prompt of prompts) {
            const button = node('button', 'assistant-suggestion', prompt);
            button.type = 'button';
            button.addEventListener('click', () => {
                this.input.value = prompt;
                this.currentProjectId = undefined;
                void this.send(prompt);
            });
            suggestions.append(button);
        }
        guide.append(suggestions);
        return guide;
    }

    private renderHistory(): void {
        this.list.replaceChildren(this.renderGuide());
        for (const message of this.messages) {
            this.list.append(this.renderMessage(message));
        }
        this.pending = null;
        this.failure = null;
        this.clearButton.disabled = this.messages.length === 0;
        this.scrollToLatest();
    }

    private renderMessage(message: ChatMessage): HTMLElement {
        const article = node('article', `assistant-message is-${message.role}`);
        article.dataset.messageId = message.id;
        article.append(
            node('span', 'message-label', message.role === 'user' ? '나의 질문' : '프로젝트 안내자')
        );
        article.append(node('div', 'message-text', message.content));
        const sources = sanitizeSources(message.sources, this.options.catalog);
        if (sources.length > 0) {
            const list = node('ul', 'message-sources');
            list.setAttribute('aria-label', '답변에서 확인한 자료');
            for (const source of sources) {
                const item = document.createElement('li');
                const link = node('a', 'message-source', source.title);
                link.href = source.url;
                item.append(link);
                list.append(item);
            }
            article.append(list);
        }
        const projects = resolveRelatedProjects(message.relatedProjects, this.options.catalog);
        if (message.role === 'assistant' && projects.length > 0) {
            const list = node('ul', 'message-sources message-projects');
            list.setAttribute('aria-label', '답변에 나온 프로젝트 열기');
            for (const project of projects) {
                const item = document.createElement('li');
                const link = node('a', 'message-project', `${project.title} 열기`);
                link.href = project.url;
                item.append(link);
                list.append(item);
            }
            article.append(node('p', 'message-label', '작업으로 이어가기'), list);
        }
        return article;
    }

    private async appendMessage(message: ChatMessage): Promise<void> {
        this.messages = sanitizeMessages([...this.messages, message]);
        this.list.append(this.renderMessage(message));
        const rendered = this.list.querySelectorAll('.assistant-message');
        for (const old of [...rendered].slice(0, Math.max(0, rendered.length - 60))) {
            old.remove();
        }
        this.clearButton.disabled = this.activeRequest !== null || this.preparing || this.clearing;
        this.scrollToLatest();
        await this.options.storage.saveMessages(this.messages);
    }

    private setWaiting(waiting: boolean): void {
        this.sendButton.disabled = waiting;
        this.cancelButton.hidden = !waiting;
        this.clearButton.disabled = waiting || this.messages.length === 0;
        this.form.setAttribute('aria-busy', String(waiting));
        if (waiting) {
            this.pending = node('div', 'assistant-pending', '답변을 준비하고 있어요.');
            this.pending.setAttribute('role', 'status');
            this.list.append(this.pending);
            this.setConnection('waiting');
        } else {
            this.pending?.remove();
            this.pending = null;
        }
        this.scrollToLatest();
    }

    private showError(message: string, question: string, projectId?: string, retry = true): void {
        this.failure?.remove();
        this.failure = node('div', 'assistant-error');
        this.failure.setAttribute('role', 'status');
        this.failure.append(node('p', 'message-text', message));
        if (retry) {
            const button = node('button', 'assistant-retry', '다시 시도');
            button.type = 'button';
            button.addEventListener('click', () => {
                this.input.value = question;
                void this.send(question, projectId);
            });
            this.failure.append(button);
        }
        this.list.append(this.failure);
        this.scrollToLatest();
    }

    private showQuota(quota?: AssistantQuota, scope?: QuotaScope, retryAfter?: number): void {
        if (scope === 'global') {
            this.quota.textContent =
                `사이트 전체의 질문 한도에 도달했어요. ${retryAfterText(retryAfter)}`.trim();
            return;
        }
        if (!quota) {
            return;
        }
        this.quota.textContent = `현재 연결의 질문 가능 · 1분 ${quota.remaining.minute}/${quota.limits.minute} · 1시간 ${quota.remaining.hour}/${quota.limits.hour} · 오늘 ${quota.remaining.day}/${quota.limits.day}${retryAfter ? ` · ${retryAfterText(retryAfter)}` : ''}`;
    }

    private async send(rawQuestion: string, projectId?: string): Promise<void> {
        if (this.activeRequest || this.preparing || this.clearing) {
            this.options.toast('지금 질문의 답변을 기다리고 있어요. 취소한 뒤 새 질문을 보낼 수 있어요.');
            return;
        }
        const question = rawQuestion.trim();
        if (!question || question.length > 1200) {
            this.input.setCustomValidity(
                question ? '질문은 1,200자 안으로 적어 주세요.' : '궁금한 내용을 적어 주세요.'
            );
            this.input.reportValidity();
            this.input.addEventListener('input', () => this.input.setCustomValidity(''), { once: true });
            return;
        }
        this.input.setCustomValidity('');
        this.preparing = true;
        this.sendButton.disabled = true;
        this.clearButton.disabled = true;
        try {
            // Refresh before building model context so another tab's deletion is respected.
            this.messages = await this.options.storage.loadMessages();
            this.renderHistory();
        } finally {
            this.preparing = false;
            this.sendButton.disabled = false;
        }
        if (!this.dialog.open) {
            return;
        }
        this.failure?.remove();
        this.failure = null;
        const previous = this.messages.at(-1);
        const retry =
            previous?.id === this.retryMessageId &&
            previous.content === question &&
            previous.projectId === projectId;
        const history = buildRequestHistory(retry ? this.messages.slice(0, -1) : this.messages);
        const userMessage: ChatMessage =
            retry && previous
                ? previous
                : {
                      id: crypto.randomUUID(),
                      role: 'user',
                      content: question,
                      createdAt: Date.now(),
                      ...(projectId ? { projectId } : {})
                  };
        this.retryMessageId = userMessage.id;
        const controller = new AbortController();
        this.activeRequest = controller;
        this.sendButton.disabled = true;
        try {
            if (!retry) {
                await this.appendMessage(userMessage);
            }
            if (controller.signal.aborted || this.activeRequest !== controller) {
                return;
            }
            this.setWaiting(true);
            let configured = this.lastStableConnection === 'ready' || this.lastStableConnection === 'limited';
            if (!configured) {
                if (this.statusRequest) {
                    configured = await this.statusRequest;
                    if (this.initialStatusError) {
                        throw this.initialStatusError;
                    }
                } else {
                    configured = await this.client.checkStatus(controller.signal);
                }
            }
            if (controller.signal.aborted) {
                return;
            }
            if (!configured) {
                throw new AssistantApiError('AI_NOT_CONFIGURED');
            }
            this.lastStableConnection = 'ready';
            const result = await this.client.ask(question, history, projectId, controller.signal);
            if (controller.signal.aborted || this.activeRequest !== controller) {
                return;
            }
            await this.appendMessage({
                id: crypto.randomUUID(),
                role: 'assistant',
                content: result.answer,
                createdAt: Date.now(),
                sources: result.sources,
                relatedProjects: result.relatedProjects,
                ...(projectId ? { projectId } : {})
            });
            if (controller.signal.aborted || this.activeRequest !== controller) {
                return;
            }
            this.retryMessageId = null;
            this.showQuota(result.quota);
            if (this.input.value.trim() === question) {
                this.input.value = '';
            }
            this.setConnection('ready');
        } catch (error) {
            if (controller.signal.aborted || this.activeRequest !== controller) {
                return;
            }
            const failure =
                error instanceof AssistantApiError ? error : new AssistantApiError('NETWORK_ERROR');
            const state = assistantFailureState(failure);
            if (state === 'setup-required' || state === 'unconfigured') {
                this.quota.textContent = '프로젝트와 공개 자료는 계속 둘러볼 수 있어요.';
            } else if (state === 'service-busy') {
                this.quota.textContent = '질문은 그대로 남아 있어요.';
            } else {
                this.showQuota(failure.quota, failure.quotaScope, failure.retryAfter);
            }
            this.showError(
                assistantFailureMessage(failure),
                question,
                projectId,
                canRetryAssistantFailure(failure)
            );
            this.setConnection(state);
        } finally {
            if (this.activeRequest === controller) {
                this.activeRequest = null;
                this.setWaiting(false);
            }
        }
    }

    private cancel(): void {
        if (!this.activeRequest) {
            return;
        }
        this.activeRequest.abort();
        this.activeRequest = null;
        this.setWaiting(false);
        this.setConnection(
            this.lastStableConnection === 'checking' && !this.statusRequest
                ? 'offline'
                : this.lastStableConnection
        );
        const question = this.messages.find((message) => message.id === this.retryMessageId);
        this.showError(
            '응답 기다리기를 멈췄어요. 질문은 그대로 남아 있어요.',
            question?.content ?? this.input.value,
            question?.projectId
        );
    }

    private async clearHistory(): Promise<void> {
        if (this.activeRequest || this.preparing || this.clearing) {
            return;
        }
        this.clearing = true;
        this.sendButton.disabled = true;
        this.messages = [];
        this.retryMessageId = null;
        this.input.value = '';
        this.currentProjectId = undefined;
        this.renderHistory();
        const saved = await this.options.storage.clearMessages();
        this.clearing = false;
        this.sendButton.disabled = false;
        this.options.toast(
            saved
                ? '이 기기의 대화 기록을 지웠어요.'
                : '현재 화면의 대화를 지웠어요. 저장된 기록 삭제는 확인하지 못했어요.'
        );
        this.input.focus({ preventScroll: true });
    }

    private scrollToLatest(): void {
        requestAnimationFrame(() => {
            this.list.scrollTop = this.list.scrollHeight;
        });
    }
}
