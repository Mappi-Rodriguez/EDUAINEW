import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Award, BookOpen, Bot, CalendarDays, Clock, LoaderCircle, Send, Trash2, User } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { cargarMaterialesKora, type MaterialKora } from '../services/MaterialesKora'
import { obtenerRespuestaKora } from '../services/KoraAI'
import { cargarContextoAcademico } from '../services/KoraEstudiante'
import type { ContextoAcademicoEstudiante } from '../services/KoraEstudiante'
import { useCalendarEvents } from '../contexts/CalendarEventsContext'
import { textoPlanoEnriquecido } from '../lib/contenidoEnriquecido'
import type { KoraMessage } from '../services/KoraAI'

interface MensajePanel extends KoraMessage {
  id: number
}

export default function KoraEstudiantePanel() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { events } = useCalendarEvents()
  const [materiales, setMateriales] = useState<MaterialKora[]>([])
  const [archivosNoDisponibles, setArchivosNoDisponibles] = useState<string[]>([])
  const [fuentesNoDisponibles, setFuentesNoDisponibles] = useState<string[]>([])
  const [cargandoMateriales, setCargandoMateriales] = useState(true)
  const [errorMateriales, setErrorMateriales] = useState('')
  const [mensajes, setMensajes] = useState<MensajePanel[]>([])
  const [pregunta, setPregunta] = useState('')
  const [respondiendo, setRespondiendo] = useState(false)
  const [contextoAcademico, setContextoAcademico] = useState<ContextoAcademicoEstudiante | null>(null)
  const [errorContexto, setErrorContexto] = useState('')
  const mensajesFinalRef = useRef<HTMLDivElement>(null)

  // Contexto académico del estudiante (notas y horario) para especializar a Kora.
  useEffect(() => {
    let cancelado = false

    const cargarContexto = async () => {
      if (!user?.id || user.rol !== 'student') return
      try {
        const contexto = await cargarContextoAcademico(user.id, user.grado)
        if (!cancelado) setContextoAcademico(contexto)
      } catch (error) {
        console.error('No se pudo cargar el contexto académico del estudiante:', error)
        if (!cancelado) setErrorContexto(error instanceof Error ? error.message : t('assistant.study_recommendations_error'))
      }
    }

    void cargarContexto()
    return () => { cancelado = true }
  }, [user?.id, user?.rol, user?.grado, t])

  useEffect(() => {
    let cancelado = false

    const cargar = async () => {
      if (!user?.grado || !user.seccion) {
        setCargandoMateriales(false)
        return
      }

      try {
        const resultado = await cargarMaterialesKora(user.grado, user.seccion)
        if (cancelado) return
        setMateriales(resultado.materiales)
        setArchivosNoDisponibles(resultado.archivosNoDisponibles)
        setFuentesNoDisponibles(resultado.fuentesNoDisponibles)
      } catch (error) {
        if (!cancelado) {
          setErrorMateriales(error instanceof Error ? error.message : t('assistant.material_error'))
        }
      } finally {
        if (!cancelado) setCargandoMateriales(false)
      }
    }

    void cargar()
    return () => { cancelado = true }
  }, [user?.grado, user?.seccion, t])

  useEffect(() => {
    mensajesFinalRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [mensajes, respondiendo])

  const proximaActividad = events.find((evento) => new Date(evento.dueAt).getTime() >= Date.now())
  const promedio = contextoAcademico?.errores.length ? null : contextoAcademico?.promedio ?? null
  const recomendacionEstudio = errorContexto || contextoAcademico?.errores.length
    ? t('assistant.study_recommendations_error')
    : promedio === null
      ? t('assistant.study_recommendation_no_grades')
      : promedio < 11
        ? t('assistant.study_recommendation_support', { average: promedio })
        : promedio < 14
          ? t('assistant.study_recommendation_practice', { average: promedio })
          : t('assistant.study_recommendation_maintain', { average: promedio })

  const enviarTexto = async (texto: string) => {
    if (!texto || respondiendo || cargandoMateriales || errorMateriales) return

    const mensajeUsuario: MensajePanel = { id: Date.now(), role: 'user', content: texto }
    setMensajes((anteriores) => [...anteriores, mensajeUsuario])
    setPregunta('')
    setRespondiendo(true)

    try {
      const historial = mensajes.slice(-10).map(({ role, content }) => ({ role, content }))
      const respuesta = await obtenerRespuestaKora(texto, {
        salon: 'Aula virtual EDUAI',
        curso: 'Tutoría de aprendizaje',
        rol: 'student',
        materialesClase: materiales,
      }, historial)

      setMensajes((anteriores) => [
        ...anteriores,
        { id: Date.now() + 1, role: 'assistant', content: respuesta },
      ])
    } catch (error) {
      console.error('No se pudo responder desde el panel de Kora:', error)
      setMensajes((anteriores) => [
        ...anteriores,
        { id: Date.now() + 1, role: 'assistant', content: t('assistant.connection_error') },
      ])
    } finally {
      setRespondiendo(false)
    }
  }

  const enviarPregunta = async (event: React.FormEvent) => {
    event.preventDefault()
    await enviarTexto(pregunta.trim())
  }

  const preguntasRapidas = [
    { icono: Award, texto: t('assistant.quick_grades') },
    { icono: CalendarDays, texto: t('assistant.quick_schedule') },
    { icono: Bot, texto: t('assistant.quick_improve') },
  ]

  return (
    <section className="overflow-hidden rounded-2xl border border-indigo-100 bg-white shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
      <header className="flex items-center justify-between gap-3 bg-gradient-to-r from-eduai-deep to-eduai-primary p-4 text-white">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15">
            <Bot className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-sm font-bold sm:text-base">{t('assistant.student_panel_title')}</h2>
            <p className="text-xs text-blue-100 sm:text-sm">{t('assistant.student_panel_description')}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
        {mensajes.length > 0 && (
          <button type="button" disabled={respondiendo} onClick={() => { setMensajes([]); setPregunta('') }} aria-label={t('assistant.clear_panel')} title={t('assistant.clear_panel')} className="rounded-lg p-2 text-white hover:bg-white/10 disabled:opacity-50">
            <Trash2 className="h-4 w-4" />
          </button>
        )}
        <Link
          to="/asistente-kora"
          className="hidden rounded-lg border border-white/40 px-3 py-2 text-sm font-semibold transition hover:bg-white/10 sm:inline-flex"
        >
          {t('assistant.open_full_assistant')}
        </Link>
        </div>
      </header>

      <div className="border-b border-gray-100 px-4 py-2 text-sm dark:border-gray-700">
        {cargandoMateriales ? (
          <p className="flex items-center gap-2 text-gray-500 dark:text-gray-300">
            <LoaderCircle className="h-4 w-4 animate-spin" />
            {t('assistant.loading_class_materials')}
          </p>
        ) : errorMateriales ? (
          <p role="alert" className="text-amber-700 dark:text-amber-300">
            {t('assistant.class_material_load_error', { error: errorMateriales })}
          </p>
        ) : (
          <div className="space-y-1 text-gray-600 dark:text-gray-300">
            {(!user?.grado || !user.seccion) && <p>{t('assistant.no_class')}</p>}
            {archivosNoDisponibles.length > 0 && (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                {t('assistant.unavailable_class_files', { files: archivosNoDisponibles.join(', ') })}
              </p>
            )}
            {fuentesNoDisponibles.length > 0 && (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                {t('assistant.unavailable_class_sources', { sources: fuentesNoDisponibles.join(', ') })}
              </p>
            )}
          </div>
        )}
      </div>

      <section aria-labelledby="kora-study-recommendations" className="border-b border-gray-100 bg-slate-50/70 p-4 dark:border-gray-700 dark:bg-eduai-deep/15">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 id="kora-study-recommendations" className="text-sm font-bold text-eduai-deep dark:text-white">
            {t('assistant.study_recommendations')}
          </h3>
          <Link to="/asistente-kora" className="inline-flex items-center gap-1 text-xs font-semibold text-eduai-primary hover:underline">
            {t('assistant.open_full_assistant')} <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {proximaActividad ? (
            <Link to={proximaActividad.href} className="flex min-w-0 items-center gap-3 rounded-xl border border-blue-100 bg-white p-3 transition hover:border-eduai-primary/40 hover:shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
              <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-blue-50 text-eduai-primary dark:bg-blue-900/30">
                {proximaActividad.source === 'class_content' ? <BookOpen className="h-4 w-4" /> : <Clock className="h-4 w-4" />}
              </span>
              <span className="min-w-0">
                <span className="block text-[11px] font-semibold uppercase text-gray-400">{t('student_home.next_activity')}</span>
                <span className="block truncate text-xs font-bold text-gray-800 dark:text-white">{textoPlanoEnriquecido(proximaActividad.title)}</span>
                {proximaActividad.courseName && <span className="block truncate text-[11px] text-gray-500">{proximaActividad.courseName}</span>}
              </span>
            </Link>
          ) : (
            <Link to="/actividades" className="flex min-w-0 items-center gap-3 rounded-xl border border-blue-100 bg-white p-3 transition hover:border-eduai-primary/40 hover:shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
              <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-blue-50 text-eduai-primary dark:bg-blue-900/30"><Clock className="h-4 w-4" /></span>
              <span className="text-xs text-gray-600 dark:text-gray-300">{t('assistant.no_upcoming_study_activity')}</span>
            </Link>
          )}
          <div className="flex min-w-0 items-center gap-3 rounded-xl border border-indigo-100 bg-white p-3 dark:border-gray-700 dark:bg-eduai-surface">
            <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-300"><Award className="h-4 w-4" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[11px] font-semibold uppercase text-gray-400">{t('assistant.study_recommendation_title')}</span>
              <span className="block text-xs leading-relaxed text-gray-700 dark:text-gray-200">{recomendacionEstudio}</span>
            </span>
            <Link to={promedio === null ? '/materiales' : '/mis-calificaciones'} aria-label={t(promedio === null ? 'student_home.library_link' : 'student_home.progress_link')} className="rounded-lg p-2 text-eduai-primary hover:bg-blue-50 dark:hover:bg-blue-900/20">
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
        {contextoAcademico && contextoAcademico.clases.length > 0 && (
          <Link to="/horario" className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-eduai-primary hover:underline">
            {t('assistant.review_classes', { count: contextoAcademico.clases.length })}
            <ArrowRight className="h-3 w-3" />
          </Link>
        )}
      </section>

      <div className="max-h-52 min-h-28 space-y-2 overflow-y-auto p-4" aria-live="polite">
        {mensajes.length === 0 ? (
          <div className="flex items-start gap-3">
            <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-eduai-primary">
              <Bot className="h-4 w-4 text-white" />
            </span>
            <p className="rounded-2xl rounded-bl-md bg-gray-100 px-3 py-2.5 text-xs leading-relaxed text-gray-700 dark:bg-eduai-deep/30 dark:text-gray-100">
              {t('assistant.student_welcome')}
            </p>
          </div>
        ) : mensajes.map((mensaje) => (
          <div key={mensaje.id} className={`flex items-start gap-3 ${mensaje.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {mensaje.role === 'assistant' && (
              <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-eduai-primary">
                <Bot className="h-4 w-4 text-white" />
              </span>
            )}
            <p className={`max-w-[85%] whitespace-pre-line rounded-2xl px-3 py-2.5 text-xs leading-relaxed sm:text-sm ${
              mensaje.role === 'user'
                ? 'rounded-br-md bg-eduai-primary text-white'
                : 'rounded-bl-md bg-gray-100 text-gray-700 dark:bg-eduai-deep/30 dark:text-gray-100'
            }`}>
              {mensaje.content}
            </p>
            {mensaje.role === 'user' && (
              <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-eduai-lavender">
                <User className="h-4 w-4 text-white" />
              </span>
            )}
          </div>
        ))}
        {respondiendo && (
          <p className="ml-11 animate-pulse text-sm text-gray-500 dark:text-gray-300">
            {t('assistant.thinking')}
          </p>
        )}
        <div ref={mensajesFinalRef} />
      </div>

      <div className="flex flex-wrap gap-1.5 border-t border-gray-100 px-3 pt-2 dark:border-gray-700">
        {preguntasRapidas.map(({ icono: Icono, texto }) => (
          <button
            key={texto}
            type="button"
            onClick={() => void enviarTexto(texto)}
            disabled={cargandoMateriales || Boolean(errorMateriales) || respondiendo}
            className="inline-flex items-center gap-1 rounded-full border border-eduai-primary/30 bg-eduai-light/60 px-2.5 py-1 text-[11px] font-semibold text-eduai-primary transition hover:bg-eduai-light disabled:cursor-not-allowed disabled:opacity-50 dark:border-eduai-primary/40 dark:bg-eduai-deep/30 dark:text-blue-200"
          >
            <Icono className="h-3 w-3" />
            {texto}
          </button>
        ))}
      </div>

      <form onSubmit={(event) => void enviarPregunta(event)} className="flex gap-2 p-3 pt-2">
        <input
          value={pregunta}
          onChange={(event) => setPregunta(event.target.value)}
          disabled={cargandoMateriales || Boolean(errorMateriales) || respondiendo}
          placeholder={t('assistant.student_panel_placeholder')}
          aria-label={t('assistant.student_panel_placeholder')}
          className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-800 outline-none transition focus:border-eduai-primary focus:ring-2 focus:ring-eduai-primary/20 disabled:opacity-60 dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-white"
        />
        <button
          type="submit"
          disabled={!pregunta.trim() || cargandoMateriales || Boolean(errorMateriales) || respondiendo}
          aria-label={t('assistant.send')}
          className="flex items-center justify-center rounded-lg bg-eduai-primary px-3 text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>

      <div className="px-4 pb-3 sm:hidden">
        <Link to="/asistente-kora" className="text-sm font-semibold text-eduai-primary hover:underline">
          {t('assistant.open_full_assistant')}
        </Link>
      </div>
    </section>
  )
}
