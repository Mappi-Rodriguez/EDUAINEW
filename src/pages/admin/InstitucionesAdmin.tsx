import { Building2, Save, School } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useSettingsEditor } from './useSettingsEditor'
import { useClassStats } from './useClassStats'
import type { PlatformSettings } from '../../hooks/usePlatformSettings'

const CAMPOS: { clave: keyof PlatformSettings; max: number; tipo?: string }[] = [
  { clave: 'school_name', max: 120 },
  { clave: 'school_year', max: 40 },
  { clave: 'school_email', max: 120, tipo: 'email' },
  { clave: 'school_phone', max: 40, tipo: 'tel' },
  { clave: 'school_address', max: 200 },
  { clave: 'school_logo_url', max: 500, tipo: 'url' },
]

const inputClase = 'mt-1 block w-full rounded-lg border border-gray-200 bg-white px-3 py-2 font-normal dark:border-gray-600 dark:bg-eduai-surface dark:text-white'

export default function InstitucionesAdmin() {
  const { t } = useTranslation()
  const { draft, cambiar, guardar, cargando, guardando, error, aviso } = useSettingsEditor()
  const estadisticas = useClassStats()
  const totalEstudiantes = estadisticas.clases.reduce((suma, clase) => suma + clase.students, 0)
  const totalCursos = estadisticas.clases.reduce((suma, clase) => suma + clase.courses, 0)

  const enviar = (event: React.FormEvent) => {
    event.preventDefault()
    void guardar(CAMPOS.map((campo) => campo.clave))
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-eduai-deep dark:text-white"><Building2 className="h-6 w-6" />{t('institution.title')}</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('institution.description')}</p>
      </header>

      {cargando ? <p role="status" className="text-sm text-gray-500">{t('admin_tools.loading')}</p>
        : error || !draft ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-200">{error}</p>
          : (
            <form onSubmit={enviar} className="grid gap-5 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface md:grid-cols-[auto,1fr]">
              <div className="flex flex-col items-center gap-2">
                <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-2xl border border-gray-200 bg-gray-50 dark:border-gray-600 dark:bg-white/5">
                  {draft.school_logo_url.startsWith('https://')
                    ? <img src={draft.school_logo_url} alt={t('institution.logo_alt')} className="h-full w-full object-contain" />
                    : <School className="h-12 w-12 text-gray-300" />}
                </div>
                <p className="max-w-[7rem] text-center text-sm font-bold text-eduai-deep dark:text-white">{draft.school_name}</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {CAMPOS.map(({ clave, max, tipo }) => (
                  <label key={clave} className={`block text-sm font-semibold text-gray-700 dark:text-gray-200 ${clave === 'school_address' || clave === 'school_logo_url' ? 'sm:col-span-2' : ''}`}>
                    {t(`institution.fields.${clave}`)}
                    <input
                      type={tipo || 'text'}
                      required={clave === 'school_name'}
                      pattern={clave === 'school_logo_url' ? 'https://.*' : undefined}
                      maxLength={max}
                      value={String(draft[clave] ?? '')}
                      onChange={(event) => cambiar(clave, event.target.value as never)}
                      placeholder={t(`institution.placeholders.${clave}`)}
                      className={inputClase}
                    />
                  </label>
                ))}
                <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                  <button type="submit" disabled={guardando} className="inline-flex items-center gap-2 rounded-xl bg-eduai-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                    <Save className="h-4 w-4" />{guardando ? t('workspace.saving') : t('platform_settings.save')}
                  </button>
                  {aviso && <p role="status" className="text-sm text-gray-600 dark:text-gray-300">{aviso}</p>}
                </div>
              </div>
            </form>
          )}

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-bold text-eduai-deep dark:text-white">{t('institution.classes_title')}</h2>
          {!estadisticas.cargando && !estadisticas.error && <p className="text-sm text-gray-500 dark:text-gray-400">{t('institution.classes_summary', { classes: estadisticas.clases.length, students: totalEstudiantes, courses: totalCursos })}</p>}
        </div>
        {estadisticas.cargando ? <p role="status" className="text-sm text-gray-500">{t('admin_tools.loading')}</p>
          : estadisticas.error ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-200">{estadisticas.error}</p>
            : estadisticas.clases.length === 0 ? <p className="text-sm text-gray-500">{t('institution.no_classes')}</p>
              : (
                <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {estadisticas.clases.map((clase) => (
                    <li key={`${clase.class_grade}-${clase.class_section}`} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
                      <p className="font-bold text-eduai-deep dark:text-white">{clase.class_grade} {clase.class_section}</p>
                      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t('institution.class_detail', { students: clase.students, teachers: clase.teachers, courses: clase.courses })}</p>
                    </li>
                  ))}
                </ul>
              )}
      </section>
    </div>
  )
}
