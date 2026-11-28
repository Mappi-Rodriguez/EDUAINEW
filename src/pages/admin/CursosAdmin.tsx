import { useEffect, useState } from 'react'
import { BookOpen, ClipboardList, Pencil, Plus, Trash2, Users, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../contexts/AuthContext'
import { CLASES_EDUAI } from '../../data/clases'
import { isSupabaseConfigured, supabase } from '../../lib/supabase'

interface Curso {
  id: string
  name: string
  description: string | null
  teacher_id: string | null
  teacher_name: string | null
  teacher_email: string | null
  class_grade: string | null
  class_section: string | null
  students: number
  assignments: number
  created_at: string
}

interface Docente {
  id: string
  full_name: string | null
  email: string
}

interface Formulario {
  id: string | null
  nombre: string
  descripcion: string
  docente: string
  clase: string
}

const VACIO: Formulario = { id: null, nombre: '', descripcion: '', docente: '', clase: '' }

export default function CursosAdmin() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const disponible = user?.rol === 'admin' && isSupabaseConfigured
  const [cursos, setCursos] = useState<Curso[]>([])
  const [docentes, setDocentes] = useState<Docente[]>([])
  const [busqueda, setBusqueda] = useState('')
  const [busquedaAplicada, setBusquedaAplicada] = useState('')
  const [cargando, setCargando] = useState(disponible)
  const [error, setError] = useState(disponible ? '' : t('school_access.admin_unavailable'))
  const [form, setForm] = useState<Formulario | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [mensaje, setMensaje] = useState('')
  const [avisoLista, setAvisoLista] = useState('')
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!disponible) return
    let cancelado = false
    const cargar = async () => {
      try {
        const [cursosRes, docentesRes] = await Promise.all([
          supabase.rpc('admin_list_courses', { p_search: busquedaAplicada }),
          supabase.rpc('admin_list_teachers'),
        ])
        if (cursosRes.error) throw cursosRes.error
        if (docentesRes.error) throw docentesRes.error
        if (cancelado) return
        setCursos((cursosRes.data || []) as Curso[])
        setDocentes((docentesRes.data || []) as Docente[])
        setError('')
      } catch (fallo) {
        if (!cancelado) setError(t('admin_tools.load_error', { error: fallo instanceof Error ? fallo.message : String(fallo) }))
      } finally {
        if (!cancelado) setCargando(false)
      }
    }
    void cargar()
    return () => { cancelado = true }
  }, [disponible, busquedaAplicada, version, t])

  const guardar = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!form) return
    setMensaje('')
    const clase = CLASES_EDUAI.find((item) => JSON.stringify([item.grado, item.seccion]) === form.clase)
    if (!form.id && (!clase || !form.docente)) {
      setMensaje(t('admin_courses.missing_fields'))
      return
    }
    setGuardando(true)
    try {
      const { error: fallo } = await supabase.rpc('admin_save_course', {
        p_course_id: form.id,
        p_name: form.nombre.trim(),
        p_description: form.descripcion.trim(),
        p_teacher_id: form.id ? null : form.docente,
        p_grade: form.id ? null : clase?.grado,
        p_section: form.id ? null : clase?.seccion,
      })
      if (fallo) throw fallo
      setForm(null)
      setCargando(true)
      setVersion((v) => v + 1)
    } catch (fallo) {
      setMensaje(t('admin_tools.save_error', { error: fallo instanceof Error ? fallo.message : String(fallo) }))
    } finally {
      setGuardando(false)
    }
  }

  const eliminar = async (curso: Curso) => {
    if (!window.confirm(t('admin_courses.confirm_delete', { name: curso.name }))) return
    setAvisoLista('')
    const { error: fallo } = await supabase.rpc('admin_delete_course', { p_course_id: curso.id })
    if (fallo) {
      setAvisoLista(t('admin_tools.save_error', { error: fallo.message }))
      return
    }
    setCursos((lista) => lista.filter((item) => item.id !== curso.id))
    setAvisoLista(t('admin_courses.deleted'))
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-eduai-deep dark:text-white"><BookOpen className="h-6 w-6" />{t('admin_courses.title')}</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('admin_courses.description')}</p>
        </div>
        <button type="button" onClick={() => { setMensaje(''); setForm({ ...VACIO }) }} disabled={!disponible} className="inline-flex items-center gap-2 rounded-xl bg-eduai-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          <Plus className="h-4 w-4" />{t('admin_courses.new')}
        </button>
      </header>

      <form onSubmit={(event) => { event.preventDefault(); setCargando(true); setBusquedaAplicada(busqueda.trim()); setVersion((v) => v + 1) }} className="flex flex-wrap gap-2">
        <input aria-label={t('admin_courses.search')} placeholder={t('admin_courses.search')} value={busqueda} onChange={(event) => setBusqueda(event.target.value)} maxLength={100} className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-4 py-2 dark:border-gray-600 dark:bg-eduai-surface dark:text-white" />
        <button type="submit" className="rounded-xl bg-eduai-primary px-4 py-2 text-sm font-semibold text-white">{t('school_access.search')}</button>
      </form>

      {avisoLista && <p role="status" className="rounded-xl bg-blue-50 p-3 text-sm text-blue-800 dark:bg-blue-900/20 dark:text-blue-200">{avisoLista}</p>}

      {cargando ? <p role="status" className="text-sm text-gray-500">{t('admin_tools.loading')}</p>
        : error ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-200">{error}</p>
          : cursos.length === 0 ? <p className="text-sm text-gray-500">{t('admin_courses.empty')}</p>
            : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {cursos.map((curso) => (
                <article key={curso.id} className="flex flex-col rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-bold text-eduai-deep dark:text-white">{curso.name}</h2>
                    <div className="flex shrink-0">
                      <button type="button" onClick={() => { setMensaje(''); setForm({ id: curso.id, nombre: curso.name, descripcion: curso.description || '', docente: curso.teacher_id || '', clase: '' }) }} aria-label={t('admin_courses.edit')} title={t('admin_courses.edit')} className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-eduai-primary dark:hover:bg-white/10">
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button type="button" onClick={() => void eliminar(curso)} aria-label={t('admin_courses.delete')} title={t('admin_courses.delete')} className="rounded-lg p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 text-xs font-semibold text-eduai-primary">{curso.class_grade && curso.class_section ? `${curso.class_grade} · ${curso.class_section}` : t('admin_courses.no_class')}</p>
                  {curso.description && <p className="mt-2 line-clamp-2 text-sm text-gray-600 dark:text-gray-300">{curso.description}</p>}
                  <p className="mt-3 text-sm text-gray-700 dark:text-gray-200">{t('admin_courses.teacher')}: <span className="font-semibold">{curso.teacher_name || curso.teacher_email || t('admin_courses.no_teacher')}</span></p>
                  <div className="mt-auto flex gap-4 pt-4 text-xs text-gray-500 dark:text-gray-400">
                    <span className="inline-flex items-center gap-1"><Users className="h-4 w-4" />{t('admin_courses.students_count', { count: curso.students })}</span>
                    <span className="inline-flex items-center gap-1"><ClipboardList className="h-4 w-4" />{t('admin_courses.assignments_count', { count: curso.assignments })}</span>
                  </div>
                </article>
              ))}
            </div>}

      {form && (
        <div role="dialog" aria-modal="true" aria-labelledby="admin-course-form-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={(event) => void guardar(event)} className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-xl dark:bg-eduai-surface">
            <div className="flex items-center justify-between">
              <h2 id="admin-course-form-title" className="text-lg font-bold text-eduai-deep dark:text-white">{form.id ? t('admin_courses.edit') : t('admin_courses.new')}</h2>
              <button type="button" onClick={() => setForm(null)} aria-label={t('admin_courses.close')} className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-white/10"><X className="h-5 w-5" /></button>
            </div>
            <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">
              {t('admin_courses.name')}
              <input required value={form.nombre} onChange={(event) => setForm({ ...form, nombre: event.target.value })} maxLength={100} className="mt-1 block w-full rounded-lg border border-gray-200 bg-white px-3 py-2 font-normal dark:border-gray-600 dark:bg-eduai-surface dark:text-white" />
            </label>
            <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">
              {t('admin_courses.course_description')}
              <textarea value={form.descripcion} onChange={(event) => setForm({ ...form, descripcion: event.target.value })} maxLength={2000} rows={3} className="mt-1 block w-full rounded-lg border border-gray-200 bg-white px-3 py-2 font-normal dark:border-gray-600 dark:bg-eduai-surface dark:text-white" />
            </label>
            {form.id ? (
              <p className="text-xs text-gray-500 dark:text-gray-400">{t('admin_courses.edit_note')}</p>
            ) : (
              <>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">
                  {t('admin_courses.teacher')}
                  <select required value={form.docente} onChange={(event) => setForm({ ...form, docente: event.target.value })} className="mt-1 block w-full rounded-lg border border-gray-200 bg-white px-3 py-2 font-normal dark:border-gray-600 dark:bg-eduai-surface dark:text-white">
                    <option value="">{t('admin_courses.choose_teacher')}</option>
                    {docentes.map((docente) => <option key={docente.id} value={docente.id}>{docente.full_name || docente.email}</option>)}
                  </select>
                </label>
                {docentes.length === 0 && <p className="text-xs text-amber-700 dark:text-amber-300">{t('admin_courses.no_teachers')}</p>}
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">
                  {t('school_access.class')}
                  <select required value={form.clase} onChange={(event) => setForm({ ...form, clase: event.target.value })} className="mt-1 block w-full rounded-lg border border-gray-200 bg-white px-3 py-2 font-normal dark:border-gray-600 dark:bg-eduai-surface dark:text-white">
                    <option value="">{t('school_access.choose_class')}</option>
                    {CLASES_EDUAI.map((item) => <option key={item.id} value={JSON.stringify([item.grado, item.seccion])}>{item.grado} · {item.seccion}</option>)}
                  </select>
                </label>
              </>
            )}
            {mensaje && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{mensaje}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setForm(null)} className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 dark:border-gray-600 dark:text-gray-200">{t('admin_courses.cancel')}</button>
              <button type="submit" disabled={guardando} className="rounded-xl bg-eduai-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{guardando ? t('workspace.saving') : t('admin_courses.save')}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
