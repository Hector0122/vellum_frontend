import { makeBook } from 'foliate-js/view.js'
import { guardarArchivo, guardarLibro, leerArchivo, leerLibro, listarLibros, type Libro } from './almacen.ts'
import { deFicha, deNombre, serieIdDe, tituloDe, type Manga } from './manga.ts'
import { autoresDe, huella, huellaPorPartes, textoDe } from './metadatos.ts'
import { abrirPaginas, buscarAnchas, portadaDe } from './paginas.ts'

// Por el contenido y no por la extensión: hay CBR que en realidad son ZIP, y Android a veces cambia el nombre.
async function tipoDe(f: File) {
  const inicio = new TextDecoder('latin1').decode(await f.slice(0, 100).arrayBuffer())
  if (inicio.startsWith('PK')) return inicio.includes('application/epub+zip') || /\.epub$/i.test(f.name) ? 'epub' : 'cbz'
  if (inicio.includes('%PDF-')) return 'pdf'
  if (inicio.startsWith('Rar!') || inicio.startsWith('7z')) return 'comprimido'
  return null
}

// Guarda el EPUB, el CBZ o el PDF en el dispositivo con título, autor y portada sacados del propio archivo.
// Si ya estaba (mismo archivo), devuelve el que hay.
export async function importarArchivo(archivo: File): Promise<Libro> {
  const tipo = await tipoDe(archivo)
  if (tipo === 'cbz' || tipo === 'pdf') return importarPaginas(archivo)
  if (tipo === 'comprimido') throw new Error(`"${archivo.name}" viene en RAR o 7z. Pásalo a CBZ (un ZIP con las páginas) y vuelve a importarlo`)
  if (tipo !== 'epub') throw new Error(`"${archivo.name}" no es un EPUB, un CBZ ni un PDF`)
  const id = await huella(await archivo.arrayBuffer())
  const existente = await leerLibro(id)
  if (existente) return existente

  let libro
  try {
    libro = await makeBook(archivo)
  } catch {
    throw new Error(`No se pudo leer "${archivo.name}": no parece un EPUB válido`)
  }
  const portada = (await libro.getCover?.().catch(() => null)) ?? null
  const nuevo: Libro = {
    id,
    titulo: textoDe(libro.metadata?.title as string) || archivo.name.replace(/\.epub$/i, ''),
    autor: autoresDe(libro.metadata?.author as string),
    portada,
    archivo: new Blob([archivo], { type: 'application/epub+zip' }),
    creado: Date.now(),
  }
  await guardarLibro(nuevo)
  return nuevo
}

// CBZ y PDF: los dos son páginas en orden y se leen con el mismo lector.
async function importarPaginas(archivo: File): Promise<Libro> {
  const id = await huellaPorPartes(archivo)
  const existente = await leerLibro(id)
  if (existente) {
    // estaba en la biblioteca pero sin bajar: ya no hace falta traerlo de la nube
    if (!(await leerArchivo(id))) await guardarArchivo(id, new Blob([archivo]))
    return existente
  }
  const paginas = await abrirPaginas(archivo).catch(() => { throw new Error(`No se pudo leer "${archivo.name}": el archivo está dañado`) })
  if (!paginas.total) throw new Error(`"${archivo.name}" no trae páginas`)
  const ficha = deFicha(paginas.ficha ?? '')
  const nombre = deNombre(archivo.name)
  const serie = (ficha.serie ?? nombre.serie).slice(0, 300)
  const serieId = serieIdDe(serie, id)
  // lo que este archivo no diga, como en los tomos que ya tienes de la serie
  const hermano = (await listarLibros()).find(l => l.manga?.serieId === serieId)?.manga
  const manga: Manga = {
    id, serie: hermano?.serie ?? serie, serieId,
    tomo: ficha.tomo ?? nombre.tomo, capitulo: nombre.capitulo,
    autor: (ficha.autor ?? hermano?.autor ?? '').slice(0, 300),
    sentido: hermano?.sentido ?? ficha.sentido ?? paginas.sentido ?? 'rtl', // si nada lo dice, es manga; se cambia en el lector
    paginas: paginas.total, anchas: await buscarAnchas(paginas),
    tamano: archivo.size, actualizado: Date.now(),
  }
  const libro = libroDe(manga, await portadaDe(paginas))
  paginas.cerrar?.()
  await guardarArchivo(id, new Blob([archivo])) // primero: si no cabe, el tomo no aparece a medias
  await guardarLibro(libro)
  navigator.storage?.persist?.() // que el navegador no lo borre cuando ande corto de espacio
  return libro
}

export const libroDe = (manga: Manga, portada: Blob | null): Libro =>
  ({ id: manga.id, titulo: tituloDe(manga), autor: manga.autor, portada, creado: Date.now(), manga })
