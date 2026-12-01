export const categoryLabels = {
    all: '전체 프로젝트',
    replicas: '모작',
    detail: '상세페이지',
    renewal: '웹 리뉴얼',
    'digital-twin': '디지털트윈',
    learning: '배움과 기록',
    portal: '프로젝트 포털'
} as const;

export type Category = keyof typeof categoryLabels;
export type ReplicaBrand = 'burgerking' | 'parisbagutte';

export interface Project {
    id: string;
    title: string;
    category: Exclude<Category, 'all'>;
    description: string;
    url: string;
    repo: string;
    tags: string[];
    featured: boolean;
}

export interface ReplicaGroup {
    id: string;
    brand: ReplicaBrand;
    title: string;
    style: string;
    styleTitle: string;
    category: 'replicas';
    basePath: string;
    entryUrl: string;
    pageCount: number;
}

export interface ReplicaState {
    file: string;
    title: string;
}

export interface Source {
    id: string;
    title: string;
    url: string;
}

export interface PublicCatalog {
    version: number;
    updatedAt: string;
    projects: Project[];
    replicaGroups: ReplicaGroup[];
    replicaStates: Record<ReplicaBrand, ReplicaState[]>;
    counts: {
        projects: number;
        replicaGroups: number;
        replicaScreens: number;
    };
}

const publicRepositories = new Set([
    'firstclass',
    'frontend-lecture_hslcrb',
    'himedia-73days-academy-web',
    'hifive-himedia-sangse',
    'resejongnewpac-himedia',
    'blending_of_resejongnewpac'
]);

const publicProjectHosts = new Set([
    'first.rhee.life',
    'first.sangse.rhee.life',
    'renewsejongpac.rhee.life',
    'live.renewsejongpac.rhee.life',
    'frontend-lab.rhee.life'
]);

const publicProjectIds = new Set([
    'hetras-detail',
    'sejong-renewal',
    'sejong-digital-twin',
    'burgerking-replicas',
    'parisbagutte-replicas',
    'frontend-lab',
    'himedia-notes',
    'firstclass'
]);

export function sanitizeProjectIds(value: unknown, catalog?: PublicCatalog): string[] {
    if (!Array.isArray(value)) {
        return [];
    }
    const allowed = catalog ? new Set(catalog.projects.map((project) => project.id)) : publicProjectIds;
    return [...new Set(value.filter((id): id is string => typeof id === 'string' && allowed.has(id)))].slice(
        0,
        4
    );
}

export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isCategory(value: unknown): value is Category {
    return typeof value === 'string' && Object.hasOwn(categoryLabels, value);
}

export function isReplicaBrand(value: unknown): value is ReplicaBrand {
    return value === 'burgerking' || value === 'parisbagutte';
}

export function boundedText(value: unknown, maximum: number): string {
    return typeof value === 'string'
        ? value
              .replace(/\u0000/g, '')
              .slice(0, maximum)
              .trim()
        : '';
}

export function safeSourceUrl(value: unknown, catalog?: PublicCatalog): string | null {
    if (typeof value !== 'string' || value.length > 2000 || /[\u0000-\u0020\\]/u.test(value)) {
        return null;
    }

    try {
        const url = new URL(value);
        if (url.protocol !== 'https:' || url.username || url.password || url.port) {
            return null;
        }
        if (url.hostname === 'github.com') {
            const [owner, repo] = url.pathname.split('/').filter(Boolean);
            const repositories = catalog
                ? new Set(catalog.projects.map((project) => project.repo.split('/')[1]))
                : publicRepositories;
            if (owner !== 'hslcrb' || !repositories.has(repo)) {
                return null;
            }
            return url.href;
        }

        const hosts = catalog
            ? new Set([
                  'first.rhee.life',
                  ...catalog.projects.flatMap((project) => {
                      try {
                          const projectUrl = new URL(project.url);
                          return projectUrl.hostname === 'github.com' ? [] : [projectUrl.hostname];
                      } catch {
                          return [];
                      }
                  })
              ])
            : publicProjectHosts;
        return hosts.has(url.hostname) ? url.href : null;
    } catch {
        return null;
    }
}

export function sanitizeSources(value: unknown, catalog?: PublicCatalog): Source[] {
    if (!Array.isArray(value)) {
        return [];
    }
    const seen = new Set<string>();
    const sources: Source[] = [];
    for (const item of value.slice(0, 24)) {
        if (!isRecord(item)) {
            continue;
        }
        const url = safeSourceUrl(item.url, catalog);
        const title = boundedText(item.title, 160);
        const id = boundedText(item.id, 120);
        if (url && title && id && !seen.has(url)) {
            sources.push({ id, title, url });
            seen.add(url);
        }
        if (sources.length === 8) {
            break;
        }
    }
    return sources;
}

function parseProject(value: unknown): Project | null {
    if (!isRecord(value) || !isCategory(value.category) || value.category === 'all') {
        return null;
    }
    const id = boundedText(value.id, 80);
    const title = boundedText(value.title, 160);
    const url = boundedText(value.url, 2000);
    const localReplica = /^\/(burgerking|parisbagutte)(?:_[a-z0-9-]+)?\/[a-z0-9-]+\.html$/.test(url);
    if (!/^[a-z0-9-]+$/.test(id) || !title || (!localReplica && !safeSourceUrl(url))) {
        return null;
    }
    return {
        id,
        title,
        category: value.category,
        description: boundedText(value.description, 600),
        url,
        repo: boundedText(value.repo, 140),
        tags: Array.isArray(value.tags)
            ? value.tags
                  .slice(0, 12)
                  .map((tag) => boundedText(tag, 60))
                  .filter(Boolean)
            : [],
        featured: value.featured === true
    };
}

