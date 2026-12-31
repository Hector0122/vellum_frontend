import { configure, BlobReader, BlobWriter, TextWriter, ZipReader } from 'foliate-js/vendor/zip.js'
import { medidas, paginasDe, type Sentido } from './manga.ts'

// Las páginas de un tomo, una por una: el archivo se queda en disco y solo se lee la que toca.
export type Paginas = {
  total: number
  ficha?: string // ComicInfo.xml
  sentido?: Sentido // el que dice el propio archivo
  leer(n: number): Promise<Blob>
  esAncha(n: number): Promise<boolean>
  cerrar?(): void
}

export const esPdf = async (archivo: Blob) => (await archivo.slice(0, 1024).text()).includes('%PDF-')
export const abrirPaginas = async (archivo: Blob) => (await esPdf(archivo) ? (await import('./pdf.ts')).abrirPdf(archivo) : abrirCbz(archivo))

const TIPOS: Record<string, string> = { jpg: 'jpeg', jpe: 'jpeg' }

async function abrirCbz(archivo: Blob): Promise<Paginas> {
  configure({ useWebWorkers: false })
  const entradas = new Map((await new ZipReader(new BlobReader(archivo)).getEntries()).map(e => [e.filename, e]))
  const nombres = paginasDe([...entradas.keys()])
  const ficha = [...entradas.values()].find(e => /(^|\/)ComicInfo\.xml$/i.test(e.filename))
  const leer = (n: number) => {
    const ext = nombres[n].split('.').pop()!.toLowerCase()
    return entradas.get(nombres[n])!.getData(new BlobWriter(`image/${TIPOS[ext] ?? ext}`))
  }
  return {
    total: nombres.length,
    leer,
    esAncha: async n => esAncha(await leer(n)),
    ficha: await ficha?.getData(new TextWriter()).catch(() => undefined),
  }
}

async function esAncha(pagina: Blob) {
  // el encabezado casi siempre cabe en 64 KB; si trae una miniatura grande, se lee completa
  const m = medidas(new Uint8Array(await pagina.slice(0, 65_536).arrayBuffer())) ?? medidas(new Uint8Array(await pagina.arrayBuffer()))
  if (m) return m.ancho > m.alto
  const b = await createImageBitmap(pagina) // AVIF, BMP
  try { return b.width > b.height } finally { b.close() }
}

export async function buscarAnchas(p: Paginas) {
  const anchas: number[] = []
  for (let i = 0; i < p.total; i++) if (await p.esAncha(i).catch(() => false)) anchas.push(i)
  return anchas
}

// Miniatura de la primera página para la biblioteca (unos 40 KB).
export async function portadaDe(p: Paginas): Promise<Blob | null> {
  try {
    const b = await createImageBitmap(await p.leer(0), { resizeWidth: 400, resizeQuality: 'high' })
    const lienzo = new OffscreenCanvas(b.width, b.height)
    lienzo.getContext('2d')!.drawImage(b, 0, 0)
    b.close()
    return await lienzo.convertToBlob({ type: 'image/jpeg', quality: 0.8 })
  } catch { return null }
}
