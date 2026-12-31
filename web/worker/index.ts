// Sirve la PWA (assets estáticos) y sincroniza progreso, subrayados y notas en D1, y los EPUB (/api/libros)
// y mangas (/api/mangas) en R2.
// Sin cuentas: /api/* exige la clave de sincronización (secreto SYNC_TOKEN), como en viñeta.
import { limpiarLecturas, type Lectura } from '../src/lectura.ts'
import { limpiarManga } from '../src/manga.ts'
import { limpiarPaquete, type Paquete } from '../src/sincro.ts'
import { avisarVeya, guardarLecturas, type Veya } from './veya.ts'

// VEYA: service binding al Worker de Veya; sin él, lo leído espera en D1
export interface Env { ASSETS: Fetcher; DB: D1Database; LIBROS: R2Bucket; SYNC_TOKEN: string; VEYA?: Veya }

const MAX_CUERPO = 10_000_000
const MAX_LIBRO = 100_000_000 // el límite de cuerpo de Cloudflare en el plan gratis

const MAX_PORTADA = 1_000_000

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
    if (url.pathname === '/api/libros' && req.method === 'GET') return listarLibros(env)
    const libro = url.pathname.match(/^\/api\/libros\/([0-9a-f]{32})$/)?.[1] // la huella del EPUB
    if (libro) return atenderLibro(req, env, libro)
    const manga = url.pathname.match(/^\/api\/mangas\/([0-9a-f]{32})(\/portada)?$/)
    if (manga) return atenderManga(req, env, manga[1], !!manga[2])
    const partes = url.pathname.match(/^\/api\/(libros|mangas)\/([0-9a-f]{32})\/partes(?:\/(\d{1,5}|fin))?$/)
    if (partes) return atenderPartes(req, env, partes[1], partes[2], partes[3], url.searchParams.get('subida') ?? '')
    if (url.pathname !== '/api/sincro') return json({ error: 'ruta no encontrada' }, 404)
    if (req.method !== 'POST') return json({ error: 'método no permitido' }, 405)

    const cuerpo = await req.text()
    if (cuerpo.length > MAX_CUERPO) return json({ error: 'datos muy grandes' }, 413)
    let p: Paquete | null = null
    let lecturas: Lectura[] = []
    try { const x = JSON.parse(cuerpo); p = limpiarPaquete(x); lecturas = limpiarLecturas(x?.lecturas) } catch { /* JSON roto */ }
    if (!p) return json({ error: 'datos inválidos' }, 422)

    // gana el más reciente: lo que llega solo reemplaza a lo guardado si es más nuevo (misma regla que masNuevos)
    const guardar = env.DB.prepare(
      `INSERT INTO registros (tipo, id, actualizado, datos) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (tipo, id) DO UPDATE SET actualizado = excluded.actualizado, datos = excluded.datos
       WHERE excluded.actualizado > registros.actualizado`)
    const sentencias = [
      ...p.progresos.map(x => guardar.bind('progreso', x.libroId, x.actualizado, JSON.stringify(x))),
      ...p.subrayados.map(x => guardar.bind('subrayado', x.id, x.actualizado, JSON.stringify(x))),
      ...guardarLecturas(env.DB, lecturas),
    ]
    if (sentencias.length) await env.DB.batch(sentencias)

    const { results } = await env.DB.prepare('SELECT tipo, datos FROM registros').all<{ tipo: string; datos: string }>()
    const todo: Paquete = { progresos: [], subrayados: [] }
    for (const r of results) (r.tipo === 'progreso' ? todo.progresos : todo.subrayados).push(JSON.parse(r.datos))
    const porElegir = await avisarVeya(env.DB, env.VEYA)
    return json(porElegir ? { ...todo, porElegir } : todo)
  },
}

// Los libros que hay en la nube y los que se quitaron (id → cuándo), para que cada dispositivo sepa qué subir, bajar o quitar.
async function listarLibros(env: Env) {
  const libros: string[] = []
  let cursor: string | undefined
  do {
    const r = await env.LIBROS.list({ cursor, delimiter: '/' }) // sin `mangas/` ni `portadas/`
    libros.push(...r.objects.map(o => o.key))
    cursor = r.truncated ? r.cursor : undefined
  } while (cursor)
  const { results } = await env.DB.prepare('SELECT id, borrado FROM libros_borrados').all<{ id: string; borrado: number }>()
  const { results: mangas } = await env.DB.prepare('SELECT datos FROM mangas').all<{ datos: string }>()
  return json({ libros, mangas: mangas.map(m => JSON.parse(m.datos)), borrados: Object.fromEntries(results.map(r => [r.id, r.borrado])) })
}

