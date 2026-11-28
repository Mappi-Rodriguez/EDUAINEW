import { useEffect, useState } from 'react'
import { Cake, LoaderCircle, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../lib/supabase'

interface CompaneroAula {
  id: string
  first_name: string
  last_name: string
  birth_date: string | null
}

const esTablaCumpleanosNoDisponible = (error: { code?: string }) =>
  error.code === 'PGRST205' || error.code === '42P01'

export default function CompanerosAula() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const [companeros, setCompaneros] = useState<CompaneroAula[]>([])
  const [cargando, setCargando] = useState(true)
  const [estado, setEstado] = useState('')

  useEffect(() => {
    let cancelado = false

    const cargar = async () => {
      if (!user?.grado || !user.seccion) {
        setEstado(t('student_home.class_profile_missing'))
        setCargando(false)
        return
      }
      if (!isSupabaseConfigured) {
        setEstado(t('student_home.classmates_load_error'))
        setCargando(false)
        return
      }

      setCargando(true)
      setEstado('')
      const { data: perfiles, error: errorPerfiles } = await supabase
        .from('profiles')
        .select('id,first_name,last_name')
        .eq('role', 'student')
        .eq('grade', user.grado)
        .eq('section', user.seccion)
        .neq('id', user.id)
        .order('first_name')

      if (cancelado) return
      if (errorPerfiles) {
        setEstado(t('student_home.classmates_load_error'))
        setCargando(false)
        return
      }

      const listaPerfiles = perfiles || []
      if (listaPerfiles.length === 0) {
        setCompaneros([])
        setCargando(false)
        return
      }

      const ids = listaPerfiles.map((perfil) => perfil.id)
      const { data: cumpleanos, error: errorCumpleanos } = await supabase
        .from('student_birthdays')
        .select('student_id,birth_date')
        .in('student_id', ids)

      if (cancelado) return
      if (errorCumpleanos && !esTablaCumpleanosNoDisponible(errorCumpleanos)) {
        console.error('No se pudieron cargar las fechas de cumpleaños:', errorCumpleanos)
        setEstado(t('student_home.birthday_unavailable'))
      }

      const cumpleanosPorEstudiante = new Map(
        (cumpleanos || []).map((cumpleano) => [cumpleano.student_id, cumpleano.birth_date])
      )
      setCompaneros(listaPerfiles.map((perfil) => ({
        ...perfil,
        birth_date: cumpleanosPorEstudiante.get(perfil.id) || null,
      })))
      if (errorCumpleanos && esTablaCumpleanosNoDisponible(errorCumpleanos)) setEstado('')
      setCargando(false)
    }

    void cargar()
    return () => { cancelado = true }
  }, [user?.id, user?.grado, user?.seccion, t])

  return (
    <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface sm:p-6">
      <header className="mb-4 flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-300">
          <Users className="h-5 w-5" />
        </span>
        <div>
          <h2 className="font-bold text-eduai-deep dark:text-white">{t('student_home.classmates_title')}</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {user?.grado} · {user?.seccion}
          </p>
        </div>
      </header>

      {cargando ? (
        <p className="flex items-center justify-center gap-2 py-6 text-sm text-gray-500">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          {t('student_home.classmates_loading')}
        </p>
      ) : estado && companeros.length === 0 ? (
        <p role="status" className="rounded-lg bg-amber-50 px-3 py-3 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
          {estado}
        </p>
      ) : companeros.length === 0 ? (
        <p className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">
          {t('student_home.no_classmates')}
        </p>
      ) : (
        <>
          {estado && (
            <p role="status" className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
              {estado}
            </p>
          )}
          <ul className="grid max-h-80 grid-cols-1 gap-3 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3">
            {companeros.map((companero) => (
              <li key={companero.id} className="flex min-w-0 items-center gap-3 rounded-2xl border border-gray-100 bg-gradient-to-br from-indigo-50/70 to-white px-3 py-3 dark:border-gray-700 dark:from-indigo-900/20 dark:to-eduai-surface">
                <span aria-hidden="true" className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-eduai-primary text-xs font-extrabold uppercase text-white shadow-sm">
                  {`${companero.first_name.trim().charAt(0)}${companero.last_name.trim().charAt(0)}` || '?'}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-eduai-deep dark:text-white">
                    {`${companero.first_name} ${companero.last_name}`.trim()}
                  </span>
                  <span className="mt-1 flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                    {companero.birth_date && <Cake className="h-3.5 w-3.5 flex-shrink-0 text-pink-500" />}
                    <span className="truncate">
                      {companero.birth_date
                        ? t('student_home.birthday', {
                          date: new Date(`${companero.birth_date}T00:00:00`).toLocaleDateString(i18n.resolvedLanguage, {
                            day: 'numeric',
                            month: 'long',
                          }),
                        })
                        : t('student_home.birthday_not_set')}
                    </span>
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
