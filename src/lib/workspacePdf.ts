import { degrees, PDFDocument } from 'pdf-lib'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { dibujarAnotaciones, type AnotacionWorkspace } from './workspaceAnnotations'

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

interface DocumentoOriginal {
  nombre: string
  ruta: string
  contenido: ArrayBuffer
}

export async function crearPdfWorkspace(
  titulo: string,
  instrucciones: string,
  respuestas: string,
  originales: DocumentoOriginal[],
  etiquetas: { instructions: string; answers: string },
  anotaciones: AnotacionWorkspace[] = [],
): Promise<Uint8Array> {
  const documento = await PDFDocument.create()
  for (const original of originales) {
    let archivo: PDFDocument
    try {
      archivo = await PDFDocument.load(original.contenido)
    } catch (error) {
      throw new Error(`${original.nombre}: ${error instanceof Error ? error.message : 'PDF inválido'}`)
    }
    const paginas = await documento.copyPages(archivo, archivo.getPageIndices())
    const notas = anotaciones.filter(nota => nota.file === original.ruta && nota.text.trim())
    if (notas.some(nota => nota.page > paginas.length)) throw new Error(`${original.nombre}: página de respuesta inválida.`)
    if (notas.length) {
      const cargando = pdfjs.getDocument({ data: new Uint8Array(original.contenido.slice(0)) })
      try {
        const pdf = await cargando.promise
        for (const paginaNumero of new Set(notas.map(nota => nota.page))) {
          const paginaPdf = await pdf.getPage(paginaNumero)
          const viewport = paginaPdf.getViewport({ scale: 1.5 })
          const overlay = document.createElement('canvas')
          overlay.width = Math.ceil(viewport.width)
          overlay.height = Math.ceil(viewport.height)
          const contexto = overlay.getContext('2d')
          if (!contexto) throw new Error('No se pudo dibujar la respuesta.')
          dibujarAnotaciones(contexto, overlay.width, overlay.height, notas.filter(nota => nota.page === paginaNumero))
          const blob = await new Promise<Blob>((resolve, reject) =>
            overlay.toBlob(resultado => resultado ? resolve(resultado) : reject(new Error('No se pudo generar la respuesta.')), 'image/png'))
          const imagen = await documento.embedPng(await blob.arrayBuffer())
          const [x, y] = viewport.convertToPdfPoint(0, viewport.height)
          const [rightX, rightY] = viewport.convertToPdfPoint(viewport.width, viewport.height)
          const [topX, topY] = viewport.convertToPdfPoint(0, 0)
          paginas[paginaNumero - 1].drawImage(imagen, {
            x, y,
            width: Math.hypot(rightX - x, rightY - y),
            height: Math.hypot(topX - x, topY - y),
            rotate: degrees(Math.atan2(rightY - y, rightX - x) * 180 / Math.PI),
          })
        }
      } finally {
        await cargando.destroy()
      }
    }
    paginas.forEach((pagina) => documento.addPage(pagina))
  }
  if (anotaciones.some(nota => nota.text.trim() && !originales.some(original => original.ruta === nota.file))) {
    throw new Error('Una respuesta corresponde a un PDF que ya no está disponible.')
  }

  const canvas = document.createElement('canvas')
  canvas.width = 1240
  canvas.height = 1754
  const contexto = canvas.getContext('2d')
  if (!contexto) throw new Error('No se pudo crear el documento PDF.')
  const margen = 85
  const alturaLinea = 48
  let posicionY = 0

  const iniciarPagina = () => {
    contexto.fillStyle = '#ffffff'
    contexto.fillRect(0, 0, canvas.width, canvas.height)
    contexto.fillStyle = '#152c58'
    contexto.font = 'bold 34px sans-serif'
    contexto.fillText('EDUAI Workspace', margen, 90)
    contexto.fillStyle = '#202938'
    contexto.font = '30px sans-serif'
    posicionY = 155
  }
  const agregarPagina = async () => {
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((resultado) => resultado ? resolve(resultado) : reject(new Error('No se pudo generar una página PDF.')), 'image/png')
    })
    const imagen = await documento.embedPng(await blob.arrayBuffer())
    const pagina = documento.addPage([595.28, 841.89])
    pagina.drawImage(imagen, { x: 0, y: 0, width: pagina.getWidth(), height: pagina.getHeight() })
  }
  const escribirLinea = async (linea: string) => {
    if (posicionY > canvas.height - margen) {
      await agregarPagina()
      iniciarPagina()
    }
    contexto.fillText(linea, margen, posicionY)
    posicionY += alturaLinea
  }
  const escribirTexto = async (texto: string) => {
    for (const parrafo of texto.replace(/\r\n?/g, '\n').split('\n')) {
      let linea = ''
      for (const caracter of parrafo) {
        const siguiente = linea + caracter
        if (linea && contexto.measureText(siguiente).width > canvas.width - 2 * margen) {
          await escribirLinea(linea)
          linea = caracter
        } else {
          linea = siguiente
        }
      }
      await escribirLinea(linea)
    }
  }

  iniciarPagina()
  await escribirTexto(titulo)
  await escribirLinea('')
  if (instrucciones.trim()) {
    await escribirTexto(`${etiquetas.instructions}\n${instrucciones}`)
    await escribirLinea('')
  }
  await escribirTexto(`${etiquetas.answers}\n${respuestas}`)
  await agregarPagina()
  return documento.save()
}