async function atenderLibro(req: Request, env: Env, id: string) {
  if (req.method === 'GET') {
    const o = await env.LIBROS.get(id)
    return o ? new Response(o.body, { headers: { 'content-type': 'application/epub+zip', 'cache-control': 'no-store' } }) : json({ error: 'no está' }, 404)
  }
  if (req.method === 'PUT') {
    // el id es el inicio del SHA-256 del archivo; R2 comprueba el SHA-256 completo mientras guarda, sin cargarlo en memoria
    const sha = req.headers.get('x-sha256') ?? ''
    if (!/^[0-9a-f]{64}$/.test(sha) || !sha.startsWith(id)) return json({ error: 'huella inválida' }, 422)
    const largo = Number(req.headers.get('content-length'))
    if (!(largo > 0)) return json({ error: 'falta content-length' }, 411)
    if (largo > MAX_LIBRO) return json({ error: 'libro muy grande' }, 413)
    try {
      await env.LIBROS.put(id, req.body, { sha256: sha, httpMetadata: { contentType: 'application/epub+zip' } })
    } catch {
      return json({ error: 'el archivo no coincide con su huella' }, 422)
    }
    await env.DB.prepare('DELETE FROM libros_borrados WHERE id = ?1').bind(id).run()
    return json({ ok: true })
  }
  if (req.method === 'DELETE') {
    await env.LIBROS.delete([id, `mangas/${id}`, `portadas/${id}`])
    await env.DB.prepare('DELETE FROM mangas WHERE id = ?1').bind(id).run()
    // shortcut: la marca usa el reloj del servidor y se compara con el `creado` de cada dispositivo; si un reloj anda muy desfasado, un libro podría volver o quitarse de más.
    await env.DB.prepare('INSERT INTO libros_borrados (id, borrado) VALUES (?1, ?2) ON CONFLICT (id) DO UPDATE SET borrado = excluded.borrado')
      .bind(id, Date.now()).run()
    return json({ ok: true })
  }
  return json({ error: 'método no permitido' }, 405)
}

// La ficha, la portada y la descarga de un tomo. Quitarlo es DELETE /api/libros/:id, como cualquier libro.
async function atenderManga(req: Request, env: Env, id: string, portada: boolean) {
  const llave = portada ? `portadas/${id}` : `mangas/${id}`
  if (req.method === 'GET') {
    const o = await env.LIBROS.get(llave)
    return o ? new Response(o.body, { headers: { 'content-type': portada ? 'image/jpeg' : 'application/octet-stream', 'content-length': String(o.size), 'cache-control': 'no-store' } }) : json({ error: 'no está' }, 404)
  }
  if (req.method !== 'PUT') return json({ error: 'método no permitido' }, 405)
  if (portada) {
    const largo = Number(req.headers.get('content-length'))
    if (!(largo > 0) || largo > MAX_PORTADA) return json({ error: 'portada inválida' }, 422)
    await env.LIBROS.put(llave, req.body)
    return json({ ok: true })
  }
  const m = limpiarManga(await req.json().catch(() => null))
  if (!m || m.id !== id) return json({ error: 'ficha inválida' }, 422)
  if ((await env.LIBROS.head(llave))?.size !== m.tamano) return json({ error: 'falta el archivo' }, 409)
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO mangas (id, actualizado, datos) VALUES (?1, ?2, ?3)
      ON CONFLICT (id) DO UPDATE SET actualizado = excluded.actualizado, datos = excluded.datos WHERE excluded.actualizado > mangas.actualizado`)
      .bind(id, m.actualizado, JSON.stringify(m)),
    env.DB.prepare('DELETE FROM libros_borrados WHERE id = ?1').bind(id),
  ])
  return json({ ok: true })
}

// Archivos de más de 100 MB, por partes (src/subir.ts): POST empieza, PUT /1, /2… y POST /fin las junta.
// El celular o la tablet comprueban la huella al bajarlo.
async function atenderPartes(req: Request, env: Env, clase: string, id: string, paso: string | undefined, subida: string) {
  const llave = clase === 'mangas' ? `mangas/${id}` : id
  if (!paso) {
    if (req.method !== 'POST') return json({ error: 'método no permitido' }, 405)
    const { uploadId } = await env.LIBROS.createMultipartUpload(llave, { httpMetadata: { contentType: clase === 'mangas' ? 'application/octet-stream' : 'application/epub+zip' } })
    return json({ uploadId })
  }
  if (!subida || req.method !== (paso === 'fin' ? 'POST' : 'PUT')) return json({ error: 'petición inválida' }, 400)
  const u = env.LIBROS.resumeMultipartUpload(llave, subida)
  try {
    if (paso !== 'fin') return json({ etag: (await u.uploadPart(Number(paso), req.body!)).etag })
    await u.complete(await req.json())
    if (clase === 'libros') await env.DB.prepare('DELETE FROM libros_borrados WHERE id = ?1').bind(id).run()
    return json({ ok: true })
  } catch (e) {
    console.error('partes:', String(e).slice(0, 100))
    return json({ error: 'la subida ya no existe o llegó mal' }, 409)
  }
}
