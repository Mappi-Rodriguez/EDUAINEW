import { useEffect, useState } from 'react'
import { CheckCircle2, FileText, Search, MessageCircle, LoaderCircle } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { CLASES_EDUAI } from '../data/clases'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { textoPlanoEnriquecido } from '../lib/contenidoEnriquecido'
import { relacionUnica } from '../lib/supabaseRelations'
import { gradeRequestChanged, gradeRequestNeedsReview, useGradeRequests } from '../hooks/useGradeRequests'

interface AssignmentSubmission {
  id: string
  status: string
  submitted_at: string | null
  content: string | null
  document_id: string | null
  assignments: { title: string; courses: { name: string } | { name: string }[] | null } | { title: string; courses: { name: string } | { name: string }[] | null }[] | null
}

interface ClassSubmission {
  content_id: string
  responded_at: string
  response_text: string | null
  response_name: string | null
  class_contents: { title: string; class_grade: string; class_section: string } | { title: string; class_grade: string; class_section: string }[] | null
}

interface Entrega {
  id: string
  titulo: string
  curso: string
  fecha: string | null
  estado: 'submitted' | 'marked' | 'graded' | 'late' | 'response'
  respuesta: string | null
  archivo: string | null
  href: string
}

export default function EntregasEstudiante() {
  const { user } = useAuth()
  const { t, i18n } = useTranslation()
  const { requests: notasSolicitadas, error: errorNotas } = useGradeRequests(user?.id, user?.rol)
  const [entregas, setEntregas] = useState<Entrega[]>([])
  const [cargando, setCargando] = useState(true)
  const [errores, setErrores] = useState<string[]>([])
  const [busqueda, setBusqueda] = useState('')
  const [solicitadas, setSolicitadas] = useState<Set<string>>(new Set())
  const [solicitando, setSolicitando] = useState<string | null>(null)
  const [errorSolicitud, setErrorSolicitud] = useState('')

  useEffect(() => {
    let cancelado = false
    const cargar = async () => {
      if (!user || user.rol !== 'student') return
      setEntregas([])
      setCargando(true)
      setErrores([])
      if (!isSupabaseConfigured) {
        setErrores([t('student_submissions.unavailable')])
        setCargando(false)
        return
      }

      const [asignaciones, respuestas, solicitudes] = await Promise.all([
        supabase.from('submissions')
          .select('id,status,submitted_at,content,document_id,assignments(title,courses(name))')
          .eq('student_id', user.id)
          .in('status', ['submitted', 'graded', 'late']),
        supabase.from('class_content_activity')
          .select('content_id,responded_at,response_text,response_name,class_contents(title,class_grade,class_section)')
          .eq('student_id', user.id)
          .not('responded_at', 'is', null),
        supabase.from('grade_requests').select('source,target_id').eq('student_id', user.id),
      ])
      if (cancelado) return

      const fallos: string[] = []
      if (solicitudes.error) {
        setErrorSolicitud(t('student_submissions.request_setup'))
        setSolicitadas(new Set())
      } else {
        setErrorSolicitud('')
        setSolicitadas(new Set((solicitudes.data || []).map((request) => `${request.source}:${request.target_id}`)))
      }
      const resultados: Entrega[] = []
      if (asignaciones.error) {
        console.error('No se pudieron cargar las entregas de tareas:', asignaciones.error)
        fallos.push(t('student_submissions.assignment_error'))
      } else {
        for (const entrega of (asignaciones.data || []) as AssignmentSubmission[]) {
          if (entrega.status !== 'submitted' && entrega.status !== 'graded' && entrega.status !== 'late') continue
          const actividad = relacionUnica(entrega.assignments)
          resultados.push({
            id: `assignment:${entrega.id}`,
            titulo: actividad?.title || t('student_submissions.unavailable_title'),
            curso: relacionUnica(actividad?.courses ?? null)?.name || '',
            fecha: entrega.submitted_at,
            estado: entrega.status === 'submitted' && !entrega.content && !entrega.document_id ? 'marked' : entrega.status,
            respuesta: entrega.content,
            archivo: entrega.document_id ? t('student_submissions.attached_document') : null,
            href: '/actividades',
          })
        }
      }
      if (respuestas.error) {
        console.error('No se pudieron cargar las respuestas de clase:', respuestas.error)
        fallos.push(t('student_submissions.class_error'))
      } else {
        for (const respuesta of (respuestas.data || []) as ClassSubmission[]) {
          const contenido = relacionUnica(respuesta.class_contents)
          const clase = CLASES_EDUAI.find((item) =>
            item.grado === contenido?.class_grade && item.seccion === contenido?.class_section
          )
          resultados.push({
            id: `content:${respuesta.content_id}`,
            titulo: contenido?.title || t('student_submissions.unavailable_title'),
            curso: clase?.materia || contenido?.class_section || '',
            fecha: respuesta.responded_at,
            estado: 'response',
            respuesta: respuesta.response_text,
            archivo: respuesta.response_name,
            href: clase ? `/clases/${clase.id}` : '/clases',
          })
        }
      }
      resultados.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))
      setEntregas(resultados)
      setErrores(fallos)
      setCargando(false)
    }
    void cargar()
    return () => { cancelado = true }
  }, [user?.id, user?.rol, t])

  const filtradas = entregas.filter((entrega) =>
    `${entrega.titulo} ${entrega.curso}`.toLocaleLowerCase().includes(busqueda.trim().toLocaleLowerCase())
  )
  const solicitarNota = async (entrega: Entrega) => {
    if (solicitando || solicitadas.has(entrega.id)) return
    setSolicitando(entrega.id)
    setErrorSolicitud('')
    const [source, targetId] = entrega.id.split(':')
    try {
      const { data, error } = await supabase.rpc('request_submission_grade', { p_source: source, p_target_id: targetId })
      if (error) throw new Error(error.message)
      if (typeof data !== 'string') throw new Error(t('student_submissions.request_error'))
      setSolicitadas((previous) => new Set([...previous, entrega.id]))
      gradeRequestChanged()
    } catch (error) {
      setErrorSolicitud(`${t('student_submissions.request_error')} ${error instanceof Error ? error.message : ''}`)
    } finally { setSolicitando(null) }
  }

  return (
    <main className="space-y-5">
      <header className="rounded-3xl bg-gradient-to-r from-eduai-deep to-eduai-primary p-6 text-white shadow-lg sm:p-8">
        <FileText className="mb-3 h-8 w-8" />
        <h1 className="text-2xl font-extrabold sm:text-3xl">{t('student_submissions.title')}</h1>
        <p className="mt-2 text-sm text-blue-100">{t('student_submissions.description')}</p>
      </header>
      {errores.length > 0 && <div role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-900/20 dark:text-amber-100">{errores.map((error) => <p key={error}>{error}</p>)}</div>}
      {errorSolicitud && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-900/20 dark:text-amber-100">{errorSolicitud}</p>}
      {errorNotas && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-900/20 dark:text-amber-100">{t('grade_requests.load_error', { error: errorNotas })}</p>}
      <label className="relative block">
        <span className="sr-only">{t('student_submissions.search')}</span>
        <Search className="absolute left-4 top-3.5 h-4 w-4 text-gray-400" />
        <input type="search" value={busqueda} onChange={(event) => setBusqueda(event.target.value)} placeholder={t('student_submissions.search')} className="w-full rounded-xl border border-gray-200 bg-white py-3 pl-11 pr-4 text-sm dark:border-gray-700 dark:bg-eduai-surface dark:text-white" />
      </label>
      {cargando ? <p role="status" className="text-sm text-gray-500">{t('student_submissions.loading')}</p> : filtradas.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-blue-200 bg-white p-8 text-center dark:border-gray-700 dark:bg-eduai-surface">
          <p className="font-bold text-eduai-deep dark:text-white">{errores.length ? t('student_submissions.incomplete') : busqueda ? t('student_submissions.no_results') : t('student_submissions.empty')}</p>
          <Link to="/actividades" className="mt-3 inline-block text-sm font-semibold text-eduai-primary hover:underline">{t('student_submissions.activities_link')}</Link>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtradas.map((entrega) => (
            <article key={entrega.id} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
              <div className="flex items-start gap-3">
                <span className="rounded-xl bg-emerald-50 p-2 text-emerald-600 dark:bg-emerald-900/20"><CheckCircle2 className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1">
                  <h2 className="break-words font-bold text-eduai-deep dark:text-white">{textoPlanoEnriquecido(entrega.titulo)}</h2>
                  {entrega.curso && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{entrega.curso}</p>}
                </div>
                <span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-900/30 dark:text-blue-200">{t(`student_submissions.status_${entrega.estado}`)}</span>
              </div>
              <p className="mt-4 text-xs text-gray-500 dark:text-gray-400">{entrega.fecha ? t('student_submissions.date', { date: new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(entrega.fecha)) }) : t('student_submissions.no_date')}</p>
              {entrega.respuesta && <p className="mt-3 whitespace-pre-wrap break-words rounded-xl bg-gray-50 p-3 text-sm text-gray-700 dark:bg-gray-800 dark:text-gray-200">{textoPlanoEnriquecido(entrega.respuesta)}</p>}
              {entrega.archivo && <p className="mt-3 break-words text-sm text-gray-600 dark:text-gray-300"><FileText className="mr-1 inline h-4 w-4" />{entrega.archivo}</p>}
              {notasSolicitadas.filter(nota => `${nota.source}:${nota.target_id}` === entrega.id && nota.score !== null).map(nota =>
                <p key={entrega.id} className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-200">
                  {t('grade_requests.your_grade', { score: nota.score })}
                  {gradeRequestNeedsReview(nota) && <span className="ml-2 font-normal">{t('grade_requests.previous_grade')}</span>}
                </p>)}
              <Link to={entrega.href} className="mt-4 inline-block text-sm font-semibold text-eduai-primary hover:underline">{t('student_submissions.open_source')}</Link>
              {entrega.estado !== 'graded' && <button type="button" onClick={() => void solicitarNota(entrega)} disabled={solicitando !== null || solicitadas.has(entrega.id)}
                className="mt-4 flex items-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-xs font-bold text-violet-700 disabled:opacity-60 dark:border-violet-800 dark:bg-violet-900/20 dark:text-violet-200">
                {solicitando === entrega.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <MessageCircle className="h-4 w-4" />}
                {t(solicitadas.has(entrega.id) ? 'student_submissions.grade_requested' : 'student_submissions.request_grade')}
              </button>}
            </article>
          ))}
        </div>
      )}
    </main>
  )
}
