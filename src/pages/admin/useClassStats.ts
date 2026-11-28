import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../../lib/supabase'

export interface ClassStats {
  class_grade: string
  class_section: string
  students: number
  teachers: number
  courses: number
  assignments: number
  submitted: number
  graded: number
  late: number
  expected: number
}

export function useClassStats() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const disponible = user?.rol === 'admin' && isSupabaseConfigured
  const [clases, setClases] = useState<ClassStats[]>([])
  const [cargando, setCargando] = useState(disponible)
  const [error, setError] = useState(disponible ? '' : t('school_access.admin_unavailable'))
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!disponible) return
    let cancelado = false
    void (async () => {
      const { data, error: fallo } = await supabase.rpc('admin_class_stats')
      if (cancelado) return
      if (fallo) {
        const key = ['PGRST202', '42883'].includes(fallo.code) ? 'platform_settings.missing_schema' : 'platform_settings.stats_error'
        setError(t(key, { error: fallo.message }))
      }
      else {
        setError('')
        setClases(((data || []) as ClassStats[]).map((fila) => ({
          ...fila,
          students: Number(fila.students), teachers: Number(fila.teachers), courses: Number(fila.courses),
          assignments: Number(fila.assignments), submitted: Number(fila.submitted), graded: Number(fila.graded),
          late: Number(fila.late), expected: Number(fila.expected),
        })))
      }
      setCargando(false)
    })()
    return () => { cancelado = true }
  }, [disponible, version, t])

  const recargar = () => {
    setCargando(true)
    setVersion((v) => v + 1)
  }

  return { clases, cargando, error, recargar, disponible }
}
