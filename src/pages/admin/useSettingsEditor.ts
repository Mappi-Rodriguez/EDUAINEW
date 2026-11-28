import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../contexts/AuthContext'
import { isSupabaseConfigured, supabase } from '../../lib/supabase'
import { DEFAULT_PLATFORM_SETTINGS, setPlatformSettingsCache, type PlatformSettings } from '../../hooks/usePlatformSettings'

export function useSettingsEditor() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const disponible = user?.rol === 'admin' && isSupabaseConfigured
  const [draft, setDraft] = useState<PlatformSettings | null>(null)
  const [cargando, setCargando] = useState(disponible)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState(disponible ? '' : t('school_access.admin_unavailable'))
  const [aviso, setAviso] = useState('')

  useEffect(() => {
    if (!disponible) return
    let cancelado = false
    void (async () => {
      const { data, error: fallo } = await supabase.from('platform_settings').select('*').maybeSingle()
      if (cancelado) return
      if (fallo) {
        const key = ['PGRST205', '42P01'].includes(fallo.code) ? 'platform_settings.missing_schema' : 'platform_settings.load_error'
        setError(t(key, { error: fallo.message }))
      } else if (!data) {
        setError(t('platform_settings.missing_row'))
      } else {
        setError('')
        setDraft({ ...DEFAULT_PLATFORM_SETTINGS, ...(data as Partial<PlatformSettings>) })
      }
      setCargando(false)
    })()
    return () => { cancelado = true }
  }, [disponible, t])

  const cambiar = <K extends keyof PlatformSettings>(clave: K, valor: PlatformSettings[K]) => {
    setAviso('')
    setDraft((actual) => actual && { ...actual, [clave]: valor })
  }

  const guardar = async (claves: (keyof PlatformSettings)[]) => {
    if (!draft) return
    setGuardando(true)
    setAviso('')
    const cambios = Object.fromEntries(claves.map((clave) => {
      const valor = draft[clave]
      return [clave, typeof valor === 'string' ? valor.trim() : valor]
    }))
    const { data, error: fallo } = await supabase.from('platform_settings').update(cambios).eq('id', true).select('*').single()
    setGuardando(false)
    if (fallo) {
      setAviso(t('admin_tools.save_error', { error: fallo.message }))
      return
    }
    const guardado = { ...DEFAULT_PLATFORM_SETTINGS, ...(data as Partial<PlatformSettings>) }
    setDraft(guardado)
    setPlatformSettingsCache(guardado)
    setAviso(t('platform_settings.saved'))
  }

  return { draft, cambiar, guardar, cargando, guardando, error, aviso, disponible }
}
