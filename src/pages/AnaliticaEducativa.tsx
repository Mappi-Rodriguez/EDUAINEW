import './AnaliticaEducativa.css'
import koraAnalitica from '../assets/kora-analitica.png'
import { useEffect, useMemo, useState } from 'react'
import { BarChart3, Brain, ClipboardCheck, Lightbulb, LoaderCircle, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'

interface ActividadAnalitica {
  id: string
  title: string
  class_grade: string
  class_section: string
}

interface ReflexionAnalitica {
  content_id: string
  student_id: string
  comprehension: string
  used_ai: boolean
  ai_purposes: string[]
  learning_takeaway: string
  difficulty: string
  reinforcement_topic: string
  submitted_at: string
}

interface SeguimientoAnalitica {
  content_id: string
  responded_at: string | null
}

interface PerfilAnalitica {
  id: string
  first_name: string
  last_name: string
}

interface RespuestaAnalitica extends ReflexionAnalitica {
  activity_title: string
  class_grade: string
  class_section: string
  student_name: string
}

interface AnalisisEstudiante {
  student_id: string
  student_name: string
  activities_count: number
  comprehension_value: number
  comprehension_label: string
  difficulty_value: number
  difficulty_label: string
  ai_value: number
  reinforcement_value: number
}

const puntajesComprension: Record<string, number> = {
  reexplain: 1,
  some_doubts: 2,
  most: 3,
  very_well: 4,
}

const puntajesDificultad: Record<string, number> = {
  easy: 1,
  intermediate: 2,
  difficult: 3,
}

const errorText = (error: unknown) => {
  if (error instanceof Error) return error.message
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String(error.message)
  }
  return String(error)
}

