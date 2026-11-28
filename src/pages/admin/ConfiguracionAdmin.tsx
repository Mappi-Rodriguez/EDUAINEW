import { Save, Settings } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useSettingsEditor } from './useSettingsEditor'
import AvisoPlataforma from '../../components/AvisoPlataforma'

const campoClase = 'mt-1 block w-full rounded-lg border border-gray-200 bg-white px-3 py-2 font-normal dark:border-gray-600 dark:bg-eduai-surface dark:text-white'

export default function ConfiguracionAdmin() {
  const { t } = useTranslation()
  const { draft, cambiar, guardar, cargando, guardando, error, aviso } = useSettingsEditor()

  const enviar = (event: React.FormEvent) => {
    event.preventDefault()
    void guardar(['default_language', 'notice_message', 'notice_level'])
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-eduai-deep dark:text-white"><Settings className="h-6 w-6" />{t('platform_settings.title')}</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('platform_settings.description')}</p>
      </header>

      {cargando ? <p role="status" className="text-sm text-gray-500">{t('admin_tools.loading')}</p>
        : error || !draft ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-200">{error}</p>
          : (
            <form onSubmit={enviar} className="space-y-5 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">
                {t('platform_settings.default_language')}
                <span className="block text-xs font-normal text-gray-500 dark:text-gray-400">{t('platform_settings.default_language_detail')}</span>
                <select value={draft.default_language} onChange={(event) => cambiar('default_language', event.target.value as 'es' | 'en')} className={campoClase}>
                  <option value="es">Español</option>
                  <option value="en">English</option>
                </select>
              </label>

              <fieldset className="space-y-3">
                <legend className="text-sm font-semibold text-gray-700 dark:text-gray-200">{t('platform_settings.notice')}</legend>
                <p className="text-xs text-gray-500 dark:text-gray-400">{t('platform_settings.notice_detail')}</p>
                <textarea value={draft.notice_message} onChange={(event) => cambiar('notice_message', event.target.value)} maxLength={300} rows={3} placeholder={t('platform_settings.notice_placeholder')} aria-label={t('platform_settings.notice')} className={campoClase} />
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">
                  {t('platform_settings.notice_level')}
                  <select value={draft.notice_level} onChange={(event) => cambiar('notice_level', event.target.value as 'info' | 'warning')} className={campoClase}>
                    <option value="info">{t('platform_settings.level_info')}</option>
                    <option value="warning">{t('platform_settings.level_warning')}</option>
                  </select>
                </label>
                {draft.notice_message.trim() && (
                  <div>
                    <p className="mb-1 text-xs font-semibold text-gray-500">{t('platform_settings.notice_preview')}</p>
                    <div className="overflow-hidden rounded-lg border border-gray-200 dark:border-gray-600">
                      <AvisoPlataforma mensaje={draft.notice_message} nivel={draft.notice_level} />
                    </div>
                  </div>
                )}
              </fieldset>

              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" disabled={guardando} className="inline-flex items-center gap-2 rounded-xl bg-eduai-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                  <Save className="h-4 w-4" />{guardando ? t('workspace.saving') : t('platform_settings.save')}
                </button>
                {aviso && <p role="status" className="text-sm text-gray-600 dark:text-gray-300">{aviso}</p>}
              </div>
              {draft.updated_at && <p className="text-xs text-gray-400">{t('platform_settings.last_update', { date: new Date(draft.updated_at).toLocaleString() })}</p>}
            </form>
          )}
    </div>
  )
}
