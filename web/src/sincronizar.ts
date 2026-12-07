import { actualizarLibro, guardarSubrayado, listarLibros, todosLosSubrayados } from './almacen.ts'
import { masNuevos, type Paquete } from './sincro.ts'

const LLAVE = 'vellum.clave'

// La clave se guarda solo en este dispositivo; puede fallar en modo privado.
export function leerClave() { try { return localStorage.getItem(LLAVE) } catch { return null } }
export function guardarClave(c: string | null) { try { if (c) localStorage.setItem(LLAVE, c); else localStorage.removeItem(LLAVE) } catch { /* sin almacenamiento */ } }

export class ClaveIncorrecta extends Error {}

// Manda todo lo de aquí y guarda lo que llegue más nuevo. Devuelve lo que cambió en este dispositivo.
// shortcut: viaja todo cada vez; basta para miles de subrayados. Si crece mucho, mandar solo lo cambiado desde la última vez.
export async function sincronizar(clave: string) {
  const libros = await listarLibros()
  const aqui: Paquete = {
    progresos: libros.flatMap(l => (l.progreso ? [{ libroId: l.id, ...l.progreso }] : [])),
    subrayados: await todosLosSubrayados(),
  }
  const r = await fetch('/api/sincro', {
    method: 'POST',
    headers: { authorization: `Bearer ${clave}`, 'content-type': 'application/json' },
    body: JSON.stringify(aqui),
  })
  if (r.status === 401) throw new ClaveIncorrecta('clave incorrecta')
  if (!r.ok) throw new Error(`sincronizar: ${r.status}`)
  const alla: Paquete = await r.json()

  const subrayados = masNuevos(aqui.subrayados, alla.subrayados, s => s.id)
  for (const s of subrayados) await guardarSubrayado(s)
  // el progreso de un libro que no está aquí se queda en el servidor y se aplica cuando lo importes
  const progresos = masNuevos(aqui.progresos, alla.progresos, p => p.libroId).filter(p => libros.some(l => l.id === p.libroId))
  for (const { libroId, ...progreso } of progresos) {
    const abierto = Math.max(libros.find(l => l.id === libroId)?.abierto ?? 0, progreso.actualizado) // lo leído en otro lado sube a "Continuar leyendo"
    await actualizarLibro(libroId, { progreso, abierto })
  }
  return { subrayados, progresos }
}

// Si hay clave, sincroniza sin bloquear; sin internet no pasa nada y se reintenta la próxima vez.
export function sincronizarEnSegundoPlano() {
  const c = leerClave()
  return c ? sincronizar(c).catch(() => undefined) : Promise.resolve(undefined)
}
