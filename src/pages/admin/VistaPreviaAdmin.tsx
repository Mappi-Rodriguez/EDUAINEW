import { Component, useState } from 'react'
import type { ReactNode } from 'react'
import { Eye } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { AuthPreviewProvider } from '../../contexts/AuthContext'
import { CLASES_EDUAI } from '../../data/clases'
import InicioEstudiante from '../InicioEstudiante'
import InicioDocente from '../InicioDocente'

class LimiteVistaPrevia extends Component<{ children: ReactNode; mensaje: string }, { fallo: boolean }> {
  state = { fallo: false }

  static getDerivedStateFromError() {
    return { fallo: true }
  }

  render() {
    return this.state.fallo
      ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-200">{this.props.mensaje}</p>
      : this.props.children
  }
}

const clasesUnicas = CLASES_EDUAI.filter((clase, indice, lista) =>
  lista.findIndex((otra) => otra.grado === clase.grado && otra.seccion === clase.seccion) === indice)

export default function VistaPreviaAdmin() {
  const { t } = useTranslation()
  const [rol, setRol] = useState<'student' | 'teacher'>('student')
  const [clase, setClase] = useState(0)
  const seleccion = clasesUnicas[clase]

  return (
    <div className="space-y-5">
      <header className="mx-auto max-w-7xl space-y-3">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-eduai-deep dark:text-white"><Eye className="h-6 w-6" />{t('preview.title')}</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">{t('preview.description')}</p>
        <div className="flex flex-wrap items-end gap-3">
          <div role="group" aria-label={t('preview.role')} className="inline-flex rounded-xl border border-gray-200 bg-white p-1 dark:border-gray-600 dark:bg-eduai-surface">
            {(['student', 'teacher'] as const).map((opcion) => (
              <button key={opcion} type="button" aria-pressed={rol === opcion} onClick={() => setRol(opcion)}
                className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${rol === opcion ? 'bg-eduai-primary text-white' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/10'}`}>
                {opcion === 'student' ? t('layout.student') : t('layout.teacher')}
              </button>
            ))}
          </div>
          {rol === 'student' && (
            <label className="text-sm font-semibold text-gray-700 dark:text-gray-200">
              {t('preview.class')}
              <select value={clase} onChange={(event) => setClase(Number(event.target.value))} className="ml-2 rounded-lg border border-gray-200 bg-white px-3 py-1.5 font-normal dark:border-gray-600 dark:bg-eduai-surface dark:text-white">
                {clasesUnicas.map((opcion, indice) => <option key={`${opcion.grado}-${opcion.seccion}`} value={indice}>{opcion.etiqueta} · {opcion.seccion}</option>)}
              </select>
            </label>
          )}
        </div>
        <p role="note" className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">{t('preview.note')}</p>
      </header>

      <div className="rounded-3xl border-2 border-dashed border-eduai-primary/40 p-3 sm:p-5">
        <LimiteVistaPrevia key={`${rol}-${clase}`} mensaje={t('preview.error')}>
          <AuthPreviewProvider rol={rol} grado={rol === 'student' ? seleccion?.grado : undefined} seccion={rol === 'student' ? seleccion?.seccion : undefined}>
            {rol === 'student' ? <InicioEstudiante /> : <InicioDocente />}
          </AuthPreviewProvider>
        </LimiteVistaPrevia>
      </div>
    </div>
  )
}
