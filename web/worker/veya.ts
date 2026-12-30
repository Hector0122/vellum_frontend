// Vellum → Veya: lo que lees actualiza el mismo libro en Veya, y Veya lo pasa a Vital. Va por service
// binding a la clase `Avances` de Veya (veya_frontend, worker/src/lecturas.ts): sin internet ni claves.
import type { Lectura } from '../src/lectura.ts'

export type Avance = {
  ref: string
  titulo: string
  autor: string
  fecha: string
  segundos: number
  fraccion: number
  capitulo: string
  terminado: boolean
  leido: number
}

export interface Veya { dejar(app: 'vellum', avances: Avance[]): Promise<{ porElegir: string[] }> }

// Guarda lo leído: el total más nuevo de cada dispositivo reemplaza al anterior.
export const guardarLecturas = (db: D1Database, lecturas: Lectura[]) => lecturas.map(l => db.prepare(
  `INSERT INTO lecturas (dispositivo, libro_id, fecha, titulo, autor, segundos, fraccion, capitulo, terminado, actualizado)
   VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
   ON CONFLICT (dispositivo, libro_id, fecha) DO UPDATE SET titulo = excluded.titulo, autor = excluded.autor, segundos = excluded.segundos,
     fraccion = excluded.fraccion, capitulo = excluded.capitulo, terminado = excluded.terminado, actualizado = excluded.actualizado
   WHERE excluded.actualizado > lecturas.actualizado`,
).bind(l.dispositivo, l.libroId, l.fecha, l.titulo, l.autor, l.segundos, l.fraccion, l.capitulo, Number(l.terminado), l.actualizado))

type Fila = { dispositivo: string; libro_id: string; fecha: string; titulo: string; autor: string; segundos: number; fraccion: number; capitulo: string; terminado: number; actualizado: number }

// Un avance por libro y día: el tiempo de todos los dispositivos sumado y la posición del que leyó al último.
export function juntar(filas: Fila[]): Avance[] {
  const grupos = new Map<string, Fila[]>()
  for (const f of filas) grupos.set(`${f.libro_id}/${f.fecha}`, [...(grupos.get(`${f.libro_id}/${f.fecha}`) ?? []), f])
  return [...grupos.values()].map(g => {
    const u = g.reduce((a, b) => (b.actualizado > a.actualizado ? b : a))
    return {
      ref: u.libro_id, titulo: u.titulo, autor: u.autor, fecha: u.fecha, segundos: g.reduce((s, f) => s + f.segundos, 0),
      fraccion: u.fraccion, capitulo: u.capitulo, terminado: g.some(f => f.terminado), leido: u.actualizado,
    }
  })
}

// Le pasa a Veya lo que falta. Devuelve los títulos que Veya no supo cuáles son, o null si no contestó
// (lo pendiente se queda en D1 y sale en la próxima sincronización).
export async function avisarVeya(db: D1Database, veya: Veya | undefined): Promise<string[] | null> {
  if (!veya) return null
  const { results } = await db.prepare(
    `SELECT l.* FROM lecturas l JOIN (SELECT DISTINCT libro_id, fecha FROM lecturas WHERE avisado < actualizado ORDER BY fecha LIMIT 50) p
     ON p.libro_id = l.libro_id AND p.fecha = l.fecha`).all<Fila>()
  try {
    const { porElegir } = await veya.dejar('vellum', juntar(results))
    // con `actualizado` en el WHERE: si mientras tanto llegó algo más nuevo, sigue pendiente
    if (results.length) await db.batch(results.map(f => db.prepare(
      'UPDATE lecturas SET avisado = ?1 WHERE dispositivo = ?2 AND libro_id = ?3 AND fecha = ?4 AND actualizado = ?1',
    ).bind(f.actualizado, f.dispositivo, f.libro_id, f.fecha)))
    return porElegir
  } catch (e) {
    console.error('veya: no contestó', String(e).slice(0, 100))
    return null
  }
}
