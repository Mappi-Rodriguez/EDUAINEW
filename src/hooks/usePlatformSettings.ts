import { useEffect, useState } from 'react'
import { isSupabaseConfigured, supabase } from '../lib/supabase'

export interface PlatformSettings {
  school_name: string
  school_logo_url: string
  school_year: string
  school_address: string
  school_phone: string
  school_email: string
  ai_students_enabled: boolean
  ai_teachers_enabled: boolean
  ai_extra_instructions: string
  default_language: 'es' | 'en'
  notice_message: string
  notice_level: 'info' | 'warning'
  updated_at?: string
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  school_name: 'EDUAI',
  school_logo_url: '',
  school_year: '',
  school_address: '',
  school_phone: '',
  school_email: '',
  ai_students_enabled: true,
  ai_teachers_enabled: true,
  ai_extra_instructions: '',
  default_language: 'es',
  notice_message: '',
  notice_level: 'info',
}

export const LANGUAGE_CHOSEN_KEY = 'eduai_lang_chosen'

let cache: PlatformSettings | null = null
let pending: Promise<PlatformSettings> | null = null
const listeners = new Set<(value: PlatformSettings) => void>()

export function setPlatformSettingsCache(value: PlatformSettings) {
  cache = value
  listeners.forEach((listener) => listener(value))
}

// Si la tabla aún no existe se usan los valores por defecto, sin guardarlos en caché.
export function loadPlatformSettings(): Promise<PlatformSettings> {
  if (cache) return Promise.resolve(cache)
  if (pending) return pending
  pending = (async () => {
    if (!isSupabaseConfigured) return DEFAULT_PLATFORM_SETTINGS
    const { data, error } = await supabase.from('platform_settings').select('*').maybeSingle()
    if (error || !data) return DEFAULT_PLATFORM_SETTINGS
    const value = { ...DEFAULT_PLATFORM_SETTINGS, ...(data as Partial<PlatformSettings>) }
    setPlatformSettingsCache(value)
    return value
  })().finally(() => { pending = null })
  return pending
}

export function usePlatformSettings(enabled = true) {
  const [settings, setSettings] = useState<PlatformSettings | null>(cache)

  useEffect(() => {
    if (!enabled) return
    let active = true
    const listener = (value: PlatformSettings) => { if (active) setSettings(value) }
    listeners.add(listener)
    void loadPlatformSettings().then(listener)
    return () => {
      active = false
      listeners.delete(listener)
    }
  }, [enabled])

  return settings
}
