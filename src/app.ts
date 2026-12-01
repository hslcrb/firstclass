import './portal.css';
import {
    ArrowUp,
    ArrowUpRight,
    Asterisk,
    Box,
    Columns2,
    GitFork,
    HardDrive,
    Layers2,
    LayoutGrid,
    List,
    MoveUpRight,
    NotebookPen,
    PanelsTopLeft,
    RotateCcw,
    ScanLine,
    Search,
    SearchX,
    Sparkles,
    Square,
    Trash2,
    X,
    createElement,
    createIcons,
    type IconNode
} from 'lucide';
import { AssistantController, type AssistantConnection } from './assistant';
import {
    categoryLabels,
    filterProjects,
    getReplicaRoute,
    isCategory,
    isReplicaBrand,
    loadCatalog,
    type Category,
    type Project,
    type PublicCatalog
} from './catalog';
import { PortalStorage, type Preferences } from './storage';

const selectedIcons = {
    ArrowUp,
    ArrowUpRight,
    Asterisk,
    Box,
    Columns2,
    Github: GitFork,
    HardDrive,
    Layers2,
    LayoutGrid,
    List,
    MoveUpRight,
    NotebookPen,
    PanelsTopLeft,
    RotateCcw,
    ScanLine,
    Search,
    SearchX,
    Sparkles,
    Square,
    Trash2,
    X
};

const featuredImages: Record<string, string> = {
    'hetras-detail': '/assets/portal/project-detail.webp',
    'sejong-renewal': '/assets/portal/project-renewal.webp',
    'sejong-digital-twin': '/assets/portal/project-twin.webp'
};

const featuredImageHeights: Record<string, number> = {
    'hetras-detail': 638,
    'sejong-renewal': 648,
    'sejong-digital-twin': 647
};

const categoryDescriptions: Record<Category, string> = {
    all: '먼저, 서로 다른 세 가지 가능성부터.',
    replicas: '두 브랜드, 50가지 스타일 묶음. 아래 탐색기에서 525개 화면을 비교해 보세요.',
    detail: '향을 발견하고, 선택하기까지. 한 장의 상세페이지에 담은 설계.',
    renewal: '공연을 고르는 사람의 흐름에서 다시 시작한 문화공간.',
    'digital-twin': '화면을 넘어 공간으로. 세종문화회관과 종로를 탐험합니다.',
    learning: '질문하고 만들어 보며 쌓아 온 배움의 기록.',
    portal: '작업과 작업 사이를 잇는 이 공간의 제작 기록.'
};

