/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { guardarEntrantes } from './almacen.ts'

declare const self: ServiceWorkerGlobalScope

// toda la app queda en caché: funciona sin internet
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/api\//] }))

// pdf.js pesa 2 MB: se baja con el primer PDF y desde ahí también funciona sin internet. Sus nombres llevan huella.
registerRoute(({ url }) => /^\/(assets\/pdf|pdfjs\/)/.test(url.pathname), async ({ request }) => {
  const guardado = await caches.open('vellum-pdf')
  const ya = await guardado.match(request)
  if (ya) return ya
  const r = await fetch(request)
  if (r.ok) await guardado.put(request, r.clone())
  return r
})

// "Compartir a Vellum" (Web Share Target): Android manda el archivo en un POST; se guarda en IndexedDB
// y la app lo importa al abrir.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'POST' || url.pathname !== '/compartir') return
  e.respondWith((async () => {
    const datos = await e.request.formData()
    await guardarEntrantes(datos.getAll('libro').filter((f): f is File => f instanceof File))
    return Response.redirect('/?compartido', 303)
  })())
})

self.skipWaiting()
clientsClaim()
