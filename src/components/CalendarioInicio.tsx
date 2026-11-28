import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  BellRing, CalendarDays, ChevronLeft, ChevronRight, Clock, RefreshCw, X,
} from 'lucide-react'
import { useCalendarEvents } from '../contexts/CalendarEventsContext'
import type { CalendarEvent } from '../contexts/CalendarEventsContext'
import { textoPlanoEnriquecido } from '../lib/contenidoEnriquecido'

const fechaClave = (fecha: Date) =>
  `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`

const colorTipo = (tipo: CalendarEvent['source']) => {
  if (tipo === 'evaluation') return 'bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-200'
  if (tipo === 'class_content') return 'bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-200'
  return 'bg-orange-50 text-orange-700 dark:bg-orange-900/30 dark:text-orange-200'
}

export default function CalendarioInicio() {
  const { t, i18n } = useTranslation()
  const { events, loading, error, reload } = useCalendarEvents()
  const [mesActual, setMesActual] = useState(() => {
    const hoy = new Date()
    return new Date(hoy.getFullYear(), hoy.getMonth(), 1)
  })
  const [diaSeleccionado, setDiaSeleccionado] = useState(() => fechaClave(new Date()))
  const [permisoNotificaciones, setPermisoNotificaciones] = useState<NotificationPermission | 'unsupported'>(() =>
    'Notification' in window ? window.Notification.permission : 'unsupported'
  )
  const [eventoSeleccionado, setEventoSeleccionado] = useState<CalendarEvent | null>(null)

  const year = mesActual.getFullYear()
  const month = mesActual.getMonth()
  const dias = useMemo(() => {
    const total = new Date(year, month + 1, 0).getDate()
    const offset = (new Date(year, month, 1).getDay() + 6) % 7
    return [
      ...Array.from({ length: offset }, () => null),
      ...Array.from({ length: total }, (_, index) => new Date(year, month, index + 1)),
    ]
  }, [year, month])

  const diasSemana = useMemo(() =>
    Array.from({ length: 7 }, (_, index) =>
      new Intl.DateTimeFormat(i18n.resolvedLanguage, { weekday: 'short' })
        .format(new Date(2023, 0, index + 2))
    ), [i18n.resolvedLanguage])

  const tiposPorDia = useMemo(() => {
    const mapa = new Map<string, Set<CalendarEvent['source']>>()
    events.forEach((evento) => {
      const clave = fechaClave(new Date(evento.dueAt))
      const tipos = mapa.get(clave) || new Set<CalendarEvent['source']>()
      tipos.add(evento.source)
      mapa.set(clave, tipos)
    })
    return mapa
  }, [events])

  const eventosDelDia = events.filter((evento) =>
    fechaClave(new Date(evento.dueAt)) === diaSeleccionado
    && new Date(evento.dueAt).getTime() >= Date.now()
  )
  const proximasActividades = events
    .filter((evento) => new Date(evento.dueAt).getTime() >= Date.now())
    .slice(0, 4)
  const fechaElegida = new Date(`${diaSeleccionado}T12:00:00`)

  const cambiarMes = (cantidad: number) => {
    const siguienteMes = new Date(year, month + cantidad, 1)
    setMesActual(siguienteMes)
    setDiaSeleccionado(fechaClave(siguienteMes))
  }

  const activarAlarmas = async () => {
    if (!('Notification' in window)) {
      setPermisoNotificaciones('unsupported')
      return
    }
    const permiso = window.Notification.permission === 'default'
      ? await window.Notification.requestPermission()
      : window.Notification.permission
    setPermisoNotificaciones(permiso)
  }

  const nombreMes = new Intl.DateTimeFormat(i18n.resolvedLanguage, { month: 'long' })
    .format(mesActual)
  const formatoFechaHora = (valor: string) =>
    new Intl.DateTimeFormat(i18n.resolvedLanguage, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(valor))

  return (
    <section className="overflow-hidden rounded-3xl border border-blue-100 bg-white shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
      <div className="flex flex-col gap-4 bg-gradient-to-r from-eduai-deep to-eduai-primary p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold">
            <CalendarDays className="h-5 w-5" /> {t('calendar.title')}
          </h2>
          <p className="mt-1 text-sm text-blue-100">{t('calendar.description')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void activarAlarmas()}
            disabled={permisoNotificaciones === 'granted'}
            className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2 text-sm font-semibold transition hover:bg-white/25 disabled:cursor-default disabled:opacity-80"
          >
            <BellRing className="h-4 w-4" />
            {permisoNotificaciones === 'granted'
              ? t('calendar.alarm_enabled')
              : t('calendar.enable_alarm')}
          </button>
          <Link to="/actividades" className="rounded-xl bg-white px-3 py-2 text-sm font-bold text-eduai-deep transition hover:bg-blue-50">
            {t('calendar.view_all')}
          </Link>
        </div>
      </div>

      <div className="p-5 sm:p-6">
        {permisoNotificaciones === 'denied' && (
          <p role="status" className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
            {t('calendar.alarm_permission_denied')}
          </p>
        )}
        {permisoNotificaciones === 'unsupported' && (
          <p role="status" className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
            {t('calendar.alarm_unsupported')}
          </p>
        )}
        {error && (
          <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-200">
            <span>{error === 'not_configured' ? t('dashboard.configure_supabase') : t('calendar.load_error', { error })}</span>
            <button type="button" onClick={reload} className="inline-flex items-center gap-1 font-semibold">
              <RefreshCw className="h-4 w-4" /> {t('calendar.retry')}
            </button>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
          <div className="rounded-2xl border border-gray-100 p-4 dark:border-gray-700 sm:p-5">
            <div className="mb-4 flex items-center justify-between">
              <button type="button" onClick={() => cambiarMes(-1)} aria-label={t('calendar.previous_month')} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700">
                <ChevronLeft className="h-5 w-5" />
              </button>
              <h3 className="text-base font-bold capitalize text-eduai-deep dark:text-white">{nombreMes} {year}</h3>
              <button type="button" onClick={() => cambiarMes(1)} aria-label={t('calendar.next_month')} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700">
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-2 grid grid-cols-7 gap-1 text-center">
              {diasSemana.map((dia, index) => (
                <span key={`${dia}-${index}`} className="py-2 text-[11px] font-bold uppercase text-gray-400">{dia}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {dias.map((dia, index) => {
                if (!dia) return <span key={`vacio-${index}`} />
                const clave = fechaClave(dia)
                const tipos = [...(tiposPorDia.get(clave) || [])]
                const seleccionado = clave === diaSeleccionado
                const esHoy = clave === fechaClave(new Date())
                return (
                  <button
                    key={clave}
                    type="button"
                    onClick={() => setDiaSeleccionado(clave)}
                    aria-label={t('calendar.select_day', { date: dia.toLocaleDateString(i18n.resolvedLanguage) })}
                    aria-pressed={seleccionado}
                    className={`relative flex aspect-square items-center justify-center rounded-xl text-sm font-semibold transition ${
                      seleccionado
                        ? 'bg-eduai-primary text-white shadow'
                        : tipos.length > 0
                          ? 'bg-amber-100 font-extrabold text-amber-950 ring-2 ring-amber-400/70 hover:bg-amber-200 dark:bg-amber-500/25 dark:text-amber-100 dark:ring-amber-400/60'
                        : esHoy
                          ? 'bg-blue-50 text-eduai-primary ring-1 ring-eduai-primary/30 dark:bg-blue-900/30'
                          : 'text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700'
                    }`}
                  >
                    {dia.getDate()}
                    {tipos.length > 0 && (
                      <span className="absolute bottom-1 flex gap-0.5">
                        {tipos.map((tipo) => (
                          <span
                            key={tipo}
                            className={`h-1.5 w-1.5 rounded-full ${
                              seleccionado ? 'bg-white' : tipo === 'evaluation' ? 'bg-rose-500' : tipo === 'class_content' ? 'bg-violet-500' : 'bg-orange-500'
                            }`}
                          />
                        ))}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
            <p className="mt-4 flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400"><span className="h-3 w-3 rounded bg-amber-200 ring-1 ring-amber-400" />{t('calendar.highlighted_days')}</p>
            {loading && <p className="mt-3 text-center text-xs text-gray-400">{t('calendar.loading')}</p>}
          </div>

          <div className="space-y-5">
            <div>
              <h3 className="mb-3 font-bold text-eduai-deep dark:text-white">
                {t('calendar.events_on', { date: fechaElegida.toLocaleDateString(i18n.resolvedLanguage, { day: 'numeric', month: 'long' }) })}
              </h3>
              {eventosDelDia.length > 0 ? (
                <div className="space-y-2">
                  {eventosDelDia.map((evento) => (
                    <button key={evento.id} type="button" onClick={() => setEventoSeleccionado(evento)} className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition hover:shadow-sm ${colorTipo(evento.source)}`}>
                      <Clock className="mt-0.5 h-4 w-4 flex-shrink-0 text-eduai-primary" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{textoPlanoEnriquecido(evento.title)}</span>
                        <span className="mt-1 block text-xs text-gray-500">{formatoFechaHora(evento.dueAt)}</span>
                      </span>
                      <span className="ml-auto flex-shrink-0 rounded-full bg-white/70 px-2 py-1 text-[10px] font-bold dark:bg-gray-950/30">
                        {t(`calendar.${evento.source}`)}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-500 dark:bg-gray-800">
                  {t(loading ? 'calendar.loading' : 'calendar.no_events')}
                </p>
              )}
            </div>

            <div className="border-t border-gray-100 pt-4 dark:border-gray-700">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-bold text-eduai-deep dark:text-white">{t('calendar.upcoming')}</h3>
                <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-bold text-eduai-primary dark:bg-blue-900/30">{proximasActividades.length}</span>
              </div>
              {proximasActividades.length > 0 ? (
                <div className="space-y-2">
                  {proximasActividades.map((evento) => (
                    <button key={evento.id} type="button" onClick={() => setEventoSeleccionado(evento)} className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left transition hover:bg-gray-50 dark:hover:bg-gray-800">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-gray-700 dark:text-gray-200">{textoPlanoEnriquecido(evento.title)}</span>
                        <span className="mt-0.5 block text-xs text-gray-500">{formatoFechaHora(evento.dueAt)}</span>
                      </span>
                      <span className={`flex-shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${colorTipo(evento.source)}`}>
                        {t(`calendar.${evento.source}`)}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-500">{t('calendar.no_upcoming')}</p>
              )}
            </div>
          </div>
        </div>
      </div>
      {eventoSeleccionado && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"
          onClick={(event) => {
            if (event.target === event.currentTarget) setEventoSeleccionado(null)
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="student-calendar-event-title"
            className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-eduai-surface"
          >
            <header className="flex items-start justify-between gap-4 bg-gradient-to-r from-eduai-deep to-eduai-primary p-5 text-white">
              <div>
                <span className="inline-flex rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold">
                  {t(`calendar.${eventoSeleccionado.source}`)}
                </span>
                <h2 id="student-calendar-event-title" className="mt-2 text-xl font-bold">
                  {textoPlanoEnriquecido(eventoSeleccionado.title)}
                </h2>
                {eventoSeleccionado.courseName && (
                  <p className="mt-1 text-sm text-blue-100">{eventoSeleccionado.courseName}</p>
                )}
              </div>
              <button
                type="button"
                aria-label={t('calendar.close_details')}
                onClick={() => setEventoSeleccionado(null)}
                className="rounded-lg p-2 text-white/80 transition hover:bg-white/15 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </header>
            <div className="space-y-4 p-5">
              <p className="flex items-center gap-2 text-sm font-medium text-gray-600 dark:text-gray-300">
                <Clock className="h-4 w-4 text-eduai-primary" />
                {formatoFechaHora(eventoSeleccionado.dueAt)}
              </p>
              {eventoSeleccionado.details && (
                <p className="whitespace-pre-line rounded-xl bg-gray-50 p-4 text-sm leading-relaxed text-gray-700 dark:bg-gray-800 dark:text-gray-200">
                  {textoPlanoEnriquecido(eventoSeleccionado.details)}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEventoSeleccionado(null)} className="rounded-lg px-4 py-2 text-sm font-semibold text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700">
                  {t('calendar.close_details')}
                </button>
                <Link to={eventoSeleccionado.href} onClick={() => setEventoSeleccionado(null)} className="rounded-lg bg-eduai-primary px-4 py-2 text-sm font-bold text-white transition hover:bg-eduai-deep">
                  {t('calendar.open_activity')}
                </Link>
              </div>
            </div>
          </section>
        </div>
      )}
    </section>
  )
}