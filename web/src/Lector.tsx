import { useEffect, useMemo, useRef, useState } from 'react'
import { mdiArrowLeft, mdiClose, mdiMarker, mdiTableOfContents } from '@mdi/js'
import 'foliate-js/view.js'
import type { FoliateView, Ubicacion } from 'foliate-js/view.js'
import { Overlayer } from 'foliate-js/overlayer.js'
import { compare } from 'foliate-js/epubcfi.js'
import { actualizarLibro, guardarSubrayado, leerLibro, listarSubrayados, type Subrayado } from './almacen.ts'
import { Icon } from './Icon.tsx'
import { cronometro, llegoAlFinal } from './lectura.ts'
import { anotarLectura } from './lecturas.ts'
import { sincronizarEnSegundoPlano } from './sincronizar.ts'
import { COLORES, TEMAS, cssDelLibro, guardarTema, temaGuardado, type Tema } from './temas.ts'

type Seleccion = { index: number; range: Range; texto: string }
type Entrada = { label: string; href: string; nivel: number }
type Toc = { label: string; href: string; subitems?: Toc[] | null }
const aplanar = (items: Toc[] | null | undefined, nivel = 0): Entrada[] =>
  (items ?? []).flatMap(i => [{ label: i.label, href: i.href, nivel }, ...aplanar(i.subitems, nivel + 1)])

