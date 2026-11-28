import { useEffect, useState } from 'react'
import { ClipboardCheck, Download } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { gradeRequestChanged, gradeRequestNeedsReview, useGradeRequests, type GradeRequest } from '../hooks/useGradeRequests'
import { supabase } from '../lib/supabase'
import { textoPlanoEnriquecido } from '../lib/contenidoEnriquecido'

function Solicitud({ solicitud }: { solicitud: GradeRequest }) {
  const { t } = useTranslation()
  const [nota, setNota] = useState(solicitud.score === null ? '' : String(solicitud.score))
  const [ocupado, setOcupado] = useState(false)
  const [mensaje, setMensaje] = useState('')
  useEffect(() => setNota(solicitud.score === null ? '' : String(solicitud.score)), [solicitud.score])

  async function guardar(event: React.FormEvent) {
    event.preventDefault()
    const puntaje = Number(nota)
    if (!nota.trim() || !Number.isInteger(puntaje) || puntaje < 0 || puntaje > 20) {
      setMensaje(t('grade_requests.invalid_score'))
      return
    }
    setOcupado(true)
    setMensaje('')
    try {
      const { error } = await supabase.rpc('grade_requested_submission', {
        p_student_id: solicitud.student_id, p_source: solicitud.source,
        p_target_id: solicitud.target_id, p_score: puntaje,
      })
      if (error) throw new Error(error.message)
      setMensaje(t('grade_requests.saved'))
      gradeRequestChanged()
    } catch (error) {
      setMensaje(t('grade_requests.save_error', { error: error instanceof Error ? error.message : String(error) }))
    } finally { setOcupado(false) }
  }

  async function descargar() {
    if (!solicitud.response_path || !solicitud.response_name) return
    setMensaje('')
    try {
      const { data, error } = await supabase.storage.from('class-submissions').download(solicitud.response_path)
      if (error) throw new Error(error.message)
      const url = URL.createObjectURL(data)
      const enlace = document.createElement('a')
      enlace.href = url
      enlace.download = solicitud.response_name
      enlace.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      setMensaje(t('grade_requests.file_error', { error: error instanceof Error ? error.message : String(error) }))
    }
  }

  return <article className="rounded-2xl border border-violet-100 p-4 dark:border-gray-700">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><h3 className="font-bold text-eduai-deep dark:text-white">{solicitud.student_name}</h3>
        <p className="text-sm text-gray-600 dark:text-gray-300">{textoPlanoEnriquecido(solicitud.title)}</p>
        <p className="text-xs text-gray-500">{[solicitud.class_grade, solicitud.class_section].filter(Boolean).join(' · ')}</p></div>
      <span className={`rounded-full px-3 py-1 text-xs font-bold ${gradeRequestNeedsReview(solicitud) ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
        {solicitud.score === null ? t('grade_requests.pending') : gradeRequestNeedsReview(solicitud) ? t('grade_requests.resubmitted') : t('grade_requests.your_grade', { score: solicitud.score })}
      </span>
    </div>
    {solicitud.response_text && <p className="mt-3 whitespace-pre-wrap break-words rounded-xl bg-gray-50 p-3 text-sm text-gray-700 dark:bg-gray-800 dark:text-gray-200">{textoPlanoEnriquecido(solicitud.response_text)}</p>}
    {solicitud.response_name && (solicitud.response_path
      ? <button type="button" onClick={() => void descargar()} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-eduai-primary"><Download className="h-4 w-4" />{solicitud.response_name}</button>
      : <p className="mt-3 text-xs text-gray-500">{t('grade_requests.assignment_file', { name: solicitud.response_name })}</p>)}
    <form onSubmit={event => void guardar(event)} className="mt-4 flex flex-wrap items-end gap-3">
      <label className="text-xs font-semibold text-gray-600 dark:text-gray-300">{t('grade_requests.score')}
        <input type="number" min="0" max="20" step="1" required value={nota} onChange={event => setNota(event.target.value)}
          className="mt-1 block w-28 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white" /></label>
      <button disabled={ocupado} type="submit" className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{t(ocupado ? 'grade_requests.saving' : 'grade_requests.save')}</button>
    </form>
    {mensaje && <p role="status" className="mt-2 text-sm text-gray-600 dark:text-gray-300">{mensaje}</p>}
  </article>
}

export default function SolicitudesNota() {
  const { user } = useAuth()
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const { requests, error, loading, refresh } = useGradeRequests(user?.id, user?.rol)
  if (user?.rol !== 'teacher') return null
  const selected = (request: GradeRequest) => params.get('source') === request.source
    && params.get('target') === request.target_id && params.get('student') === request.student_id
  const ordenadas = [...requests].sort((a, b) => Number(selected(b)) - Number(selected(a)) || Number(gradeRequestNeedsReview(b)) - Number(gradeRequestNeedsReview(a)))

  return <section id="solicitudes" className="space-y-4 rounded-2xl border border-violet-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
    <h2 className="flex items-center gap-2 text-lg font-bold text-eduai-deep dark:text-white"><ClipboardCheck className="h-5 w-5 text-violet-600" />{t('grade_requests.title')}</h2>
    <p className="text-xs text-gray-500">{t('grade_requests.avoid_duplicate')}</p>
    {loading ? <p role="status" className="text-sm text-gray-500">{t('grade_requests.loading')}</p>
      : error ? <div role="alert" className="text-sm text-red-700 dark:text-red-300"><p>{t('grade_requests.load_error', { error })}</p><button type="button" onClick={refresh} className="mt-2 underline">{t('grade_requests.retry')}</button></div>
        : ordenadas.length ? <div className="grid gap-3 lg:grid-cols-2">{ordenadas.map(request =>
          <Solicitud key={`${request.student_id}:${request.source}:${request.target_id}`} solicitud={request} />)}</div>
          : <p className="text-sm text-gray-500">{t('grade_requests.empty')}</p>}
  </section>
}
