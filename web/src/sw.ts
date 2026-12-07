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

// "Compartir a Vellum" (Web Share Target): Android manda el EPUB en un POST; se guarda en IndexedDB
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