export function Lector({ id, onSalir }: { id: string; onSalir: () => void }) {
  const caja = useRef<HTMLDivElement>(null)
  const vista = useRef<FoliateView>(null)
  // los subrayados del libro, por CFI (el `value` de la anotación en foliate-js)
  const porCfi = useRef(new Map<string, Subrayado>())
  const ultimoToqueSubrayado = useRef(0)
  const [titulo, setTitulo] = useState('')
  const [error, setError] = useState<string>()
  const [tema, setTema] = useState<Tema>(temaGuardado)
  const [barra, setBarra] = useState(true)
  const [ubicacion, setUbicacion] = useState<Ubicacion>()
  const [seleccion, setSeleccion] = useState<Seleccion | null>(null)
  const [activo, setActivo] = useState<Subrayado | null>(null)
  const [panel, setPanel] = useState<'indice' | 'subrayados' | null>(null)
  const [subrayados, setSubrayados] = useState<Subrayado[]>([])
  const [indice, setIndice] = useState<Entrada[]>([])

  const refrescar = () => setSubrayados([...porCfi.current.values()].sort((a, b) => compare(a.cfi, b.cfi)))

  useEffect(() => {
    let cerrado = false
    let pendiente: { cfi: string; fraccion: number } | null = null
    let temporizador: ReturnType<typeof setTimeout> | undefined
    // tiempo de lectura (para Veya y Vital): corre con el libro a la vista y se anota en cada cambio de página
    const reloj = cronometro()
    let leyendo: { id: string; titulo: string; autor: string } | undefined
    let donde: { fraccion: number; capitulo: string } | undefined
    const anotar = (ms: number, termino = false) => { if (leyendo && donde) anotarLectura(leyendo, ms, donde, termino) }

    const guardarProgreso = async () => {
      clearTimeout(temporizador)
      if (!pendiente) return
      const progreso = { ...pendiente, actualizado: Date.now() }
      pendiente = null
      await actualizarLibro(id, { progreso, abierto: Date.now() })
    }
    // al irse (bloquear el celular, cambiar de app) se sube lo leído; al volver se baja lo leído en otro dispositivo
    const alCambiarVisibilidad = async () => {
      if (document.visibilityState === 'hidden') {
        anotar(reloj.pausar(Date.now()))
        return guardarProgreso().then(sincronizarEnSegundoPlano)
      }
      if (donde) reloj.mover(Date.now())
      const cambios = await sincronizarEnSegundoPlano()
      if (!cambios || cerrado) return
      for (const s of cambios.subrayados.filter(s => s.libroId === id)) {
        const antes = [...porCfi.current.values()].find(x => x.id === s.id)
        if (antes) { porCfi.current.delete(antes.cfi); view.deleteAnnotation({ value: antes.cfi }) }
        if (!s.borrado) { porCfi.current.set(s.cfi, s); view.addAnnotation({ value: s.cfi, color: s.color }) }
      }
      refrescar()
      const p = cambios.progresos.find(p => p.libroId === id)
      if (p) view.goTo(p.cfi)
    }
    document.addEventListener('visibilitychange', alCambiarVisibilidad)

    const view = document.createElement('foliate-view') as FoliateView
    vista.current = view

    ;(async () => {
      const libro = await leerLibro(id)
      if (!libro) throw new Error('Este libro ya no está en el dispositivo')
      if (cerrado) return
      setTitulo(libro.titulo)
      leyendo = { id, titulo: libro.titulo, autor: libro.autor }
      actualizarLibro(id, { abierto: Date.now() })
      caja.current!.append(view)
      // foliate-js detecta el formato por el nombre del archivo; el Blob guardado no lo tiene
      await view.open(new File([libro.archivo!], 'libro.epub', { type: 'application/epub+zip' }))
      if (cerrado) return
      setIndice(aplanar(view.book.toc as Toc[]))
      view.renderer.setStyles?.(cssDelLibro(temaGuardado()))

      view.addEventListener('relocate', e => {
        const u = (e as CustomEvent<Ubicacion>).detail
        setUbicacion(u)
        pendiente = { cfi: u.cfi, fraccion: u.fraction }
        const antes = donde?.fraccion
        donde = { fraccion: Math.min(1, Math.max(0, u.fraction || 0)), capitulo: u.tocItem?.label?.trim() ?? '' }
        // con la app en el fondo no corre: solo se acomodó la página
        if (document.visibilityState === 'visible') anotar(reloj.mover(Date.now()), llegoAlFinal(antes, donde.fraccion))
        clearTimeout(temporizador)
        temporizador = setTimeout(guardarProgreso, 600)
      })
      // cada sección se dibuja aparte: al cargar una, se le ponen sus subrayados
      view.addEventListener('create-overlay', () => {
        for (const s of porCfi.current.values()) view.addAnnotation({ value: s.cfi, color: s.color })
      })
      view.addEventListener('draw-annotation', e => {
        const { draw, annotation } = (e as CustomEvent).detail
        draw(Overlayer.highlight, { color: annotation.color })
      })
      view.addEventListener('show-annotation', e => {
        const s = porCfi.current.get((e as CustomEvent).detail.value)
        if (!s) return
        ultimoToqueSubrayado.current = Date.now()
        setActivo(s)
      })
      view.addEventListener('load', e => {
        const { doc, index } = (e as CustomEvent<{ doc: Document; index: number }>).detail
        let espera: ReturnType<typeof setTimeout> | undefined
        doc.addEventListener('selectionchange', () => {
          clearTimeout(espera)
          espera = setTimeout(() => {
            const sel = doc.getSelection()
            if (!sel || sel.isCollapsed || !sel.toString().trim()) return setSeleccion(null)
            setSeleccion({ index, range: sel.getRangeAt(0).cloneRange(), texto: sel.toString().trim() })
          }, 150)
        })
        // toques tipo Kindle: orilla izquierda/derecha cambian de página, el centro muestra la barra
        doc.addEventListener('click', ev => {
          if (!doc.getSelection()?.isCollapsed || (ev.target as Element).closest?.('a[href]')) return
          const marco = doc.defaultView?.frameElement?.getBoundingClientRect()
          const x = ev.clientX + (marco?.left ?? 0)
          setTimeout(() => {
            if (Date.now() - ultimoToqueSubrayado.current < 400) return
            const ancho = innerWidth
            if (x < ancho * 0.3) view.goLeft()
            else if (x > ancho * 0.7) view.goRight()
            else setBarra(b => !b)
          })
        })
        doc.addEventListener('keydown', teclas)
      })

      for (const s of await listarSubrayados(id)) porCfi.current.set(s.cfi, s)
      refrescar()
      await view.init({ lastLocation: libro.progreso?.cfi, showTextStart: !libro.progreso })
    })().catch(e => { if (!cerrado) setError(e instanceof Error ? e.message : String(e)) })

    const teclas = (ev: KeyboardEvent) => {
      if (ev.key === 'ArrowLeft' || ev.key === 'PageUp') view.goLeft()
      else if (ev.key === 'ArrowRight' || ev.key === 'PageDown' || ev.key === ' ') view.goRight()
    }
    addEventListener('keydown', teclas)

    return () => {
      cerrado = true
      anotar(reloj.pausar(Date.now()))
      guardarProgreso().then(sincronizarEnSegundoPlano)
      document.removeEventListener('visibilitychange', alCambiarVisibilidad)
      removeEventListener('keydown', teclas)
      view.close?.()
      view.remove()
    }
  }, [id])

  useEffect(() => {
    vista.current?.renderer?.setStyles?.(cssDelLibro(tema))
    guardarTema(tema)
  }, [tema])

  async function subrayar(color: string) {
    const view = vista.current
    if (!view || !seleccion) return
    const ahora = Date.now()
    const s: Subrayado = {
      id: crypto.randomUUID(), libroId: id, cfi: view.getCFI(seleccion.index, seleccion.range),
      color, texto: seleccion.texto, nota: '', creado: ahora, actualizado: ahora,
    }
    await guardarSubrayado(s)
    porCfi.current.set(s.cfi, s)
    view.addAnnotation({ value: s.cfi, color })
    seleccion.range.startContainer.ownerDocument?.getSelection()?.removeAllRanges()
    setSeleccion(null)
    refrescar()
  }

  async function cambiar(s: Subrayado, cambio: Partial<Subrayado>) {
    const nuevo = { ...s, ...cambio, actualizado: Date.now() }
    await guardarSubrayado(nuevo)
    if (nuevo.borrado) {
      porCfi.current.delete(s.cfi)
      vista.current?.deleteAnnotation({ value: s.cfi })
      setActivo(null)
    } else {
      porCfi.current.set(s.cfi, nuevo)
      if (cambio.color) vista.current?.addAnnotation({ value: s.cfi, color: nuevo.color })
      setActivo(a => (a ? nuevo : a))
    }
    refrescar()
  }

  const colores = TEMAS[tema]
  const estilo = useMemo(() => ({ background: colores.fondo, color: colores.texto }), [colores])
  const porcentaje = Math.round((ubicacion?.fraction ?? 0) * 100)

  return (
    <div className={`lector tema-${tema}`} style={estilo}>
      <div className="libro" ref={caja} />

      {barra && (
        <header className="barra-lector">
          <button className="icono-btn" onClick={onSalir} aria-label="Volver a la biblioteca"><Icon path={mdiArrowLeft} /></button>
          <span className="titulo-lector">{titulo}</span>
          <button className="icono-btn" onClick={() => setPanel('indice')} aria-label="Índice"><Icon path={mdiTableOfContents} /></button>
          <button className="icono-btn" onClick={() => setPanel('subrayados')} aria-label="Subrayados y notas"><Icon path={mdiMarker} /></button>
          <select value={tema} onChange={e => setTema(e.target.value as Tema)} aria-label="Tema">
            {Object.entries(TEMAS).map(([k, t]) => <option key={k} value={k}>{t.nombre}</option>)}
          </select>
        </header>
      )}

      <footer className="pie-lector">
        <span>{ubicacion?.tocItem?.label ?? ''}</span>
        <span>{porcentaje}%</span>
      </footer>

      {error && <p className="aviso error">{error}</p>}

      {seleccion && (
        <div className="hoja-inferior colores" role="toolbar" aria-label="Subrayar">
          {COLORES.map(c => (
            <button key={c.valor} className="color" style={{ background: c.valor }} onClick={() => subrayar(c.valor)}
              aria-label={`Subrayar en ${c.nombre.toLowerCase()}`} />
          ))}
        </div>
      )}

      {activo && (
        <div className="hoja-inferior">
          <blockquote style={{ borderColor: activo.color }}>{activo.texto}</blockquote>
          <div className="colores">
            {COLORES.map(c => (
              <button key={c.valor} className={`color${c.valor === activo.color ? ' elegido' : ''}`} style={{ background: c.valor }}
                onClick={() => cambiar(activo, { color: c.valor })} aria-label={c.nombre} />
            ))}
          </div>
          <Nota key={activo.id} inicial={activo.nota} onGuardar={nota => cambiar(activo, { nota })} />
          <div className="acciones">
            <button className="btn peligro" onClick={() => cambiar(activo, { borrado: true })}>Borrar subrayado</button>
            <button className="btn" onClick={() => setActivo(null)}>Cerrar</button>
          </div>
        </div>
      )}

      {panel && (
        <div className="panel" onClick={() => setPanel(null)}>
          <div className="panel-contenido" onClick={e => e.stopPropagation()}>
            <header>
              <h2>{panel === 'indice' ? 'Índice' : 'Subrayados y notas'}</h2>
              <button className="icono-btn" onClick={() => setPanel(null)} aria-label="Cerrar"><Icon path={mdiClose} /></button>
            </header>
            {panel === 'indice' ? (
              <ul>
                {indice.map((e, i) => (
                  <li key={i} style={{ paddingLeft: e.nivel * 16 }}>
                    <button className="enlace" onClick={() => { vista.current?.goTo(e.href); setPanel(null) }}>{e.label}</button>
                  </li>
                ))}
              </ul>
            ) : subrayados.length === 0 ? (
              <p className="vacio">Selecciona texto en el libro para subrayarlo.</p>
            ) : (
              <ul>
                {subrayados.map(s => (
                  <li key={s.id} className="subrayado" style={{ borderColor: s.color }}>
                    <button className="enlace" onClick={() => { vista.current?.goTo(s.cfi); setActivo(s); setPanel(null) }}>{s.texto}</button>
                    {s.nota && <p className="nota">{s.nota}</p>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function Nota({ inicial, onGuardar }: { inicial: string; onGuardar: (n: string) => void }) {
  const [texto, setTexto] = useState(inicial)
  return (
    <div className="nota-editor">
      <textarea value={texto} onChange={e => setTexto(e.target.value)} placeholder="Escribe una nota…" rows={3} />
      <button className="btn" disabled={texto === inicial} onClick={() => onGuardar(texto)}>Guardar nota</button>
    </div>
  )
}
