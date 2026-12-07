import { makeBook } from 'foliate-js/view.js'
import { guardarLibro, leerLibro, type Libro } from './almacen.ts'
import { autoresDe, huella, textoDe } from './metadatos.ts'

const esEpub = (f: File) => f.type === 'application/epub+zip' || /\.epub$/i.test(f.name)

// Guarda el EPUB en el dispositivo con título, autor y portada sacados del propio libro.
// Si ya estaba (mismo archivo), devuelve el que hay.
export async function importarArchivo(archivo: File): Promise<Libro> {
  if (!esEpub(archivo)) throw new Error(`"${archivo.name}" no es un EPUB`)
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
