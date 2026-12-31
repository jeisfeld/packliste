'use strict';

const scope = self.registration.scope;
const prefix = `packliste-shell:${scope}:`;
const cacheName = `${prefix}offline-1`;
const shell = new URL('app.html', scope).href;
const assets = new Set([
    'app.html', 'assets/app.css', 'assets/install.js', 'assets/offline.js',
    'assets/packing.js', 'assets/app.js', 'favicon.svg', 'favicon.ico',
    'manifest.webmanifest', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png',
].map(path => new URL(path, scope).href));

self.addEventListener('install', event => {
    event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(
        Array.from(assets, url => new Request(url, {cache: 'reload'}))
    )));
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        for (const key of await caches.keys()) {
            if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
        }
        await self.clients.claim();
    })());
});

async function publicAsset(request) {
    const cache = await caches.open(cacheName);
    try {
        const response = await fetch(request);
        if (response.ok && response.url === request.url) {
            await cache.put(request, response.clone());
            return response;
        }
        return (await cache.match(request)) ?? response;
    } catch (error) {
        const cached = await cache.match(request);
        if (cached) return cached;
        throw error;
    }
}

self.addEventListener('fetch', event => {
    const {request} = event;
    if (request.method !== 'GET') return;
    if (request.mode === 'navigate') {
        const url = new URL(request.url);
        if (url.origin + url.pathname !== scope && url.origin + url.pathname !== new URL('index.php', scope).href) return;
        const online = fetch(request, {signal: AbortSignal.timeout(8000)}).catch(() => null);
        event.waitUntil(online.then(response => {
            if (response?.ok) return publicAsset(new Request(shell, {cache: 'no-cache'})).catch(() => {});
        }));
        event.respondWith((async () => {
            const response = await online;
            if (response && ![502, 503, 504].includes(response.status)) return response;
            const cached = await (await caches.open(cacheName)).match(shell);
            if (cached) return cached;
            return new Response('Packliste ist offline. Öffne die App einmal mit Internetverbindung.',
                {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
        })());
    } else if (assets.has(request.url)) {
        // Only public app assets belong in Cache Storage.
        event.respondWith(publicAsset(request));
    }
});
