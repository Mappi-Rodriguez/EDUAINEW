import { useEffect, useRef, useState } from 'react'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { useTranslation } from 'react-i18next'
import { dibujarAnotaciones, type AnotacionWorkspace } from '../lib/workspaceAnnotations'

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

interface Props {
  url: string
  archivo: string
  anotaciones: AnotacionWorkspace[]
  onChange: (anotaciones: AnotacionWorkspace[]) => void
  editable: boolean
}

export default function WorkspacePdfEditor({ url, archivo, anotaciones, onChange, editable }: Props) {
  const { t } = useTranslation()
  const canvas = useRef<HTMLCanvasElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const [pdf, setPdf] = useState<pdfjs.PDFDocumentProxy | null>(null)
  const [dimensiones, setDimensiones] = useState<{ ancho: number; alto: number } | null>(null)
  const [pagina, setPagina] = useState(1)
  const [total, setTotal] = useState(0)
  const [seleccion, setSeleccion] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(true)
  const notasPagina = anotaciones.filter(nota => nota.file === archivo && nota.page === pagina)
  const notasFuera = total > 0 ? anotaciones.filter(nota => nota.file === archivo && nota.page > total) : []

  useEffect(() => { setPagina(1); setSeleccion(null) }, [archivo])
  useEffect(() => {
    let cancelado = false
    const documento = pdfjs.getDocument({ url })
    setPdf(null)
    setDimensiones(null)
    setCargando(true)
    setError('')
    void documento.promise.then(documentoPdf => {
      if (!cancelado) { setPdf(documentoPdf); setTotal(documentoPdf.numPages) }
    }).catch(fallo => {
      if (!cancelado) {
        setError(t('workspace.pdf_error', { error: fallo instanceof Error ? fallo.message : t('workspace.unavailable') }))
        setCargando(false)
      }
    })
    return () => { cancelado = true; void documento.destroy() }
  }, [url, t])
  useEffect(() => {
    if (!pdf) return
    let cancelado = false
    let tarea: ReturnType<pdfjs.PDFPageProxy['render']> | undefined
    setCargando(true)
    setError('')
    void (async () => {
      try {
        const paginaPdf = await pdf.getPage(Math.min(pagina, pdf.numPages))
        if (cancelado || !canvas.current) return
        const viewport = paginaPdf.getViewport({ scale: 1.5 })
        const elemento = canvas.current
        elemento.width = Math.ceil(viewport.width)
        elemento.height = Math.ceil(viewport.height)
        const ctx = elemento.getContext('2d')
        if (!ctx) throw new Error(t('workspace.unavailable'))
        tarea = paginaPdf.render({ canvas: elemento, canvasContext: ctx, viewport })
        await tarea.promise
        if (!cancelado) setDimensiones({ ancho: elemento.width, alto: elemento.height })
      } catch (fallo) {
        if (!cancelado) setError(t('workspace.pdf_error', { error: fallo instanceof Error ? fallo.message : t('workspace.unavailable') }))
      } finally {
        if (!cancelado) setCargando(false)
      }
    })()
    return () => { cancelado = true; tarea?.cancel() }
  }, [pdf, pagina, t])
  useEffect(() => {
    if (!overlay.current || !dimensiones) return
    const ctx = overlay.current.getContext('2d')
    if (!ctx) { setError(t('workspace.unavailable')); return }
    ctx.clearRect(0, 0, dimensiones.ancho, dimensiones.alto)
    dibujarAnotaciones(ctx, dimensiones.ancho, dimensiones.alto,
      editable ? notasPagina.filter(nota => nota.id !== seleccion) : notasPagina, seleccion)
  }, [dimensiones, anotaciones, archivo, pagina, seleccion, editable, t])

  const agregar = (x: number, y: number) => {
    if (!editable || anotaciones.length >= 100) return
    const nota = { id: crypto.randomUUID(), file: archivo, page: pagina, x: Math.max(0, Math.min(x, 0.9)), y: Math.max(0, Math.min(y, 0.9)), text: '' }
    onChange([...anotaciones, nota])
    setSeleccion(nota.id)
  }

  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <div className="flex items-center gap-2">
        <button type="button" disabled={pagina <= 1} onClick={() => { setPagina(pagina - 1); setSeleccion(null) }} className="rounded-lg border px-3 py-1 disabled:opacity-40">{t('workspace.pdf_previous')}</button>
        <span>{t('workspace.pdf_page', { page: pagina, total })}</span>
        <button type="button" disabled={pagina >= total} onClick={() => { setPagina(pagina + 1); setSeleccion(null) }} className="rounded-lg border px-3 py-1 disabled:opacity-40">{t('workspace.pdf_next')}</button>
      </div>
      {editable && <button type="button" disabled={anotaciones.length >= 100} onClick={() => agregar(0.3, 0.4)} className="font-semibold text-indigo-600 underline disabled:opacity-40">{t('workspace.pdf_add_center')}</button>}
    </div>
    <p className="text-xs text-gray-500">{t(editable ? 'workspace.pdf_annotation_hint' : 'workspace.pdf_read_only')}</p>
    {editable && anotaciones.length >= 100 && <p role="status" className="text-xs text-amber-700">{t('workspace.pdf_limit')}</p>}
    {notasFuera.length > 0 && <div role="alert" className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
      <p>{t('workspace.pdf_missing_pages', { count: notasFuera.length })}</p>
      {editable && <button type="button" onClick={() => {
        if (window.confirm(t('workspace.pdf_missing_confirm'))) onChange(anotaciones.filter(nota => nota.file !== archivo || nota.page <= total))
      }} className="mt-2 font-semibold underline">{t('workspace.pdf_remove_missing')}</button>}
    </div>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {cargando && <p role="status" className="text-sm text-gray-500">{t('workspace.loading_document')}</p>}
    <div className="relative overflow-hidden rounded-xl border border-gray-200" style={{ containerType: 'inline-size' }}>
    <canvas ref={canvas} aria-label={t('workspace.document')} className="block w-full" />
    {dimensiones && <canvas ref={overlay} width={dimensiones.ancho} height={dimensiones.alto} aria-hidden="true"
      className={`absolute inset-0 h-full w-full ${editable ? 'cursor-crosshair' : ''}`}
      onClick={event => {
        if (!editable || cargando || error) return
        const rect = event.currentTarget.getBoundingClientRect()
        const x = (event.clientX - rect.left) / rect.width
        const y = (event.clientY - rect.top) / rect.height
        const encontrada = [...notasPagina].reverse().find(nota => x >= nota.x && x <= Math.min(1, nota.x + 0.4) && y >= nota.y && y <= Math.min(1, nota.y + 0.14))
        if (encontrada) setSeleccion(encontrada.id)
        else agregar(x, y)
      }} />}
    {editable && notasPagina.filter(nota => nota.id === seleccion).map(nota => <textarea key={nota.id}
      autoFocus aria-label={t('workspace.pdf_direct_input')} value={nota.text} maxLength={180}
      onBlur={() => setSeleccion(null)}
      onChange={event => onChange(anotaciones.map(item => item.id === nota.id
        ? { ...item, text: event.target.value.replace(/[\r\n]+/g, ' ') } : item))}
      style={{ left: `${nota.x * 100}%`, top: `${nota.y * 100}%`, width: `${Math.min(0.4, 1 - nota.x) * 100}%`, height: `${Math.min(0.14, 1 - nota.y) * 100}%`, fontSize: '2.2cqw', lineHeight: 1.25 }}
      className="absolute resize-none overflow-auto rounded-sm border border-indigo-500 bg-indigo-50/95 p-1 text-blue-900 outline-none" />)}
    </div>
    {notasPagina.length > 0 && <div className="space-y-2">
      {notasPagina.map((nota, index) => <div key={nota.id} className="flex gap-2">
        <button type="button" onClick={() => setSeleccion(nota.id)} aria-label={t('workspace.pdf_answer_number', { number: index + 1 })}
          className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-2 text-left text-sm dark:border-gray-600">
          {nota.text || t('workspace.pdf_answer_number', { number: index + 1 })}
        </button>
        {editable && <button type="button" aria-label={t('workspace.pdf_remove_number', { number: index + 1 })}
          onClick={() => { onChange(anotaciones.filter(item => item.id !== nota.id)); if (seleccion === nota.id) setSeleccion(null) }}
          className="self-end rounded-lg px-2 py-2 text-sm text-red-700 underline">{t('workspace.pdf_remove_answer')}</button>}
      </div>)}
    </div>}
  </div>
}