export default function AnaliticaEducativa() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const [actividades, setActividades] = useState<ActividadAnalitica[]>([])
  const [respuestas, setRespuestas] = useState<RespuestaAnalitica[]>([])
  const [entregasRealizadas, setEntregasRealizadas] = useState<SeguimientoAnalitica[]>([])
  const [actividadSeleccionada, setActividadSeleccionada] = useState('all')
  const [vista, setVista] = useState<'overview' | 'reflections' | 'students'>('overview')
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelado = false

    const cargar = async () => {
      if (user?.rol !== 'teacher') {
        setCargando(false)
        return
      }
      if (!isSupabaseConfigured) {
        setError(t('analytics.supabase_required'))
        setCargando(false)
        return
      }

      setCargando(true)
      setError('')
      try {
        const { data: contenidos, error: errorContenidos } = await supabase
          .from('class_contents')
          .select('id,title,class_grade,class_section')
          .eq('teacher_id', user.id)
          .eq('is_private', false)
          .order('created_at', { ascending: false })

        if (errorContenidos) throw errorContenidos
        const listaActividades = (contenidos || []) as ActividadAnalitica[]
        const ids = listaActividades.map((actividad) => actividad.id)
        if (ids.length === 0) {
          if (!cancelado) {
            setActividades([])
            setRespuestas([])
            setEntregasRealizadas([])
          }
          return
        }

        const [reflexionesResult, entregasResult] = await Promise.all([
          supabase
            .from('class_content_reflections')
            .select('content_id,student_id,comprehension,used_ai,ai_purposes,learning_takeaway,difficulty,reinforcement_topic,submitted_at')
            .in('content_id', ids),
          supabase
            .from('class_content_activity')
            .select('content_id,responded_at')
            .in('content_id', ids)
            .not('responded_at', 'is', null),
        ])

        if (reflexionesResult.error) throw reflexionesResult.error
        if (entregasResult.error) throw entregasResult.error

        const reflexiones = (reflexionesResult.data || []) as ReflexionAnalitica[]
        const idsAlumnos = [...new Set(reflexiones.map((reflexion) => reflexion.student_id))]
        let perfiles: PerfilAnalitica[] = []
        if (idsAlumnos.length > 0) {
          const { data, error: errorPerfiles } = await supabase
            .from('profiles')
            .select('id,first_name,last_name')
            .in('id', idsAlumnos)
          if (errorPerfiles) throw errorPerfiles
          perfiles = (data || []) as PerfilAnalitica[]
        }

        if (cancelado) return

        const actividadesPorId = new Map(listaActividades.map((actividad) => [actividad.id, actividad]))
        const perfilesPorId = new Map(perfiles.map((perfil) => [perfil.id, perfil]))
        setActividades(listaActividades)
        setRespuestas(reflexiones.map((reflexion) => {
          const actividad = actividadesPorId.get(reflexion.content_id)
          const perfil = perfilesPorId.get(reflexion.student_id)
          return {
            ...reflexion,
            activity_title: actividad?.title || t('analytics.unknown_activity'),
            class_grade: actividad?.class_grade || '',
            class_section: actividad?.class_section || '',
            student_name: perfil
              ? `${perfil.first_name} ${perfil.last_name}`.trim()
              : t('analytics.unknown_student'),
          }
        }))
        setEntregasRealizadas((entregasResult.data || []) as SeguimientoAnalitica[])
      } catch (caught) {
        if (!cancelado) {
          console.error('No se pudo cargar Analítica Educativa:', caught)
          const errorCode = typeof caught === 'object' && caught !== null && 'code' in caught
            ? String(caught.code)
            : ''
          setError(errorCode === 'PGRST202' || errorCode === 'PGRST205'
            ? t('analytics.schema_missing')
            : t('analytics.load_error', { error: errorText(caught) }))
          setActividades([])
          setRespuestas([])
          setEntregasRealizadas([])
        }
      } finally {
        if (!cancelado) setCargando(false)
      }
    }

    void cargar()
    return () => { cancelado = true }
  }, [user, t])

  const respuestasFiltradas = useMemo(
    () => actividadSeleccionada === 'all'
      ? respuestas
      : respuestas.filter((respuesta) => respuesta.content_id === actividadSeleccionada),
    [actividadSeleccionada, respuestas],
  )

  const entregasFiltradas = useMemo(
    () => actividadSeleccionada === 'all'
      ? entregasRealizadas
      : entregasRealizadas.filter((entrega) => entrega.content_id === actividadSeleccionada),
    [actividadSeleccionada, entregasRealizadas],
  )

  const analisisPorEstudiante = useMemo(() => {
    const respuestasPorEstudiante = new Map<string, RespuestaAnalitica[]>()
    for (const respuesta of respuestasFiltradas) {
      respuestasPorEstudiante.set(respuesta.student_id, [
        ...(respuestasPorEstudiante.get(respuesta.student_id) || []),
        respuesta,
      ])
    }

    return [...respuestasPorEstudiante.entries()]
      .map(([studentId, respuestasEstudiante]): AnalisisEstudiante => {
        const promedio = (valores: number[]) =>
          valores.reduce((total, valor) => total + valor, 0) / valores.length
        const promedioComprension = promedio(respuestasEstudiante.map(
          (respuesta) => puntajesComprension[respuesta.comprehension] || 0,
        ))
        const promedioDificultad = promedio(respuestasEstudiante.map(
          (respuesta) => puntajesDificultad[respuesta.difficulty] || 0,
        ))

        return {
          student_id: studentId,
          student_name: respuestasEstudiante[0].student_name,
          activities_count: respuestasEstudiante.length,
          comprehension_value: Math.round((promedioComprension / 4) * 100),
          comprehension_label: `${promedioComprension.toFixed(1)}/4`,
          difficulty_value: Math.round((promedioDificultad / 3) * 100),
          difficulty_label: `${promedioDificultad.toFixed(1)}/3`,
          ai_value: Math.round(
            (respuestasEstudiante.filter((respuesta) => respuesta.used_ai).length
              / respuestasEstudiante.length) * 100,
          ),
          reinforcement_value: Math.round(
            (respuestasEstudiante.filter((respuesta) => respuesta.reinforcement_topic !== 'none').length
              / respuestasEstudiante.length) * 100,
          ),
        }
      })
      .sort((a, b) => a.student_name.localeCompare(b.student_name))
  }, [respuestasFiltradas])

  const recomendaciones = useMemo(() => {
    if (respuestasFiltradas.length === 0) return []

    const cuenta = (condicion: (respuesta: RespuestaAnalitica) => boolean) =>
      respuestasFiltradas.filter(condicion).length
    const recomendacionesCora: string[] = []
    const comprensionBaja = cuenta((respuesta) =>
      ['some_doubts', 'reexplain'].includes(respuesta.comprehension)
      || respuesta.reinforcement_topic === 'understand',
    )
    const requierePractica = cuenta((respuesta) => respuesta.reinforcement_topic === 'practice')
    const requiereExplicacion = cuenta((respuesta) =>
      respuesta.reinforcement_topic === 'teacher_explanation',
    )
    const dificultadAlta = cuenta((respuesta) => respuesta.difficulty === 'difficult')
    const generoConIA = cuenta((respuesta) =>
      respuesta.used_ai && respuesta.ai_purposes.includes('generate'),
    )

    if (comprensionBaja > 0) {
      recomendacionesCora.push(t('analytics.recommendation_comprehension', { count: comprensionBaja }))
    }
    if (requierePractica > 0) {
      recomendacionesCora.push(t('analytics.recommendation_practice', { count: requierePractica }))
    }
    if (requiereExplicacion > 0) {
      recomendacionesCora.push(t('analytics.recommendation_explanation', { count: requiereExplicacion }))
    }
    if (dificultadAlta > 0) {
      recomendacionesCora.push(t('analytics.recommendation_difficulty', { count: dificultadAlta }))
    }
    if (generoConIA > 0) {
      recomendacionesCora.push(t('analytics.recommendation_ai_generation', { count: generoConIA }))
    }
    const encuestasPendientes = Math.max(entregasFiltradas.length - respuestasFiltradas.length, 0)
    if (encuestasPendientes > 0) {
      recomendacionesCora.push(t('analytics.recommendation_pending_surveys', { count: encuestasPendientes }))
    }
    if (recomendacionesCora.length === 0) {
      recomendacionesCora.push(t('analytics.recommendation_positive'))
    }
    return recomendacionesCora
  }, [entregasFiltradas.length, respuestasFiltradas, t])

  const usoIA = respuestasFiltradas.filter((respuesta) => respuesta.used_ai).length
  const refuerzoNecesario = respuestasFiltradas.filter((respuesta) =>
    respuesta.reinforcement_topic !== 'none',
  ).length

  if (user?.rol !== 'teacher') {
    return (
      <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
        {t('analytics.teacher_only')}
      </p>
    )
  }

  return (
<div className="edu-analitica mx-auto max-w-7xl space-y-6 p-4 sm:p-6">

  <header className="ae-banner">

    <div className="ae-content">

      <h1 className="ae-title">
        Analítica <span>educativa</span>
      </h1>

      <div className="ae-line" />

      <h2 className="ae-phrase">
        Comprende, acompaña y transforma.
      </h2>

      <p className="ae-description">
        {t('analytics.description')}
      </p>

    </div>

    <div className="ae-illustration">
      <img src={koraAnalitica} alt="" />
    </div>

    <div className="ae-stars" aria-hidden="true">
      <span>✦</span>
      <span>✧</span>
      <span>✦</span>
      <span>✧</span>
      <span>✦</span>
      <span>✧</span>
      <span>✦</span>
      <span>✧</span>
    </div>

  </header>

  <section className="ae-filter">

    <label>

      <span className="ae-filter-label">
        <BarChart3 size={20} />
        {t('analytics.activity_filter')}
      </span>

      <select
        value={actividadSeleccionada}
        onChange={(event) =>
          setActividadSeleccionada(event.target.value)
        }
      >
        <option value="all">
          {t('analytics.all_activities')}
        </option>

        {actividades.map((actividad) => (
          <option
            key={actividad.id}
            value={actividad.id}
          >
            {actividad.title} · {actividad.class_grade} {actividad.class_section}
          </option>
        ))}

      </select>

    </label>

  </section>

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-900/20 dark:text-red-200">
          {error}
        </p>
      )}

      {cargando ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl bg-white p-12 text-sm text-gray-500 dark:bg-eduai-surface">
          <LoaderCircle className="h-5 w-5 animate-spin" /> {t('analytics.loading')}
        </div>
      ) : actividades.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center text-sm text-gray-500 dark:border-gray-700 dark:bg-eduai-surface dark:text-gray-400">
          {t('analytics.no_activities')}
        </p>
      ) : (
        <>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: t('analytics.responses'), value: respuestasFiltradas.length, icon: ClipboardCheck },
              { label: t('analytics.deliveries'), value: entregasFiltradas.length, icon: BarChart3 },
              { label: t('analytics.ai_used'), value: usoIA, icon: Brain },
              { label: t('analytics.reinforcement_needed'), value: refuerzoNecesario, icon: Lightbulb },
            ].map(({ label, value, icon: Icon }) => (
              <article key={label} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-gray-500 dark:text-gray-400">{label}</p>
                  <Icon className="h-5 w-5 text-eduai-primary" />
                </div>
                <p className="mt-3 text-3xl font-bold text-eduai-deep dark:text-white">{value}</p>
              </article>
            ))}
          </section>

          <nav aria-label={t('analytics.dashboard_navigation')} className="flex flex-wrap gap-2 rounded-2xl border border-gray-100 bg-white p-2 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
            {(['overview', 'reflections', 'students'] as const).map(item => (
              <button key={item} type="button" aria-pressed={vista === item} onClick={() => setVista(item)} className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${vista === item ? 'bg-eduai-primary text-white' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-white/10'}`}>
                {t(`analytics.dashboard_${item}`)}
              </button>
            ))}
          </nav>

          {vista === 'overview' && <section className="rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 to-white p-5 dark:border-blue-900 dark:from-blue-950/40 dark:to-eduai-surface">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-white p-2 text-eduai-primary shadow-sm dark:bg-eduai-deep">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-bold text-eduai-deep dark:text-white">{t('analytics.cora_title')}</h2>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t('analytics.cora_privacy')}</p>
              </div>
            </div>
            {respuestasFiltradas.length === 0 ? (
              <div className="mt-4 space-y-2 text-sm text-gray-600 dark:text-gray-300">
                <p>{t('analytics.no_responses_yet')}</p>
                {entregasFiltradas.length > 0 && (
                  <p>{t('analytics.recommendation_pending_surveys', { count: entregasFiltradas.length })}</p>
                )}
              </div>
            ) : (
              <ul className="mt-4 space-y-2">
                {recomendaciones.map((recomendacion) => (
                  <li key={recomendacion} className="flex gap-2 text-sm text-gray-700 dark:text-gray-200">
                    <Lightbulb className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-500" />
                    <span>{recomendacion}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>}

          {vista === 'reflections' && <section className="space-y-4">
            <div>
              <h2 className="text-xl font-bold text-eduai-deep dark:text-white">{t('analytics.student_reflections')}</h2>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                {t('analytics.delivery_context', { count: entregasFiltradas.length })}
              </p>
            </div>
            {respuestasFiltradas.length === 0 ? (
              <p className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500 dark:border-gray-700 dark:bg-eduai-surface dark:text-gray-400">
                {t('analytics.no_responses_yet')}
              </p>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {respuestasFiltradas.map((respuesta) => (
                  <article key={`${respuesta.content_id}-${respuesta.student_id}`} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-gray-100 pb-3 dark:border-gray-700">
                      <div>
                        <h3 className="font-bold text-gray-800 dark:text-white">{respuesta.student_name}</h3>
                        <p className="mt-1 text-sm text-eduai-primary">{respuesta.activity_title}</p>
                        <p className="text-xs text-gray-500 dark:text-gray-400">{respuesta.class_grade} · {respuesta.class_section}</p>
                      </div>
                      <time className="text-xs text-gray-500 dark:text-gray-400">
                        {new Date(respuesta.submitted_at).toLocaleString(i18n.resolvedLanguage)}
                      </time>
                    </div>
                    <dl className="mt-4 space-y-3 text-sm">
                      <div>
                        <dt className="font-semibold text-gray-700 dark:text-gray-200">{t('analytics.comprehension')}</dt>
                        <dd className="text-gray-600 dark:text-gray-300">{t(`class_content.reflection_${respuesta.comprehension}`)}</dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-gray-700 dark:text-gray-200">{t('analytics.ai_use')}</dt>
                        <dd className="text-gray-600 dark:text-gray-300">
                          {t(`class_content.reflection_${respuesta.used_ai ? 'yes' : 'no'}`)}
                          {respuesta.ai_purposes.length > 0 && (
                            <span> · {respuesta.ai_purposes.map((proposito) => t(`class_content.reflection_ai_${proposito}`)).join(', ')}</span>
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-gray-700 dark:text-gray-200">{t('analytics.learning_takeaway')}</dt>
                        <dd className="mt-1 whitespace-pre-wrap break-words text-gray-600 dark:text-gray-300">{respuesta.learning_takeaway}</dd>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <dt className="font-semibold text-gray-700 dark:text-gray-200">{t('analytics.difficulty')}</dt>
                          <dd className="text-gray-600 dark:text-gray-300">{t(`class_content.reflection_${respuesta.difficulty}`)}</dd>
                        </div>
                        <div>
                          <dt className="font-semibold text-gray-700 dark:text-gray-200">{t('analytics.reinforcement')}</dt>
                          <dd className="text-gray-600 dark:text-gray-300">{t(`class_content.reflection_reinforce_${respuesta.reinforcement_topic}`)}</dd>
                        </div>
                      </div>
                    </dl>
                  </article>
                ))}
              </div>
            )}
          </section>}

          {vista === 'students' && analisisPorEstudiante.length === 0 && (
            <p className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500 dark:border-gray-700 dark:bg-eduai-surface dark:text-gray-400">{t('analytics.no_responses_yet')}</p>
          )}
          {vista === 'students' && analisisPorEstudiante.length > 0 && (
            <section className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-eduai-deep dark:text-white">{t('analytics.student_bar_analysis')}</h2>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('analytics.student_bar_description')}</p>
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                {analisisPorEstudiante.map((estudiante) => {
                  const barras = [
                    {
                      label: t('analytics.comprehension'),
                      value: estudiante.comprehension_value,
                      detail: estudiante.comprehension_label,
                      color: 'bg-eduai-primary',
                    },
                    {
                      label: t('analytics.difficulty'),
                      value: estudiante.difficulty_value,
                      detail: estudiante.difficulty_label,
                      color: 'bg-amber-500',
                    },
                    {
                      label: t('analytics.ai_use'),
                      value: estudiante.ai_value,
                      detail: `${estudiante.ai_value}%`,
                      color: 'bg-violet-500',
                    },
                    {
                      label: t('analytics.reinforcement'),
                      value: estudiante.reinforcement_value,
                      detail: `${estudiante.reinforcement_value}%`,
                      color: 'bg-rose-500',
                    },
                  ]

                  return (
                    <article key={estudiante.student_id} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
                      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="font-bold text-gray-800 dark:text-white">{estudiante.student_name}</h3>
                        <span className="text-xs text-gray-500 dark:text-gray-400">
                          {t('analytics.activities_count', { count: estudiante.activities_count })}
                        </span>
                      </div>
                      <div className="space-y-4">
                        {barras.map((barra) => (
                          <div key={barra.label}>
                            <div className="mb-1 flex justify-between gap-3 text-xs">
                              <span className="font-medium text-gray-700 dark:text-gray-200">{barra.label}</span>
                              <span className="text-gray-500 dark:text-gray-400">{barra.detail}</span>
                            </div>
                            <div
                              role="progressbar"
                              aria-label={`${barra.label}: ${barra.detail}`}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={barra.value}
                              className="h-2.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700"
                            >
                              <div
                                className={`h-full rounded-full transition-all ${barra.color}`}
                                style={{ width: `${barra.value}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </article>
                  )
                })}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}