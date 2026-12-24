/* Mi Aula de Seguridad — actualización automática de documentos.
   Update channel 2026.12.24.24: navegación siempre validada contra la red.
   No guarda copias antiguas: cada apertura consulta la versión publicada. */
const APP_SCOPE = new URL('./', self.location.href);

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;

  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin ||
      !requestUrl.pathname.startsWith(APP_SCOPE.pathname)) return;

  event.respondWith((async () => {
    try {
      // Conserva la caché HTTP para no volver a descargar el documento completo
      // en cada apertura. Las publicaciones nuevas usan un identificador de versión.
      return await fetch(request, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        redirect: 'follow'
      });
    } catch (error) {
      // Si no hay conexión, informa del error de red en vez de mostrar una
      // versión antigua que podría no coincidir con los datos actuales.
      return new Response(
        '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sin conexión</title><body style="font:16px system-ui;padding:24px;color:#243746"><h2>Sin conexión</h2><p>No se ha podido comprobar la última versión de Mi Aula de Seguridad. Comprueba tu conexión y vuelve a abrir la aplicación.</p></body></html>',
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
      );
    }
  })());
});
