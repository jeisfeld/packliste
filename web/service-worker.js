'use strict';

self.addEventListener('activate', event => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', event => {
    const {request} = event;
    if (request.method !== 'GET' || request.mode !== 'navigate'
        || !request.url.startsWith(self.registration.scope)) return;

    // Navigations and all account data go to the server. Nothing is cached here.
    event.respondWith(fetch(request).catch(() => new Response(
        '<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Packliste offline</title><h1>Packliste ist offline</h1><p>Stelle die Internetverbindung wieder her und lade die Seite neu.</p></html>',
        {status: 503, headers: {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}}
    )));
});
