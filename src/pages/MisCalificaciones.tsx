import './MiHorario.css'
import './MisCalificaciones.css'
import calificacionesBanner from '../assets/mis-calificaciones-banner.png'
// src/pages/MisCalificaciones.tsx
// Zona de calificaciones del estudiante: muestra sus notas reales, promedio,
// calificativo y los mensajes de sus docentes.

import { useEffect, useState } from 'react'
import { Award, BarChart3, ClipboardList, MessageCircle, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured } from '../lib/supabase'
import {
  cargarContextoAcademico,
  calcularPromedioNotas,
  literalDeNota,
  type ContextoAcademicoEstudiante,
} from '../services/KoraEstudiante'

const ESTILO_LITERAL: Record<string, { textKey: string; textColor: string; bgColor: string; barColor: string }> = {
  AD: { textKey: 'grades.distinguished', textColor: 'text-blue-700 dark:text-blue-300', bgColor: 'bg-blue-100 dark:bg-blue-900/30', barColor: 'bg-blue-600' },
  A: { textKey: 'grades.achieved', textColor: 'text-green-700 dark:text-green-300', bgColor: 'bg-green-100 dark:bg-green-900/30', barColor: 'bg-green-600' },
  B: { textKey: 'grades.in_progress', textColor: 'text-yellow-700 dark:text-yellow-300', bgColor: 'bg-yellow-100 dark:bg-yellow-900/30', barColor: 'bg-yellow-500' },
  C: { textKey: 'grades.beginning', textColor: 'text-red-700 dark:text-red-300', bgColor: 'bg-red-100 dark:bg-red-900/30', barColor: 'bg-red-500' },
}

