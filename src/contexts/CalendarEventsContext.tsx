import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from './AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { CLASES_EDUAI } from '../data/clases'
import { relacionUnica } from '../lib/supabaseRelations'

export interface CalendarEvent {
  id: string
  title: string
  dueAt: string
  source: 'assignment' | 'evaluation' | 'class_content'
  href: string
  details?: string
  courseName?: string
  classGrade?: string
  classSection?: string
  assignmentId?: string
}

interface CalendarEventsContextValue {
  events: CalendarEvent[]
  loading: boolean
  error: string
  reload: () => void
  completedActivityIds: ReadonlySet<string>
  completionReady: boolean
  completionError: string
  savingActivityId: string | null
  setActivityCompleted: (assignmentId: string, completed: boolean) => Promise<boolean>
}

interface AssignmentRow {
  id: string
  title: string
  instructions: string | null
  due_at: string | null
  courses: { name: string } | { name: string }[] | null
}

interface ClassContentRow {
  id: string
  title: string
  instructions: string
  due_at: string | null
  class_grade: string
  class_section: string
}

const CalendarEventsContext = createContext<CalendarEventsContextValue | null>(null)

export function CalendarEventsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const { t } = useTranslation()
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [completedActivityIds, setCompletedActivityIds] = useState<ReadonlySet<string>>(new Set())
  const [completionReady, setCompletionReady] = useState(false)
  const [completionError, setCompletionError] = useState('')
  const [savingActivityId, setSavingActivityId] = useState<string | null>(null)
  const completionBusy = useRef(false)
  const completionRevision = useRef(0)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const reload = useCallback(() => setRevision((value) => value + 1), [])

  const setActivityCompleted = useCallback(async (assignmentId: string, completed: boolean) => {
    if (completionBusy.current) return false
    if (user?.rol !== 'teacher' || !isSupabaseConfigured || !completionReady) {
      setCompletionError(t('activities.teacher_status_error'))
      return false
    }
    completionBusy.current = true; completionRevision.current++
    setSavingActivityId(assignmentId); setCompletionError('')
    try {
      const { data, error: failure } = await supabase.rpc('set_teacher_activity_completed', {
        p_assignment_id: assignmentId, p_completed: completed,
      })
      if (failure) throw failure
      if (data !== completed) throw new Error('invalid_completion_response')
      if (!mounted.current) return false
      setCompletedActivityIds(previous => {
        const next = new Set(previous)
        if (completed) next.add(assignmentId)
        else next.delete(assignmentId)
        return next
      })
      return true
    } catch {
      console.error('Calendar: activity completion could not be saved')
      if (mounted.current) setCompletionError(t('activities.teacher_status_error'))
      return false
    } finally {
      completionRevision.current++; completionBusy.current = false
      if (mounted.current) setSavingActivityId(null)
    }
  }, [user?.rol, completionReady, t])

  useEffect(() => {
    let cancelado = false

    const cargarEventos = async (mostrarCarga: boolean) => {
      if (!user || !isSupabaseConfigured || user.rol === 'admin') {
        setEvents([])
        setError(!isSupabaseConfigured ? 'not_configured' : '')
        setLoading(false)
        setCompletionReady(false)
        setCompletedActivityIds(new Set())
        return
      }

      if (mostrarCarga) setLoading(true)
      const ahora = new Date()
      const desde = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()).toISOString()
      const hasta = new Date(ahora.getTime() + 90 * 24 * 60 * 60 * 1000).toISOString()

      try {
        let contenidosQuery = supabase
          .from('class_contents')
          .select('id,title,instructions,due_at,class_grade,class_section')
          .eq('is_private', false)
          .not('due_at', 'is', null)
          .gte('due_at', desde)
          .lte('due_at', hasta)
          .order('due_at', { ascending: true })
          .limit(100)

        let actividadesQuery = supabase
          .from('assignments')
          .select('id,title,instructions,due_at,courses(name)')
          .eq('published', true)
          .not('due_at', 'is', null)
          .gte('due_at', desde)
          .lte('due_at', hasta)
          .order('due_at', { ascending: true })
          .limit(100)

        if (user.rol === 'teacher') {
          contenidosQuery = contenidosQuery.eq('teacher_id', user.id)
          actividadesQuery = actividadesQuery.eq('teacher_id', user.id)
        }

        const completionVersion = completionRevision.current
        const [contenidosResult, actividadesResult, completionResult] = await Promise.all([
          contenidosQuery,
          actividadesQuery,
          user.rol === 'teacher'
            ? supabase.from('teacher_calendar_completions').select('assignment_id,completed_at').eq('teacher_id', user.id)
            : Promise.resolve({ data: [], error: null }),
        ])

        if (cancelado) return
        if (completionVersion === completionRevision.current && !completionBusy.current && user.rol === 'teacher') {
          const valid = Array.isArray(completionResult.data) && completionResult.data.every(row =>
            row && typeof row.assignment_id === 'string' && typeof row.completed_at === 'string'
            && Number.isFinite(Date.parse(row.completed_at)))
          if (completionResult.error || !valid) {
            console.error('Calendar: activity completion could not be loaded')
            setCompletionError(t('activities.teacher_status_error'))
            setCompletionReady(false)
          } else {
            setCompletedActivityIds(new Set(completionResult.data.map(row => row.assignment_id)))
            setCompletionReady(true); setCompletionError('')
          }
        }

        const errores = [
          contenidosResult.error?.message,
          actividadesResult.error?.message,
        ].filter((mensaje): mensaje is string => Boolean(mensaje))
        setError(errores.join(' · '))

        const contenidos = (contenidosResult.data || []) as ClassContentRow[]
        const actividades = (actividadesResult.data || []) as AssignmentRow[]
        const eventosContenido: CalendarEvent[] = contenidos.flatMap((contenido) => {
          if (!contenido.due_at) return []
          const clase = CLASES_EDUAI.find((item) =>
            item.grado === contenido.class_grade && item.seccion === contenido.class_section
          )
          return [{
            id: `content:${contenido.id}`,
            title: contenido.title,
            dueAt: contenido.due_at,
            source: 'class_content',
            href: clase ? `/clases/${clase.id}` : '/clases',
            details: contenido.instructions,
            courseName: clase?.materia || `${contenido.class_grade} ${contenido.class_section}`,
            classGrade: contenido.class_grade,
            classSection: contenido.class_section,
          }]
        })
        const eventosActividades: CalendarEvent[] = actividades.flatMap((actividad) => {
          if (!actividad.due_at) return []
          const esEvaluacion = /\b(evaluaci[oó]n|examen|prueba|quiz|test)\b/i.test(
            `${actividad.title} ${actividad.instructions || ''}`,
          )
          return [{
            id: `assignment:${actividad.id}`,
            assignmentId: actividad.id,
            title: actividad.title,
            dueAt: actividad.due_at,
            source: esEvaluacion ? 'evaluation' : 'assignment',
            href: '/actividades',
            details: actividad.instructions || '',
            courseName: relacionUnica(actividad.courses)?.name,
          }]
        })

        setEvents([...eventosContenido, ...eventosActividades].sort(
          (a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()
        ))
        setLoading(false)
      } catch (error) {
        if (cancelado) return
        setError(error instanceof Error ? error.message : 'Calendar request failed.')
        if (user.rol === 'teacher') {
          setCompletionError(t('activities.teacher_status_error'))
          setCompletionReady(false)
        }
        setLoading(false)
      }
    }

    void cargarEventos(true)
    const actualizar = () => { void cargarEventos(false) }
    const intervalo = window.setInterval(actualizar, 30000)
    window.addEventListener('focus', actualizar)

    return () => {
      cancelado = true
      window.clearInterval(intervalo)
      window.removeEventListener('focus', actualizar)
    }
  }, [user?.id, user?.rol, revision, t])

  return (
    <CalendarEventsContext.Provider value={{ events, loading, error, reload, completedActivityIds, completionReady, completionError, savingActivityId, setActivityCompleted }}>
      {children}
    </CalendarEventsContext.Provider>
  )
}

export function useCalendarEvents() {
  const context = useContext(CalendarEventsContext)
  if (!context) throw new Error('useCalendarEvents must be used within CalendarEventsProvider')
  return context
}
