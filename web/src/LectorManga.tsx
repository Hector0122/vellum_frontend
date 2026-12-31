import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { mdiArrowLeft, mdiSwapHorizontal } from '@mdi/js'
import { actualizarLibro, leerArchivo, listarLibros, type Libro } from './almacen.ts'
import { Icon } from './Icon.tsx'
import { cronometro } from './lectura.ts'
import { anotarLectura } from './lecturas.ts'
import { esUnico, etiquetaDe, fraccionDe, paginaDe, pliegos, porTomo, posicionDe, tituloDe, type Sentido } from './manga.ts'
import { abrirPaginas, type Paginas } from './paginas.ts'
import { bajarManga, sincronizarEnSegundoPlano } from './sincronizar.ts'

const acostada = matchMedia('(orientation: landscape)')
const DESLIZ = 50 // px para que cuente como pasar página

// Una página a la vez (dos con la tablet acostada). El zoom es el del navegador: pellizcar.
export function LectorManga({ libro, onSalir, onAbrir }: { libro: Libro; onSalir: () => void; onAbrir: (id: string) => void }) {
  const manga = libro.manga!
  const { id } = libro
  const [paginas, setPaginas] = useState<Paginas>()
  const [bajando, setBajando] = useState<number>()
  const [error, setError] = useState<string>()
  const [pagina, setPagina] = useState(() => paginaDe(libro.progreso?.cfi, manga.paginas))
  const [doble, setDoble] = useState(acostada.matches)
  const [sentido, setSentido] = useState<Sentido>(manga.sentido)
  const [barra, setBarra] = useState(true)
  const [siguiente, setSiguiente] = useState<Libro | null>() // definido = llegaste al final

  const lista = useMemo(() => pliegos(manga.paginas, manga.anchas, doble), [manga, doble])
  const actual = Math.max(0, lista.findIndex(p => p.includes(pagina)))
  const ultimaVista = lista[actual]?.at(-1) ?? 0

  useEffect(() => {
    const girar = () => setDoble(acostada.matches)
    acostada.addEventListener('change', girar)
    return () => acostada.removeEventListener('change', girar)
  }, [])

  // el archivo: el de este dispositivo o, si solo está en la nube, se baja aquí mismo
  useEffect(() => {
    const cortar = new AbortController()
    let abiertas: Paginas | undefined
    ;(async () => {
      const archivo = await leerArchivo(id) ?? await bajarManga(libro, setBajando, cortar.signal)
      const p = await abrirPaginas(archivo)
      if (cortar.signal.aborted) return p.cerrar?.()
      setPaginas(abiertas = p)
    })().catch(e => { if (!cortar.signal.aborted) setError(e instanceof Error ? e.message : String(e)) })
    return () => { cortar.abort(); abiertas?.cerrar?.() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // progreso y tiempo de lectura (para Veya y Vital). La serie es el "libro": así varios tomos en un día son una sola lectura.
  const reloj = useRef(cronometro())
  const donde = useRef({ pagina, fraccion: fraccionDe(ultimaVista, manga.paginas) })
  const anotar = useCallback((ms: number, termino = false) => anotarLectura(
    { id: manga.serieId, titulo: manga.serie, autor: manga.autor }, ms,
    { fraccion: donde.current.fraccion, capitulo: etiquetaDe(manga) }, termino && esUnico(manga)), [manga])

  useEffect(() => {
    if (!paginas) return
    actualizarLibro(id, { abierto: Date.now() })
    const r = reloj.current
    r.mover(Date.now())
    // igual que en los EPUB: al irse se sube lo leído, al volver se baja lo leído en otro dispositivo
    const alCambiarVisibilidad = async () => {
      if (document.visibilityState === 'hidden') { anotar(r.pausar(Date.now())); sincronizarEnSegundoPlano(); return }
      r.mover(Date.now())
      const p = (await sincronizarEnSegundoPlano())?.progresos.find(p => p.libroId === id)
      if (p) setPagina(paginaDe(p.cfi, manga.paginas))
    }
    document.addEventListener('visibilitychange', alCambiarVisibilidad)
    return () => {
      document.removeEventListener('visibilitychange', alCambiarVisibilidad)
      anotar(r.pausar(Date.now()))
      sincronizarEnSegundoPlano()
    }
  }, [paginas, id, manga, anotar])

  const irA = (n: number, pasando: boolean) => {
    const vista = lista.find(p => p.includes(n))
    if (!vista || n === pagina) return
    const fraccion = fraccionDe(vista.at(-1)!, manga.paginas)
    donde.current = { pagina: vista[0], fraccion }
    setPagina(vista[0])
    setSiguiente(undefined)
    anotar(reloj.current.mover(Date.now()), pasando && fraccion === 1) // saltar al final no es terminarlo
    actualizarLibro(id, { progreso: { cfi: posicionDe(vista[0]), fraccion, actualizado: Date.now() }, abierto: Date.now() })
  }
  const mover = async (paso: 1 | -1) => {
    if (!paginas) return
    const destino = lista[actual + paso]
    if (destino) { setBarra(false); irA(destino[0], paso === 1) }
    else if (paso === 1) {
      const tomos = (await listarLibros()).filter(l => l.manga?.serieId === manga.serieId).sort((a, b) => porTomo(a.manga!, b.manga!))
      setSiguiente(tomos[tomos.findIndex(t => t.id === id) + 1] ?? null)
    }
  }
  const haciaIzquierda = () => mover(sentido === 'rtl' ? 1 : -1)
  const haciaDerecha = () => mover(sentido === 'rtl' ? -1 : 1)

  useEffect(() => {
    const teclas = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.('input, button')) return
      if (e.key === 'ArrowLeft') haciaIzquierda()
      else if (e.key === 'ArrowRight') haciaDerecha()
      else if (e.key === ' ' || e.key === 'PageDown') mover(1)
      else if (e.key === 'PageUp') mover(-1)
    }
    addEventListener('keydown', teclas)
    return () => removeEventListener('keydown', teclas)
  })

  const toque = useRef<{ x: number; y: number } | null>(null)
  const deslizo = useRef(false)
  const conZoom = () => (visualViewport?.scale ?? 1) > 1.05
  const tocar = (e: React.MouseEvent) => {
    if (deslizo.current) { deslizo.current = false; return }
    // con zoom, las orillas son las de lo que se ve
    const v = visualViewport
    const x = v ? (e.clientX - v.offsetLeft) / v.width : e.clientX / innerWidth
    if (x < 0.3) haciaIzquierda()
    else if (x > 0.7) haciaDerecha()
    else setBarra(b => !b)
  }

  // el sentido es de la serie: se cambia en todos sus tomos, y viaja a los otros dispositivos
  const cambiarSentido = async () => {
    const nuevo = sentido === 'rtl' ? 'ltr' : 'rtl'
    setSentido(nuevo)
    for (const l of await listarLibros()) if (l.manga?.serieId === manga.serieId)
      await actualizarLibro(l.id, { manga: { ...l.manga, sentido: nuevo, actualizado: Date.now() } })
  }

  const cerca = paginas ? lista.map((p, i) => ({ p, i })).filter(({ i }) => i >= actual - 1 && i <= actual + 2) : []

  return (
    <div className="lector lector-manga">
      <div className="hojas" dir={sentido} onClick={tocar}
        onTouchStart={e => { deslizo.current = false; toque.current = e.touches.length === 1 && !conZoom() ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null }}
        onTouchEnd={e => {
          const t = toque.current, f = e.changedTouches[0]
          toque.current = null
          if (!t || conZoom()) return
          const dx = f.clientX - t.x
          if (Math.abs(dx) < DESLIZ || Math.abs(dx) < 1.5 * Math.abs(f.clientY - t.y)) return
          deslizo.current = true
          setTimeout(() => { deslizo.current = false }, 400) // casi nunca llega un click después de deslizar
          if (dx > 0) haciaIzquierda() // jalar la hoja hacia la derecha descubre la de la izquierda
          else haciaDerecha()
        }}>
        {cerca.map(({ p, i }) => (
          <div key={p[0]} className={`pliego${i === actual ? '' : ' oculto'}`} aria-hidden={i !== actual}>
            {p.map(n => <Pagina key={n} de={paginas!} n={n} />)}
          </div>
        ))}
      </div>

      {!paginas && !error && (
        <p className="espera">{bajando === undefined ? 'Abriendo…' : `Bajando ${tituloDe(manga)} (${Math.min(100, Math.round(bajando * 100))}%)`}</p>
      )}
      {error && <p className="aviso error">{error}</p>}

      {(barra || !paginas) && (
        <header className="barra-lector">
          <button className="icono-btn" onClick={onSalir} aria-label="Volver"><Icon path={mdiArrowLeft} /></button>
          <span className="titulo-lector">{tituloDe(manga)}</span>
          <button className="btn" onClick={cambiarSentido} title="Cambiar hacia dónde se pasa la página">
            <Icon path={mdiSwapHorizontal} size={18} />{sentido === 'rtl' ? 'Derecha a izquierda' : 'Izquierda a derecha'}
          </button>
        </header>
      )}
      {barra && paginas && (
        <footer className="barra-paginas">
          <input type="range" dir={sentido} min={0} max={manga.paginas - 1} value={ultimaVista} aria-label="Página"
            onChange={e => irA(Number(e.target.value), false)} />
          <span>{ultimaVista + 1} de {manga.paginas}</span>
        </footer>
      )}

      {siguiente !== undefined && (
        <div className="hoja-inferior">
          <strong>Terminaste {tituloDe(manga)}</strong>
          <div className="acciones">
            <button className="btn" onClick={onSalir}>Volver a la biblioteca</button>
            {siguiente && <button className="btn primario" onClick={() => onAbrir(siguiente.id)}>Leer {etiquetaDe(siguiente.manga!).toLowerCase() || 'el siguiente'}</button>}
          </div>
        </div>
      )}
    </div>
  )
}

function Pagina({ de, n }: { de: Paginas; n: number }) {
  const [src, setSrc] = useState<string>()
  const [mal, setMal] = useState(false)
  useEffect(() => {
    let vivo = true, url: string | undefined
    de.leer(n).then(b => { if (vivo) setSrc(url = URL.createObjectURL(b)) }, () => { if (vivo) setMal(true) })
    return () => { vivo = false; if (url) URL.revokeObjectURL(url) }
  }, [de, n])
  if (mal) return <p className="espera">La página {n + 1} está dañada</p>
  return src ? <img src={src} alt={`Página ${n + 1}`} draggable={false} onError={() => setMal(true)} /> : null
}
