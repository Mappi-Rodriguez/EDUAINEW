import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { CLASES_EDUAI } from '../data/clases'
import { isSupabaseConfigured, supabase } from '../lib/supabase'

interface Cuenta {
  id: string
  email: string
  first_name: string
  last_name: string
  role: 'student' | 'teacher' | 'admin'
  grade: string | null
  section: string | null
}

export default function UsuariosAdministracion() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const [busqueda, setBusqueda] = useState('')
  const [busquedaAplicada, setBusquedaAplicada] = useState('')
  const [cuentas, setCuentas] = useState<Cuenta[]>([])
  const [filtroRol, setFiltroRol] = useState<'all' | Cuenta['role']>('all')
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelado = false
    const cargar = async () => {
      setCargando(true)
      setError('')
      if (!user || user.rol !== 'admin' || !isSupabaseConfigured) {
        setError(t('school_access.admin_unavailable'))
        setCargando(false)
        return
      }
      try {
        const { data, error: fallo } = await supabase.rpc('list_school_accounts', { p_search: busquedaAplicada })
        if (cancelado) return
        if (fallo) {
          setCuentas([])
          setError(t('school_access.load_error', { error: fallo.message }))
        } else {
          setCuentas((data || []) as Cuenta[])
        }
      } catch (fallo) {
        if (!cancelado) setError(t('school_access.load_error', {
          error: fallo instanceof Error ? fallo.message : t('school_access.admin_unavailable'),
        }))
      } finally {
        if (!cancelado) setCargando(false)
      }
    }
    void cargar()
    return () => { cancelado = true }
  }, [user?.id, user?.rol, busquedaAplicada, t])

  const visibles = filtroRol === 'all' ? cuentas : cuentas.filter((cuenta) => cuenta.role === filtroRol)

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-eduai-deep dark:text-white">{t('school_access.title')}</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('school_access.description')}</p>
      </header>
      <form onSubmit={(event) => { event.preventDefault(); setBusquedaAplicada(busqueda.trim()) }} className="flex flex-wrap gap-2">
        <input aria-label={t('school_access.search')} value={busqueda} onChange={(event) => setBusqueda(event.target.value)} maxLength={100} className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-4 py-2 dark:border-gray-600 dark:bg-eduai-surface dark:text-white" />
        <button type="submit" className="rounded-xl bg-eduai-primary px-4 py-2 text-sm font-semibold text-white">{t('school_access.search')}</button>
        <select aria-label={t('school_access.filter_role')} value={filtroRol} onChange={(event) => setFiltroRol(event.target.value as 'all' | Cuenta['role'])} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-600 dark:bg-eduai-surface dark:text-white">
          <option value="all">{t('school_access.all_roles')}</option>
          <option value="student">{t('dashboard.admin_students')}</option>
          <option value="teacher">{t('dashboard.admin_teachers')}</option>
          <option value="admin">{t('dashboard.admin_administrators')}</option>
        </select>
      </form>
      {cargando ? <p role="status" className="text-sm text-gray-500">{t('school_access.loading')}</p>
        : error ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-200">{error}</p>
          : visibles.length === 0 ? <p className="text-sm text-gray-500">{t('school_access.empty')}</p>
            : <div className="space-y-3">
              <p className="text-xs text-gray-500">{t('school_access.showing', { count: visibles.length })} · {t('school_access.limit')}</p>
              {visibles.map((cuenta) => <CuentaEditable key={cuenta.id} cuenta={cuenta} />)}
            </div>}
    </div>
  )
}

function CuentaEditable({ cuenta }: { cuenta: Cuenta }) {
  const { t } = useTranslation()
  const [rol, setRol] = useState(cuenta.role)
  const [clase, setClase] = useState(cuenta.grade && cuenta.section ? JSON.stringify([cuenta.grade, cuenta.section]) : '')
  const [guardando, setGuardando] = useState(false)
  const [mensaje, setMensaje] = useState('')
  const claseAnterior = cuenta.grade && cuenta.section
    && !CLASES_EDUAI.some((item) => item.grado === cuenta.grade && item.seccion === cuenta.section)

  const guardar = async (event: React.FormEvent) => {
    event.preventDefault()
    setMensaje('')
    const seleccion = CLASES_EDUAI.find((item) => JSON.stringify([item.grado, item.seccion]) === clase)
    const claseExistente = claseAnterior && clase === JSON.stringify([cuenta.grade, cuenta.section])
    if (rol === 'student' && !seleccion && !claseExistente) {
      setMensaje(t('school_access.choose_class'))
      return
    }
    if (!window.confirm(t('school_access.confirm', { name: `${cuenta.first_name} ${cuenta.last_name}`.trim() || cuenta.email }))) return
    setGuardando(true)
    try {
      const { error } = await supabase.rpc('assign_school_account', {
        p_user_id: cuenta.id,
        p_role: rol,
        p_grade: rol === 'student' ? seleccion?.grado || cuenta.grade : null,
        p_section: rol === 'student' ? seleccion?.seccion || cuenta.section : null,
      })
      setMensaje(error ? t('school_access.save_error', { error: error.message }) : t('school_access.saved'))
    } catch (error) {
      setMensaje(t('school_access.save_error', { error: error instanceof Error ? error.message : t('school_access.admin_unavailable') }))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <form onSubmit={(event) => void guardar(event)} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
      <p className="font-bold text-eduai-deep dark:text-white">{`${cuenta.first_name} ${cuenta.last_name}`.trim() || cuenta.email}</p>
      <p className="mt-1 break-all text-xs text-gray-500">{cuenta.email}</p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-sm font-semibold text-gray-700 dark:text-gray-200">
          {t('school_access.role')}
          <select value={rol} onChange={(event) => {
            const valor = event.target.value
            if (valor === 'student' || valor === 'teacher' || valor === 'admin') setRol(valor)
          }} className="mt-1 block rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-gray-600 dark:bg-eduai-surface">
            <option value="student">{t('login.student')}</option>
            <option value="teacher">{t('login.teacher')}</option>
            <option value="admin">{t('login.administrator')}</option>
          </select>
        </label>
        {rol === 'student' && <label className="min-w-48 flex-1 text-sm font-semibold text-gray-700 dark:text-gray-200">
          {t('school_access.class')}
          <select value={clase} onChange={(event) => setClase(event.target.value)} className="mt-1 block w-full rounded-lg border border-gray-200 bg-white px-3 py-2 dark:border-gray-600 dark:bg-eduai-surface">
            <option value="">{t('school_access.choose_class')}</option>
            {claseAnterior && <option value={JSON.stringify([cuenta.grade, cuenta.section])}>{cuenta.grade} · {cuenta.section}</option>}
            {CLASES_EDUAI.map((item) => <option key={item.id} value={JSON.stringify([item.grado, item.seccion])}>{item.grado} · {item.seccion}</option>)}
          </select>
        </label>}
        <button type="submit" disabled={guardando} className="rounded-xl bg-eduai-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{t(guardando ? 'workspace.saving' : 'school_access.save')}</button>
      </div>
      {mensaje && <p role="status" className="mt-3 text-sm text-gray-600 dark:text-gray-300">{mensaje}</p>}
    </form>
  )
}
