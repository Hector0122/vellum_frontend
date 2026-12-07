// Sirve la PWA (assets estáticos) y sincroniza progreso, subrayados y notas en D1. Los EPUB nunca llegan aquí.
// Sin cuentas: /api/* exige la clave de sincronización (secreto SYNC_TOKEN), como en viñeta.
import { limpiarPaquete, type Paquete } from '../src/sincro.ts'

interface Env { ASSETS: Fetcher; DB: D1Database; SYNC_TOKEN: string }

const MAX_CUERPO = 10_000_000

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })

// Compara hashes para que el tiempo de respuesta no revele la clave.
async function autorizado(req: Request, env: Env) {
  if (!env.SYNC_TOKEN) return false
  const dada = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? ''
  const hash = (s: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  const [a, b] = await Promise.all([hash(dada), hash(env.SYNC_TOKEN)])
  return crypto.subtle.timingSafeEqual(a, b)
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)
    // "Compartir a Vellum" lo atiende el service worker; si aún no se instaló, solo se vuelve a la app
    if (url.pathname === '/compartir') return Response.redirect(new URL('/', url).toString(), 303)
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req)
    if (!(await autorizado(req, env))) return json({ error: 'clave incorrecta' }, 401)
    if (url.pathname !== '/api/sincro') return json({ error: 'ruta no encontrada' }, 404)
    if (req.method !== 'POST') return json({ error: 'método no permitido' }, 405)

    const cuerpo = await req.text()
    if (cuerpo.length > MAX_CUERPO) return json({ error: 'datos muy grandes' }, 413)
    let p: Paquete | null = null
    try { p = limpiarPaquete(JSON.parse(cuerpo)) } catch { /* JSON roto */ }
    if (!p) return json({ error: 'datos inválidos' }, 422)

    // gana el más reciente: lo que llega solo reemplaza a lo guardado si es más nuevo (misma regla que masNuevos)
    const guardar = env.DB.prepare(
      `INSERT INTO registros (tipo, id, actualizado, datos) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (tipo, id) DO UPDATE SET actualizado = excluded.actualizado, datos = excluded.datos
       WHERE excluded.actualizado > registros.actualizado`)
    const sentencias = [
      ...p.progresos.map(x => guardar.bind('progreso', x.libroId, x.actualizado, JSON.stringify(x))),
      ...p.subrayados.map(x => guardar.bind('subrayado', x.id, x.actualizado, JSON.stringify(x))),
    ]
    if (sentencias.length) await env.DB.batch(sentencias)

    const { results } = await env.DB.prepare('SELECT tipo, datos FROM registros').all<{ tipo: string; datos: string }>()
    const todo: Paquete = { progresos: [], subrayados: [] }
    for (const r of results) (r.tipo === 'progreso' ? todo.progresos : todo.subrayados).push(JSON.parse(r.datos))
    return json(todo)
  },
}
