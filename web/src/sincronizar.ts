import { actualizarLibro, archivosAqui, borrarLibro, guardarArchivo, guardarLibro, guardarSubrayado, leerArchivo, leerLibro, listarLibros, todosLosSubrayados, type Libro } from './almacen.ts'
import { importarArchivo, libroDe } from './importar.ts'
import { lecturasPorMandar, marcarMandadas } from './lecturas.ts'
import { tituloDe, type Manga } from './manga.ts'
import { huellaPorPartes } from './metadatos.ts'
import { masNuevos, planLibros, type Paquete } from './sincro.ts'
import { Rechazo, subirPorPartes } from './subir.ts'

const LLAVE = 'vellum.clave'

// La clave se guarda solo en este dispositivo; puede fallar en modo privado.
export function leerClave() { try { return localStorage.getItem(LLAVE) } catch { return null } }
export function guardarClave(c: string | null) { try { if (c) localStorage.setItem(LLAVE, c); else localStorage.removeItem(LLAVE) } catch { /* sin almacenamiento */ } }

export class ClaveIncorrecta extends Error {}

async function api(ruta: string, clave: string, init: RequestInit = {}) {
  const r = await fetch(ruta, { ...init, headers: { ...init.headers, authorization: `Bearer ${clave}` } })
  if (r.status === 401) throw new ClaveIncorrecta('clave incorrecta')
  if (!r.ok) throw new Rechazo(`${ruta}: ${r.status}`)
  return r
}

const leerJson = <T,>(llave: string, vacio: T): T => { try { return JSON.parse(localStorage.getItem(llave) ?? 'null') ?? vacio } catch { return vacio } }
const guardarJson = (llave: string, v: unknown) => { try { localStorage.setItem(llave, JSON.stringify(v)) } catch { /* sin almacenamiento */ } }

// Libros quitados aquí que falta avisar a la nube (p. ej. se quitaron sin internet).
const PENDIENTES = 'vellum.quitados'
const leerPendientes = () => leerJson<string[]>(PENDIENTES, [])
// Quita el libro de este dispositivo y, si hay clave, de la nube y de los demás dispositivos en la próxima sincronización.
export async function quitarLibro(id: string) {
  await borrarLibro(id)
  if (leerClave()) guardarJson(PENDIENTES, [...new Set([...leerPendientes(), id])])
}

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('')

// La subida grande a medias, para seguirla donde iba.
const SUBIDA = 'vellum.subida'
const aMedias = { leer: () => leerJson<any>(SUBIDA, null), guardar: (s: unknown) => guardarJson(SUBIDA, s) }
const GRANDE = 90_000_000 // Cloudflare corta en 100 MB por petición

const subirGrande = (clave: string, ruta: string, archivo: Blob, avance: (f: number) => void) =>
  subirPorPartes((r, init) => api(r, clave, init), aMedias, ruta, archivo, avance)

// Sube los EPUB que faltan en la nube, baja los que faltan aquí y quita los que se quitaron en otro dispositivo.
// De los mangas solo cruza la ficha: los tomos se bajan al abrirlos y se suben aparte (subirMangas), porque pesan mucho.
// Devuelve cuántos libros cambiaron aquí.
async function sincronizarLibros(clave: string) {
  const locales = await listarLibros()
  for (const id of leerPendientes()) {
    // si se volvió a importar antes de sincronizar, ya no se quita
    if (!locales.some(l => l.id === id)) await api(`/api/libros/${id}`, clave, { method: 'DELETE' })
    guardarJson(PENDIENTES, leerPendientes().filter(x => x !== id))
  }
  const { libros, mangas, borrados } = await (await api('/api/libros', clave)).json() as { libros: string[]; mangas: Manga[]; borrados: Record<string, number> }
  const plan = planLibros(locales.filter(l => !l.manga), libros, borrados)
  for (const id of plan.quitar) await borrarLibro(id)
  for (const id of plan.subir) {
    const archivo = locales.find(l => l.id === id)!.archivo!
    if (archivo.size > GRANDE) { await subirGrande(clave, `/api/libros/${id}/partes`, archivo, () => {}); continue }
    const sha = hex(await crypto.subtle.digest('SHA-256', await archivo.arrayBuffer()))
    await api(`/api/libros/${id}`, clave, { method: 'PUT', headers: { 'x-sha256': sha }, body: archivo })
  }
  for (const id of plan.bajar) {
    const datos = await (await api(`/api/libros/${id}`, clave)).blob()
    await importarArchivo(new File([datos], `${id}.epub`, { type: 'application/epub+zip' }))
  }
  return plan.quitar.length + plan.bajar.length + await sincronizarFichas(clave, locales.filter(l => l.manga), mangas, borrados)
}

const mandarFicha = (clave: string, m: Manga) =>
  api(`/api/mangas/${m.id}`, clave, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(m) })

