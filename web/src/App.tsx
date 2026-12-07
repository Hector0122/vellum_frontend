import { useEffect, useState } from 'react'
import { sacarEntrantes } from './almacen.ts'
import { Biblioteca } from './Biblioteca.tsx'
import { importarArchivo } from './importar.ts'
import { Lector } from './Lector.tsx'

type LaunchParams = { files: { getFile(): Promise<File> }[] }
declare global {
  interface Window { launchQueue?: { setConsumer(f: (p: LaunchParams) => void): void } }
}

export default function App() {
  const [abierto, setAbierto] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string>()

  // el lector es una entrada del historial: el botón atrás de Android regresa a la biblioteca
  const abrir = (id: string) => { history.pushState({ lector: id }, ''); setAbierto(id) }
  useEffect(() => {
    const alRegresar = (e: PopStateEvent) => setAbierto(e.state?.lector ?? null)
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

  return abierto
    ? <Lector id={abierto} onSalir={() => history.back()} />
    : <Biblioteca onAbrir={abrir} onImportar={importar} aviso={aviso} />
}
