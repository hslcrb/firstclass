import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';

const root = resolve(import.meta.dirname, '../dist');
const port = Number(process.env.PORT || 4176);
const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.jpg': 'image/jpeg',
    '.png': 'image/png',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.md': 'text/plain; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8'
};

createServer(async (request, response) => {
    try {
        const pathname = decodeURIComponent(new URL(request.url || '/', 'http://localhost').pathname);
        let file = resolve(root, `.${pathname}`);
        if (file !== root && !file.startsWith(`${root}${sep}`)) {
            response.writeHead(403).end('Forbidden');
            return;
        }
        let entry = await stat(file).catch(() => null);
        if (entry?.isDirectory()) file = resolve(file, 'index.html');
        if (!entry && !extname(file)) file += '.html';
        const body = await readFile(file);
        response.writeHead(200, {
            'Content-Type': types[extname(file)] || 'application/octet-stream',
            'Cache-Control': 'no-store'
        });
        response.end(body);
    } catch {
        response
            .writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
            .end('페이지를 찾을 수 없습니다.');
    }
}).listen(port, '0.0.0.0', () => {
    console.log(
        `Firstclass preview serving dist on port ${port}. Rebuild after edits; Ctrl+C stops the server.`
    );
});