function parseReplicaGroup(value: unknown): ReplicaGroup | null {
    if (!isRecord(value) || !isReplicaBrand(value.brand) || value.category !== 'replicas') {
        return null;
    }
    const basePath = boundedText(value.basePath, 160);
    const style = boundedText(value.style, 80);
    const expectedPath = style === 'original' ? `/${value.brand}/` : `/${value.brand}_${style}/`;
    if (!/^[a-z0-9-]+$/.test(style) || basePath !== expectedPath) {
        return null;
    }
    return {
        id: boundedText(value.id, 100),
        brand: value.brand,
        title: boundedText(value.title, 160),
        style,
        styleTitle: boundedText(value.styleTitle, 120),
        category: 'replicas',
        basePath,
        entryUrl: `${basePath}login.html`,
        pageCount: value.brand === 'burgerking' ? 11 : 10
    };
}

function parseReplicaStates(value: unknown): ReplicaState[] {
    if (!Array.isArray(value)) {
        return [];
    }
    return value.flatMap((item) => {
        if (!isRecord(item) || typeof item.file !== 'string' || !/^[a-z0-9-]+\.html$/.test(item.file)) {
            return [];
        }
        const title = boundedText(item.title, 120);
        return title ? [{ file: item.file, title }] : [];
    });
}

export function parsePublicCatalog(value: unknown): PublicCatalog {
    if (!isRecord(value) || !Array.isArray(value.projects) || !Array.isArray(value.replicaGroups)) {
        throw new Error('프로젝트 목록을 읽지 못했어요.');
    }
    const projects = value.projects.map(parseProject).filter((item): item is Project => item !== null);
    const replicaGroups = value.replicaGroups
        .map(parseReplicaGroup)
        .filter((item): item is ReplicaGroup => item !== null);
    const states = isRecord(value.replicaStates) ? value.replicaStates : {};
    const replicaStates = {
        burgerking: parseReplicaStates(states.burgerking),
        parisbagutte: parseReplicaStates(states.parisbagutte)
    };
    if (projects.length === 0 || replicaGroups.length === 0) {
        throw new Error('프로젝트 목록이 비어 있어요.');
    }
    return {
        version: typeof value.version === 'number' ? value.version : 1,
        updatedAt: boundedText(value.updatedAt, 30),
        projects,
        replicaGroups,
        replicaStates,
        counts: {
            projects: projects.length,
            replicaGroups: replicaGroups.length,
            replicaScreens: replicaGroups.reduce((sum, group) => sum + replicaStates[group.brand].length, 0)
        }
    };
}

export async function loadCatalog(signal?: AbortSignal): Promise<PublicCatalog> {
    const response = await fetch('/shared/catalog.public.json', { signal, credentials: 'same-origin' });
    if (!response.ok) {
        throw new Error('프로젝트 목록을 불러오지 못했어요.');
    }
    return parsePublicCatalog(await response.json());
}

export function orderedProjects(catalog: PublicCatalog): Project[] {
    const priority = ['hetras-detail', 'sejong-renewal', 'sejong-digital-twin'];
    return [...catalog.projects].sort((first, second) => {
        const firstIndex = priority.indexOf(first.id);
        const secondIndex = priority.indexOf(second.id);
        return (
            (firstIndex < 0 ? priority.length : firstIndex) -
            (secondIndex < 0 ? priority.length : secondIndex)
        );
    });
}

function searchText(value: string): string {
    return value
        .normalize('NFKC')
        .toLocaleLowerCase('ko-KR')
        .replace(/[·_-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

export function filterProjects(catalog: PublicCatalog, category: Category, query: string): Project[] {
    const tokens = searchText(query).split(' ').filter(Boolean);
    return orderedProjects(catalog).filter((project) => {
        if (category !== 'all' && project.category !== category) {
            return false;
        }
        const brand =
            project.id === 'burgerking-replicas'
                ? 'burgerking'
                : project.id === 'parisbagutte-replicas'
                  ? 'parisbagutte'
                  : undefined;
        const replicaTerms = brand
            ? catalog.replicaGroups
                  .filter((group) => group.brand === brand)
                  .flatMap((group) => [group.styleTitle, group.style])
            : [];
        const states = brand
            ? catalog.replicaStates[brand].flatMap((state) => [state.title, state.file])
            : [];
        const haystack = searchText(
            [
                project.title,
                project.id,
                project.description,
                project.repo,
                categoryLabels[project.category],
                ...project.tags,
                ...replicaTerms,
                ...states
            ].join(' ')
        );
        const compactHaystack = haystack.replace(/\s+/g, '');
        return tokens.every((token) => haystack.includes(token) || compactHaystack.includes(token));
    });
}

export function getReplicaRoute(
    catalog: PublicCatalog,
    brand: ReplicaBrand,
    style: string,
    screen: string
): string | null {
    const group = catalog.replicaGroups.find((item) => item.brand === brand && item.style === style);
    const validScreen = catalog.replicaStates[brand].some((item) => item.file === screen);
    return group && validScreen ? `${group.basePath}${screen}` : null;
}
