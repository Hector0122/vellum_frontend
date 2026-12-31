// Lógica pura del manga, compartida por la app y el Worker (sin DOM ni Cloudflare; probada en manga.test.ts).
// Cada archivo es un tomo (o un capítulo) y se agrupa por serie.

export type Sentido = 'rtl' | 'ltr'

export type Manga = {
  id: string // huella del archivo (huellaPorPartes)
  serie: string
  serieId: string // 'manga-berserk': igual en todos los tomos y dispositivos; es el `ref` que conoce Veya
  tomo: number | null
  capitulo: number | null
  autor: string
  sentido: Sentido
  paginas: number
  anchas: number[] // páginas apaisadas (dobles ya unidas): con la tablet acostada van solas
  tamano: number // bytes del archivo
  actualizado: number // para sincronizar: gana el más nuevo
}

const LARGO_SLUG = 57 // con 'manga-' cabe en los 64 caracteres que acepta el Worker
export function serieIdDe(serie: string, id: string) {
  const slug = serie.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, LARGO_SLUG).replace(/^-|-$/g, '')
  return `manga-${slug || id}` // un título sin letras latinas (ベルセルク) no se agrupa solo
}

export const etiquetaDe = (m: Pick<Manga, 'tomo' | 'capitulo'>) =>
  m.tomo !== null && m.capitulo !== null ? `Tomo ${m.tomo}, capítulo ${m.capitulo}`
    : m.tomo !== null ? `Tomo ${m.tomo}`
      : m.capitulo !== null ? `Capítulo ${m.capitulo}` : ''

export const tituloDe = (m: Pick<Manga, 'serie' | 'tomo' | 'capitulo'>) => {
  const e = etiquetaDe(m)
  return e ? `${m.serie}, ${e[0].toLowerCase()}${e.slice(1)}` : m.serie
}

// Por tomo y capítulo; los capítulos sueltos (aún sin tomo) van al final.
const orden = (m: Manga) => (m.tomo ?? (m.capitulo === null ? 0 : 1e5)) * 1e5 + (m.capitulo ?? 0)
export const porTomo = (a: Manga, b: Manga) => orden(a) - orden(b)

// --- Qué es cada archivo ---

const NUM = '0*(\\d{1,4}(?:\\.\\d+)?)(?![\\d])'
const TOMO = new RegExp(`(?:^|[\\s\\-,.#])(?:volumen|volume|vol|tomo|tome|v|t|#)[\\s.]*${NUM}`, 'i')
const CAPITULO = new RegExp(`(?:^|[\\s\\-,.\\d])(?:cap[ií]tulo|cap|chapter|chap|ch|c)[\\s.]*${NUM}`, 'i')

// "Berserk v03 (2004) (Digital).cbz" → Berserk, tomo 3
export function deNombre(archivo: string): Pick<Manga, 'serie' | 'tomo' | 'capitulo'> {
  const base = archivo.replace(/\.(cbz|zip|pdf)$/i, '').replace(/_/g, ' ')
  const limpio = base.replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g, ' ').replace(/\s+/g, ' ').trim()
  const suelto = base.replace(/[()[\]{}]/g, ' ')
  const tomo = limpio.match(TOMO), capitulo = limpio.match(CAPITULO)
  const pulir = (s: string) => s.replace(/^[\s\-–,.:#]+|[\s\-–,:#]+$/g, '')
  const cortes = [tomo, capitulo].flatMap(m => (m ? [m.index!] : []))
  let serie = pulir(cortes.length ? limpio.slice(0, Math.min(...cortes)) : limpio)
  // "Tomo 03 - Berserk": la serie viene después
  if (!serie && cortes.length) serie = pulir(limpio.replace(TOMO, ' ').replace(CAPITULO, ' '))
  const n = (m: RegExpMatchArray | null) => (m ? Number(m[1]) : null)
  const r = { tomo: n(tomo ?? suelto.match(TOMO)), capitulo: n(capitulo ?? suelto.match(CAPITULO)) }
  if (r.tomo === null && r.capitulo === null) {
    const final = serie.match(/^(.*\D)[\s-]+0*(\d{1,3})$/) // "Berserk 03"
    if (final) return { serie: pulir(final[1]), tomo: Number(final[2]), capitulo: null }
  }
  return { serie: serie || pulir(base) || archivo, ...r }
}

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

// ComicInfo.xml, la ficha que traen muchos CBZ. Lo que no diga queda sin definir.
export function deFicha(xml: string): Partial<Pick<Manga, 'serie' | 'tomo' | 'autor' | 'sentido'>> {
  const campo = (c: string) => {
    const t = xml.match(new RegExp(`<${c}>([^<]*)</${c}>`))?.[1]
    return t?.replace(/&(amp|lt|gt|quot|apos);/g, (_, e: string) => ENTIDADES[e]).trim() || undefined
  }
  const volumen = Number(campo('Volume'))
  const manga = campo('Manga')
  return {
    ...(campo('Series') ? { serie: campo('Series') } : {}),
    ...(volumen > 0 && volumen < 1000 ? { tomo: volumen } : {}), // a veces traen ahí el año
    ...(campo('Writer') ? { autor: campo('Writer') } : {}),
    ...(manga === 'YesAndRightToLeft' ? { sentido: 'rtl' as const } : manga === 'No' ? { sentido: 'ltr' as const } : {}),
  }
}

// "pagina10" va después de "pagina2"
const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
export const paginasDe = (nombres: string[]) =>
  nombres
    .filter(n => /\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(n) && !/(^|\/)(__MACOSX\/|\._)/.test(n))
    .sort(natural.compare)

// Tamaño de una imagen leyendo solo su encabezado, sin decodificarla. null si no es JPEG, PNG, GIF o WebP.
export function medidas(b: Uint8Array): { ancho: number; alto: number } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const texto = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n))
  try {
    if (texto(1, 3) === 'PNG') return { ancho: v.getUint32(16), alto: v.getUint32(20) }
    if (texto(0, 3) === 'GIF') return { ancho: v.getUint16(6, true), alto: v.getUint16(8, true) }
    if (texto(0, 4) === 'RIFF' && texto(8, 4) === 'WEBP') {
      const tipo = texto(12, 4)
      if (tipo === 'VP8X') return { ancho: 1 + (v.getUint32(24, true) & 0xffffff), alto: 1 + (v.getUint32(26, true) >>> 8) }
      if (tipo === 'VP8 ') return { ancho: v.getUint16(26, true) & 0x3fff, alto: v.getUint16(28, true) & 0x3fff }
      if (tipo === 'VP8L') { const n = v.getUint32(21, true); return { ancho: 1 + (n & 0x3fff), alto: 1 + ((n >>> 14) & 0x3fff) } }
    }
    if (v.getUint16(0) !== 0xffd8) return null
    for (let i = 2; ;) {
      if (b[i] !== 0xff) return null
      const marca = b[i + 1]
      if (marca === 0xff) { i++; continue } // relleno
      // SOF0 a SOF15, menos DHT (c4), JPG (c8) y DAC (cc)
      if (marca >= 0xc0 && marca <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marca)) return { ancho: v.getUint16(i + 7), alto: v.getUint16(i + 5) }
      i += 2 + v.getUint16(i + 2)
    }
  } catch { return null } // se acabaron los bytes
}

