import { claveDe, fechaDe, porGuardar, porMandar, sumar, type Lectura, type Posicion } from './lectura.ts'

// Lo leído en este dispositivo que todavía no se manda. En localStorage y no en IndexedDB porque se
// escribe al vuelo cuando la app se va al fondo, y son unas cuantas líneas por día.
const LECTURAS = 'vellum.lecturas'
const ENVIADAS = 'vellum.lecturas-enviadas'
const DISPOSITIVO = 'vellum.dispositivo'

const leer = <T,>(llave: string, vacio: T): T => { try { return JSON.parse(localStorage.getItem(llave) ?? 'null') ?? vacio } catch { return vacio } }
const guardar = (llave: string, v: unknown) => { try { localStorage.setItem(llave, JSON.stringify(v)) } catch { /* sin almacenamiento */ } }

// Un id al azar por dispositivo: así el tiempo del celular y el de la tablet se suman en vez de pisarse.
function dispositivo() {
  let id = leer<string>(DISPOSITIVO, '')
  if (!id) guardar(DISPOSITIVO, (id = crypto.randomUUID()))
  return id
}

export function anotarLectura(libro: { id: string; titulo: string; autor: string }, ms: number, donde: Posicion, termino: boolean) {
  const quien = { dispositivo: dispositivo(), libroId: libro.id, titulo: libro.titulo, autor: libro.autor }
  guardar(LECTURAS, sumar(leer<Lectura[]>(LECTURAS, []), quien, ms, donde, termino, Date.now()))
}

export const lecturasPorMandar = () => porMandar(leer(LECTURAS, []), leer(ENVIADAS, {}))

// Lo de hoy se queda (sigue creciendo); lo de otros días se borra en cuanto llegó.
export function marcarMandadas(mandadas: Lectura[]) {
  const enviadas = { ...leer<Record<string, number>>(ENVIADAS, {}) }
  for (const l of mandadas) enviadas[claveDe(l)] = l.actualizado
  const quedan = porGuardar(leer<Lectura[]>(LECTURAS, []), enviadas, fechaDe(Date.now()))
  const claves = new Set(quedan.map(claveDe))
  guardar(LECTURAS, quedan)
  guardar(ENVIADAS, Object.fromEntries(Object.entries(enviadas).filter(([k]) => claves.has(k))))
}