export default function MisCalificaciones() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const [contexto, setContexto] = useState<ContextoAcademicoEstudiante | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelado = false

    const cargar = async () => {
      if (!user || user.rol !== 'student') {
        setCargando(false)
        return
      }
      if (!isSupabaseConfigured) {
        setError(t('my_grades.configure_supabase'))
        setCargando(false)
        return
      }

      try {
        const resultado = await cargarContextoAcademico(user.id, user.grado)
        if (!cancelado) setContexto(resultado)
      } catch (errorCarga) {
        if (!cancelado) {
          setError(errorCarga instanceof Error ? errorCarga.message : t('my_grades.load_error'))
        }
      } finally {
        if (!cancelado) setCargando(false)
      }
    }

    void cargar()
    return () => { cancelado = true }
  }, [user, t])

  if (user?.rol !== 'student') {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center dark:border-amber-900 dark:bg-amber-900/20">
        <p className="text-amber-800 dark:text-amber-200">{t('my_grades.students_only')}</p>
      </div>
    )
  }

  const registros = contexto?.registros || []
  const actividadesConNota = (contexto?.actividades || []).filter((actividad) => actividad.nota !== null)
  const promedio = contexto?.promedio ?? null
  const literal = promedio !== null ? literalDeNota(promedio) : null
  const estilo = literal ? ESTILO_LITERAL[literal] : null
  const hayNotas = registros.some((registro) => registro.evaluations.some((nota) => nota > 0))
    || actividadesConNota.length > 0

  return (
<div className="edu-mis-calificaciones mx-auto max-w-6xl space-y-6 p-6">


<header className="mh-banner mcal-banner">

  <div className="mh-aurora mh-aurora-1" />
  <div className="mh-aurora mh-aurora-2" />

  <span className="mh-star mh-star-1">✦</span>
  <span className="mh-star mh-star-2">✧</span>
  <span className="mh-star mh-star-3">✦</span>
  <span className="mh-star mh-star-4">✧</span>
  <span className="mh-star mh-star-5">✦</span>

  <div className="mh-banner-content">

    <h1 className="mh-title">
      Mis <b className="mh-title-accent">calificaciones</b>
    </h1>

    <div className="mh-title-line" />

    <h2 className="mh-subtitle">
      Cada esfuerzo cuenta, cada logro importa.
    </h2>

    <p className="mh-description">
      {t('my_grades.description')}
    </p>

  </div>

  <div className="mh-illustration">

    <div className="mh-halo" />

    <div className="mh-orbit mh-orbit-1" />
    <div className="mh-orbit mh-orbit-2" />

    <img
      src={calificacionesBanner}
      alt="KORA - Mis calificaciones"
      className="mh-banner-image"
    />

  </div>

</header>


      {error && (
        <p role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
          {error}
        </p>
      )}

      {cargando ? (
        <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">{t('my_grades.loading')}</p>
      ) : !hayNotas ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center dark:border-gray-700 dark:bg-eduai-surface">
          <Sparkles className="mx-auto mb-3 h-10 w-10 text-eduai-primary" />
          <p className="text-gray-500 dark:text-gray-400">{t('my_grades.empty')}</p>
        </div>
      ) : (
        <>
          {/* Resumen: promedio general y calificativo */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
              <div className="flex items-center gap-2 text-sm font-semibold text-gray-500 dark:text-gray-400">
                <BarChart3 className="h-4 w-4" />
                {t('grades.average')}
              </div>
              <p className="mt-2 text-4xl font-extrabold text-eduai-deep dark:text-white">
                {promedio !== null ? promedio : '—'}<span className="text-lg font-semibold text-gray-400"> / 20</span>
              </p>
              {promedio !== null && estilo && (
                <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700">
                  <div className={`h-full rounded-full ${estilo.barColor}`} style={{ width: `${Math.min(100, (promedio / 20) * 100)}%` }} />
                </div>
              )}
            </div>
            <div className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
              <div className="flex items-center gap-2 text-sm font-semibold text-gray-500 dark:text-gray-400">
                <Award className="h-4 w-4" />
                {t('grades.rating')}
              </div>
              {literal && estilo ? (
                <div className="mt-2 flex items-center gap-3">
                  <span className={`inline-flex h-14 w-14 items-center justify-center rounded-2xl text-2xl font-extrabold ${estilo.bgColor} ${estilo.textColor}`}>
                    {literal}
                  </span>
                  <span className={`text-lg font-bold ${estilo.textColor}`}>{t(estilo.textKey)}</span>
                </div>
              ) : (
                <p className="mt-2 text-gray-400">—</p>
              )}
            </div>
          </section>

          {/* Evaluaciones por docente */}
          {registros.filter((registro) => registro.evaluations.some((nota) => nota > 0)).length > 0 && (
            <section className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
              <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-eduai-deep dark:text-white">
                <ClipboardList className="h-5 w-5 text-eduai-primary" />
                {t('my_grades.evaluations')}
              </h2>
              <div className="space-y-4">
                {registros.map((registro, indexRegistro) => {
                  const promedioRegistro = calcularPromedioNotas(registro.evaluations.filter(nota => nota > 0))
                  return (
                    <div key={registro.teacherId} className="rounded-xl border border-gray-100 p-4 dark:border-gray-700">
                      <p className="mb-3 text-sm font-semibold text-gray-500 dark:text-gray-400">
                        {t('my_grades.teacher_record', { number: indexRegistro + 1 })}
                      </p>
                      <div className="flex flex-wrap items-center gap-3">
                        {registro.evaluations.map((nota, index) => (
                          <div key={index} className="rounded-xl bg-gray-50 px-4 py-3 text-center dark:bg-eduai-deep/30">
                            <p className="text-xs text-gray-500 dark:text-gray-400">{t('grades.evaluation', { number: index + 1 })}</p>
                            <p className="text-xl font-bold text-eduai-deep dark:text-white">{nota}</p>
                          </div>
                        ))}
                        {promedioRegistro !== null && (
                          <span className="ml-auto text-sm font-semibold text-gray-500 dark:text-gray-400">
                            {t('grades.average')}: <span className="text-eduai-primary">{promedioRegistro}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )}

          {/* Notas por actividad */}
          {actividadesConNota.length > 0 && (
            <section className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
              <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-eduai-deep dark:text-white">
                <ClipboardList className="h-5 w-5 text-eduai-primary" />
                {t('my_grades.activities')}
              </h2>
              <ul className="divide-y divide-gray-100 dark:divide-gray-700">
                {actividadesConNota.map((actividad) => (
                  <li key={actividad.activityId} className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <p className="font-semibold text-gray-800 dark:text-white">{actividad.titulo}</p>
                      <p className="text-xs text-gray-400">
                        {new Date(actividad.fecha).toLocaleDateString(i18n.resolvedLanguage)}
                      </p>
                    </div>
                    <span className="rounded-lg bg-eduai-light px-3 py-1 font-bold text-eduai-primary dark:bg-eduai-deep/40">
                      {actividad.nota}/20
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Mensajes de los docentes */}
          {registros.some((registro) => registro.motivationalMessage || registro.observation) && (
            <section className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
              <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-eduai-deep dark:text-white">
                <MessageCircle className="h-5 w-5 text-eduai-primary" />
                {t('my_grades.teacher_messages')}
              </h2>
              <div className="space-y-3">
                {registros.map((registro) => (
                  (registro.motivationalMessage || registro.observation) && (
                    <div key={registro.teacherId} className="rounded-xl bg-eduai-light/60 p-4 dark:bg-eduai-deep/30">
                      {registro.motivationalMessage && (
                        <p className="font-semibold text-eduai-deep dark:text-white">💙 {registro.motivationalMessage}</p>
                      )}
                      {registro.observation && (
                        <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
                          {t('grades.personal_note')} {registro.observation}
                        </p>
                      )}
                    </div>
                  )
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
