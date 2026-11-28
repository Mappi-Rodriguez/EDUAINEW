import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Check, Circle, LoaderCircle, Plus, Target, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'

interface ObjetivoAcademico {
  id: string
  student_id: string
  title: string
  description: string | null
  target_date: string | null
  completed: boolean
  created_at: string
}

const claveLocal = (studentId: string) => `eduai:student-goals:${studentId}`
const tablaNoDisponible = (code?: string) => code === 'PGRST205' || code === '42P01'

const esObjetivoAcademico = (value: unknown): value is ObjetivoAcademico => {
  if (!value || typeof value !== 'object') return false
  const objetivo = value as Partial<ObjetivoAcademico>
  return typeof objetivo.id === 'string'
    && typeof objetivo.student_id === 'string'
    && typeof objetivo.title === 'string'
    && typeof objetivo.completed === 'boolean'
    && typeof objetivo.created_at === 'string'
}

export default function ObjetivosEstudiante() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const [objetivos, setObjetivos] = useState<ObjetivoAcademico[]>([])
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState(false)
  const [faltaTabla, setFaltaTabla] = useState(false)
  const [intentoCarga, setIntentoCarga] = useState(0)
  const [titulo, setTitulo] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [fechaObjetivo, setFechaObjetivo] = useState('')
  const [objetivoEnProceso, setObjetivoEnProceso] = useState<string | null>(null)

  useEffect(() => {
    let cancelado = false

    const cargar = async () => {
      if (!user || user.rol !== 'student') {
        setObjetivos([])
        setCargando(false)
        return
      }

      setCargando(true)
      setError(false)
      setFaltaTabla(false)
      if (isSupabaseConfigured) {
        const { data, error: errorConsulta } = await supabase
          .from('student_goals')
          .select('id,student_id,title,description,target_date,completed,created_at')
          .eq('student_id', user.id)
          .order('completed', { ascending: true })
          .order('target_date', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: false })

        if (cancelado) return
        if (errorConsulta) {
          console.error('No se pudieron cargar los objetivos académicos:', errorConsulta)
          setObjetivos([])
          setError(true)
          setFaltaTabla(tablaNoDisponible(errorConsulta.code))
        } else {
          setObjetivos((data || []) as ObjetivoAcademico[])
        }
      } else {
        try {
          const almacenados: unknown = JSON.parse(localStorage.getItem(claveLocal(user.id)) || '[]')
          if (!Array.isArray(almacenados) || !almacenados.every(esObjetivoAcademico)) {
            throw new Error('El almacenamiento local de objetivos no tiene un formato válido.')
          }
          if (!cancelado) setObjetivos(almacenados)
        } catch (errorCarga) {
          console.error('No se pudieron cargar los objetivos académicos locales:', errorCarga)
          if (!cancelado) {
            setObjetivos([])
            setError(true)
          }
        }
      }

      if (!cancelado) setCargando(false)
    }

    void cargar()
    return () => { cancelado = true }
  }, [user?.id, user?.rol, intentoCarga])

  const ordenados = useMemo(
    () => [...objetivos].sort((a, b) => Number(a.completed) - Number(b.completed)
      || (a.target_date || '9999-12-31').localeCompare(b.target_date || '9999-12-31')
      || b.created_at.localeCompare(a.created_at)),
    [objetivos],
  )

  const guardarLocal = (actualizados: ObjetivoAcademico[]) => {
    if (!user) return false
    try {
      localStorage.setItem(claveLocal(user.id), JSON.stringify(actualizados))
      return true
    } catch (errorGuardado) {
      console.error('No se pudieron guardar los objetivos académicos locales:', errorGuardado)
      setError(true)
      return false
    }
  }

  const crearObjetivo = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!user || user.rol !== 'student' || !titulo.trim()) return

    setGuardando(true)
    setError(false)
    if (isSupabaseConfigured) {
      const { data, error: errorInsercion } = await supabase
        .from('student_goals')
        .insert({
          student_id: user.id,
          title: titulo.trim(),
          description: descripcion.trim() || null,
          target_date: fechaObjetivo || null,
        })
        .select('id,student_id,title,description,target_date,completed,created_at')
        .single()

      if (errorInsercion) {
        console.error('No se pudo guardar el objetivo académico:', errorInsercion)
        setError(true)
        setFaltaTabla(tablaNoDisponible(errorInsercion.code))
      } else {
        setObjetivos((anteriores) => [data as ObjetivoAcademico, ...anteriores])
        setTitulo('')
        setDescripcion('')
        setFechaObjetivo('')
      }
    } else {
      const nuevo: ObjetivoAcademico = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        student_id: user.id,
        title: titulo.trim(),
        description: descripcion.trim() || null,
        target_date: fechaObjetivo || null,
        completed: false,
        created_at: new Date().toISOString(),
      }
      const actualizados = [nuevo, ...objetivos]
      if (guardarLocal(actualizados)) {
        setObjetivos(actualizados)
        setTitulo('')
        setDescripcion('')
        setFechaObjetivo('')
      }
    }
    setGuardando(false)
  }

  const cambiarEstado = async (objetivo: ObjetivoAcademico) => {
    if (!user || user.rol !== 'student') return
    setObjetivoEnProceso(objetivo.id)
    setError(false)
    if (isSupabaseConfigured) {
      const { data, error: errorActualizacion } = await supabase
        .from('student_goals')
        .update({ completed: !objetivo.completed })
        .eq('id', objetivo.id)
        .eq('student_id', user.id)
        .select('id')
        .maybeSingle()

      if (errorActualizacion || !data) {
        console.error('No se pudo actualizar el objetivo académico:', errorActualizacion)
        setError(true)
        setFaltaTabla(tablaNoDisponible(errorActualizacion?.code))
      } else {
        setObjetivos((anteriores) => anteriores.map((item) =>
          item.id === objetivo.id ? { ...item, completed: !objetivo.completed } : item
        ))
      }
    } else {
      const actualizados = objetivos.map((item) =>
        item.id === objetivo.id ? { ...item, completed: !objetivo.completed } : item
      )
      if (guardarLocal(actualizados)) setObjetivos(actualizados)
    }
    setObjetivoEnProceso(null)
  }

  const eliminarObjetivo = async (objetivo: ObjetivoAcademico) => {
    if (!user || user.rol !== 'student') return
    setObjetivoEnProceso(objetivo.id)
    setError(false)
    if (isSupabaseConfigured) {
      const { data, error: errorEliminacion } = await supabase
        .from('student_goals')
        .delete()
        .eq('id', objetivo.id)
        .eq('student_id', user.id)
        .select('id')
        .maybeSingle()

      if (errorEliminacion || !data) {
        console.error('No se pudo eliminar el objetivo académico:', errorEliminacion)
        setError(true)
        setFaltaTabla(tablaNoDisponible(errorEliminacion?.code))
      } else {
        setObjetivos((anteriores) => anteriores.filter((item) => item.id !== objetivo.id))
      }
    } else {
      const actualizados = objetivos.filter((item) => item.id !== objetivo.id)
      if (guardarLocal(actualizados)) setObjetivos(actualizados)
    }
    setObjetivoEnProceso(null)
  }

  const esEstudiante = user?.rol === 'student'
  const fechaMinima = new Date().toISOString().slice(0, 10)

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <header className="rounded-3xl bg-gradient-to-r from-eduai-deep to-eduai-primary p-6 text-white shadow-lg sm:p-8">
        <div className="flex items-start gap-4">
          <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-white/15">
            <Target className="h-6 w-6" />
          </span>
          <div>
            <p className="text-sm font-semibold text-blue-100">{t('student_goals.eyebrow')}</p>
            <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">{t('student_goals.title')}</h1>
            <p className="mt-2 max-w-2xl text-sm text-blue-100">{t('student_goals.description')}</p>
          </div>
        </div>
      </header>

      {!esEstudiante ? (
        <p role="status" className="rounded-2xl border border-blue-100 bg-white p-5 text-sm text-gray-600 dark:border-gray-700 dark:bg-eduai-surface dark:text-gray-300">
          {t('student_goals.student_only')}
        </p>
      ) : (
        <>
          {!isSupabaseConfigured && (
            <p className="rounded-xl bg-blue-50 px-4 py-3 text-xs text-blue-800 dark:bg-blue-900/20 dark:text-blue-200">
              {t('student_goals.local_saved_notice')}
            </p>
          )}

          <form onSubmit={crearObjetivo} className="grid gap-4 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface sm:grid-cols-2 sm:p-6">
            <div className="sm:col-span-2">
              <label htmlFor="goal-title" className="mb-1.5 block text-sm font-semibold text-eduai-deep dark:text-white">{t('student_goals.goal_label')}</label>
              <input
                id="goal-title"
                required
                maxLength={120}
                value={titulo}
                onChange={(event) => setTitulo(event.target.value)}
                placeholder={t('student_goals.goal_placeholder')}
                className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-eduai-primary focus:ring-2 focus:ring-eduai-primary/15 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
              />
            </div>
            <div>
              <label htmlFor="goal-description" className="mb-1.5 block text-sm font-semibold text-eduai-deep dark:text-white">{t('student_goals.notes_label')}</label>
              <textarea
                id="goal-description"
                maxLength={500}
                rows={2}
                value={descripcion}
                onChange={(event) => setDescripcion(event.target.value)}
                placeholder={t('student_goals.notes_placeholder')}
                className="w-full resize-y rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-eduai-primary focus:ring-2 focus:ring-eduai-primary/15 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
              />
            </div>
            <div>
              <label htmlFor="goal-date" className="mb-1.5 block text-sm font-semibold text-eduai-deep dark:text-white">{t('student_goals.target_date')}</label>
              <input
                id="goal-date"
                type="date"
                min={fechaMinima}
                value={fechaObjetivo}
                onChange={(event) => setFechaObjetivo(event.target.value)}
                className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-eduai-primary focus:ring-2 focus:ring-eduai-primary/15 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <button type="submit" disabled={guardando || cargando || error || !titulo.trim()} className="inline-flex items-center gap-2 rounded-xl bg-eduai-primary px-4 py-2.5 text-sm font-bold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
                {guardando ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {guardando ? t('student_goals.saving') : t('student_goals.add_goal')}
              </button>
            </div>
          </form>

          {error && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-900/20 dark:text-amber-100">
              <span>{t(faltaTabla ? 'student_goals.schema_missing' : 'student_goals.error')}</span>
              <button type="button" onClick={() => setIntentoCarga((intento) => intento + 1)} className="font-bold underline underline-offset-2">{t('student_goals.retry')}</button>
            </div>
          )}

          <section aria-labelledby="student-goals-list-title" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 id="student-goals-list-title" className="text-lg font-bold text-eduai-deep dark:text-white">{t('student_goals.my_goals')}</h2>
              {!cargando && <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-eduai-primary dark:bg-blue-900/30">{t('student_goals.count', { count: objetivos.length })}</span>}
            </div>

            {cargando ? (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-gray-100 bg-white p-8 text-sm text-gray-500 dark:border-gray-700 dark:bg-eduai-surface dark:text-gray-400">
                <LoaderCircle className="h-4 w-4 animate-spin" /> {t('student_goals.loading')}
              </div>
            ) : ordenados.length === 0 && !error ? (
              <div className="rounded-2xl border border-dashed border-blue-200 bg-white p-8 text-center dark:border-gray-700 dark:bg-eduai-surface">
                <Target className="mx-auto h-8 w-8 text-eduai-primary/70" />
                <p className="mt-3 font-semibold text-eduai-deep dark:text-white">{t('student_goals.empty_title')}</p>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('student_goals.empty_description')}</p>
              </div>
            ) : (
              ordenados.map((objetivo) => (
                <article key={objetivo.id} className={`flex items-start gap-3 rounded-2xl border bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-eduai-surface sm:p-5 ${objetivo.completed ? 'border-emerald-100 dark:border-emerald-900/50' : 'border-gray-100'}`}>
                  <button
                    type="button"
                    aria-label={objetivo.completed ? t('student_goals.mark_pending') : t('student_goals.mark_complete')}
                    disabled={objetivoEnProceso === objetivo.id}
                    onClick={() => void cambiarEstado(objetivo)}
                    className={`mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full transition disabled:opacity-50 ${objetivo.completed ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-gray-100 text-gray-400 hover:bg-blue-100 hover:text-eduai-primary dark:bg-gray-700'}`}
                  >
                    {objetivoEnProceso === objetivo.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : objetivo.completed ? <Check className="h-4 w-4" /> : <Circle className="h-4 w-4" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <h3 className={`font-bold text-eduai-deep dark:text-white ${objetivo.completed ? 'line-through opacity-60' : ''}`}>{objetivo.title}</h3>
                    {objetivo.description && <p className="mt-1 whitespace-pre-wrap text-sm text-gray-600 dark:text-gray-300">{objetivo.description}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      <span className={`rounded-full px-2.5 py-1 font-semibold ${objetivo.completed ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' : 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'}`}>
                        {objetivo.completed ? t('student_goals.completed') : t('student_goals.in_progress')}
                      </span>
                      {objetivo.target_date && (
                        <time dateTime={objetivo.target_date} className="text-gray-500 dark:text-gray-400">
                          {t('student_goals.due_date', { date: new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium' }).format(new Date(`${objetivo.target_date}T12:00:00`)) })}
                        </time>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={t('student_goals.delete_goal')}
                    disabled={objetivoEnProceso === objetivo.id}
                    onClick={() => void eliminarObjetivo(objetivo)}
                    className="rounded-lg p-2 text-gray-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-900/20"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </article>
              ))
            )}
          </section>
        </>
      )}
    </main>
  )
}
