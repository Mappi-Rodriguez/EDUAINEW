import { useEffect, useState } from 'react'
import { LoaderCircle, TrendingUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured } from '../lib/supabase'
import { cargarContextoAcademico } from '../services/KoraEstudiante'

const RADIO = 36
const CIRCUNFERENCIA = 2 * Math.PI * RADIO

export default function ProgresoEstudiante() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const [promedio, setPromedio] = useState<number | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelado = false

    const cargar = async () => {
      if (!user?.id || user.rol !== 'student') {
        setCargando(false)
        return
      }
      if (!isSupabaseConfigured) {
        setError(t('student_progress.configure_supabase'))
        setCargando(false)
        return
      }

      setCargando(true)
      setError('')
      try {
        const contexto = await cargarContextoAcademico(user.id, user.grado)
        if (cancelado) return
        setPromedio(contexto.promedio)
        if (contexto.errores.length > 0) setError(contexto.errores.join(' · '))
      } catch (errorCarga) {
        if (!cancelado) {
          setError(errorCarga instanceof Error ? errorCarga.message : t('student_progress.load_error'))
        }
      } finally {
        if (!cancelado) setCargando(false)
      }
    }

    void cargar()
    return () => { cancelado = true }
  }, [user?.id, user?.rol, user?.grado, t])

  const porcentaje = promedio === null ? 0 : Math.round(Math.max(0, Math.min(20, promedio)) * 5)
  const desfase = CIRCUNFERENCIA * (1 - porcentaje / 100)

  return (
    <section
      aria-label={t('student_progress.title')}
      className="flex items-center gap-4 rounded-2xl border border-white/15 bg-white/10 p-4 text-white shadow-inner backdrop-blur-sm sm:min-w-[280px]"
    >
      <div className="relative h-[88px] w-[88px] flex-shrink-0">
        <svg viewBox="0 0 88 88" className="-rotate-90" aria-hidden="true">
          <circle
            cx="44"
            cy="44"
            r={RADIO}
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.22"
            strokeWidth="8"
          />
          <circle
            cx="44"
            cy="44"
            r={RADIO}
            fill="none"
            stroke="currentColor"
            strokeDasharray={CIRCUNFERENCIA}
            strokeDashoffset={desfase}
            strokeLinecap="round"
            strokeWidth="8"
            className="transition-[stroke-dashoffset] duration-700 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          {cargando ? (
            <LoaderCircle className="h-6 w-6 animate-spin" aria-label={t('student_progress.loading')} />
          ) : promedio === null ? (
            <span className="text-xl font-bold">—</span>
          ) : (
            <>
              <span className="text-xl font-extrabold leading-none">{porcentaje}%</span>
              <span className="mt-1 text-[10px] font-semibold text-blue-100">{t('student_progress.progress')}</span>
            </>
          )}
        </div>
      </div>

      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-sm font-bold sm:text-base">
          <TrendingUp className="h-4 w-4 flex-shrink-0 text-blue-200" />
          {t('student_progress.title')}
        </h2>
        {cargando ? (
          <p className="mt-1 text-xs text-blue-100">{t('student_progress.loading')}</p>
        ) : promedio !== null ? (
          <>
            <p className="mt-1 text-sm font-semibold text-blue-50">
              {t('student_progress.average')}: {promedio}/20
            </p>
            <p className="mt-1 text-xs leading-relaxed text-blue-100">
              {t('student_progress.description')}
            </p>
          </>
        ) : (
          <p className="mt-1 text-xs leading-relaxed text-blue-100">
            {t('student_progress.no_grades')}
          </p>
        )}
        {error && (
          <p role="status" className="mt-2 text-xs leading-relaxed text-amber-100">
            {t('student_progress.load_error')}: {error}
          </p>
        )}
      </div>
    </section>
  )
}
