// src/pages/Perfil.tsx
import { useEffect, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { User, Mail, GraduationCap, BookOpen, Award, CalendarDays, Pencil, Save, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import AvatarPerfilEstudiante from '../components/AvatarPerfilEstudiante'

export default function Perfil() {
  const { t } = useTranslation()
  const { user, updateProfile } = useAuth()
  const [editando, setEditando] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [estado, setEstado] = useState('')
  const [nombre, setNombre] = useState(user?.nombre || '')
  const [apellido, setApellido] = useState(user?.apellido || '')
  const [cumpleanos, setCumpleanos] = useState('')
  const [cumpleanosInicial, setCumpleanosInicial] = useState('')

  useEffect(() => {
    if (!user || user.rol !== 'student' || !isSupabaseConfigured) return
    let cancelado = false

    const cargarCumpleanos = async () => {
      const { data, error } = await supabase
        .from('student_birthdays')
        .select('birth_date')
        .eq('student_id', user.id)
        .maybeSingle()

      if (cancelado) return
      if (error) {
        setEstado(error.code === 'PGRST205'
          ? t('profile.birthday_setup_required')
          : t('profile.birthday_load_error', { error: error.message }))
        return
      }

      const fecha = data?.birth_date || ''
      setCumpleanos(fecha)
      setCumpleanosInicial(fecha)
    }

    void cargarCumpleanos()
    return () => { cancelado = true }
  }, [user, t])

  if (!user) return null

  const cancelarEdicion = () => {
    setNombre(user.nombre)
    setApellido(user.apellido)
    setCumpleanos(cumpleanosInicial)
    setEstado('')
    setEditando(false)
  }

  const guardarPerfil = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!nombre.trim() || !apellido.trim()) {
      setEstado(t('profile.required_name'))
      return
    }
    const hoy = new Date()
    const fechaActual = new Date(hoy.getTime() - hoy.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
    if (cumpleanos && cumpleanos > fechaActual) {
      setEstado(t('profile.birthday_in_future'))
      return
    }

    setGuardando(true)
    setEstado('')
    try {
      const resultado = await updateProfile({
        nombre: nombre.trim(),
        apellido: apellido.trim(),
      })
      if (!resultado.success) {
        setEstado(resultado.message)
        return
      }

      if (user.rol === 'student' && isSupabaseConfigured && cumpleanos !== cumpleanosInicial) {
        const { error } = cumpleanos
          ? await supabase.from('student_birthdays').upsert({
            student_id: user.id,
            birth_date: cumpleanos,
            updated_at: new Date().toISOString(),
          }, { onConflict: 'student_id' })
          : await supabase.from('student_birthdays').delete().eq('student_id', user.id)
        if (error) {
          throw new Error(t('profile.birthday_save_error', { error: error.message }))
        }
      }

      setCumpleanosInicial(cumpleanos)
      setEstado(resultado.message)
      setEditando(false)
    } catch (error) {
      setEstado(error instanceof Error ? error.message : t('profile.save_error'))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-eduai-deep dark:text-white">{t('profile.title')}</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('profile.description')}</p>
        </div>
        {!editando && (
          <button
            type="button"
            onClick={() => { setEstado(''); setEditando(true) }}
            className="inline-flex items-center gap-2 rounded-xl bg-eduai-primary px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-90"
          >
            <Pencil className="h-4 w-4" /> {t('profile.edit')}
          </button>
        )}
      </header>
      
      {/* Tarjeta Principal de Información */}
      <form onSubmit={(event) => void guardarPerfil(event)} className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-lg dark:border-gray-700 dark:bg-eduai-surface">
        {/* Banner superior */}
        <div className="h-36 bg-gradient-to-r from-eduai-primary via-indigo-500 to-eduai-lavender"></div>
        
        {/* Avatar y Nombre */}
        <div className="px-6 pb-8 sm:px-8">
          <div className="relative flex justify-between items-end -mt-12 mb-6">
            <div className="bg-white dark:bg-eduai-surface p-1 rounded-full">
              {user.rol === 'student' ? (
                <AvatarPerfilEstudiante />
              ) : (
                <img 
                  src={`https://ui-avatars.com/api/?name=${user.nombre}+${user.apellido}&background=5278D8&color=fff&size=128`}
                  alt={t('profile.avatar')}
                  className="w-24 h-24 rounded-full border-4 border-white dark:border-eduai-surface"
                />
              )}
            </div>
            <span className={`px-4 py-1 rounded-full text-sm font-bold text-white ${
              user.rol === 'student' ? 'bg-blue-500' :
              user.rol === 'teacher' ? 'bg-purple-500' : 'bg-green-500'
            }`}>
              {user.rol === 'student' ? `🎓 ${t('login.student')}` : user.rol === 'teacher' ? `👨‍🏫 ${t('login.teacher')}` : `🛡️ ${t('login.administrator')}`}
            </span>
          </div>

          <h2 className="mb-1 text-2xl font-bold text-eduai-deep dark:text-white">
            {user.nombre} {user.apellido}
          </h2>
          <p className="text-gray-500 dark:text-gray-400 flex items-center gap-2 mb-6">
            <Mail className="w-4 h-4" /> {user.email}
          </p>

          {editando ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <CampoPerfil label={t('profile.first_name')} value={nombre} onChange={setNombre} />
              <CampoPerfil label={t('profile.last_name')} value={apellido} onChange={setApellido} />
              {user.rol === 'student' && (
                <>
                  <InfoItem icon={<GraduationCap className="h-5 w-5 text-eduai-primary" />} label={t('profile.grade')} value={user.grado || t('profile.unspecified')} />
                  <InfoItem icon={<BookOpen className="h-5 w-5 text-eduai-primary" />} label={t('profile.section')} value={user.seccion || t('profile.unspecified_feminine')} />
                  <p className="text-xs text-gray-500 dark:text-gray-400 md:col-span-2">{t('school_access.profile_note')}</p>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-200">
                    {t('profile.birthday')}
                    <input
                      type="date"
                      value={cumpleanos}
                      max={new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10)}
                      onChange={(event) => setCumpleanos(event.target.value)}
                      disabled={!isSupabaseConfigured}
                      className="mt-2 w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-eduai-deep outline-none transition focus:border-eduai-primary focus:ring-2 focus:ring-eduai-primary/20 disabled:opacity-60 dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-white"
                    />
                    <span className="mt-1 block text-xs font-normal text-gray-500 dark:text-gray-400">
                      {t('profile.birthday_privacy')}
                    </span>
                  </label>
                </>
              )}
              <InfoItem
                icon={<Mail className="h-5 w-5 text-eduai-primary" />}
                label={t('profile.email_readonly')}
                value={user.email}
              />
              {estado && <p role="status" className="md:col-span-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">{estado}</p>}
              <div className="flex flex-wrap gap-3 md:col-span-2">
                <button
                  type="submit"
                  disabled={guardando}
                  className="inline-flex items-center gap-2 rounded-xl bg-eduai-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" /> {guardando ? t('profile.saving') : t('profile.save')}
                </button>
                <button
                  type="button"
                  onClick={cancelarEdicion}
                  disabled={guardando}
                  className="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-60 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-eduai-deep/30"
                >
                  <X className="h-4 w-4" /> {t('profile.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <InfoItem
                  icon={<User className="h-5 w-5 text-eduai-primary" />}
                  label={t('profile.full_name')}
                  value={`${user.nombre} ${user.apellido}`}
                />
                <InfoItem
                  icon={<Mail className="h-5 w-5 text-eduai-primary" />}
                  label={t('profile.email')}
                  value={user.email}
                />
                {user.rol === 'student' && (
                  <>
                    <InfoItem
                      icon={<GraduationCap className="h-5 w-5 text-eduai-primary" />}
                      label={t('profile.grade')}
                      value={user.grado || t('profile.unspecified')}
                    />
                    <InfoItem
                      icon={<BookOpen className="h-5 w-5 text-eduai-primary" />}
                      label={t('profile.section')}
                      value={user.seccion || t('profile.unspecified_feminine')}
                    />
                    <InfoItem
                      icon={<CalendarDays className="h-5 w-5 text-eduai-primary" />}
                      label={t('profile.birthday')}
                      value={cumpleanos
                        ? new Date(`${cumpleanos}T00:00:00`).toLocaleDateString(undefined, {
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric',
                        })
                        : t('profile.unspecified')}
                    />
                  </>
                )}
                {user.rol === 'teacher' && (
                  <InfoItem
                    icon={<Award className="h-5 w-5 text-eduai-primary" />}
                    label={t('profile.specialty')}
                    value={t('profile.certified_teacher')}
                  />
                )}
              </div>
              {estado && <p role="status" className="mt-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700 dark:bg-green-900/20 dark:text-green-300">{estado}</p>}
            </>
          )}
        </div>
      </form>
    </div>
  )
}

function CampoPerfil({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block text-sm font-medium text-gray-700 dark:text-gray-200">
      {label}
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-eduai-deep outline-none transition focus:border-eduai-primary focus:ring-2 focus:ring-eduai-primary/20 dark:border-gray-600 dark:bg-eduai-deep/30 dark:text-white"
      />
    </label>
  )
}

function InfoItem({ icon, label, value }: { icon: React.ReactNode, label: string, value: string }) {
  return (
    <div className="flex items-center gap-4 rounded-xl bg-gray-50 p-4 dark:bg-eduai-deep/20">
      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white shadow-sm dark:bg-eduai-surface">
        {icon}
      </div>
      <div>
        <p className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wide">{label}</p>
        <p className="font-semibold text-eduai-deep dark:text-white">{value}</p>
      </div>
    </div>
  )
}