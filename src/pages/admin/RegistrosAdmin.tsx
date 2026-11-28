import { useEffect, useState } from 'react'
import { BookOpen, ClipboardList, Download, FileCheck, History, RefreshCw, UserPlus } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../../lib/supabase'

type TipoEvento = 'user_registered' | 'course_created' | 'assignment_created' | 'submission_sent'

interface Evento {
  event_id: string
  event_type: TipoEvento
  title: string | null
  actor: string | null
  occurred_at: string
}

const ICONOS: Record<TipoEvento, { icon: LucideIcon; tone: string }> = {
  user_registered: { icon: UserPlus, tone: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300' },
  course_created: { icon: BookOpen, tone: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' },
  assignment_created: { icon: ClipboardList, tone: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300' },
  submission_sent: { icon: FileCheck, tone: 'bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300' },
}

const TIPOS = Object.keys(ICONOS) as TipoEvento[]

export default function RegistrosAdmin() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const disponible = user?.rol === 'admin' && isSupabaseConfigured
  const [eventos, setEventos] = useState<Evento[]>([])
  const [filtro, setFiltro] = useState<'all' | TipoEvento>('all')
  const [busqueda, setBusqueda] = useState('')
  const [cargando, setCargando] = useState(disponible)
  const [error, setError] = useState(disponible ? '' : t('school_access.admin_unavailable'))
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!disponible) return
    let cancelado = false
    const cargar = async () => {
      try {
        const { data, error: fallo } = await supabase.rpc('admin_activity_log', { p_limit: 200 })
        if (fallo) throw fallo
        if (!cancelado) {
          setEventos(((data || []) as Evento[]).filter((evento) => TIPOS.includes(evento.event_type)))
          setError('')
        }
      } catch (fallo) {
        if (!cancelado) setError(t('admin_tools.load_error', { error: fallo instanceof Error ? fallo.message : String(fallo) }))
      } finally {
        if (!cancelado) setCargando(false)
      }
    }
    void cargar()
    return () => { cancelado = true }
  }, [disponible, version, t])

  const texto = busqueda.trim().toLowerCase()
  const visibles = eventos.filter((evento) =>
    (filtro === 'all' || evento.event_type === filtro)
    && (!texto || `${evento.title || ''} ${evento.actor || ''}`.toLowerCase().includes(texto)))

  const exportar = () => {
    const escapar = (valor: unknown) => {
      let texto = String(valor ?? '')
      // Evita que Excel interprete el texto como fórmula.
      if (/^\s*[=+\-@]/.test(texto)) texto = `'${texto}`
      return `"${texto.replace(/"/g, '""')}"`
    }
    const filas = [
      [t('activity_log.csv_type'), t('activity_log.csv_detail'), t('activity_log.csv_user'), t('activity_log.csv_date')],
      ...visibles.map((evento) => [t(`activity_log.types.${evento.event_type}`), evento.title, evento.actor, new Date(evento.occurred_at).toLocaleString()]),
    ]
    const csv = filas.map((fila) => fila.map(escapar).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }))
    const enlace = document.createElement('a')
    enlace.href = url
    enlace.download = `eduai-registros-${new Date().toISOString().slice(0, 10)}.csv`
    enlace.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-eduai-deep dark:text-white"><History className="h-6 w-6" />{t('activity_log.title')}</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('activity_log.description')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={exportar} disabled={!visibles.length} className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 disabled:opacity-50 dark:border-gray-600 dark:bg-eduai-surface dark:text-gray-200">
            <Download className="h-4 w-4" />{t('activity_log.export')}
          </button>
          <button type="button" onClick={() => { setCargando(true); setVersion((v) => v + 1) }} disabled={cargando || !disponible} className="inline-flex items-center gap-2 rounded-xl bg-eduai-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${cargando ? 'animate-spin' : ''}`} />{t('dashboard.refresh_data')}
          </button>
        </div>
      </header>

      <div className="flex flex-wrap gap-2">
        <input aria-label={t('activity_log.search')} placeholder={t('activity_log.search')} value={busqueda} onChange={(event) => setBusqueda(event.target.value)} maxLength={100} className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-4 py-2 dark:border-gray-600 dark:bg-eduai-surface dark:text-white" />
        <select aria-label={t('activity_log.filter')} value={filtro} onChange={(event) => setFiltro(event.target.value as 'all' | TipoEvento)} className="rounded-xl border border-gray-200 bg-white px-3 py-2 dark:border-gray-600 dark:bg-eduai-surface dark:text-white">
          <option value="all">{t('activity_log.all')}</option>
          {TIPOS.map((tipo) => <option key={tipo} value={tipo}>{t(`activity_log.types.${tipo}`)}</option>)}
        </select>
      </div>

      {cargando && !eventos.length ? <p role="status" className="text-sm text-gray-500">{t('admin_tools.loading')}</p>
        : error ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-200">{error}</p>
          : visibles.length === 0 ? <p className="text-sm text-gray-500">{t('activity_log.empty')}</p>
            : <ul className="space-y-2">
              {visibles.map((evento) => {
                const { icon: Icono, tone } = ICONOS[evento.event_type]
                return (
                  <li key={evento.event_id} className="flex items-center gap-3 rounded-2xl border border-gray-100 bg-white p-3 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone}`}><Icono className="h-5 w-5" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-eduai-deep dark:text-white">{t(`activity_log.types.${evento.event_type}`)}: <span className="font-normal">{evento.title || '—'}</span></p>
                      <p className="truncate text-xs text-gray-500">{evento.actor || '—'}</p>
                    </div>
                    <time dateTime={evento.occurred_at} className="shrink-0 text-xs text-gray-500">{new Date(evento.occurred_at).toLocaleString()}</time>
                  </li>
                )
              })}
            </ul>}
    </div>
  )
}
