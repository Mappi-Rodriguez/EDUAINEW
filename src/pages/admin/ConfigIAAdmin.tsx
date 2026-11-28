import { Bot, Save, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useSettingsEditor } from './useSettingsEditor'

const claveIaConfigurada = Boolean(import.meta.env.VITE_GROQ_API_KEY)

export default function ConfigIAAdmin() {
  const { t } = useTranslation()
  const { draft, cambiar, guardar, cargando, guardando, error, aviso } = useSettingsEditor()

  const enviar = (event: React.FormEvent) => {
    event.preventDefault()
    void guardar(['ai_students_enabled', 'ai_teachers_enabled', 'ai_extra_instructions'])
  }

  const interruptores = [
    { clave: 'ai_students_enabled' as const, titulo: t('ai_settings.students'), detalle: t('ai_settings.students_detail') },
    { clave: 'ai_teachers_enabled' as const, titulo: t('ai_settings.teachers'), detalle: t('ai_settings.teachers_detail') },
  ]

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-eduai-deep dark:text-white"><Bot className="h-6 w-6" />{t('ai_settings.title')}</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('ai_settings.description')}</p>
      </header>

      {!claveIaConfigurada && (
        <div className="flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
          <XCircle className="h-4 w-4 shrink-0" />
          {t('ai_settings.key_missing')}
        </div>
      )}

      {cargando ? <p role="status" className="text-sm text-gray-500">{t('admin_tools.loading')}</p>
        : error || !draft ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-200">{error}</p>
          : (
            <form onSubmit={enviar} className="space-y-5 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
              {interruptores.map(({ clave, titulo, detalle }) => (
                <label key={clave} className="flex cursor-pointer items-start justify-between gap-4">
                  <span>
                    <span className="block font-semibold text-eduai-deep dark:text-white">{titulo}</span>
                    <span className="block text-sm text-gray-500 dark:text-gray-400">{detalle}</span>
                  </span>
                  <input type="checkbox" role="switch" checked={draft[clave]} onChange={(event) => cambiar(clave, event.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-eduai-primary" />
                </label>
              ))}
              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">
                {t('ai_settings.instructions')}
                <span className="block text-xs font-normal text-gray-500 dark:text-gray-400">{t('ai_settings.instructions_detail')}</span>
                <textarea value={draft.ai_extra_instructions} onChange={(event) => cambiar('ai_extra_instructions', event.target.value)} maxLength={1500} rows={6} placeholder={t('ai_settings.instructions_placeholder')} className="mt-2 block w-full rounded-lg border border-gray-200 bg-white px-3 py-2 font-normal dark:border-gray-600 dark:bg-eduai-surface dark:text-white" />
                <span className="mt-1 block text-right text-xs font-normal text-gray-400">{draft.ai_extra_instructions.length}/1500</span>
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" disabled={guardando} className="inline-flex items-center gap-2 rounded-xl bg-eduai-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                  <Save className="h-4 w-4" />{guardando ? t('workspace.saving') : t('platform_settings.save')}
                </button>
                {aviso && <p role="status" className="text-sm text-gray-600 dark:text-gray-300">{aviso}</p>}
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400">{t('ai_settings.scope_note')}</p>
            </form>
          )}
    </div>
  )
}
