import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
    filterProjects,
    getReplicaRoute,
    orderedProjects,
    parsePublicCatalog,
    type Category,
    type ReplicaBrand
} from '../src/catalog.ts';

const catalog = parsePublicCatalog(
    JSON.parse(readFileSync(new URL('../shared/catalog.json', import.meta.url), 'utf8'))
);

const projectIds = [
    'burgerking-replicas',
    'firstclass',
    'frontend-lab',
    'hetras-detail',
    'himedia-notes',
    'parisbagutte-replicas',
    'sejong-digital-twin',
    'sejong-renewal'
];

const styles = [
    'original',
    'art-deco',
    'bauhaus',
    'bento-grid',
    'claymorphism',
    'collage',
    'cyberpunk',
    'editorial',
    'frutiger-aero',
    'glassmorphism',
    'grainy-gradient',
    'isometric',
    'jongno-70s',
    'kinetic-typography',
    'liminal-space',
    'maximalism',
    'memphis',
    'minimalism',
    'neo-brutalism',
    'pixel-art',
    'pop-art',
    'risograph',
    'sticker-diary',
    'swiss-style',
    'y2k-chrome'
];

const sharedScreens = [
    'login.html',
    'login2.html',
    'login3.html',
    'login4.html',
    'repw.html',
    'repw2.html',
    'register1.html',
    'register2.html',
    'register3.html',
    'settings.html'
];

function ids(category: Category, query = ''): string[] {
    return filterProjects(catalog, category, query).map((project) => project.id);
}

test('the project portal preserves eight public entries and its three featured destinations', () => {
    assert.deepEqual(catalog.projects.map((project) => project.id).sort(), projectIds);
    assert.deepEqual(
        orderedProjects(catalog)
            .slice(0, 3)
            .map((project) => [project.id, project.url]),
        [
            ['hetras-detail', 'https://first.sangse.rhee.life/'],
            ['sejong-renewal', 'https://renewsejongpac.rhee.life/'],
            ['sejong-digital-twin', 'https://live.renewsejongpac.rhee.life/']
        ]
    );
    assert.equal(new Set(orderedProjects(catalog).map((project) => project.id)).size, 8);
});

test('category filters return the independently known projects', () => {
    const expected: [Category, string[]][] = [
        ['replicas', ['burgerking-replicas', 'parisbagutte-replicas']],
        ['detail', ['hetras-detail']],
        ['renewal', ['sejong-renewal']],
        ['digital-twin', ['sejong-digital-twin']],
        ['learning', ['frontend-lab', 'himedia-notes']],
        ['portal', ['firstclass']]
    ];
    for (const [category, expectedIds] of expected) {
        assert.deepEqual(ids(category), expectedIds, category);
    }
    assert.deepEqual(ids('all').sort(), projectIds);
});

test('search combines normalized terms across real project content and selected category', () => {
    assert.deepEqual(ids('all', '   NEXT.JS   세종  '), ['sejong-renewal', 'sejong-digital-twin']);
    assert.deepEqual(ids('renewal', 'Next.js'), ['sejong-renewal']);
    assert.deepEqual(ids('detail', '헤트라스 Figma'), ['hetras-detail']);
    assert.deepEqual(ids('learning', 'CLOUDFLARE'), ['frontend-lab']);
    assert.deepEqual(ids('all', 'typescript'), ['sejong-renewal', 'firstclass']);
    assert.deepEqual(ids('all', '배움과 기록'), ['frontend-lab', 'himedia-notes']);
    assert.deepEqual(ids('all', '존재하지않는별똥별프로젝트'), []);
    assert.deepEqual(ids('detail', 'Blender'), []);
    assert.deepEqual(ids('all', '   ').sort(), projectIds);
});

test('style names discover both replica collections while a brand narrows them', () => {
    assert.deepEqual(ids('all', 'ART DECO'), ['burgerking-replicas', 'parisbagutte-replicas']);
    assert.deepEqual(ids('replicas', 'Swiss Style'), ['burgerking-replicas', 'parisbagutte-replicas']);
    assert.deepEqual(ids('replicas', '버거킹 Art Deco'), ['burgerking-replicas']);
    assert.deepEqual(ids('replicas', 'parisbagutte'), ['parisbagutte-replicas']);
    assert.deepEqual(ids('learning', 'Art Deco'), []);
});

test('all fifty replica groups retain their original classification and style coverage', () => {
    assert.equal(catalog.replicaGroups.length, 50);
    for (const brand of ['burgerking', 'parisbagutte'] as const) {
        const groups = catalog.replicaGroups.filter((group) => group.brand === brand);
        assert.equal(groups.length, 25, brand);
        assert.deepEqual(groups.map((group) => group.style).sort(), [...styles].sort(), brand);
        assert.ok(groups.every((group) => group.category === 'replicas'));
        assert.ok(groups.every((group) => group.pageCount === (brand === 'burgerking' ? 11 : 10)));
    }
});

test('all 525 explorer destinations resolve to distinct preserved HTML files', () => {
    const routes = new Set<string>();
    for (const brand of ['burgerking', 'parisbagutte'] satisfies ReplicaBrand[]) {
        const screens = brand === 'burgerking' ? [...sharedScreens, 'flex.html'] : sharedScreens;
        for (const style of styles) {
            for (const screen of screens) {
                const expected = `/${brand}${style === 'original' ? '' : `_${style}`}/${screen}`;
                const actual = getReplicaRoute(catalog, brand, style, screen);
                assert.equal(actual, expected);
                assert.ok(existsSync(fileURLToPath(new URL(`..${expected}`, import.meta.url))), expected);
                routes.add(expected);
            }
        }
    }
    assert.equal(routes.size, 525);
});

test('the static archive exposes every one of the 525 catalog screens as a real navigation link', () => {
    const html = readFileSync(new URL('../archive.html', import.meta.url), 'utf8').replace(
        /<!--[\s\S]*?-->/g,
        ''
    );
    const archiveUrl = new URL('https://first.rhee.life/archive.html');
    const destinations = new Set<string>();
    for (const [tag] of html.matchAll(/<a\b[^>]*>/gi)) {
        const href = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
        if (!href) {
            continue;
        }
        const url = new URL(href[1] ?? href[2] ?? href[3], archiveUrl);
        if (url.origin === archiveUrl.origin) {
            destinations.add(url.pathname);
        }
    }
    const expected = catalog.replicaGroups.flatMap((group) =>
        catalog.replicaStates[group.brand].map((screen) => `${group.basePath}${screen.file}`)
    );
    assert.equal(new Set(expected).size, 525);
    assert.deepEqual(
        expected.filter((route) => !destinations.has(route)),
        [],
        'Every catalog screen must remain reachable from the static archive.'
    );
});

test('the explorer refuses nonexistent states and path traversal instead of inventing routes', () => {
    assert.equal(getReplicaRoute(catalog, 'parisbagutte', 'original', 'flex.html'), null);
    assert.equal(getReplicaRoute(catalog, 'burgerking', 'not-a-real-style', 'login.html'), null);
    assert.equal(getReplicaRoute(catalog, 'burgerking', 'original', '../index.html'), null);
    assert.equal(
        getReplicaRoute(catalog, 'burgerking', 'original', 'login.html?redirect=https://example.com'),
        null
    );
    assert.equal(getReplicaRoute(catalog, 'burgerking', 'original', '%2e%2e/index.html'), null);
});
