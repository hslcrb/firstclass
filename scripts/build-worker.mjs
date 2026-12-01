import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
await mkdir(resolve(root, '.worker'), { recursive: true });
await build({
    entryPoints: [resolve(root, 'worker/index.ts')],
    outfile: resolve(root, '.worker/index.mjs'),
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: ['es2022'],
    conditions: ['workerd', 'browser'],
    mainFields: ['module', 'main'],
    external: ['node:*'],
    alias: { path: 'node:path' },
    loader: { '.md': 'text' },
    minify: true,
    sourcemap: false,
    legalComments: 'eof',
    logLevel: 'info'
});
