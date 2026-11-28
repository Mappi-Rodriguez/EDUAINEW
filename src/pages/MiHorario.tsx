import './MiHorario.css'
import horarioBanner from '../assets/mi-horario-banner.png'
// src/pages/MiHorario.tsx
// Horario semanal del estudiante construido con las clases de su grado.

import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, CalendarDays, Clock, Sun } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { clasesPorGrado, DIAS_SEMANA_IDS } from '../data/clases'

// Convierte "8:50 - 10:00" en minutos de inicio para ordenar las clases del día.
const minutosInicio = (horario: string): number => {
  const coincidencia = horario.match(/(\d{1,2}):(\d{2})/)
  if (!coincidencia) return 0
  let horas = Number(coincidencia[1])
  const minutos = Number(coincidencia[2])
  if (horas < 7) horas += 12 // horas de la tarde escritas sin formato de 24 h
  return horas * 60 + minutos
}

export default function MiHorario() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()

  const clases = useMemo(() => clasesPorGrado(user?.grado), [user?.grado])
  const hoy = ((new Date().getDay() + 6) % 7) + 1 // 1 = lunes … 7 = domingo

  const nombresDias = useMemo(() =>
    DIAS_SEMANA_IDS.map((dia) =>
      new Intl.DateTimeFormat(i18n.resolvedLanguage, { weekday: 'long' })
        .format(new Date(2024, 0, dia))), // 1-ene-2024 fue lunes
  [i18n.resolvedLanguage])

  const clasesPorDia = useMemo(() =>
    DIAS_SEMANA_IDS.map((dia) =>
      clases
        .filter((clase) => clase.dias.includes(dia))
        .sort((a, b) => minutosInicio(a.horario) - minutosInicio(b.horario))
    ), [clases])

  const clasesHoy = hoy >= 1 && hoy <= 5 ? clasesPorDia[hoy - 1] : []

  if (user?.rol !== 'student') {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center dark:border-amber-900 dark:bg-amber-900/20">
        <p className="text-amber-800 dark:text-amber-200">{t('my_schedule.students_only')}</p>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">

<header className="mh-banner">

  <div className="mh-aurora mh-aurora-1" />
  <div className="mh-aurora mh-aurora-2" />

  <span className="mh-star mh-star-1">✦</span>
  <span className="mh-star mh-star-2">✧</span>
  <span className="mh-star mh-star-3">✦</span>
  <span className="mh-star mh-star-4">✧</span>
  <span className="mh-star mh-star-5">✦</span>

  <div className="mh-banner-content">

    <h1 className="mh-title">
      Mi <b className="mh-title-accent">horario</b>
    </h1>

    <div className="mh-title-line" />

    <h2 className="mh-subtitle">
      Organiza tu tiempo, alcanza tus metas.
    </h2>

    <p className="mh-description">
      {user.grado
        ? t('my_schedule.description', { grade: user.grado })
        : t('my_schedule.no_grade')}
    </p>

  </div>

  <div className="mh-illustration">

    <div className="mh-halo" />
    <div className="mh-orbit mh-orbit-1" />
    <div className="mh-orbit mh-orbit-2" />

    <img
      src={horarioBanner}
      alt="KORA - Mi horario"
      className="mh-banner-image"
    />

  </div>

</header>


      {/* Clases de hoy */}
      <section className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-eduai-deep dark:text-white">
          <Sun className="h-5 w-5 text-amber-500" />
          {t('my_schedule.today_classes')}
        </h2>
        {clasesHoy.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {clasesHoy.map((clase) => (
              <Link
                key={clase.id}
                to={`/clases/${clase.id}`}
                className={`rounded-xl border p-4 transition hover:-translate-y-0.5 hover:shadow-md ${clase.color}`}
              >
                <p className="font-bold">{clase.materia}</p>
                <p className="mt-1 flex items-center gap-1 text-sm">
                  <Clock className="h-4 w-4" /> {clase.horario}
                </p>
                <p className="mt-1 text-xs opacity-80">{clase.seccion}</p>
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-sm text-gray-500 dark:text-gray-400">{t('my_schedule.no_classes_today')}</p>
        )}
      </section>

      {/* Horario semanal */}
      {clases.length > 0 ? (
        <section className="overflow-x-auto rounded-2xl border border-gray-100 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-eduai-deep dark:text-white">
            <CalendarDays className="h-5 w-5 text-eduai-primary" />
            {t('my_schedule.weekly_schedule')}
          </h2>
          <div className="grid min-w-[640px] grid-cols-5 gap-3">
            {DIAS_SEMANA_IDS.map((dia, index) => (
              <div
                key={dia}
                className={`rounded-xl border p-3 ${
                  dia === hoy
                    ? 'border-eduai-primary bg-eduai-light/60 dark:bg-eduai-deep/40'
                    : 'border-gray-100 dark:border-gray-700'
                }`}
              >
                <p className={`mb-3 text-center text-sm font-bold capitalize ${
                  dia === hoy ? 'text-eduai-primary' : 'text-gray-600 dark:text-gray-300'
                }`}>
                  {nombresDias[index]}
                  {dia === hoy && (
                    <span className="ml-1 rounded-full bg-eduai-primary px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                      {t('my_schedule.today')}
                    </span>
                  )}
                </p>
                <div className="space-y-2">
                  {clasesPorDia[index].length > 0 ? clasesPorDia[index].map((clase) => (
                    <Link
                      key={clase.id}
                      to={`/clases/${clase.id}`}
                      className={`block rounded-lg border px-3 py-2 text-xs transition hover:shadow ${clase.color}`}
                    >
                      <p className="font-bold">{clase.materia}</p>
                      <p className="mt-0.5 flex items-center gap-1">
                        <Clock className="h-3 w-3" /> {clase.horario}
                      </p>
                    </Link>
                  )) : (
                    <p className="py-4 text-center text-xs text-gray-400">{t('my_schedule.free_day')}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-10 text-center dark:border-gray-700 dark:bg-eduai-surface">
          <BookOpen className="mx-auto mb-3 h-10 w-10 text-eduai-primary" />
          <p className="text-gray-500 dark:text-gray-400">{t('my_schedule.no_classes')}</p>
        </div>
      )}
    </div>
  )
}
