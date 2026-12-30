import { actualizarLibro, borrarLibro, guardarSubrayado, listarLibros, todosLosSubrayados } from './almacen.ts'
import { importarArchivo } from './importar.ts'
import { lecturasPorMandar, marcarMandadas } from './lecturas.ts'
import { masNuevos, planLibros, type Paquete } from './sincro.ts'

const LLAVE = 'vellum.clave'

// La clave se guarda solo en este dispositivo; puede fallar en modo privado.
export function leerClave() { try { return localStorage.getItem(LLAVE) } catch { return null } }
export function guardarClave(c: string | null) { try { if (c) localStorage.setItem(LLAVE, c); else localStorage.removeItem(LLAVE) } catch { /* sin almacenamiento */ } }

export class ClaveIncorrecta extends Error {}

async function api(ruta: string, clave: string, init: RequestInit = {}) {
  const r = await fetch(ruta, { ...init, headers: { ...init.headers, authorization: `Bearer ${clave}` } })
  if (r.status === 401) throw new ClaveIncorrecta('clave incorrecta')
  if (!r.ok) throw new Error(`${ruta}: ${r.status}`)
  return r
}

// Libros quitados aquí que falta avisar a la nube (p. ej. se quitaron sin internet).
const PENDIENTES = 'vellum.quitados'
const leerPendientes = (): string[] => { try { return JSON.parse(localStorage.getItem(PENDIENTES) ?? '[]') } catch { return [] } }
const guardarPendientes = (ids: string[]) => { try { localStorage.setItem(PENDIENTES, JSON.stringify(ids)) } catch { /* sin almacenamiento */ } }
// Quita el libro de este dispositivo y, si hay clave, de la nube y de los demás dispositivos en la próxima sincronización.
export async function quitarLibro(id: string) {
  await borrarLibro(id)
  if (leerClave()) guardarPendientes([...new Set([...leerPendientes(), id])])
}

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('')

// Sube los EPUB que faltan en la nube, baja los que faltan aquí y quita los que se quitaron en otro dispositivo.
// Devuelve cuántos libros cambiaron aquí.
async function sincronizarLibros(clave: string) {
  let locales = await listarLibros()
  for (const id of leerPendientes()) {
    // si se volvió a importar antes de sincronizar, ya no se quita
    if (!locales.some(l => l.id === id)) await api(`/api/libros/${id}`, clave, { method: 'DELETE' })
    guardarPendientes(leerPendientes().filter(x => x !== id))
  }
  const { libros, borrados } = await (await api('/api/libros', clave)).json() as { libros: string[]; borrados: Record<string, number> }
  const plan = planLibros(locales, libros, borrados)
  for (const id of plan.quitar) await borrarLibro(id)
  for (const id of plan.subir) {
    const archivo = locales.find(l => l.id === id)!.archivo
    const sha = hex(await crypto.subtle.digest('SHA-256', await archivo.arrayBuffer()))
    await api(`/api/libros/${id}`, clave, { method: 'PUT', headers: { 'x-sha256': sha }, body: archivo })
  }
  for (const id of plan.bajar) {
    const datos = await (await api(`/api/libros/${id}`, clave)).blob()
    await importarArchivo(new File([datos], `${id}.epub`, { type: 'application/epub+zip' }))
  }
  return plan.quitar.length + plan.bajar.length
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
