
import './MiHorario.css'
import './Actividades.css'
import actividadesBanner from '../assets/actividades-banner.png'
import { useEffect, useState } from 'react'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { useCalendarEvents } from '../contexts/CalendarEventsContext'
import { CLASES_EDUAI } from '../data/clases'
import { relacionUnica } from '../lib/supabaseRelations'
import { 
  ChevronLeft, ChevronRight, Plus, Circle, CheckCircle2, 
  AlertCircle, Star, Coffee, Calendar as CalendarIcon, Clock, LoaderCircle
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

interface AsignacionCalendario {
  id: string
  title: string
  instructions: string | null
  due_at: string | null
  priority: 'urgente' | 'importante' | 'baja' | null
  courses: { name: string } | { name: string }[] | null
}

const claveFechaLocal = (fecha: Date) =>
  `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`

export default function Actividades() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const { events: eventosCompartidos, reload: recargarEventos, completedActivityIds, completionReady, completionError, savingActivityId: guardandoCalendarioId, setActivityCompleted } = useCalendarEvents()
  const [fechaActual, setFechaActual] = useState(new Date())
  const [actividades, setActividades] = useState<any[]>([])
  const [mostrarNueva, setMostrarNueva] = useState(false)
  const [titulo, setTitulo] = useState('')
  const [curso, setCurso] = useState('')
  const [fecha, setFecha] = useState('')
  const [hora, setHora] = useState('08:00')
  const [prioridad, setPrioridad] = useState<'urgente' | 'importante' | 'baja'>('importante')
  const [estadoCreacion, setEstadoCreacion] = useState('')
  const [estadoActividad, setEstadoActividad] = useState('')
  const [cargandoActividades, setCargandoActividades] = useState(true)
  const [prioridadesDisponibles, setPrioridadesDisponibles] = useState(false)
  const [guardandoActividadId, setGuardandoActividadId] = useState<string | number | null>(null)
  const actividadesConEstado = user?.rol === 'teacher'
    ? actividades.map(actividad => ({ ...actividad, completada: completedActivityIds.has(actividad.id) }))
    : actividades

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setEstadoActividad(t('activities.unconfigured'))
      setActividades([])
      setCargandoActividades(false)
      return
    }

    const cargar = async () => {
      setEstadoActividad('')
      setActividades([])
      setCargandoActividades(true)
      let actividadesQuery = supabase
        .from('assignments')
        .select('id,title,instructions,due_at,priority,published,teacher_id,courses(name)')
        .eq('published', true)
        .order('due_at', { ascending: true })
      if (user?.rol === 'teacher') {
        actividadesQuery = actividadesQuery.eq('teacher_id', user.id)
      }
      let { data, error } = await actividadesQuery
      const sinPrioridades = error?.code === '42703' || error?.code === 'PGRST204'
      setPrioridadesDisponibles(!error)
      if (sinPrioridades) {
        let consultaAnterior = supabase.from('assignments')
          .select('id,title,instructions,due_at,published,teacher_id,courses(name)')
          .eq('published', true).order('due_at', { ascending: true })
        if (user?.rol === 'teacher') consultaAnterior = consultaAnterior.eq('teacher_id', user.id)
        const resultado = await consultaAnterior
        data = resultado.data?.map(item => ({ ...item, priority: null })) ?? null
        error = resultado.error
        setEstadoActividad(t('activities.priority_schema_missing'))
      }

      if (error) {
        console.error(error)
        setEstadoActividad(t('activities.loading_error', { error: error.message }))
        setCargandoActividades(false)
        return
      }

      let estadosEntrega = new Map<string, string>()

      if (user?.rol === 'student') {
        const { data: entregas, error: entregasError } = await supabase
          .from('submissions')
          .select('assignment_id,status')
          .eq('student_id', user.id)
        if (entregasError) {
          console.error(entregasError)
          setEstadoActividad(t('activities.status_load_error', {
            error: entregasError.message,
          }))
          setCargandoActividades(false)
          return
        }

        estadosEntrega = new Map((entregas || []).map((entrega: any) => [
          entrega.assignment_id,
          entrega.status,
        ]))
      }

      setActividades(((data || []) as AsignacionCalendario[]).map((item) => {
        const fechaLimite = item.due_at ? new Date(item.due_at) : null
        return {
          id: item.id,
          titulo: item.title,
          curso: relacionUnica(item.courses)?.name || 'General',
          fecha: fechaLimite ? claveFechaLocal(fechaLimite) : '',
          hora: fechaLimite
            ? `${String(fechaLimite.getHours()).padStart(2, '0')}:${String(fechaLimite.getMinutes()).padStart(2, '0')}`
            : '',
          prioridad: item.priority,
          estadoEntrega: estadosEntrega.get(item.id) || 'draft',
          completada: ['submitted', 'graded', 'late'].includes(estadosEntrega.get(item.id) || ''),
        }
      }))
      setCargandoActividades(false)
    }

    void cargar()
  }, [user?.id, user?.rol, t])

  const year = fechaActual.getFullYear()
  const month = fechaActual.getMonth()
  
  const primerDiaMes = new Date(year, month, 1).getDay() 
  const diasEnMes = new Date(year, month + 1, 0).getDate()
  const diaInicio = primerDiaMes === 0 ? 6 : primerDiaMes - 1 

  const nombresMeses = Array.from({ length: 12 }, (_, index) =>
    new Intl.DateTimeFormat(i18n.resolvedLanguage, { month: 'long' }).format(new Date(year, index, 1))
  )
  const diasSemana = Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(i18n.resolvedLanguage, { weekday: 'short' }).format(new Date(2023, 0, index + 2))
  )

  const mesAnterior = () => setFechaActual(new Date(year, month - 1, 1))
  const mesSiguiente = () => setFechaActual(new Date(year, month + 1, 1))

  const crearActividad = async (event: React.FormEvent) => {
    event.preventDefault()
    setEstadoCreacion('')

    if (!isSupabaseConfigured || !user) {
      setEstadoCreacion(t('activities.unconfigured'))
      return
    }

    if (user.rol !== 'teacher') {
      setEstadoCreacion(t('activities.teachers_only'))
      return
    }
    if (!prioridadesDisponibles) {
      setEstadoCreacion(t('activities.priority_schema_missing'))
      return
    }

    if (!titulo.trim() || !curso.trim() || !fecha) {
      setEstadoCreacion(t('activities.required_fields'))
      return
    }

    const dueAt = new Date(`${fecha}T${hora}:00`).toISOString()

    const { data, error } = await supabase.rpc('create_activity', {
      course_name: curso.trim(),
      activity_title: titulo.trim(),
      activity_instructions: curso.trim(),
      due_at: dueAt,
      priority: prioridad,
    })

    if (error) {
      console.error(error)
      setEstadoCreacion(`${t('activities.create_error')}: ${error.message}`)
      return
    }

    const creada = data as any
    setEstadoCreacion(t('activities.created'))
    setActividades((prev) => [...prev, {
      id: creada.id,
      titulo: creada.title,
      curso: creada.instructions,
      fecha,
      hora,
      prioridad,
      completada: false,
    }])
    recargarEventos()

    setTitulo('')
    setCurso('')
    setFecha('')
    setHora('08:00')
    setPrioridad('importante')
    setMostrarNueva(false)
  }

  const toggleCompletada = async (id: string | number) => {
    if (user?.rol === 'teacher') {
      await setActivityCompleted(String(id), !completedActivityIds.has(String(id)))
      return
    }
    if (!user || user.rol !== 'student' || !isSupabaseConfigured || guardandoActividadId !== null) return

    const actividad = actividades.find((item) => item.id === id)
    if (!actividad) return
    if (actividad.estadoEntrega === 'graded' || actividad.estadoEntrega === 'late') return

    const nuevoEstado = !actividad.completada
    const status = nuevoEstado ? 'submitted' : 'draft'
    setEstadoActividad('')
    setGuardandoActividadId(id)

    try {
      const { data: existente, error: consultaError } = await supabase
        .from('submissions')
        .select('id')
        .eq('assignment_id', id)
        .eq('student_id', user.id)
        .maybeSingle()

      if (consultaError) throw consultaError

      const cambios = {
        status,
        submitted_at: nuevoEstado ? new Date().toISOString() : null,
      }

      if (existente) {
        const { error } = await supabase
          .from('submissions')
          .update(cambios)
          .eq('id', existente.id)
          .eq('student_id', user.id)
        if (error) throw error
      } else {
        const { error } = await supabase
          .from('submissions')
          .insert({
            assignment_id: id,
            student_id: user.id,
            ...cambios,
          })
        if (error) throw error
      }

      setActividades((prev) => prev.map((act) =>
        act.id === id ? { ...act, completada: nuevoEstado, estadoEntrega: status } : act
      ))
    } catch (error) {
      setEstadoActividad(t('activities.status_save_error', {
        error: error instanceof Error ? error.message : t('common.connection_error'),
      }))
    } finally {
      setGuardandoActividadId(null)
    }
  }

  const actividadesDelMes = actividadesConEstado.filter(a => {
    if (!a.fecha) return false
    const d = new Date(a.fecha + 'T12:00:00')
    return d.getMonth() === month && d.getFullYear() === year
  })

  const eventosContenidoDelMes = eventosCompartidos.filter((evento) => {
    if (evento.source !== 'class_content') return false
    const fechaEvento = new Date(evento.dueAt)
    return fechaEvento.getMonth() === month && fechaEvento.getFullYear() === year
  })

  const actividadesPendientes = actividadesConEstado.filter(a => !a.completada).sort((a, b) => {
    const fechaA = a.fecha ? new Date(`${a.fecha}T12:00:00`).getTime() : Number.MAX_SAFE_INTEGER
    const fechaB = b.fecha ? new Date(`${b.fecha}T12:00:00`).getTime() : Number.MAX_SAFE_INTEGER
    return fechaA - fechaB
  })
  const prioridades = [
    { key: 'urgente', label: t('activities.very_urgent'), Icon: AlertCircle, color: 'border-red-300 bg-red-50 text-red-800' },
    { key: 'importante', label: t('activities.important'), Icon: Star, color: 'border-orange-300 bg-orange-50 text-orange-800' },
    { key: 'baja', label: t('activities.can_wait'), Icon: Coffee, color: 'border-green-300 bg-green-50 text-green-800' },
    { key: null, label: t('activities.priority_unknown'), Icon: Circle, color: 'border-gray-300 bg-gray-50 text-gray-700' },
  ]

  const hoy = new Date()
  const esDiaReal = (day: number) => 
    day === hoy.getDate() && month === hoy.getMonth() && year === hoy.getFullYear()


  return (
    <div className="edu-actividades p-6 max-w-7xl mx-auto space-y-6">

      <header className="mh-banner act-banner">

        <div className="mh-aurora mh-aurora-1" />
        <div className="mh-aurora mh-aurora-2" />

        <span className="mh-star mh-star-1">✦</span>
        <span className="mh-star mh-star-2">✧</span>
        <span className="mh-star mh-star-3">✦</span>
        <span className="mh-star mh-star-4">✧</span>
        <span className="mh-star mh-star-5">✦</span>

        <div className="mh-banner-content">

          <h1 className="mh-title">
            Tareas y <b className="mh-title-accent">evaluaciones</b>
          </h1>

          <div className="mh-title-line" />

          <h2 className="mh-subtitle">
            Organiza tus pendientes, conquista tus metas.
          </h2>

          <p className="mh-description">
            {t('activities.description')}
          </p>

        </div>

        <div className="mh-illustration">

          <div className="mh-halo" />

          <div className="mh-orbit mh-orbit-1" />
          <div className="mh-orbit mh-orbit-2" />

          <img
            src={actividadesBanner}
            alt="KORA - Tareas y evaluaciones"
            className="mh-banner-image"
          />

        </div>

      </header>

      {user?.rol === 'teacher' && (
        <div className="act-teacher-actions">
          <button
            onClick={() => setMostrarNueva(true)}
            className="act-new-button"
          >
            <Plus className="w-5 h-5" />
            {t('activities.new')}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* CALENDARIO */}

        <div className="act-calendar lg:col-span-5 bg-white p-6 rounded-2xl shadow-sm border border-gray-100 h-fit">
          
          <div className="act-calendar-header flex justify-between items-center mb-6">
            <button type="button" onClick={mesAnterior} aria-label={t('activities.previous_month')} className="p-2 hover:bg-gray-100 rounded-full transition"><ChevronLeft className="w-5 h-5 text-gray-600"/></button>
            <h2 className="text-xl font-bold text-gray-800 capitalize">{nombresMeses[month]} {year}</h2>
            <button type="button" onClick={mesSiguiente} aria-label={t('activities.next_month')} className="p-2 hover:bg-gray-100 rounded-full transition"><ChevronRight className="w-5 h-5 text-gray-600"/></button>
          </div>

          <div className="act-weekdays grid grid-cols-7 gap-1 text-center mb-2">
            {diasSemana.map(d => <div key={d} className="text-xs font-bold text-gray-400 py-2">{d}</div>)}
          </div>
          
          <div className="act-days grid grid-cols-7 gap-1">
            {Array.from({ length: diaInicio }).map((_, i) => <div key={`empty-${i}`} />)}
            
            {Array.from({ length: diasEnMes }).map((_, i) => {
              const day = i + 1
              const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
              const tieneActividad = actividadesDelMes.some(a => a.fecha === dateStr && !a.completada)
                || eventosContenidoDelMes.some((evento) => claveFechaLocal(new Date(evento.dueAt)) === dateStr)
              const esHoy = esDiaReal(day)

              return (
                <div key={day} title={t(tieneActividad ? 'calendar.highlighted_days' : 'activities.no_due_date')} className={`relative aspect-square flex items-center justify-center rounded-lg text-sm font-medium transition ${esHoy ? 'bg-eduai-primary text-white shadow-md' : tieneActividad ? 'bg-amber-100 font-extrabold text-amber-950 ring-2 ring-inset ring-amber-400' : 'text-gray-700'}`}>
                  {day}
                  {tieneActividad && !esHoy && (
                    <span className="absolute bottom-1 w-1.5 h-1.5 bg-amber-600 rounded-full"></span>
                  )}
                </div>
              )
            })}
          </div>

          <div className="mt-6 pt-6 border-t border-gray-100 space-y-2">
            <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">{t('activities.priorities')}</p>
            <div className="grid gap-2 sm:grid-cols-2" aria-label={t('activities.priorities')}>
              {prioridades.map(({ key, label, Icon, color }) => (
                <div key={key || 'unknown'} className={`flex items-center gap-2 rounded-xl border px-3 py-3 ${color}`}>
                  <Icon className="h-5 w-5 shrink-0" />
                  <span className="flex-1 text-sm font-bold">{label}</span>
                  <span className="text-xl font-extrabold">{cargandoActividades || estadoActividad || (user?.rol === 'teacher' && !completionReady) ? '—' : actividadesPendientes.filter(act => act.prioridad === key).length}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-500">{t('activities.priority_count_note')}</p>
          </div>
        </div>

        {/* LISTA DE TAREAS */}
        <div className="lg:col-span-7 space-y-4">
          {user?.rol === 'teacher' && completionError && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{completionError}<button type="button" onClick={recargarEventos} className="ml-2 font-semibold underline">{t('calendar.retry')}</button></div>}
          {estadoActividad && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {estadoActividad}
            </p>
          )}
          <div className="act-upcoming flex justify-between items-end pb-2 border-b border-gray-200">
            <h3 className="text-xl font-bold text-gray-800">{t('activities.upcoming')}</h3>
            <span className="text-sm text-gray-500">{user?.rol === 'teacher' && !completionReady ? '—' : t('activities.pending_count', { count: actividadesPendientes.length })}</span>
          </div>

          {actividadesPendientes.length === 0 ? (
            <div className="act-empty text-center py-10 bg-gray-50 rounded-xl border border-dashed border-gray-300">
              <CheckCircle2 className="w-12 h-12 text-green-500 mx-auto mb-2 opacity-50"/>
              <p className="text-gray-500 font-medium">{t('activities.all_done')}</p>
            </div>
          ) : (
            actividadesPendientes.map((act) => (
              <div 
                key={act.id} 
                // 👇 AQUÍ ESTABA EL ERROR: Cadena corregida y completa
                className={`group bg-white p-5 rounded-xl border-l-4 shadow-sm hover:shadow-md transition-all flex items-start gap-4 ${
                  act.prioridad === 'urgente' ? 'border-red-500' : act.prioridad === 'importante' ? 'border-orange-400' : act.prioridad === 'baja' ? 'border-green-400' : 'border-gray-400'
                }`}
              >
                {(user?.rol === 'teacher' || user?.rol === 'student' && !['graded', 'late'].includes(act.estadoEntrega)) && (
                  <button
                    type="button"
                    onClick={() => toggleCompletada(act.id)}
                    disabled={guardandoActividadId !== null || guardandoCalendarioId !== null || (user?.rol === 'teacher' && !completionReady)}
                    aria-pressed={act.completada}
                    aria-label={`${t(act.completada ? 'activities.mark_pending' : 'activities.mark_completed')}: ${act.titulo}`}
                    className="mt-1 inline-flex shrink-0 items-center text-eduai-primary transition-colors hover:text-eduai-deep disabled:opacity-50"
                    title={act.completada ? t('activities.mark_pending') : t('activities.mark_completed')}
                  >
                    {guardandoActividadId === act.id || guardandoCalendarioId === act.id
                      ? <LoaderCircle className="h-6 w-6 animate-spin" />
                      : act.completada
                      ? <CheckCircle2 className="w-6 h-6 text-green-500" />
                      : <Circle className="w-6 h-6" />}
                  </button>
                )}
                {user?.rol === 'student' && ['graded', 'late'].includes(act.estadoEntrega) && (
                  <span className="shrink-0 text-xs text-gray-500">
                    {act.estadoEntrega === 'graded' ? t('activities.already_graded') : t('activities.submitted_late')}
                  </span>
                )}

                <div className="flex-1">
                  <h4 className="font-bold text-gray-800 text-lg group-hover:text-eduai-primary transition-colors">{act.titulo}</h4>
                  <p className="text-sm text-gray-500 mb-3">{act.curso}</p>
                  
                  <div className="flex items-center gap-4 text-xs font-medium text-gray-400">
                    <span className="flex items-center gap-1 bg-gray-50 px-2 py-1 rounded"><CalendarIcon className="w-3 h-3"/> {act.fecha ? new Date(`${act.fecha}T12:00:00`).toLocaleDateString(i18n.resolvedLanguage) : t('activities.no_due_date')}</span>
                    {act.hora && <span className="flex items-center gap-1 bg-gray-50 px-2 py-1 rounded"><Clock className="w-3 h-3"/> {act.hora}</span>}
                    
                    <span className={`ml-auto px-2 py-1 rounded-full capitalize ${
                      act.prioridad === 'urgente' ? 'bg-red-50 text-red-600' : act.prioridad === 'importante' ? 'bg-orange-50 text-orange-600' : act.prioridad === 'baja' ? 'bg-green-50 text-green-600' : 'bg-gray-100 text-gray-600'
                    }`}>
                      {act.prioridad === 'urgente' ? t('activities.very_urgent') : act.prioridad === 'importante' ? t('activities.important') : act.prioridad === 'baja' ? t('activities.can_wait') : t('activities.priority_unknown')}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
          
          {actividadesConEstado.some(a => a.completada) && (
            <div className="pt-6">
               <h3 className="text-sm font-bold text-gray-400 uppercase tracking-wider mb-3">{t('activities.recently_completed')}</h3>
               {actividadesConEstado.filter(a => a.completada).map(act => (
                 <div key={act.id} className="flex items-center justify-between gap-3 p-3 bg-gray-50 rounded-lg mb-2">
                   <div className="flex min-w-0 items-center gap-3">
                     <CheckCircle2 className="w-5 h-5 shrink-0 text-green-500" />
                     <span className="truncate text-sm text-gray-600 line-through">{act.titulo}</span>
                   </div>
                   {(user?.rol === 'teacher' || user?.rol === 'student' && act.estadoEntrega === 'submitted') && (
                     <button
                       type="button"
                       onClick={() => toggleCompletada(act.id)}
                       disabled={guardandoActividadId !== null || guardandoCalendarioId !== null || (user?.rol === 'teacher' && !completionReady)}
                       className="shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-200 disabled:opacity-50"
                     >
                       {guardandoActividadId === act.id || guardandoCalendarioId === act.id ? t('activities.saving_status') : t('activities.mark_pending')}
                     </button>
                   )}
                   {user?.rol === 'student' && ['graded', 'late'].includes(act.estadoEntrega) && (
                     <span className="shrink-0 text-xs text-gray-500">
                       {act.estadoEntrega === 'graded' ? t('activities.already_graded') : t('activities.submitted_late')}
                     </span>
                   )}
                 </div>
               ))}
            </div>
          )}

        </div>
      </div>

      {/* FORMULARIO NUEVA ACTIVIDAD */}
      {mostrarNueva && (
        <div className="fixed inset-0 z-[70] bg-black/40 flex items-center justify-center p-4">
          <form onSubmit={crearActividad} className="w-full max-w-lg bg-white rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-eduai-deep">{t('activities.new')}</h2>
              <button type="button" onClick={() => setMostrarNueva(false)} className="text-gray-400 hover:text-gray-700">{t('activities.close')}</button>
            </div>

            {estadoCreacion && (
              <div className={`px-3 py-2 rounded-lg text-sm ${estadoCreacion === t('activities.created') ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
                {estadoCreacion}
              </div>
            )}

            <input
              value={titulo}
              onChange={(event) => setTitulo(event.target.value)}
              placeholder={t('activities.activity_title_placeholder')}
              className="w-full px-4 py-3 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-eduai-primary"
              required
            />
            <select
              value={curso}
              onChange={(event) => setCurso(event.target.value)}
              className="w-full px-4 py-3 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-eduai-primary"
              required
            >
              <option value="">{t('activities.select_class')}</option>
              {CLASES_EDUAI.map((clase) => (
                <option key={clase.id} value={`${clase.grado} ${clase.seccion}`}>{clase.etiqueta} · {clase.materia}</option>
              ))}
            </select>

            <div className="grid grid-cols-2 gap-3">
              <input type="date" value={fecha} onChange={(event) => setFecha(event.target.value)} className="px-4 py-3 border border-gray-200 rounded-xl" required />
              <input type="time" value={hora} onChange={(event) => setHora(event.target.value)} className="px-4 py-3 border border-gray-200 rounded-xl" required />
            </div>

            <select value={prioridad} onChange={(event) => setPrioridad(event.target.value as any)} className="w-full px-4 py-3 border border-gray-200 rounded-xl">
              <option value="urgente">{t('activities.very_urgent')}</option>
              <option value="importante">{t('activities.important')}</option>
              <option value="baja">{t('activities.can_wait')}</option>
            </select>

            <button type="submit" className="w-full bg-eduai-primary text-white py-3 rounded-xl font-bold">
              {t('activities.create')}
            </button>
          </form>
        </div>
      )}
    </div>
  )
}