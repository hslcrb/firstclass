import type { DurableObjectState, SqlStorage } from '@cloudflare/workers-types';
import {
    ApiError,
    type Env,
    type Quota,
    type QuotaDecision,
    type WindowName,
    type WindowValues
} from './types';

const WINDOWS: WindowName[] = ['minute', 'hour', 'day'];
const KST_OFFSET = 9 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;

export const DEFAULT_LIMITS: WindowValues = { minute: 3, hour: 20, day: 50 };
export const DEFAULT_GLOBAL_LIMITS: WindowValues = { minute: 12, hour: 100, day: 300 };

export interface Counter {
    starts: WindowValues;
    counts: WindowValues;
    updatedAt: number;
}

export interface LedgerView {
    get(id: string): Counter | undefined;
    set(id: string, value: Counter): void;
    prune(before: number): void;
}

export interface AtomicLedger {
    transaction<T>(operation: (view: LedgerView) => T): T;
}

export function quotaLimits(env: Env, global = false): WindowValues {
    const defaults = global ? DEFAULT_GLOBAL_LIMITS : DEFAULT_LIMITS;
    const prefix = global ? 'GLOBAL_QUOTA_' : 'QUOTA_';
    return Object.fromEntries(
        WINDOWS.map((window) => {
            const raw = env[`${prefix}${window.toUpperCase()}` as keyof Env];
            const value = Number(raw);
            return [
                window,
                typeof raw === 'string' && Number.isInteger(value) && value > 0 && value <= 10000
                    ? value
                    : defaults[window]
            ];
        })
    ) as WindowValues;
}

export function windowStarts(now: number): WindowValues {
    return {
        minute: Math.floor(now / 60_000) * 60_000,
        hour: Math.floor(now / 3_600_000) * 3_600_000,
        day: Math.floor((now + KST_OFFSET) / DAY_MS) * DAY_MS - KST_OFFSET
    };
}

function currentCounter(counter: Counter | undefined, starts: WindowValues, now: number): Counter {
    return {
        starts: { ...starts },
        counts: Object.fromEntries(
            WINDOWS.map((window) => [
                window,
                counter?.starts[window] === starts[window] ? counter.counts[window] : 0
            ])
        ) as WindowValues,
        updatedAt: now
    };
}

function quotaSnapshot(counter: Counter, limits: WindowValues): Quota {
    return {
        limits: { ...limits },
        remaining: Object.fromEntries(
            WINDOWS.map((window) => [window, Math.max(0, limits[window] - counter.counts[window])])
        ) as WindowValues,
        resetAt: {
            minute: new Date(counter.starts.minute + 60_000).toISOString(),
            hour: new Date(counter.starts.hour + 3_600_000).toISOString(),
            day: new Date(counter.starts.day + DAY_MS).toISOString()
        }
    };
}

/** Both the network bucket and the credential budget are read/updated in one transaction. */
export function reserveQuota(
    ledger: AtomicLedger,
    visitor: string,
    env: Env,
    now = Date.now()
): QuotaDecision {
    if (!/^[a-f0-9]{64}$/.test(visitor)) {
        throw new ApiError(400, 'INVALID_QUOTA_KEY', '사용량 요청을 확인할 수 없어요.');
    }
    const limits = quotaLimits(env);
    const globalLimits = quotaLimits(env, true);
    const starts = windowStarts(now);
    return ledger.transaction((view) => {
        const actor = currentCounter(view.get(visitor), starts, now);
        const site = currentCounter(view.get('global'), starts, now);
        const blockedActor = WINDOWS.filter((window) => actor.counts[window] >= limits[window]);
        const blockedSite = WINDOWS.filter((window) => site.counts[window] >= globalLimits[window]);
        if (blockedActor.length || blockedSite.length) {
            const resetAt = quotaSnapshot(actor, limits).resetAt;
            const blocked = [...blockedActor, ...blockedSite];
            return {
                allowed: false,
                quota: quotaSnapshot(actor, limits),
                retryAfter: Math.max(
                    1,
                    ...blocked.map((window) => Math.ceil((Date.parse(resetAt[window]) - now) / 1000))
                ),
                scope: blockedSite.length ? 'site' : 'visitor'
            };
        }
        for (const window of WINDOWS) {
            actor.counts[window] += 1;
            site.counts[window] += 1;
        }
        view.set(visitor, actor);
        view.set('global', site);
        view.prune(now - 2 * DAY_MS);
        return { allowed: true, quota: quotaSnapshot(actor, limits) };
    });
}

