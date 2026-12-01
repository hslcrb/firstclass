import {
    boundedText,
    isCategory,
    isRecord,
    isReplicaBrand,
    sanitizeSources,
    sanitizeProjectIds,
    type Category,
    type ReplicaBrand,
    type Source
} from './catalog';

export type { Source } from './catalog';

export interface Preferences {
    category: Category;
    query: string;
    brand: ReplicaBrand;
    style: string;
    screen: string;
}

export interface ChatMessage {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    createdAt: number;
    sources?: Source[];
    projectId?: string;
    relatedProjects?: string[];
}

export const defaultPreferences: Preferences = {
    category: 'all',
    query: '',
    brand: 'burgerking',
    style: 'original',
    screen: 'login.html'
};

export function sanitizePreferences(value: unknown): Preferences {
    const data = isRecord(value) ? value : {};
    return {
        category: isCategory(data.category) ? data.category : 'all',
        query: boundedText(data.query, 1200),
        brand: isReplicaBrand(data.brand) ? data.brand : 'burgerking',
        style:
            typeof data.style === 'string' && /^[a-z0-9-]{1,80}$/.test(data.style) ? data.style : 'original',
        screen:
            typeof data.screen === 'string' && /^[a-z0-9-]{1,80}\.html$/.test(data.screen)
                ? data.screen
                : 'login.html'
    };
}

export function sanitizeMessages(value: unknown): ChatMessage[] {
    if (!Array.isArray(value)) {
        return [];
    }
    const messages: ChatMessage[] = [];
    const seen = new Set<string>();
    for (const [index, item] of value.slice(-120).entries()) {
        if (!isRecord(item) || (item.role !== 'user' && item.role !== 'assistant')) {
            continue;
        }
        const content = boundedText(item.content, item.role === 'user' ? 1200 : 8000);
        if (!content) {
            continue;
        }
        let id =
            typeof item.id === 'string' && /^[a-zA-Z0-9_-]{1,120}$/.test(item.id)
                ? item.id
                : `restored-${index}`;
        if (seen.has(id)) {
            id = `${id.slice(0, 100)}-${index}`;
        }
        seen.add(id);
        messages.push({
            id,
            role: item.role,
            content,
            createdAt:
                typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) && item.createdAt > 0
                    ? item.createdAt
                    : Date.now(),
            ...(item.role === 'assistant' ? { sources: sanitizeSources(item.sources) } : {}),
            ...(typeof item.projectId === 'string' && /^[a-z0-9-]{1,80}$/.test(item.projectId)
                ? { projectId: item.projectId }
                : {}),
            ...(item.role === 'assistant' && Array.isArray(item.relatedProjects)
                ? { relatedProjects: sanitizeProjectIds(item.relatedProjects) }
                : {})
        });
    }
    return messages.slice(-60);
}

type StorageStatusListener = (persistent: boolean) => void;
type HistoryClearedListener = (messages: ChatMessage[]) => void;

interface ConversationState {
    generation: number;
    messages: ChatMessage[];
}

function conversationState(value: unknown): ConversationState {
    if (Array.isArray(value)) {
        return { generation: 0, messages: sanitizeMessages(value) };
    }
    return isRecord(value)
        ? {
              generation:
                  Number.isSafeInteger(value.generation) && Number(value.generation) >= 0
                      ? Number(value.generation)
                      : 0,
              messages: sanitizeMessages(value.messages)
          }
        : { generation: 0, messages: [] };
}

export class PortalStorage {
    private database: IDBDatabase | null = null;
    private opening: Promise<IDBDatabase | null> | null = null;
    private preferences: Preferences = { ...defaultPreferences };
    private messages: ChatMessage[] = [];
    private generation: number | null = null;
    private messageRevision = 0;
    private readonly knownMessageIds = new Set<string>();
    private writeQueue: Promise<unknown> = Promise.resolve();
    private persistent = true;
    private readonly listeners = new Set<StorageStatusListener>();
    private readonly clearListeners = new Set<HistoryClearedListener>();
    private readonly channel: BroadcastChannel | null;

