// Todo vive en este dispositivo (IndexedDB). Los libros guardan el archivo EPUB como Blob.
// Subrayados y progreso llevan `actualizado`, y un subrayado borrado queda como marca (`borrado`),
// para poder sincronizarlos más adelante entre dispositivos sin perder borrados.

export type Progreso = { cfi: string; fraccion: number; actualizado: number }

export type Libro = {
  id: string // huella SHA-256 del archivo: el mismo EPUB tiene el mismo id en cualquier dispositivo
  titulo: string
  autor: string
  portada: Blob | null
  archivo: Blob
  creado: number
  abierto?: number // última vez que se abrió; ordena "Continuar leyendo"
  progreso?: Progreso
}

export type Subrayado = {
  id: string
  libroId: string
  cfi: string
  color: string
  texto: string
  nota: string
  creado: number
  actualizado: number
  borrado?: boolean
}

const pedir = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, mal) => { r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error) })

let db: Promise<IDBDatabase> | undefined
function abrir() {
  db ??= pedir((() => {
    const r = indexedDB.open('vellum', 1)
    r.onupgradeneeded = () => {
      r.result.createObjectStore('libros', { keyPath: 'id' })
      r.result.createObjectStore('subrayados', { keyPath: 'id' }).createIndex('libroId', 'libroId')
      r.result.createObjectStore('entrantes', { autoIncrement: true }) // archivos compartidos al service worker
    }
    return r
  })())
  return db
}

const almacen = async (nombre: string, modo: IDBTransactionMode) => (await abrir()).transaction(nombre, modo).objectStore(nombre)

export const guardarLibro = async (l: Libro) => { await pedir((await almacen('libros', 'readwrite')).put(l)) }
export const leerLibro = async (id: string) => (await pedir((await almacen('libros', 'readonly')).get(id))) as Libro | undefined
export const listarLibros = async () => (await pedir((await almacen('libros', 'readonly')).getAll())) as Libro[]
export async function borrarLibro(id: string) {
  await pedir((await almacen('libros', 'readwrite')).delete(id))
  for (const s of await todosLosSubrayados(id)) await guardarSubrayado({ ...s, borrado: true, actualizado: Date.now() })
}

export async function actualizarLibro(id: string, cambio: Partial<Libro>) {
  const l = await leerLibro(id)
  if (l) await guardarLibro({ ...l, ...cambio })
}

const todosLosSubrayados = async (libroId: string) =>
  (await pedir((await almacen('subrayados', 'readonly')).index('libroId').getAll(libroId))) as Subrayado[]
export const listarSubrayados = async (libroId: string) => (await todosLosSubrayados(libroId)).filter(s => !s.borrado)
export const guardarSubrayado = async (s: Subrayado) => { await pedir((await almacen('subrayados', 'readwrite')).put(s)) }

export async function guardarEntrantes(archivos: File[]) {
  const a = await almacen('entrantes', 'readwrite')
  for (const f of archivos) await pedir(a.add(f))
}
export async function sacarEntrantes() {
  const a = await almacen('entrantes', 'readwrite')
  const archivos = (await pedir(a.getAll())) as File[]
  await pedir(a.clear())
  return archivos
}