// --- Leer ---

// Qué páginas se ven juntas. En doble, la portada va sola y luego de dos en dos; una apaisada va sola.
export function pliegos(total: number, anchas: number[], doble: boolean): number[][] {
  const ancha = new Set(anchas)
  const r: number[][] = []
  for (let i = 0; i < total;) {
    const par = doble && i > 0 && i + 1 < total && !ancha.has(i) && !ancha.has(i + 1)
    r.push(par ? [i, i + 1] : [i])
    i += par ? 2 : 1
  }
  return r
}

// La posición viaja en el mismo campo `cfi` que la de un EPUB: 'p12'
export const posicionDe = (pagina: number) => `p${pagina}`
export const paginaDe = (cfi: string | undefined, total: number) => {
  const n = Number(cfi?.match(/^p(\d+)$/)?.[1] ?? 0)
  return Math.min(Math.max(0, total - 1), n)
}
export const fraccionDe = (ultimaVista: number, total: number) => (total > 1 ? ultimaVista / (total - 1) : 1)

// Terminar un tomo no es terminar la serie: solo un manga de un tomo se marca terminado en Veya.
export const esUnico = (m: Pick<Manga, 'tomo' | 'capitulo'>) => m.tomo === null && m.capitulo === null

// --- La biblioteca ---

type DeEstante = { creado: number; abierto?: number; manga?: Manga }
export type Lugar<L> = { libro: L } | { serie: string; serieId: string; tomos: L[] }

// Un lugar por libro y uno por serie (con dos tomos o más), lo último que abriste primero.
export function estante<L extends DeEstante>(libros: L[]): Lugar<L>[] {
  const grupos = new Map<string, L[]>()
  libros.forEach((l, i) => {
    const k = l.manga?.serieId ?? `libro-${i}`
    grupos.set(k, [...(grupos.get(k) ?? []), l])
  })
  const cuando = (ls: L[]) => Math.max(...ls.map(l => l.abierto ?? l.creado))
  return [...grupos.values()]
    .sort((a, b) => cuando(b) - cuando(a))
    .map(ls => {
      if (ls.length === 1) return { libro: ls[0] }
      const tomos = ls.sort((a, b) => porTomo(a.manga!, b.manga!))
      return { serie: tomos[0].manga!.serie, serieId: tomos[0].manga!.serieId, tomos }
    })
}

// --- Lo que llega al Worker ---

export function limpiarManga(x: any): Manga | null {
  const texto = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max
  const entero = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max
  const numero = (v: unknown) => v === null || (typeof v === 'number' && v >= 0 && v < 1e4)
  if (!x || !texto(x.id, 32) || !/^[0-9a-f]{32}$/.test(x.id) || !texto(x.serie, 300) || !x.serie.trim() ||
    !texto(x.serieId, 64) || !/^manga-[a-z0-9-]+$/.test(x.serieId) || !numero(x.tomo) || !numero(x.capitulo) || !texto(x.autor, 300) ||
    (x.sentido !== 'rtl' && x.sentido !== 'ltr') || !entero(x.paginas, 1e5) || !Array.isArray(x.anchas) ||
    !x.anchas.every((n: unknown) => entero(n, 1e5)) || !entero(x.tamano, 1e11) || !entero(x.actualizado, 1e14)) return null
  return {
    id: x.id, serie: x.serie.trim(), serieId: x.serieId, tomo: x.tomo, capitulo: x.capitulo, autor: x.autor.trim(), sentido: x.sentido,
    paginas: x.paginas, anchas: x.anchas, tamano: x.tamano, actualizado: x.actualizado,
  }
}
