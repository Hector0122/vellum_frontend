// PDF con pdf.js (Mozilla). Este archivo y la librería se cargan solo al abrir un PDF.
// La versión `legacy` funciona también en tablets con un Chrome que ya no se actualiza.
import { getDocument, GlobalWorkerOptions, PDFDataRangeTransport } from 'pdfjs-dist/legacy/build/pdf.mjs'
import trabajador from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import type { Paginas } from './paginas.ts'

GlobalWorkerOptions.workerSrc = trabajador

const LADO_MAX = 3000 // px; suficiente para pellizcar y ver el detalle sin llenar la memoria

export async function abrirPdf(archivo: Blob): Promise<Paginas> {
  // por pedazos, sin cargar el PDF completo en memoria
  const rango = new PDFDataRangeTransport(archivo.size, null)
  rango.requestDataRange = (desde, hasta) => {
    archivo.slice(desde, hasta).arrayBuffer().then(b => rango.onDataRange(desde, new Uint8Array(b)))
  }
  const carga = getDocument({ range: rango, disableAutoFetch: true, disableStream: true, wasmUrl: '/pdfjs/' })
  const pdf = await carga.promise
  const lado = Math.min(LADO_MAX, 1.5 * Math.max(screen.width, screen.height) * devicePixelRatio)

  return {
    total: pdf.numPages,
    sentido: (await pdf.getViewerPreferences().catch(() => null) as { Direction?: string } | null)?.Direction === 'R2L' ? 'rtl'
      : await conTexto() ? 'ltr' : undefined,
    async leer(n) {
      const pagina = await pdf.getPage(n + 1)
      const base = pagina.getViewport({ scale: 1 })
      const viewport = pagina.getViewport({ scale: lado / Math.max(base.width, base.height) })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      await pagina.render({ canvas, viewport }).promise
      pagina.cleanup()
      const b = await new Promise<Blob | null>(ok => canvas.toBlob(ok, 'image/jpeg', 0.92))
      canvas.width = 0 // suelta la memoria ya, sin esperar al recolector
      if (!b) throw new Error('no se pudo dibujar la página')
      return b
    },
    async esAncha(n) {
      const v = (await pdf.getPage(n + 1)).getViewport({ scale: 1 })
      return v.width > v.height
    },
    cerrar: () => { carga.destroy() },
  }

  // un manga escaneado no trae texto; un libro en PDF sí, y ese se lee de izquierda a derecha
  async function conTexto() {
    const n = Math.ceil(pdf.numPages / 2)
    const { items } = await (await pdf.getPage(n)).getTextContent().catch(() => ({ items: [] }))
    return items.reduce((s, i) => s + ('str' in i ? i.str.length : 0), 0) > 400
  }
}
