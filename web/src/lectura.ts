// Cuánto lees: tiempo por libro y día, para que Veya sepa dónde vas y Vital cuánto leíste.
// Lógica pura, compartida por la app y el Worker (sin DOM ni Cloudflare).

export type Lectura = {
  dispositivo: string
  libroId: string
  titulo: string
  autor: string
  fecha: string // YYYY-MM-DD, el día de este dispositivo
  segundos: number // total de ese día en este dispositivo
  fraccion: number
  capitulo: string
  terminado: boolean
  actualizado: number
}

export type Posicion = { fraccion: number; capitulo: string }

// Una página puede tardar varios minutos; más que esto sin moverte es que dejaste el libro abierto.
export const TOPE = 5 * 60_000
// Abrir un libro para verlo no es leerlo.
const MINIMO = 30

export function fechaDe(ahora: number) {
  const d = new Date(ahora)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Cuenta el tiempo entre un movimiento y el siguiente mientras el libro está a la vista.
export function cronometro() {
  let ultimo: number | null = null
  const mover = (ahora: number) => {
    const ms = ultimo === null ? 0 : Math.min(TOPE, Math.max(0, ahora - ultimo))
    ultimo = ahora
    return ms
  }
  return {
    mover,
    pausar: (ahora: number) => { const ms = mover(ahora); ultimo = null; return ms },
  }
}

// Llegar al final pasando páginas es terminarlo; saltar ahí desde el índice, no.
export const llegoAlFinal = (antes: number | undefined, ahora: number) =>
  antes !== undefined && antes < 0.995 && ahora >= 0.995 && ahora - antes <= 0.1

export function sumar(
  lecturas: Lectura[],
  libro: Pick<Lectura, 'dispositivo' | 'libroId' | 'titulo' | 'autor'>,
  ms: number, donde: Posicion, termino: boolean, ahora: number,
): Lectura[] {
  const fecha = fechaDe(ahora)
  const es = (l: Lectura) => l.libroId === libro.libroId && l.fecha === fecha
  const antes = lecturas.find(es)
  if (!ms && !termino && !antes) return lecturas // solo se abrió
  const nueva: Lectura = {
    ...libro, fecha, ...donde,
    segundos: (antes?.segundos ?? 0) + ms / 1000,
    terminado: termino || (antes?.terminado ?? false),
    actualizado: ahora,
  }
  return [...lecturas.filter(l => !es(l)), nueva]
}

// Lo que falta mandar y lo que ya no hace falta guardar. `enviadas`: clave → `actualizado` que ya se mandó.
export const claveDe = (l: Lectura) => `${l.libroId}/${l.fecha}`
export const porMandar = (lecturas: Lectura[], enviadas: Record<string, number>) =>
  lecturas.filter(l => l.segundos >= MINIMO && l.actualizado > (enviadas[claveDe(l)] ?? -Infinity))
export const porGuardar = (lecturas: Lectura[], enviadas: Record<string, number>, hoy: string) =>
  lecturas.filter(l => l.fecha >= hoy || (l.segundos >= MINIMO && l.actualizado > (enviadas[claveDe(l)] ?? -Infinity)))

const esId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9-]{1,64}$/.test(v)
const esNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

// Valida lo que llega al Worker. Lo inválido se descarta sin rechazar el resto (como limpiarPaquete).
export function limpiarLecturas(x: unknown): Lectura[] {
  if (!Array.isArray(x)) return []
  return x.flatMap((l: any) => {
    if (!l || !esId(l.dispositivo) || !esId(l.libroId) || typeof l.fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(l.fecha) ||
      typeof l.titulo !== 'string' || !l.titulo.trim() || typeof l.autor !== 'string' || typeof l.capitulo !== 'string' ||
      !esNumero(l.segundos) || l.segundos < 0 || !esNumero(l.fraccion) || l.fraccion < 0 || l.fraccion > 1 ||
      typeof l.terminado !== 'boolean' || !esNumero(l.actualizado)) return []
    return [{
      dispositivo: l.dispositivo, libroId: l.libroId, fecha: l.fecha,
      titulo: l.titulo.trim().slice(0, 300), autor: l.autor.trim().slice(0, 300), capitulo: l.capitulo.trim().slice(0, 200),
      segundos: Math.min(86_400, Math.round(l.segundos)), fraccion: l.fraccion, terminado: l.terminado, actualizado: Math.round(l.actualizado),
    }]
  })
}
