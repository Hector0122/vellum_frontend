// Lógica pura de la sincronización, compartida por la app y el Worker (sin DOM ni Cloudflare).
// Viajan solo el progreso de cada libro y los subrayados con sus notas; los EPUB se quedan en cada dispositivo.

export type Progreso = { cfi: string; fraccion: number; actualizado: number }

export type Subrayado = {
  id: string
  libroId: string
  cfi: string
  color: string
  texto: string
  nota: string
  creado: number
  actualizado: number
  borrado?: boolean // un borrado queda como marca para que también se borre en los otros dispositivos
}

export type ProgresoDe = Progreso & { libroId: string } // libroId = huella del EPUB, igual en todos lados
export type Paquete = { progresos: ProgresoDe[]; subrayados: Subrayado[] }

// Gana el registro más reciente: devuelve los remotos que hay que guardar aquí.
// shortcut: el reloj de cada dispositivo decide quién es más nuevo; si alguno anda muy desfasado, usar un contador del servidor.
export function masNuevos<T extends { actualizado: number }>(locales: T[], remotos: T[], id: (x: T) => string) {
  const aqui = new Map(locales.map(l => [id(l), l.actualizado]))
  return remotos.filter(r => r.actualizado > (aqui.get(id(r)) ?? -Infinity))
}

const esId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9-]{1,64}$/.test(v)
const esNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const esTexto = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max

// Validan lo que llega al Worker y se quedan solo con los campos conocidos.
export function limpiarProgreso(x: any): ProgresoDe | null {
  if (!x || !esId(x.libroId) || !esTexto(x.cfi, 2000) || !esNumero(x.fraccion) || x.fraccion < 0 || x.fraccion > 1 ||
    !esNumero(x.actualizado)) return null
  return { libroId: x.libroId, cfi: x.cfi, fraccion: x.fraccion, actualizado: x.actualizado }
}

export function limpiarSubrayado(x: any): Subrayado | null {
  if (!x || !esId(x.id) || !esId(x.libroId) || !esTexto(x.cfi, 2000) || typeof x.color !== 'string' ||
    !/^#[0-9a-fA-F]{6}$/.test(x.color) || !esTexto(x.texto, 100_000) || !esTexto(x.nota, 100_000) ||
    !esNumero(x.creado) || !esNumero(x.actualizado)) return null
  if (x.borrado !== undefined && typeof x.borrado !== 'boolean') return null
  const s: Subrayado = { id: x.id, libroId: x.libroId, cfi: x.cfi, color: x.color, texto: x.texto, nota: x.nota, creado: x.creado, actualizado: x.actualizado }
  if (x.borrado) s.borrado = true
  return s
}

// Un registro inválido se descarta en vez de rechazar todo: así no bloquea la sincronización del resto.
export function limpiarPaquete(x: any): Paquete | null {
  if (!x || !Array.isArray(x.progresos) || !Array.isArray(x.subrayados)) return null
  return {
    progresos: x.progresos.map(limpiarProgreso).filter(Boolean),
    subrayados: x.subrayados.map(limpiarSubrayado).filter(Boolean),
  }
}