async function sincronizarFichas(clave: string, locales: Libro[], nube: Manga[], borrados: Record<string, number>) {
  const plan = planLibros(locales, nube.map(m => m.id), borrados)
  let cambios = plan.quitar.length
  for (const id of plan.quitar) await borrarLibro(id)
  for (const m of nube) {
    const aqui = locales.find(l => l.id === m.id)
    if (!aqui) {
      const portada = await api(`/api/mangas/${m.id}/portada`, clave).then(r => r.blob(), () => null)
      await guardarLibro({ ...libroDe(m, portada), enNube: true })
      cambios++
    } else if (m.actualizado > aqui.manga!.actualizado) {
      await actualizarLibro(m.id, { manga: m, titulo: tituloDe(m), autor: m.autor, enNube: true })
      cambios++
    } else {
      if (m.actualizado < aqui.manga!.actualizado) await mandarFicha(clave, aqui.manga!)
      if (!aqui.enNube) await actualizarLibro(m.id, { enNube: true })
    }
  }
  return cambios
}

// Sube los tomos que faltan en la nube, de uno en uno. La ficha va al final: si está, el tomo está completo.
let subiendo: Promise<void> | null = null
let avisar: (texto: string) => void
export function subirMangas(clave: string, avance: (texto: string) => void) {
  avisar = avance // la biblioteca se vuelve a montar al salir del lector: el avance va a la que se ve
  return (subiendo ??= subirPendientes(clave).finally(() => { subiendo = null }))
}

async function subirPendientes(clave: string) {
  for (;;) {
    // se busca de nuevo en cada vuelta: pudiste importar otro mientras subía el anterior
    const aqui = await archivosAqui()
    const l = (await listarLibros()).find(l => l.manga && !l.enNube && aqui.has(l.id))
    if (!l) return
    await subirGrande(clave, `/api/mangas/${l.id}/partes`, (await leerArchivo(l.id))!, f => avisar(`Subiendo ${l.titulo} (${Math.round(f * 100)}%)`))
    if (l.portada) await api(`/api/mangas/${l.id}/portada`, clave, { method: 'PUT', body: l.portada })
    // la ficha de ahora: pudiste cambiarle el nombre, o quitarlo, mientras subía
    const ahora = await leerLibro(l.id)
    if (!ahora?.manga) { await api(`/api/libros/${l.id}`, clave, { method: 'DELETE' }); continue }
    await mandarFicha(clave, ahora.manga)
    await actualizarLibro(l.id, { enNube: true })
  }
}

// Baja un tomo que está en la nube y todavía no en este dispositivo.
export async function bajarManga(libro: Libro, avance: (fraccion: number) => void, signal: AbortSignal): Promise<Blob> {
  const clave = leerClave()
  if (!clave || !libro.enNube) throw new Error('Este tomo no está en este dispositivo')
  const r = await api(`/api/mangas/${libro.id}`, clave, { signal }).catch(e => {
    throw e instanceof TypeError ? new Error('Este tomo no está en este dispositivo, y no hay internet para bajarlo') : e
  })
  let van = 0
  const contado = r.body!.pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(trozo, c) { van += trozo.byteLength; avance(van / libro.manga!.tamano); c.enqueue(trozo) },
  }))
  const archivo = await new Response(contado).blob()
  if (await huellaPorPartes(archivo) !== libro.id) throw new Error('El tomo llegó incompleto. Vuelve a abrirlo para bajarlo otra vez')
  await guardarArchivo(libro.id, archivo)
  return archivo
}

// Manda todo lo de aquí y guarda lo que llegue más nuevo. Devuelve lo que cambió en este dispositivo.
// shortcut: viaja todo cada vez; basta para miles de subrayados. Si crece mucho, mandar solo lo cambiado desde la última vez.
export async function sincronizar(clave: string) {
  const cambiaronLibros = await sincronizarLibros(clave) // antes del progreso, para que el de un libro recién bajado se aplique
  const libros = await listarLibros()
  const aqui: Paquete = {
    progresos: libros.flatMap(l => (l.progreso ? [{ libroId: l.id, ...l.progreso }] : [])),
    subrayados: await todosLosSubrayados(),
  }
  const lecturas = lecturasPorMandar()
  const r = await api('/api/sincro', clave, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...aqui, lecturas }) })
  const alla: Paquete & { porElegir?: string[] } = await r.json()
  marcarMandadas(lecturas)

  const subrayados = masNuevos(aqui.subrayados, alla.subrayados, s => s.id)
  for (const s of subrayados) await guardarSubrayado(s)
  // el progreso de un libro que no está aquí (p. ej. quitado) se queda en el servidor y se aplica si vuelve
  const progresos = masNuevos(aqui.progresos, alla.progresos, p => p.libroId).filter(p => libros.some(l => l.id === p.libroId))
  for (const { libroId, ...progreso } of progresos) {
    const abierto = Math.max(libros.find(l => l.id === libroId)?.abierto ?? 0, progreso.actualizado) // lo leído en otro lado sube a "Continuar leyendo"
    await actualizarLibro(libroId, { progreso, abierto })
  }
  // porElegir: libros que Veya no supo cuáles son
  return { subrayados, progresos, libros: cambiaronLibros, porElegir: alla.porElegir ?? [] }
}

// Si hay clave, sincroniza sin bloquear; sin internet no pasa nada y se reintenta la próxima vez.
export function sincronizarEnSegundoPlano() {
  const c = leerClave()
  return c ? sincronizar(c).catch(() => undefined) : Promise.resolve(undefined)
}
