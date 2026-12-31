import { useEffect, useState } from 'react'
import { leerLibro, sacarEntrantes, type Libro } from './almacen.ts'
import { Biblioteca } from './Biblioteca.tsx'
import { importarArchivo } from './importar.ts'
import { Lector } from './Lector.tsx'
import { LectorManga } from './LectorManga.tsx'

type LaunchParams = { files: { getFile(): Promise<File> }[] }
declare global {
  interface Window { launchQueue?: { setConsumer(f: (p: LaunchParams) => void): void } }
}

export default function App() {
  const [abierto, setAbierto] = useState<string | null>(null)
  const [serie, setSerie] = useState<string | null>(null)
  const [leido, setLeido] = useState<{ id: string; libro?: Libro }>() // el de `abierto`, para saber con qué lector va
  useEffect(() => {
    let vivo = true
    // se lee cada vez que se abre: su progreso cambió desde la última
    Promise.resolve(abierto ? leerLibro(abierto) : undefined).then(libro => { if (vivo) setLeido(abierto ? { id: abierto, libro } : undefined) })
    return () => { vivo = false }
  }, [abierto])
  const [aviso, setAviso] = useState<string>()

  // el lector y la serie son entradas del historial: el botón atrás de Android regresa a donde estabas
  const abrir = (id: string) => { history.pushState({ serie, lector: id }, ''); setAbierto(id) }
  const abrirSerie = (id: string) => { history.pushState({ serie: id }, ''); setSerie(id); scrollTo(0, 0) }
  // del final de un tomo al siguiente: atrás sigue llevando a la biblioteca, no al tomo anterior
  const abrirSiguiente = (id: string) => { history.replaceState({ serie, lector: id }, ''); setAbierto(id) }
  useEffect(() => {
    const alRegresar = (e: PopStateEvent) => { setAbierto(e.state?.lector ?? null); setSerie(e.state?.serie ?? null) }
    addEventListener('popstate', alRegresar)
    return () => removeEventListener('popstate', alRegresar)
  }, [])

  // importa y, si llegó un solo libro (compartido o "abrir con"), lo abre
  async function importar(archivos: File[]) {
    if (!archivos.length) return
    setAviso(`Importando ${archivos.length === 1 ? archivos[0].name : `${archivos.length} libros`}…`)
    const errores: string[] = []
    let ultimo: string | undefined
    for (const f of archivos) {
      try { ultimo = (await importarArchivo(f)).id } catch (e) { errores.push(e instanceof Error ? e.message : String(e)) }
    }
    setAviso(errores.length ? errores.join(' · ') : undefined)
    return archivos.length === 1 ? ultimo : undefined
  }

  useEffect(() => {
    // "Compartir a Vellum" (Web Share Target): el service worker dejó los archivos en IndexedDB
    sacarEntrantes().then(importar).then(id => id && abrir(id))
    if (location.search) history.replaceState(null, '', '/')
    // "Abrir con Vellum" en escritorio (file_handlers)
    window.launchQueue?.setConsumer(async ({ files }) => {
      const id = await importar(await Promise.all(files.map(f => f.getFile())))
      if (id) abrir(id)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const salir = () => history.back()
  if (!abierto) return <Biblioteca serie={serie} onAbrir={abrir} onSerie={abrirSerie} onSalir={salir} onImportar={importar} aviso={aviso} />
  if (leido?.id !== abierto) return null
  return leido.libro?.manga
    ? <LectorManga key={abierto} libro={leido.libro} onSalir={salir} onAbrir={abrirSiguiente} />
    : <Lector id={abierto} onSalir={salir} />
}