    constructor(private readonly factory?: IDBFactory) {
        let channel: BroadcastChannel | null = null;
        try {
            if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
                channel = new BroadcastChannel('firstclass-portal-history');
            }
        } catch {
            // Transactional generation checks still protect history when channels are blocked.
        }
        this.channel = channel;
        if (this.channel) {
            this.channel.onmessage = (event: MessageEvent<unknown>) => {
                if (isRecord(event.data) && event.data.type === 'cleared') {
                    // Read the durable generation; a channel message never authorizes a write.
                    void this.loadMessages();
                }
            };
        }
    }

    get isPersistent(): boolean {
        return this.persistent;
    }

    onStatusChange(listener: StorageStatusListener): () => void {
        this.listeners.add(listener);
        listener(this.persistent);
        return () => this.listeners.delete(listener);
    }

    onHistoryCleared(listener: HistoryClearedListener): () => void {
        this.clearListeners.add(listener);
        return () => this.clearListeners.delete(listener);
    }

    private adoptConversation(state: ConversationState, updateMessages: boolean, external: boolean): void {
        const changedGeneration = this.generation !== null && this.generation !== state.generation;
        this.generation = state.generation;
        for (const message of state.messages) {
            this.knownMessageIds.add(message.id);
        }
        if (updateMessages || changedGeneration) {
            this.messages = state.messages;
        }
        if (changedGeneration && external) {
            for (const listener of this.clearListeners) {
                listener(structuredClone(state.messages));
            }
        }
    }

    private useMemory(): void {
        this.database?.close();
        this.database = null;
        if (!this.persistent) {
            return;
        }
        this.persistent = false;
        for (const listener of this.listeners) {
            listener(false);
        }
    }

    private open(): Promise<IDBDatabase | null> {
        if (this.opening) {
            return this.opening;
        }
        this.opening = new Promise((resolve) => {
            let settled = false;
            const finish = (database: IDBDatabase | null): void => {
                if (settled) {
                    database?.close();
                    return;
                }
                settled = true;
                clearTimeout(timeout);
                this.database = database;
                if (!database) {
                    this.useMemory();
                }
                resolve(database);
            };
            const timeout = setTimeout(() => finish(null), 1800);
            try {
                const factory = this.factory ?? globalThis.indexedDB;
                if (!factory) {
                    finish(null);
                    return;
                }
                const request = factory.open('firstclass-portal', 2);
                request.onupgradeneeded = () => {
                    const database = request.result;
                    if (!database.objectStoreNames.contains('preferences')) {
                        database.createObjectStore('preferences');
                    }
                    if (!database.objectStoreNames.contains('conversations')) {
                        database.createObjectStore('conversations');
                    }
                };
                request.onsuccess = () => {
                    const database = request.result;
                    database.onversionchange = () => this.useMemory();
                    finish(database);
                };
                request.onerror = () => finish(null);
                request.onblocked = () => finish(null);
            } catch {
                finish(null);
            }
        });
        return this.opening;
    }

    private async read(store: 'preferences' | 'conversations'): Promise<unknown> {
        const database = await this.open();
        if (!database || !this.persistent) {
            return undefined;
        }
        return new Promise((resolve) => {
            let settled = false;
            const finish = (value: unknown, failed = false): void => {
                if (settled) {
                    return;
                }
                settled = true;
                clearTimeout(timeout);
                if (failed) {
                    this.useMemory();
                }
                resolve(value);
            };
            const timeout = setTimeout(() => finish(undefined, true), 1800);
            try {
                const transaction = database.transaction(store, 'readonly');
                const request = transaction.objectStore(store).get('current');
                request.onsuccess = () => finish(request.result);
                request.onerror = () => finish(undefined, true);
                transaction.onabort = () => finish(undefined, true);
            } catch {
                finish(undefined, true);
            }
        });
    }

    async loadPreferences(): Promise<Preferences> {
        const value = await this.read('preferences');
        if (value !== undefined) {
            this.preferences = sanitizePreferences(value);
        }
        return { ...this.preferences };
    }

    async loadMessages(): Promise<ChatMessage[]> {
        await this.writeQueue;
        const value = await this.read('conversations');
        if (value !== undefined) {
            this.adoptConversation(conversationState(value), true, true);
        } else if (this.generation === null) {
            this.generation = 0;
        }
        return structuredClone(this.messages);
    }

    private write(store: 'preferences' | 'conversations', value: unknown): Promise<boolean> {
        const operation = this.writeQueue.then(async () => {
            const database = await this.open();
            if (!database || !this.persistent) {
                return false;
            }
            return new Promise<boolean>((resolve) => {
                let settled = false;
                const finish = (success: boolean): void => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    clearTimeout(timeout);
                    if (!success) {
                        this.useMemory();
                    }
                    resolve(success);
                };
                const timeout = setTimeout(() => finish(false), 1800);
                try {
                    const transaction = database.transaction(store, 'readwrite');
                    transaction.objectStore(store).put(value, 'current');
                    transaction.oncomplete = () => finish(true);
                    transaction.onerror = () => finish(false);
                    transaction.onabort = () => finish(false);
                } catch {
                    finish(false);
                }
            });
        });
        this.writeQueue = operation;
        return operation;
    }

    savePreferences(value: Preferences): Promise<boolean> {
        this.preferences = sanitizePreferences(value);
        return this.write('preferences', { ...this.preferences });
    }

    saveMessages(value: ChatMessage[]): Promise<boolean> {
        const messages = sanitizeMessages(value);
        const additions = messages.filter((message) => !this.knownMessageIds.has(message.id));
        for (const message of messages) {
            this.knownMessageIds.add(message.id);
        }
        this.messages = messages;
        this.messageRevision += 1;
        return this.mutateConversation(this.generation, additions, false, this.messageRevision);
    }

    clearMessages(): Promise<boolean> {
        this.messages = [];
        this.messageRevision += 1;
        return this.mutateConversation(this.generation, [], true, this.messageRevision);
    }

    private mutateConversation(
        expectedGeneration: number | null,
        additions: ChatMessage[],
        clear: boolean,
        revision: number
    ): Promise<boolean> {
        const operation = this.writeQueue.then(async () => {
            const database = await this.open();
            if (!database || !this.persistent) {
                return false;
            }
            return new Promise<boolean>((resolve) => {
                let transaction: IDBTransaction | undefined;
                let settled = false;
                let result: ConversationState | undefined;
                let stale = false;
                const finish = (success: boolean): void => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    clearTimeout(timeout);
                    if (!success) {
                        this.useMemory();
                    } else if (result) {
                        this.adoptConversation(
                            result,
                            clear || stale || revision === this.messageRevision,
                            !clear
                        );
                        if (clear) {
                            this.channel?.postMessage({ type: 'cleared', generation: result.generation });
                        }
                    }
                    resolve(success && !stale);
                };
                const timeout = setTimeout(() => {
                    try {
                        transaction?.abort();
                    } catch {
                        // The transaction may already have finished.
                    }
                    finish(false);
                }, 1800);
                try {
                    transaction = database.transaction('conversations', 'readwrite');
                    const store = transaction.objectStore('conversations');
                    const request = store.get('current');
                    request.onsuccess = () => {
                        const current = conversationState(request.result);
                        if (clear) {
                            result = { generation: current.generation + 1, messages: [] };
                            store.put(result, 'current');
                            return;
                        }
                        if (expectedGeneration !== null && expectedGeneration !== current.generation) {
                            // A clear committed in another tab. Never write that tab's stale snapshot.
                            result = current;
                            stale = true;
                            return;
                        }
                        const storedIds = new Set(current.messages.map((message) => message.id));
                        result = {
                            generation: current.generation,
                            messages: sanitizeMessages([
                                ...current.messages,
                                ...additions.filter((message) => !storedIds.has(message.id))
                            ])
                        };
                        store.put(result, 'current');
                    };
                    request.onerror = () => finish(false);
                    transaction.oncomplete = () => finish(true);
                    transaction.onerror = () => finish(false);
                    transaction.onabort = () => finish(false);
                } catch {
                    finish(false);
                }
            });
        });
        this.writeQueue = operation;
        return operation;
    }
}
