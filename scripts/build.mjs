import { build } from 'esbuild';
import { readFile, writeFile, mkdir, readdir, cp, rm } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const catalog = JSON.parse(await readFile(resolve(root, 'shared/catalog.json'), 'utf8'));
const { documents, ...publicCatalog } = catalog;
// Curate the portal without deleting the source catalog, documents or static exercises.
publicCatalog.projects = catalog.projects
    .filter((project) => project.showInPortal !== false)
    .map(({ showInPortal, ...project }) => project);
publicCatalog.counts = { ...catalog.counts, projects: publicCatalog.projects.length };
await writeFile(resolve(root, 'shared/catalog.public.json'), `${JSON.stringify(publicCatalog, null, 4)}\n`);
await mkdir(resolve(root, 'assets/portal'), { recursive: true });
await build({
    entryPoints: [resolve(root, 'src/app.ts')],
    outfile: resolve(root, 'assets/portal/app.js'),
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: ['es2022'],
    minify: true,
    sourcemap: false,
    legalComments: 'eof',
    logLevel: 'info'
});

// Preserve every legacy static URL, while keeping server code and secrets outside deployment.
const output = resolve(root, 'dist');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
const excluded = new Set([
    'dist',
    'node_modules',
    'worker',
    'src',
    'scripts',
    'tests',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'vercel.json'
]);
for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || excluded.has(entry.name)) continue;
    await cp(resolve(root, entry.name), resolve(output, entry.name), {
        recursive: true,
        filter: (source) => !source.endsWith('/shared/catalog.json')
    });
}
console.log(
    `Static build ready: ${catalog.counts.replicaScreens} preserved replica screens, ${publicCatalog.projects.length} visible projects (${catalog.projects.length} source records).`
);
