import { useEffect, useMemo, useState } from 'react'
import {
  Activity, BookOpen, CalendarDays, CheckCircle, ChevronRight, ClipboardList, Clock, FileCheck,
  GraduationCap, History, Lightbulb, Megaphone, RefreshCw, Shield, TrendingUp, UserPlus, Users,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'

interface AdminStats {
  total_users: number
  students: number
  teachers: number
  admins: number
  courses: number
  assignments: number
  submissions: number
}

type TipoEvento = 'user_registered' | 'course_created' | 'assignment_created' | 'submission_sent'

interface EventoDia {
  day: string
  event_type: TipoEvento
  total: number
}

interface EventoReciente {
  event_id: string
  event_type: TipoEvento
  title: string | null
  actor: string | null
  occurred_at: string
}

const EMPTY_STATS: AdminStats = {
  total_users: 0,
  students: 0,
  teachers: 0,
  admins: 0,
  courses: 0,
  assignments: 0,
  submissions: 0,
}

const TIPOS: Record<TipoEvento, { icon: LucideIcon; bar: string; tone: string }> = {
  user_registered: { icon: UserPlus, bar: 'bg-blue-500', tone: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300' },
  course_created: { icon: BookOpen, bar: 'bg-emerald-500', tone: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' },
  assignment_created: { icon: ClipboardList, bar: 'bg-orange-500', tone: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300' },
  submission_sent: { icon: FileCheck, bar: 'bg-violet-500', tone: 'bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300' },
}
const LISTA_TIPOS = Object.keys(TIPOS) as TipoEvento[]

function isAdminStats(value: unknown): value is AdminStats {
  if (!value || typeof value !== 'object') return false
  const stats = value as Record<string, unknown>
  return Object.keys(EMPTY_STATS).every((key) =>
    typeof stats[key] === 'number' && Number.isSafeInteger(stats[key]) && (stats[key] as number) >= 0
  )
}

function claveDia(fecha: Date) {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0')
  const dia = String(fecha.getDate()).padStart(2, '0')
  return `${fecha.getFullYear()}-${mes}-${dia}`
}

export default function InicioAdmin() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const puedeConsultar = user?.rol === 'admin' && isSupabaseConfigured
  const [stats, setStats] = useState<AdminStats | null>(null)
  const [diario, setDiario] = useState<EventoDia[]>([])
  const [recientes, setRecientes] = useState<EventoReciente[]>([])
  const [actividadError, setActividadError] = useState('')
  const [periodo, setPeriodo] = useState(7)
  const [cargando, setCargando] = useState(puedeConsultar)
  const [error, setError] = useState(puedeConsultar ? '' : t('school_access.admin_unavailable'))
  const [actualizado, setActualizado] = useState<Date | null>(null)
  const [refreshVersion, setRefreshVersion] = useState(0)

  useEffect(() => {
    if (!puedeConsultar) return
    let cancelado = false
    const cargarDatos = async () => {
      const zona = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
      const [statsRes, diarioRes, recientesRes] = await Promise.allSettled([
        supabase.rpc('school_admin_dashboard_stats'),
        supabase.rpc('admin_activity_daily', { p_days: periodo, p_timezone: zona }),
        supabase.rpc('admin_activity_log', { p_limit: 6 }),
      ])
      if (cancelado) return

      if (statsRes.status === 'fulfilled' && !statsRes.value.error) {
        const row = Array.isArray(statsRes.value.data) ? statsRes.value.data[0] : null
        if (isAdminStats(row)) {
          setStats(row)
          setError('')
          setActualizado(new Date())
        } else {
          setStats(null)
          setError(t('dashboard.admin_stats_unavailable'))
        }
      } else {
        console.error('Admin dashboard: statistics could not be loaded')
        setStats(null)
        setError(statsRes.status === 'fulfilled' ? statsRes.value.error?.message || '' : t('school_access.admin_unavailable'))
      }

      const diarioOk = diarioRes.status === 'fulfilled' && !diarioRes.value.error
      const recientesOk = recientesRes.status === 'fulfilled' && !recientesRes.value.error
      setDiario(diarioOk ? ((diarioRes.value.data || []) as EventoDia[]).map((fila) => ({ ...fila, total: Number(fila.total) || 0 })) : [])
      setRecientes(recientesOk ? ((recientesRes.value.data || []) as EventoReciente[]).filter((e) => e.event_type in TIPOS) : [])
      setActividadError(diarioOk && recientesOk ? '' : t('dashboard.admin_activity_unavailable'))
      setCargando(false)
    }
    void cargarDatos()
    return () => { cancelado = true }
  }, [puedeConsultar, refreshVersion, periodo, t])

  const actualizarDatos = () => {
    setCargando(true)
    setRefreshVersion(version => version + 1)
  }

  const dias = useMemo(() => {
    const hoy = new Date()
    return Array.from({ length: periodo }, (_, i) => {
      const fecha = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - periodo + 1 + i)
      const clave = claveDia(fecha)
      const grupos = LISTA_TIPOS.map((tipo) => ({
        tipo,
        cantidad: diario.filter((fila) => fila.day === clave && fila.event_type === tipo).reduce((suma, fila) => suma + fila.total, 0),
      }))
      return {
        clave,
        etiqueta: fecha.toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric' }),
        total: grupos.reduce((suma, grupo) => suma + grupo.cantidad, 0),
        grupos,
      }
    })
  }, [diario, periodo, i18n.language])
  const maximo = Math.max(1, ...dias.map((dia) => dia.total))
  const totalPeriodo = dias.reduce((suma, dia) => suma + dia.total, 0)

  const cards = [
    { key: 'total_users', label: t('dashboard.admin_registered_users'), icon: Users, to: '/usuarios', tone: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300' },
    { key: 'students', label: t('dashboard.admin_students'), icon: GraduationCap, to: '/usuarios', tone: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-300' },
    { key: 'teachers', label: t('dashboard.admin_teachers'), icon: BookOpen, to: '/usuarios', tone: 'bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300' },
    { key: 'admins', label: t('dashboard.admin_administrators'), icon: Shield, to: '/usuarios', tone: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' },
    { key: 'courses', label: t('dashboard.admin_courses'), icon: ClipboardList, to: '/admin/cursos', tone: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' },
    { key: 'assignments', label: t('dashboard.admin_assignments'), icon: CheckCircle, to: '/admin/registros', tone: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300' },
  ] as const

  const roles = [
    { key: 'students', label: t('dashboard.admin_students'), color: '#06B6D4' },
    { key: 'teachers', label: t('dashboard.admin_teachers'), color: '#8B5CF6' },
    { key: 'admins', label: t('dashboard.admin_administrators'), color: '#F59E0B' },
  ] as const
  const totalRoles = stats ? roles.reduce((suma, rol) => suma + stats[rol.key], 0) : 0
  let acumulado = 0
  const segmentos = roles.map(({ key, color }) => {
    const inicio = acumulado
    acumulado += stats && totalRoles ? (stats[key] / totalRoles) * 100 : 0
    return `${color} ${inicio}% ${acumulado}%`
  })
  const graficoCircular = totalRoles > 0 ? `conic-gradient(${segmentos.join(',')})` : '#E5E7EB'

  const accesos = [
    { to: '/usuarios', icon: Users, title: t('sidebar.usuarios'), text: t('dashboard.admin_manage_accounts'), tone: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300' },
    { to: '/admin/cursos', icon: BookOpen, title: t('sidebar.cursos'), text: t('admin_courses.description'), tone: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' },
    { to: '/admin/comunicados', icon: Megaphone, title: t('sidebar.comunicados'), text: t('announcements.description'), tone: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' },
    { to: '/admin/registros', icon: History, title: t('sidebar.registros'), text: t('activity_log.description'), tone: 'bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300' },
  ]

  const objetivos = [
    { number: 4, icon: BookOpen, color: 'bg-red-700' },
    { number: 9, icon: Lightbulb, color: 'bg-orange-700' },
    { number: 10, icon: Users, color: 'bg-pink-700' },
  ]

  const integrantes = [
    { nombre: 'Mariapaz Rodriguez', iniciales: 'MR', rol: 'mariapaz', color: 'from-indigo-500 to-blue-600' },
    { nombre: 'Fabiana Suasnabar', iniciales: 'FS', rol: 'fabiana', color: 'from-violet-500 to-purple-600' },
    { nombre: 'Ashlie Pinedo', iniciales: 'AP', rol: 'ashlie', color: 'from-rose-500 to-pink-600' },
    { nombre: 'María Guadalupe Salazar', iniciales: 'MS', rol: 'maria', color: 'from-teal-500 to-emerald-600' },
  ]

  const panel = 'rounded-2xl border border-gray-100 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-eduai-surface'

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-eduai-deep to-eduai-primary p-6 text-white shadow-lg sm:p-8">
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-bold uppercase tracking-wider"><Shield className="h-3.5 w-3.5" />{t('dashboard.admin_badge')}</p>
            <h1 className="mt-3 text-2xl font-bold sm:text-3xl">{t('dashboard.hello', { name: user?.nombre || t('layout.admin') })}</h1>
            <p className="mt-2 text-blue-100">{t('dashboard.manage_today')}</p>
            <p className="mt-3 inline-flex items-center gap-2 text-sm capitalize text-blue-100">
              <CalendarDays className="h-4 w-4" />
              {new Date().toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </p>
          </div>
          <button
            type="button"
            onClick={actualizarDatos}
            disabled={cargando || !puedeConsultar}
            className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-4 py-2 text-sm font-semibold transition hover:bg-white/25 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${cargando ? 'animate-spin' : ''}`} />
            {t('dashboard.refresh_data')}
          </button>
        </div>
        <div aria-hidden="true" className="absolute -right-8 -top-12 h-40 w-40 rounded-full bg-white/10" />
      </header>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
          {error}
        </div>
      )}

      <section aria-label={t('dashboard.platform_summary')} className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map(({ key, label, icon: Icon, tone, to }) => (
          <Link key={key} to={to} className="group flex items-center gap-4 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-gray-700 dark:bg-eduai-surface">
            <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${tone}`}>
              <Icon className="h-6 w-6" />
            </div>
            <div className="flex-1">
              <p className="text-2xl font-bold text-eduai-deep dark:text-white">
                {cargando && !stats ? '—' : (stats?.[key] ?? '—').toLocaleString()}
              </p>
              <p className="text-sm text-gray-500 dark:text-gray-400">{label}</p>
            </div>
            <ChevronRight className="h-5 w-5 text-gray-300 transition group-hover:text-eduai-primary" />
          </Link>
        ))}
      </section>

      <section className={panel} aria-labelledby="admin-ods-title">
        <h2 id="admin-ods-title" className="text-lg font-bold text-eduai-deep dark:text-white">{t('admin_sdg.title')}</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('admin_sdg.description')}</p>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {objetivos.map(({ number, icon: Icon, color }) => (
            <article key={number} className="rounded-xl border border-gray-100 p-4 dark:border-gray-700">
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white ${color}`}>
                  <Icon className="h-6 w-6" />
                </span>
                <h3 className="font-bold text-eduai-deep dark:text-white">{t(`admin_sdg.goals.${number}.title`)}</h3>
              </div>
              <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">{t(`admin_sdg.goals.${number}.description`)}</p>
            </article>
          ))}
        </div>
      </section>

      <section className={panel} aria-labelledby="admin-project-title">
        <h2 id="admin-project-title" className="text-lg font-bold text-eduai-deep dark:text-white">{t('admin_project.title')}</h2>
        <div className="mt-4">
          <h3 className="font-bold text-eduai-deep dark:text-white">{t('admin_project.problem_title')}</h3>
          <div className="mt-2 space-y-3 text-sm leading-relaxed text-gray-600 dark:text-gray-300">
            <p>{t('admin_project.problem_1')}</p>
            <p>{t('admin_project.problem_2')}</p>
            <p>{t('admin_project.problem_3')}</p>
          </div>
        </div>
        <h3 className="mt-7 font-bold text-eduai-deep dark:text-white">{t('admin_project.team_title')}</h3>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {integrantes.map(({ nombre, iniciales, rol, color }) => (
            <li key={nombre} className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-5 text-center dark:border-gray-700 dark:bg-eduai-deep/30">
              <span aria-hidden="true" className={`mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br text-xl font-bold text-white shadow-md ${color}`}>
                {iniciales}
              </span>
              <p className="mt-4 font-bold text-eduai-deep dark:text-white">{nombre}</p>
              <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{t(`admin_project.roles.${rol}`)}</p>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-6 xl:grid-cols-3">
        <section className={`${panel} xl:col-span-2`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold text-eduai-deep dark:text-white"><TrendingUp className="h-5 w-5 text-eduai-primary" />{t('dashboard.admin_activity_chart')}</h2>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('dashboard.admin_activity_chart_description')}</p>
            </div>
            <select aria-label={t('dashboard.admin_period')} value={periodo} disabled={cargando} onChange={(event) => { setCargando(true); setPeriodo(Number(event.target.value)) }} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-600 dark:bg-eduai-surface dark:text-white">
              {[7, 14, 30].map((n) => <option key={n} value={n}>{t('dashboard.admin_last_days', { count: n })}</option>)}
            </select>
          </div>
          <p className="mt-4 text-sm text-gray-500 dark:text-gray-400">
            <span className="mr-2 text-3xl font-bold text-eduai-deep dark:text-white">{cargando ? '—' : totalPeriodo.toLocaleString()}</span>
            {t('dashboard.admin_activities_in_period')}
          </p>
          {actividadError ? (
            <p role="status" className="mt-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">{actividadError}</p>
          ) : (
            <div className="mt-6 overflow-x-auto">
              <div className="flex h-48 items-end gap-1.5" style={{ minWidth: periodo * 28 }}>
                {dias.map((dia) => (
                  <div key={dia.clave} className="flex h-full flex-1 flex-col justify-end" title={`${dia.etiqueta}: ${dia.total}`}>
                    <div className="flex w-full flex-col-reverse overflow-hidden rounded-t-md bg-gray-100 dark:bg-gray-700" style={{ height: `${Math.max(dia.total ? 4 : 2, (dia.total / maximo) * 100)}%` }}>
                      {dia.grupos.map((grupo) => grupo.cantidad > 0 && (
                        <div key={grupo.tipo} className={TIPOS[grupo.tipo].bar} style={{ height: `${(grupo.cantidad / dia.total) * 100}%` }} title={`${t(`activity_log.types.${grupo.tipo}`)}: ${grupo.cantidad}`} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex gap-1.5 text-center text-[10px] text-gray-500 dark:text-gray-400" style={{ minWidth: periodo * 28 }}>
                {dias.map((dia, i) => <span key={dia.clave} className="flex-1 truncate">{periodo > 14 && i % 5 !== 0 ? '' : dia.etiqueta}</span>)}
              </div>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-4 text-xs text-gray-600 dark:text-gray-300">
            {LISTA_TIPOS.map((tipo) => (
              <span key={tipo} className="inline-flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-full ${TIPOS[tipo].bar}`} />{t(`activity_log.types.${tipo}`)}</span>
            ))}
          </div>
        </section>

        <section className={panel}>
          <h2 className="text-lg font-bold text-eduai-deep dark:text-white">{t('dashboard.admin_user_distribution')}</h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('dashboard.admin_user_distribution_description')}</p>
          <div className="my-6 flex justify-center">
            <div className="relative flex h-40 w-40 items-center justify-center rounded-full" style={{ background: graficoCircular }}>
              <div className="flex h-28 w-28 flex-col items-center justify-center rounded-full bg-white dark:bg-eduai-surface">
                <span className="text-2xl font-bold text-eduai-deep dark:text-white">{stats ? stats.total_users.toLocaleString() : '—'}</span>
                <span className="text-xs text-gray-500 dark:text-gray-400">{t('dashboard.admin_registered_users')}</span>
              </div>
            </div>
          </div>
          <div className="space-y-3">
            {roles.map(({ key, label, color }) => {
              const count = stats?.[key] ?? 0
              const percent = totalRoles ? Math.round((count / totalRoles) * 100) : 0
              return (
                <div key={key}>
                  <div className="mb-1 flex justify-between gap-3 text-sm">
                    <span className="inline-flex items-center gap-2 text-gray-700 dark:text-gray-200"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />{label}</span>
                    <span className="font-semibold text-gray-900 dark:text-white">{stats ? `${count.toLocaleString()} · ${percent}%` : '—'}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700">
                    <div className="h-full rounded-full" style={{ width: `${percent}%`, backgroundColor: color }} />
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <section className={`${panel} xl:col-span-2`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-bold text-eduai-deep dark:text-white"><Clock className="h-5 w-5 text-eduai-primary" />{t('dashboard.admin_recent_activity')}</h2>
            <Link to="/admin/registros" className="inline-flex items-center gap-1 text-sm font-semibold text-eduai-primary hover:underline">{t('dashboard.admin_view_all')}<ChevronRight className="h-4 w-4" /></Link>
          </div>
          {recientes.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-sm text-gray-500 dark:text-gray-400">
              <Activity className="h-10 w-10 text-gray-300" />
              {cargando ? t('admin_tools.loading') : actividadError || t('activity_log.empty')}
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-gray-100 dark:divide-gray-700">
              {recientes.map((evento) => {
                const { icon: Icono, tone } = TIPOS[evento.event_type]
                return (
                  <li key={evento.event_id} className="flex items-center gap-3 py-3">
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone}`}><Icono className="h-5 w-5" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-eduai-deep dark:text-white">{evento.title || '—'}</p>
                      <p className="truncate text-xs text-gray-500">{t(`activity_log.types.${evento.event_type}`)} · {evento.actor || '—'}</p>
                    </div>
                    <time dateTime={evento.occurred_at} className="shrink-0 text-right text-xs text-gray-500">
                      {new Date(evento.occurred_at).toLocaleDateString(i18n.language)}
                      <span className="block">{new Date(evento.occurred_at).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })}</span>
                    </time>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section className={panel}>
          <h2 className="text-lg font-bold text-eduai-deep dark:text-white">{t('dashboard.admin_quick_access')}</h2>
          <div className="mt-4 space-y-2">
            {accesos.map(({ to, icon: Icon, title, text, tone }) => (
              <Link key={to} to={to} className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 p-3 transition hover:border-eduai-primary hover:bg-blue-50 dark:border-gray-700 dark:hover:bg-white/5">
                <span className="flex min-w-0 items-center gap-3">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon className="h-5 w-5" /></span>
                  <span className="min-w-0">
                    <span className="block font-semibold text-eduai-deep dark:text-white">{title}</span>
                    <span className="block truncate text-xs text-gray-500 dark:text-gray-400">{text}</span>
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" />
              </Link>
            ))}
          </div>
        </section>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-gray-100 bg-white px-5 py-3 text-xs text-gray-500 shadow-sm dark:border-gray-700 dark:bg-eduai-surface dark:text-gray-400">
        <span className="inline-flex items-center gap-2">
          <span className={`h-2.5 w-2.5 rounded-full ${cargando ? 'bg-amber-400' : error ? 'bg-red-500' : 'bg-emerald-500'}`} />
          {cargando ? t('dashboard.admin_db_checking') : error ? t('dashboard.admin_db_error') : t('dashboard.admin_db_ok')}
        </span>
        <span>
          {stats && actualizado ? t('dashboard.live_updated', { time: actualizado.toLocaleTimeString(i18n.language) }) : t('dashboard.admin_stats_unavailable')}
          {stats ? ` · ${t('dashboard.admin_submissions_recorded', { count: stats.submissions.toLocaleString() })}` : ''}
        </span>
      </footer>
    </div>
  )
}
