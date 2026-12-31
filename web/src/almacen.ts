// Todo vive en este dispositivo (IndexedDB). Los libros guardan el archivo EPUB como Blob; el de un manga va
// aparte (`archivos`), porque pesa cientos de MB y el libro se reescribe en cada cambio de página.
// Subrayados y progreso llevan `actualizado`, y un subrayado borrado queda como marca (`borrado`),
// para sincronizarlos entre dispositivos sin perder borrados (sincronizar.ts).

import type { Manga } from './manga.ts'
import type { Progreso, Subrayado } from './sincro.ts'
export type { Progreso, Subrayado }

export type Libro = {
  id: string // huella SHA-256 del archivo: el mismo EPUB tiene el mismo id en cualquier dispositivo
  titulo: string
  autor: string
  portada: Blob | null
  archivo?: Blob // el EPUB; un manga lo tiene en `archivos`, si ya está en este dispositivo
  manga?: Manga
  enNube?: boolean // manga: su archivo ya está en la nube, así que se puede quitar de aquí sin perderlo
  creado: number
  abierto?: number // última vez que se abrió; ordena "Continuar leyendo"
  progreso?: Progreso
}

const pedir = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, mal) => { r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error) })

let db: Promise<IDBDatabase> | undefined
function abrir() {
  db ??= pedir((() => {
    const r = indexedDB.open('vellum', 2)
    r.onupgradeneeded = e => {
      if (e.oldVersion < 1) {
        r.result.createObjectStore('libros', { keyPath: 'id' })
        r.result.createObjectStore('subrayados', { keyPath: 'id' }).createIndex('libroId', 'libroId')
        r.result.createObjectStore('entrantes', { autoIncrement: true }) // archivos compartidos al service worker
      }
      r.result.createObjectStore('archivos') // id del manga → Blob
    }
    return r
  })()).then(d => {
    // que otra pestaña con una versión más nueva de la app no se quede esperando a esta
    d.onversionchange = () => { d.close(); db = undefined }
    return d
  })
  return db
}

const almacen = async (nombre: string, modo: IDBTransactionMode) => (await abrir()).transaction(nombre, modo).objectStore(nombre)

export const guardarLibro = async (l: Libro) => { await pedir((await almacen('libros', 'readwrite')).put(l)) }
export const leerLibro = async (id: string) => (await pedir((await almacen('libros', 'readonly')).get(id))) as Libro | undefined
export const listarLibros = async () => (await pedir((await almacen('libros', 'readonly')).getAll())) as Libro[]
// Quita solo el archivo: sus subrayados se quedan (y siguen en los otros dispositivos); vuelven si se reimporta.
export const borrarLibro = async (id: string) => { await pedir((await almacen('libros', 'readwrite')).delete(id)); await borrarArchivo(id) }

export const guardarArchivo = async (id: string, b: Blob) => { await pedir((await almacen('archivos', 'readwrite')).put(b, id)) }
export const leerArchivo = async (id: string) => (await pedir((await almacen('archivos', 'readonly')).get(id))) as Blob | undefined
export const borrarArchivo = async (id: string) => { await pedir((await almacen('archivos', 'readwrite')).delete(id)) }
export const archivosAqui = async () => new Set((await pedir((await almacen('archivos', 'readonly')).getAllKeys())) as string[])

// Lee y guarda en la misma transacción: pasar página mientras se sincroniza no pierde ninguno de los dos cambios.
export async function actualizarLibro(id: string, cambio: Partial<Libro>) {
  const a = await almacen('libros', 'readwrite')
  const l = (await pedir(a.get(id))) as Libro | undefined
  if (l) await pedir(a.put({ ...l, ...cambio }))
}

export const listarSubrayados = async (libroId: string) =>
  ((await pedir((await almacen('subrayados', 'readonly')).index('libroId').getAll(libroId))) as Subrayado[]).filter(s => !s.borrado)
export const todosLosSubrayados = async () => (await pedir((await almacen('subrayados', 'readonly')).getAll())) as Subrayado[] // con borrados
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
