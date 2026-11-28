import { useTranslation } from 'react-i18next'

export type WorkspaceAiMode = 'kora' | 'allowed' | 'limited' | 'none'

export interface WorkspaceAiSettings {
  workspace_ai_mode: WorkspaceAiMode
  workspace_ai_limit: number | null
  workspace_ai_context: string
}

export const defaultWorkspaceAi: WorkspaceAiSettings = {
  workspace_ai_mode: 'kora',
  workspace_ai_limit: null,
  workspace_ai_context: '',
}

export default function WorkspaceAiPolicy({ value, onChange, disabled = false }: {
  value: WorkspaceAiSettings
  onChange: (value: WorkspaceAiSettings) => void
  disabled?: boolean
}) {
  const { t } = useTranslation()
  return (
    <fieldset disabled={disabled} className="space-y-3">
      <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300">
        {t('workspace.ai_policy')}
        <select value={value.workspace_ai_mode} onChange={(event) => {
          const mode = event.target.value
          if (mode === 'kora' || mode === 'allowed' || mode === 'limited' || mode === 'none') {
            onChange({ ...value, workspace_ai_mode: mode, workspace_ai_limit: mode === 'limited' ? 5 : null })
          }
        }} className="mt-1.5 block w-full rounded-xl border border-gray-200 bg-white p-2.5 text-sm dark:border-gray-600 dark:bg-eduai-surface">
          {(['kora', 'allowed', 'limited', 'none'] as const).map((mode) =>
            <option key={mode} value={mode}>{t(`workspace.ai_modes.${mode}`)}</option>)}
        </select>
      </label>
      {value.workspace_ai_mode === 'limited' && <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300">
        {t('workspace.ai_limit')}
        <input type="number" min={1} max={1000} step={1} required value={value.workspace_ai_limit ?? ''}
          onChange={(event) => onChange({ ...value, workspace_ai_limit: event.target.value === '' ? null : Number(event.target.value) })}
          className="mt-1.5 block w-full rounded-xl border border-gray-200 bg-white p-2.5 text-sm dark:border-gray-600 dark:bg-eduai-surface" />
      </label>}
      {value.workspace_ai_mode !== 'none' && <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300">
        {t('workspace.ai_context')}
        <textarea rows={3} maxLength={20000} value={value.workspace_ai_context}
          onChange={(event) => onChange({ ...value, workspace_ai_context: event.target.value })}
          placeholder={t('workspace.ai_context_placeholder')}
          className="mt-1.5 block w-full resize-y rounded-xl border border-gray-200 bg-white p-2.5 text-sm font-normal dark:border-gray-600 dark:bg-eduai-surface" />
      </label>}
    </fieldset>
  )
}