function element<T extends HTMLElement>(id: string): T {
    const result = document.getElementById(id);
    if (!result) {
        throw new Error(`Missing portal element: ${id}`);
    }
    return result as T;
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

function icon(shape: IconNode): SVGElement {
    return createElement(shape, {
        'aria-hidden': 'true',
        focusable: 'false',
        width: 20,
        height: 20,
        'stroke-width': 1.7
    });
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

function toast(message: string): void {
    const target = element('toast');
    clearTimeout(toastTimer);
    target.textContent = message;
    target.hidden = false;
    toastTimer = setTimeout(() => {
        target.hidden = true;
    }, 5000);
}

class Portal {
    private readonly grid = element('project-grid');
    private readonly input = element<HTMLInputElement>('prompt-input');
    private readonly form = element<HTMLFormElement>('prompt-form');
    private readonly explorer = element('replica-explorer');
    private readonly styleSelect = element<HTMLSelectElement>('replica-style');
    private readonly screenSelect = element<HTMLSelectElement>('replica-screen');
    private readonly preview = element<HTMLIFrameElement>('replica-preview');
    private readonly styleGrid = element('replica-style-grid');
    private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    private readonly finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    private readonly assistant: AssistantController;
    private readonly catalog: PublicCatalog;
    private readonly storage: PortalStorage;
    private preferences: Preferences;
    private mode: 'search' | 'ai' = 'search';
    private aiDraft = '';
    private aiStatus = '안내자 연결을 확인하고 있어요.';
    private composing = false;
    private compositionEndedAt = 0;
    private searchHistoryStarted = false;
    private explorerVisible = false;
    private loadedPreviewRoute: string | null = null;
    private cleanupMotion: (() => void) | undefined;

    constructor(
        catalog: PublicCatalog,
        storage: PortalStorage,
        preferences: Preferences,
        messages: Awaited<ReturnType<PortalStorage['loadMessages']>>
    ) {
        this.catalog = catalog;
        this.storage = storage;
        this.preferences = preferences;
        const params = new URLSearchParams(location.search);
        if (params.has('category') || params.has('q')) {
            this.preferences.category = this.availableCategory(params.get('category'));
            this.preferences.query = (params.get('q') ?? '').slice(0, 1200);
        }
        this.preferences.category = this.availableCategory(this.preferences.category);
        this.normalizeReplicaSelection();
        this.assistant = new AssistantController({
            catalog,
            storage,
            messages,
            toast,
            onConnection: (state, label) => this.updateAssistantConnection(state, label)
        });
        this.bind();
        this.renderReplicaControls();
        this.input.value = this.preferences.query;
        this.renderFilters();
        this.syncLocation('replace');
        void this.storage.savePreferences(this.preferences);
        void this.assistant.initialize();
    }

    private bind(): void {
        for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-category]')) {
            button.addEventListener('click', () => {
                const category = button.dataset.category;
                if (isCategory(category)) {
                    if (button.classList.contains('suggestion')) {
                        this.preferences.query = '';
                    }
                    this.selectCategory(category);
                }
            });
        }
        for (const button of document.querySelectorAll<HTMLButtonElement>('[data-prompt]')) {
            button.addEventListener('click', () => {
                const prompt = button.dataset.prompt;
                if (prompt) {
                    this.assistant.open(prompt, undefined, true);
                }
            });
        }
        element('open-assistant').addEventListener('click', () => this.assistant.open());
        element('reset-filters').addEventListener('click', () => this.resetFilters());
        element('empty-reset').addEventListener('click', () => this.resetFilters());
        this.bindCommand();
        window.addEventListener('popstate', () => {
            const params = new URLSearchParams(location.search);
            const category = params.get('category');
            this.preferences.category = this.availableCategory(category);
            this.preferences.query = (params.get('q') ?? '').slice(0, 1200);
            this.setMode('search');
            this.input.value = this.preferences.query;
            this.searchHistoryStarted = false;
            this.renderFilters();
            this.syncLocation('replace');
            void this.storage.savePreferences(this.preferences);
        });
        for (const button of document.querySelectorAll<HTMLButtonElement>('[data-brand]')) {
            button.addEventListener('click', () => {
                if (isReplicaBrand(button.dataset.brand)) {
                    this.preferences.brand = button.dataset.brand;
                    this.normalizeReplicaSelection();
                    this.renderReplicaControls();
                    void this.storage.savePreferences(this.preferences);
                }
            });
        }
        this.styleSelect.addEventListener('change', () => {
            this.preferences.style = this.styleSelect.value;
            this.updateStyleSelection();
            this.updateReplicaPreview();
            void this.storage.savePreferences(this.preferences);
        });
        this.screenSelect.addEventListener('change', () => {
            this.preferences.screen = this.screenSelect.value;
            this.updateReplicaPreview();
            void this.storage.savePreferences(this.preferences);
        });
        if (typeof IntersectionObserver !== 'undefined') {
            const observer = new IntersectionObserver(
                (entries) => {
                    this.explorerVisible = entries.some((entry) => entry.isIntersecting);
                    this.updateReplicaPreview();
                },
                { threshold: 0.01 }
            );
            observer.observe(this.preview);
        } else {
            this.explorerVisible = true;
            window.addEventListener('scroll', () => this.updateReplicaPreview(), { passive: true });
            window.addEventListener('resize', () => this.updateReplicaPreview(), { passive: true });
        }
        this.reducedMotion.addEventListener('change', () => this.setupCardMotion());
        this.finePointer.addEventListener('change', () => this.setupCardMotion());
        this.storage.onStatusChange((persistent) => {
            const note = document.querySelector<HTMLElement>('.local-note');
            if (note) {
                note.replaceChildren(
                    icon(HardDrive),
                    document.createTextNode(persistent ? '대화는 이 기기에 저장' : '현재 화면에만 대화 유지')
                );
            }
        });
    }

    private bindCommand(): void {
        const modes = [...document.querySelectorAll<HTMLButtonElement>('[data-mode]')];
        modes.forEach((button, index) => {
            button.addEventListener('click', () =>
                this.setMode(button.dataset.mode === 'ai' ? 'ai' : 'search')
            );
            button.addEventListener('keydown', (event) => {
                let next = index;
                if (event.key === 'ArrowRight') {
                    next = (index + 1) % modes.length;
                } else if (event.key === 'ArrowLeft') {
                    next = (index + modes.length - 1) % modes.length;
                } else if (event.key === 'Home') {
                    next = 0;
                } else if (event.key === 'End') {
                    next = modes.length - 1;
                } else {
                    return;
                }
                event.preventDefault();
                this.setMode(modes[next].dataset.mode === 'ai' ? 'ai' : 'search');
                modes[next].focus();
            });
        });
        this.input.addEventListener('compositionstart', () => {
            this.composing = true;
        });
        this.input.addEventListener('compositionend', () => {
            this.composing = false;
            this.compositionEndedAt = performance.now();
            this.updateInput();
        });
        this.input.addEventListener('input', (event) => {
            if (!this.composing && !(event instanceof InputEvent && event.isComposing)) {
                this.updateInput();
            }
        });
        this.input.addEventListener('blur', () => {
            this.searchHistoryStarted = false;
        });
        this.input.addEventListener('keydown', (event) => {
            if (
                event.key === 'Enter' &&
                (event.isComposing ||
                    this.composing ||
                    event.keyCode === 229 ||
                    performance.now() - this.compositionEndedAt < 80)
            ) {
                event.preventDefault();
            }
        });
        this.form.addEventListener('submit', (event) => {
            event.preventDefault();
            if (this.composing || performance.now() - this.compositionEndedAt < 80) {
                return;
            }
            if (this.mode === 'ai') {
                const question = this.input.value.trim();
                if (question) {
                    this.assistant.open(question, undefined, true);
                } else {
                    this.assistant.open();
                }
                return;
            }
            this.updateInput();
            this.searchHistoryStarted = false;
            this.scrollTo(element('projects'));
        });
        document.addEventListener('keydown', (event) => {
            const target = event.target;
            if (
                event.key !== '/' ||
                event.ctrlKey ||
                event.metaKey ||
                event.altKey ||
                event.isComposing ||
                element<HTMLDialogElement>('assistant-dialog').open ||
                (target instanceof Element &&
                    target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]'))
            ) {
                return;
            }
            event.preventDefault();
            this.setMode('search');
            this.input.focus();
            this.input.select();
        });
    }

    private setMode(mode: 'search' | 'ai'): void {
        if (this.mode === 'ai') {
            this.aiDraft = this.input.value;
        }
        this.mode = mode;
        for (const button of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
            const active = button.dataset.mode === mode;
            button.classList.toggle('is-active', active);
            button.setAttribute('aria-selected', String(active));
            button.tabIndex = active ? 0 : -1;
        }
        element('prompt-panel').setAttribute('aria-labelledby', `mode-${mode}`);
        element('prompt-label').textContent =
            mode === 'search' ? '프로젝트 검색' : '프로젝트 안내자에게 질문';
        element('prompt-submit').setAttribute(
            'aria-label',
            mode === 'search' ? '프로젝트 검색' : 'AI에게 질문 보내기'
        );
        this.input.placeholder =
            mode === 'search' ? '어떤 작업이 궁금하세요?' : '어떻게 만들었는지, 무엇이 다른지 물어보세요.';
        this.input.enterKeyHint = mode === 'search' ? 'search' : 'send';
        this.input.value = mode === 'search' ? this.preferences.query : this.aiDraft;
        this.updateComposerStatus();
    }

    private updateInput(): void {
        if (this.mode === 'ai') {
            this.aiDraft = this.input.value;
            return;
        }
        if (this.preferences.query === this.input.value) {
            return;
        }
        this.preferences.query = this.input.value.slice(0, 1200);
        this.renderFilters();
        this.syncLocation(this.searchHistoryStarted ? 'replace' : 'push');
        this.searchHistoryStarted = true;
        void this.storage.savePreferences(this.preferences);
    }

    private updateAssistantConnection(_state: AssistantConnection, label: string): void {
        this.aiStatus = label;
        this.updateComposerStatus();
    }

    private updateComposerStatus(): void {
        element('composer-status').textContent =
            this.mode === 'ai' ? this.aiStatus : '프로젝트명, 기술, 분야로 찾아보세요.';
    }

    private availableCategory(value: unknown): Category {
        return isCategory(value) &&
            (value === 'all' || this.catalog.projects.some((project) => project.category === value))
            ? value
            : 'all';
    }

    private selectCategory(category: Category): void {
        this.preferences.category = this.availableCategory(category);
        this.searchHistoryStarted = false;
        this.setMode('search');
        this.renderFilters();
        this.syncLocation('push');
        void this.storage.savePreferences(this.preferences);
    }

    private resetFilters(): void {
        this.preferences.query = '';
        this.selectCategory('all');
        this.input.focus({ preventScroll: true });
    }

    private syncLocation(method: 'push' | 'replace'): void {
        const url = new URL(location.href);
        const query = this.preferences.query.trim();
        if (this.preferences.category === 'all') {
            url.searchParams.delete('category');
        } else {
            url.searchParams.set('category', this.preferences.category);
        }
        if (query) {
            url.searchParams.set('q', query);
        } else {
            url.searchParams.delete('q');
        }
        if (url.href !== location.href) {
            history[method === 'push' ? 'pushState' : 'replaceState']({ portal: true }, '', url);
        }
    }

    private renderFilters(): void {
        const { category, query } = this.preferences;
        const projects = filterProjects(this.catalog, category, query);
        for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-category]')) {
            const count =
                button.dataset.category === 'all'
                    ? this.catalog.projects.length
                    : this.catalog.projects.filter((project) => project.category === button.dataset.category)
                          .length;
            const counter = button.querySelector('.nav-count');
            if (counter) {
                counter.textContent = String(count).padStart(2, '0');
            }
            button.hidden = count === 0;
            const active = button.dataset.category === category;
            button.classList.toggle('is-active', active);
            button.setAttribute('aria-pressed', String(active));
        }
        element('breadcrumb-current').textContent = categoryLabels[category];
        element('result-count').textContent = String(projects.length).padStart(2, '0');
        element('collection-kicker').textContent = query.trim() ? 'SEARCH RESULTS' : 'SELECTED & COLLECTED';
        element('collection-caption').textContent = query.trim()
            ? `“${query.trim().slice(0, 80)}” 검색 결과 · ${projects.length}개 프로젝트`
            : categoryDescriptions[category];
        element('reset-filters').hidden = category === 'all' && !query;
        element('empty-state').hidden = projects.length !== 0;
        this.cleanupMotion?.();
        this.grid.classList.toggle(
            'has-single-compact',
            projects.filter((project) => !project.featured).length === 1
        );
        this.grid.replaceChildren(...projects.map((project) => this.renderProject(project)));
        this.grid.setAttribute('aria-busy', 'false');
        this.grid.setAttribute('aria-label', `${categoryLabels[category]} ${projects.length}개`);
        this.explorer.hidden =
            category !== 'replicas' ||
            !this.catalog.projects.some((project) => project.category === 'replicas');
        if (this.explorer.hidden && this.loadedPreviewRoute) {
            this.preview.removeAttribute('src');
            this.loadedPreviewRoute = null;
        }
        this.updateReplicaPreview();
        this.setupCardMotion();
    }

    private renderProject(project: Project): HTMLElement {
        const article = node('article', `project-card ${project.featured ? 'is-featured' : 'is-compact'}`);
        article.id = `project-${project.id}`;
        article.setAttribute('aria-labelledby', `title-${project.id}`);
        article.dataset.category = project.category;
        article.dataset.project = project.id;
        const imageUrl = featuredImages[project.id];
        if (imageUrl) {
            const imageLink = node('a', 'project-image');
            imageLink.href = project.url;
            imageLink.setAttribute('aria-label', `${project.title} 프로젝트 열기`);
            const image = document.createElement('img');
            image.src = imageUrl;
            image.alt = `${project.title}의 실제 프로젝트 화면`;
            image.width = 1440;
            image.height = featuredImageHeights[project.id];
            image.loading = 'lazy';
            image.decoding = 'async';
            imageLink.append(image);
            article.append(imageLink);
        }
        const content = node('div', 'project-content');
        if (!project.featured) {
            const miniIcon = node('div', 'project-mini-icon');
            miniIcon.setAttribute('aria-hidden', 'true');
            miniIcon.append(
                icon(
                    project.category === 'replicas'
                        ? Layers2
                        : project.category === 'learning'
                          ? NotebookPen
                          : PanelsTopLeft
                )
            );
            content.append(miniIcon);
        }
        content.append(node('span', 'project-category', categoryLabels[project.category]));
        const title = node('h3', 'project-title', project.title);
        title.id = `title-${project.id}`;
        content.append(title, node('p', 'project-description', project.description));
        const tags = node('ul', 'project-tags');
        tags.setAttribute('aria-label', '작업 키워드');
        for (const tag of project.tags.slice(0, 3)) {
            tags.append(node('li', '', tag));
        }
        content.append(tags);
        const actions = node('div', 'project-actions');
        if (project.category === 'replicas') {
            const open = node('button', 'project-link', '스타일 둘러보기');
            open.type = 'button';
            open.append(icon(ArrowUpRight));
            open.addEventListener('click', () => {
                this.preferences.brand =
                    project.id === 'parisbagutte-replicas' ? 'parisbagutte' : 'burgerking';
                this.normalizeReplicaSelection();
                this.renderReplicaControls();
                this.preferences.query = '';
                this.selectCategory('replicas');
                this.scrollTo(this.explorer);
                this.styleSelect.focus({ preventScroll: true });
            });
            actions.append(open);
        } else {
            const open = node(
                'a',
                'project-link',
                project.category === 'portal'
                    ? '저장소 보기'
                    : project.category === 'learning'
                      ? '기록 살펴보기'
                      : '작업 보러 가기'
            );
            open.href = project.url;
            open.append(icon(ArrowUpRight));
            actions.append(open);
        }
        const ask = node('button', 'project-ask');
        ask.type = 'button';
        ask.setAttribute('aria-label', `${project.title}에 관해 AI에게 질문`);
        ask.append(icon(Sparkles), document.createTextNode('AI에게 질문'));
        ask.addEventListener('click', () =>
            this.assistant.open(`${project.title}의 목적과 제작 과정을 알려 주세요.`, project.id, true)
        );
        actions.append(ask);
        content.append(actions);
        article.append(content);
        return article;
    }

    private normalizeReplicaSelection(): void {
        const { brand } = this.preferences;
        const groups = this.catalog.replicaGroups.filter((group) => group.brand === brand);
        if (!groups.some((group) => group.style === this.preferences.style)) {
            this.preferences.style = groups[0]?.style ?? 'original';
        }
        if (!this.catalog.replicaStates[brand].some((state) => state.file === this.preferences.screen)) {
            this.preferences.screen = 'login.html';
        }
    }

    private renderReplicaControls(): void {
        const { brand, style, screen } = this.preferences;
        const groups = this.catalog.replicaGroups.filter((group) => group.brand === brand);
        for (const button of document.querySelectorAll<HTMLButtonElement>('[data-brand]')) {
            const active = button.dataset.brand === brand;
            button.classList.toggle('is-active', active);
            button.setAttribute('aria-pressed', String(active));
        }
        this.styleSelect.replaceChildren(
            ...groups.map((group) => {
                const option = new Option(group.styleTitle, group.style);
                option.selected = group.style === style;
                return option;
            })
        );
        this.screenSelect.replaceChildren(
            ...this.catalog.replicaStates[brand].map((state) => {
                const option = new Option(state.title, state.file);
                option.selected = state.file === screen;
                return option;
            })
        );
        this.styleGrid.replaceChildren(
            ...groups.map((group) => {
                const button = node('button', 'replica-style-button', group.styleTitle);
                button.type = 'button';
                button.dataset.style = group.style;
                button.addEventListener('click', () => {
                    this.preferences.style = group.style;
                    this.styleSelect.value = group.style;
                    this.updateStyleSelection();
                    this.updateReplicaPreview();
                    void this.storage.savePreferences(this.preferences);
                });
                return button;
            })
        );
        element('replica-count').textContent =
            `${groups.length}개 스타일 · ${this.catalog.replicaStates[brand].length}개 화면`;
        this.updateStyleSelection();
        this.updateReplicaPreview();
    }

    private updateStyleSelection(): void {
        for (const button of this.styleGrid.querySelectorAll<HTMLButtonElement>('button')) {
            const selected = button.dataset.style === this.preferences.style;
            button.classList.toggle('is-active', selected);
            button.setAttribute('aria-pressed', String(selected));
        }
    }

    private updateReplicaPreview(): void {
        const { brand, style, screen } = this.preferences;
        const group = this.catalog.replicaGroups.find((item) => item.brand === brand && item.style === style);
        const state = this.catalog.replicaStates[brand].find((item) => item.file === screen);
        const route = getReplicaRoute(this.catalog, brand, style, screen);
        if (!group || !state || !route) {
            return;
        }
        const label = `${brand === 'burgerking' ? '버거킹' : '파리바게뜨'} · ${group.styleTitle} · ${state.title}`;
        element('replica-preview-label').textContent = label;
        element<HTMLAnchorElement>('replica-open').href = route;
        this.preview.title = `${label} 모작 미리보기`;
        const bounds = this.preview.getBoundingClientRect();
        const previewInViewport =
            bounds.width > 0 &&
            bounds.height > 0 &&
            bounds.bottom > 0 &&
            bounds.top < window.innerHeight &&
            bounds.right > 0 &&
            bounds.left < window.innerWidth;
        if (
            !this.explorer.hidden &&
            this.explorerVisible &&
            previewInViewport &&
            this.loadedPreviewRoute !== route
        ) {
            this.preview.src = route;
            this.loadedPreviewRoute = route;
        }
    }

    private setupCardMotion(): void {
        this.cleanupMotion?.();
        const cards = [...this.grid.querySelectorAll<HTMLElement>('.project-card')];
        const listeners = new AbortController();
        let observer: IntersectionObserver | undefined;
        const enableMotion = !this.reducedMotion.matches;
        if (enableMotion && typeof IntersectionObserver !== 'undefined') {
            observer = new IntersectionObserver(
                (entries) => {
                    for (const entry of entries) {
                        if (entry.isIntersecting) {
                            entry.target.classList.add('is-visible');
                            observer?.unobserve(entry.target);
                        }
                    }
                },
                { threshold: 0.06 }
            );
        }
        cards.forEach((card, index) => {
            card.style.setProperty('--reveal-delay', `${Math.min(index, 3) * 55}ms`);
            if (observer && !card.classList.contains('is-visible')) {
                card.classList.add('is-revealing');
                observer.observe(card);
            } else {
                card.classList.add('is-visible');
            }
            if (enableMotion && this.finePointer.matches && card.classList.contains('is-featured')) {
                card.addEventListener(
                    'pointermove',
                    (event) => {
                        if (event.pointerType === 'touch') {
                            return;
                        }
                        const rect = card.getBoundingClientRect();
                        card.style.setProperty(
                            '--tilt-x',
                            `${(0.5 - (event.clientY - rect.top) / rect.height) * 3}deg`
                        );
                        card.style.setProperty(
                            '--tilt-y',
                            `${((event.clientX - rect.left) / rect.width - 0.5) * 3}deg`
                        );
                    },
                    { signal: listeners.signal, passive: true }
                );
                card.addEventListener(
                    'pointerleave',
                    () => {
                        card.style.setProperty('--tilt-x', '0deg');
                        card.style.setProperty('--tilt-y', '0deg');
                    },
                    { signal: listeners.signal }
                );
            }
        });
        this.cleanupMotion = () => {
            listeners.abort();
            observer?.disconnect();
            for (const card of cards) {
                card.style.removeProperty('--tilt-x');
                card.style.removeProperty('--tilt-y');
                card.classList.add('is-visible');
            }
        };
    }

    private scrollTo(target: HTMLElement): void {
        target.scrollIntoView({
            behavior: this.reducedMotion.matches ? 'instant' : 'smooth',
            block: 'start'
        });
    }
}

