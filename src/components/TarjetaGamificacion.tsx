import { useEffect, useState } from 'react'
import { Award, BookOpen, CheckCircle2, Clock3, Flame, Target, Trophy, Zap } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { useCalendarEvents } from '../contexts/CalendarEventsContext'
import type { CalendarEvent } from '../contexts/CalendarEventsContext'
import { textoPlanoEnriquecido } from '../lib/contenidoEnriquecido'

interface EntregaGamificacion {
  status: string
  submitted_at: string | null
}

interface ResumenGamificacion {
  totalEntregas: number
  entregasEstaSemana: number
  rachaDias: number
}

const META_SEMANAL = 3
const XP_POR_ENTREGA = 100
const XP_POR_NIVEL = 1000

const inicioDeSemana = (fecha: Date) => {
  const inicio = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate())
  inicio.setDate(inicio.getDate() - ((inicio.getDay() + 6) % 7))
  return inicio.getTime()
}

const calcularRacha = (entregas: EntregaGamificacion[]) => {
  const diasActivos = new Set(
    entregas
      .filter((entrega) => entrega.submitted_at && ['submitted', 'graded', 'late'].includes(entrega.status))
      .map((entrega) => {
        const fecha = new Date(entrega.submitted_at as string)
        fecha.setHours(0, 0, 0, 0)
        return fecha.getTime()
      }),
  )

  const cursor = new Date()
  cursor.setHours(0, 0, 0, 0)
  if (!diasActivos.has(cursor.getTime())) cursor.setDate(cursor.getDate() - 1)

  let racha = 0
  while (diasActivos.has(cursor.getTime())) {
    racha += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return racha
}

const proximaActividad = (eventos: CalendarEvent[]) =>
  eventos.find((evento) => new Date(evento.dueAt).getTime() >= Date.now())

export default function TarjetaGamificacion() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { events } = useCalendarEvents()
  const [resumen, setResumen] = useState<ResumenGamificacion | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    let cancelado = false

    const cargar = async () => {
      if (!user || user.rol !== 'student') {
        setResumen(null)
        setError(false)
        setCargando(false)
        return
      }
      if (!isSupabaseConfigured) {
        setError(true)
        setCargando(false)
        return
      }

      setCargando(true)
      setError(false)
      const { data, error: errorEntregas } = await supabase
        .from('submissions')
        .select('status,submitted_at')
        .eq('student_id', user.id)

      if (cancelado) return
      if (errorEntregas) {
        console.error('No se pudo cargar el progreso de gamificación:', errorEntregas)
        setResumen(null)
        setError(true)
        setCargando(false)
        return
      }

      const entregas = (data || []) as EntregaGamificacion[]
      const entregasCompletadas = entregas.filter((entrega) =>
        Boolean(entrega.submitted_at) && ['submitted', 'graded', 'late'].includes(entrega.status)
      )
      setResumen({
        totalEntregas: entregasCompletadas.length,
        entregasEstaSemana: entregasCompletadas.filter((entrega) =>
          new Date(entrega.submitted_at as string).getTime() >= inicioDeSemana(new Date())
        ).length,
        rachaDias: calcularRacha(entregasCompletadas),
      })
      setCargando(false)
    }

    void cargar()
    return () => { cancelado = true }
  }, [user?.id, user?.rol])

  const entregas = resumen?.totalEntregas ?? 0
  const xpTotal = entregas * XP_POR_ENTREGA
  const nivel = Math.floor(xpTotal / XP_POR_NIVEL) + 1
  const xpEnNivel = xpTotal % XP_POR_NIVEL
  const progresoNivel = (xpEnNivel / XP_POR_NIVEL) * 100
  const progresoSemanal = Math.min(100, ((resumen?.entregasEstaSemana ?? 0) / META_SEMANAL) * 100)
  const siguiente = proximaActividad(events)
  const nombreNivel = nivel >= 5
    ? 'gamification.rank_expert'
    : nivel >= 3
      ? 'gamification.rank_strategist'
      : 'gamification.rank_learner'
  const insignias = [
    { icono: '⭐', nombre: t('gamification.first_submission'), obtenida: entregas >= 1 },
    { icono: '📚', nombre: t('gamification.five_submissions'), obtenida: entregas >= 5 },
    { icono: '🔥', nombre: t('gamification.study_streak'), obtenida: (resumen?.rachaDias ?? 0) >= 3 },
    { icono: '🎯', nombre: t('gamification.weekly_goal'), obtenida: (resumen?.entregasEstaSemana ?? 0) >= META_SEMANAL },
  ]

  return (
    <section className="overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
      <header className="bg-gradient-to-br from-eduai-primary to-eduai-lavender p-5 text-white sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-white/40 bg-white/15 text-xl font-extrabold">
              {cargando || error ? '—' : nivel}
            </span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-blue-100">{t('dashboard.level')}</p>
              <h2 className="text-lg font-bold">{cargando || error ? '—' : t(nombreNivel)}</h2>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold">
            <Flame className="h-4 w-4 text-orange-200" />
            {cargando || error ? '—' : t('dashboard.streak_days', { count: resumen?.rachaDias ?? 0 })}
          </span>
        </div>

        <div className="mt-5 space-y-2">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="flex items-center gap-1.5 font-semibold">
              <Zap className="h-4 w-4" /> {t('dashboard.experience')}
            </span>
            <span className="font-bold">
              {cargando || error ? '—' : t('gamification.total_xp', { count: xpTotal })}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={t('gamification.level_progress')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={cargando || error ? 0 : progresoNivel}
            className="h-2.5 overflow-hidden rounded-full bg-white/25"
          >
            <div
              className="h-full rounded-full bg-white transition-all duration-700"
              style={{ width: `${cargando || error ? 0 : progresoNivel}%` }}
            />
          </div>
          <p className="text-xs text-blue-100">
            {cargando ? t('gamification.loading') : error ? t('gamification.unavailable') : t('dashboard.xp_to_next_level', {
              xp: XP_POR_NIVEL - xpEnNivel,
              level: nivel + 1,
            })}
          </p>
        </div>
      </header>

      <div className="space-y-5 p-5 sm:p-6">
        {error && (
          <p role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
            {t('gamification.unavailable')}
          </p>
        )}

        <section aria-labelledby="student-weekly-goal">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 id="student-weekly-goal" className="flex items-center gap-2 text-sm font-bold text-eduai-deep dark:text-white">
              <Target className="h-4 w-4 text-eduai-primary" /> {t('gamification.weekly_goal_title')}
            </h3>
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400">
              {cargando || error ? '—' : `${resumen?.entregasEstaSemana ?? 0}/${META_SEMANAL}`}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700">
            <div className="h-full rounded-full bg-eduai-primary transition-all duration-700" style={{ width: `${cargando || error ? 0 : progresoSemanal}%` }} />
          </div>
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{t('gamification.weekly_goal_description', { count: META_SEMANAL })}</p>
        </section>

        <section aria-labelledby="student-educational-challenges">
          <h3 id="student-educational-challenges" className="mb-2 flex items-center gap-2 text-sm font-bold text-eduai-deep dark:text-white">
            <BookOpen className="h-4 w-4 text-indigo-500" /> {t('gamification.challenges_title')}
          </h3>
          <div className="space-y-2">
            {siguiente ? (
              <Link to={siguiente.href} className="flex items-center gap-3 rounded-xl border border-blue-100 bg-blue-50/60 p-3 transition hover:border-eduai-primary/40 dark:border-gray-700 dark:bg-eduai-deep/20">
                <IconoReloj />
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-semibold uppercase text-eduai-primary">{t('gamification.next_challenge')}</span>
                  <span className="block truncate text-xs font-bold text-gray-700 dark:text-gray-200">{textoPlanoEnriquecido(siguiente.title)}</span>
                </span>
                <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-gray-400" />
              </Link>
            ) : (
              <Link to="/actividades" className="flex items-center gap-3 rounded-xl border border-blue-100 bg-blue-50/60 p-3 text-xs font-medium text-gray-700 transition hover:border-eduai-primary/40 dark:border-gray-700 dark:bg-eduai-deep/20 dark:text-gray-200">
                <IconoReloj />
                <span className="flex-1">{t('gamification.no_upcoming_challenge')}</span>
                <Award className="h-4 w-4 text-eduai-primary" />
              </Link>
            )}
            <Link to="/simuladores" className="flex items-center gap-3 rounded-xl border border-gray-100 p-3 text-xs font-medium text-gray-700 transition hover:border-eduai-primary/40 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-600 dark:bg-violet-900/30 dark:text-violet-300"><BookOpen className="h-4 w-4" /></span>
              <span className="flex-1">{t('gamification.practice_challenge')}</span>
              <Award className="h-4 w-4 text-eduai-primary" />
            </Link>
          </div>
        </section>

        <section aria-labelledby="student-badges">
          <div className="mb-3 flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-500" />
            <h3 id="student-badges" className="text-sm font-bold text-eduai-deep dark:text-white">{t('dashboard.badges')}</h3>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {insignias.map((insignia) => (
              <div
                key={insignia.nombre}
                title={insignia.nombre}
                className={`flex min-w-0 flex-col items-center gap-1 rounded-xl p-2 text-center ${
                  insignia.obtenida
                    ? 'bg-amber-50 dark:bg-amber-900/15'
                    : 'bg-gray-50 grayscale opacity-60 dark:bg-gray-800'
                }`}
              >
                <span className="text-xl" aria-hidden="true">{insignia.icono}</span>
                <span className="line-clamp-2 text-[10px] font-semibold text-gray-600 dark:text-gray-300">{insignia.nombre}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </section>
  )
}

function IconoReloj() {
  return <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-blue-100 text-eduai-primary dark:bg-blue-900/30"><Clock3 className="h-4 w-4" /></span>
}