class SqlLedger implements AtomicLedger, LedgerView {
    private readonly sql: SqlStorage;

    constructor(private readonly state: DurableObjectState) {
        this.sql = state.storage.sql;
        this.sql.exec(`CREATE TABLE IF NOT EXISTS quota_buckets (
            id TEXT PRIMARY KEY,
            minute_start INTEGER NOT NULL, minute_count INTEGER NOT NULL,
            hour_start INTEGER NOT NULL, hour_count INTEGER NOT NULL,
            day_start INTEGER NOT NULL, day_count INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        )`);
        this.sql.exec('CREATE INDEX IF NOT EXISTS quota_expiry ON quota_buckets(updated_at)');
    }

    transaction<T>(operation: (view: LedgerView) => T): T {
        return this.state.storage.transactionSync(() => operation(this));
    }

    get(id: string): Counter | undefined {
        const rows = this.sql
            .exec<{
                minute_start: number;
                minute_count: number;
                hour_start: number;
                hour_count: number;
                day_start: number;
                day_count: number;
                updated_at: number;
            }>('SELECT * FROM quota_buckets WHERE id = ?', id)
            .toArray();
        const row = rows[0];
        if (!row) return undefined;
        return {
            starts: { minute: row.minute_start, hour: row.hour_start, day: row.day_start },
            counts: { minute: row.minute_count, hour: row.hour_count, day: row.day_count },
            updatedAt: row.updated_at
        };
    }

    set(id: string, value: Counter): void {
        this.sql.exec(
            `INSERT INTO quota_buckets VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                minute_start=excluded.minute_start, minute_count=excluded.minute_count,
                hour_start=excluded.hour_start, hour_count=excluded.hour_count,
                day_start=excluded.day_start, day_count=excluded.day_count,
                updated_at=excluded.updated_at`,
            id,
            value.starts.minute,
            value.counts.minute,
            value.starts.hour,
            value.counts.hour,
            value.starts.day,
            value.counts.day,
            value.updatedAt
        );
    }

    prune(before: number): void {
        this.sql.exec('DELETE FROM quota_buckets WHERE updated_at < ? AND id != ?', before, 'global');
    }
}

/** Deploy with a SQLite migration and bind as QUOTAS. It has no public route of its own. */
export class QuotaDurableObject {
    private readonly ledger: SqlLedger;

    constructor(
        state: DurableObjectState,
        private readonly env: Env
    ) {
        this.ledger = new SqlLedger(state);
    }

    async fetch(request: Request): Promise<Response> {
        if (request.method !== 'POST' || new URL(request.url).pathname !== '/reserve') {
            return Response.json({ error: { code: 'NOT_FOUND' } }, { status: 404 });
        }
        try {
            const body = (await request.json()) as { visitor?: unknown };
            if (typeof body.visitor !== 'string') {
                return Response.json({ error: { code: 'INVALID_QUOTA_KEY' } }, { status: 400 });
            }
            return Response.json(reserveQuota(this.ledger, body.visitor, this.env));
        } catch (error) {
            return Response.json(
                { error: { code: error instanceof ApiError ? error.code : 'QUOTA_STORAGE_ERROR' } },
                {
                    status: error instanceof ApiError ? error.status : 503
                }
            );
        }
    }
}

export async function reserveRemoteQuota(env: Env, visitor: string): Promise<QuotaDecision> {
    if (!env.QUOTAS) {
        throw new ApiError(
            503,
            'QUOTA_UNAVAILABLE',
            '사용량 확인이 지연되고 있어요. 잠시 후 다시 질문해 주세요.'
        );
    }
    try {
        // One persisted ledger for this OpenAI credential, across all edge locations.
        const stub = env.QUOTAS.get(env.QUOTAS.idFromName('firstclass-openai-v1'));
        const response = await stub.fetch('https://quota.internal/reserve', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ visitor })
        });
        if (!response.ok) throw new Error('quota-unavailable');
        const result = (await response.json()) as QuotaDecision;
        if (typeof result.allowed !== 'boolean' || !result.quota?.remaining || !result.quota?.resetAt) {
            throw new Error('invalid-quota-response');
        }
        return result;
    } catch {
        throw new ApiError(
            503,
            'QUOTA_UNAVAILABLE',
            '사용량 확인이 지연되고 있어요. 잠시 후 다시 질문해 주세요.'
        );
    }
}