async function boot(): Promise<void> {
    createIcons({
        icons: selectedIcons,
        attrs: { 'stroke-width': 1.7, 'aria-hidden': 'true', focusable: 'false' }
    });
    const storage = new PortalStorage();
    try {
        const [catalog, preferences, messages] = await Promise.all([
            loadCatalog(AbortSignal.timeout(10000)),
            storage.loadPreferences(),
            storage.loadMessages()
        ]);
        new Portal(catalog, storage, preferences, messages);
    } catch {
        element('project-grid').setAttribute('aria-busy', 'false');
        const empty = element('empty-state');
        empty.hidden = false;
        const title = empty.querySelector('h3');
        const description = empty.querySelector('p');
        if (title) {
            title.textContent = '프로젝트 목록을 불러오지 못했어요.';
        }
        if (description) {
            description.textContent = '연결을 확인해 다시 불러오거나 정적 전체 목록을 열어 주세요.';
        }
        const retry = element<HTMLButtonElement>('empty-reset');
        retry.textContent = '다시 불러오기';
        retry.addEventListener('click', () => location.reload());
        const archive = node('a', 'text-link', '정적 전체 목록 열기');
        archive.href = '/archive.html';
        empty.append(archive);
        element('composer-status').textContent = '목록을 다시 불러오면 검색과 안내자를 사용할 수 있어요.';
    }
}

void boot();
