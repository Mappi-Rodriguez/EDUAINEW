import mammoth from 'mammoth/mammoth.browser.js'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

export async function extraerTextoDeDocumento(archivo: File): Promise<string> {
  const extension = archivo.name.split('.').pop()?.toLowerCase()

  if (extension === 'pdf') {
    const pdf = await pdfjs.getDocument({ data: await archivo.arrayBuffer() }).promise
    const paginas: string[] = []

    for (let numero = 1; numero <= pdf.numPages; numero += 1) {
      const pagina = await pdf.getPage(numero)
      const contenido = await pagina.getTextContent()
      paginas.push(contenido.items.map((item) => 'str' in item ? item.str : '').join(' '))
    }

    return paginas.join('\n')
  }

  if (extension === 'docx') {
    const resultado = await mammoth.extractRawText({ arrayBuffer: await archivo.arrayBuffer() })
    return resultado.value
  }

  return archivo.text()
}