import { BarChart3, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useClassStats } from './useClassStats'

const porcentaje = (parte: number, total: number) => (total > 0 ? Math.min(100, Math.round((parte / total) * 100)) : 0)

export default function EstadisticasAdmin() {
  const { t } = useTranslation()
  const { clases, cargando, error, recargar, disponible } = useClassStats()

  const total = clases.reduce((suma, clase) => ({
    students: suma.students + clase.students,
    courses: suma.courses + clase.courses,
    assignments: suma.assignments + clase.assignments,
    entregadas: suma.entregadas + clase.submitted + clase.graded + clase.late,
    graded: suma.graded + clase.graded,
    late: suma.late + clase.late,
    expected: suma.expected + clase.expected,
  }), { students: 0, courses: 0, assignments: 0, entregadas: 0, graded: 0, late: 0, expected: 0 })

  const tarjetas = [
    { etiqueta: t('statistics.students'), valor: total.students },
    { etiqueta: t('statistics.courses'), valor: total.courses },
    { etiqueta: t('statistics.assignments'), valor: total.assignments },
    { etiqueta: t('statistics.delivery_rate'), valor: `${porcentaje(total.entregadas, total.expected)}%` },
    { etiqueta: t('statistics.graded_rate'), valor: `${porcentaje(total.graded, total.entregadas)}%` },
    { etiqueta: t('statistics.late'), valor: total.late },
  ]

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-eduai-deep dark:text-white"><BarChart3 className="h-6 w-6" />{t('statistics.title')}</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('statistics.description')}</p>
        </div>
        <button type="button" onClick={recargar} disabled={cargando || !disponible} className="inline-flex items-center gap-2 rounded-xl bg-eduai-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${cargando ? 'animate-spin' : ''}`} />{t('dashboard.refresh_data')}
        </button>
      </header>

      {cargando ? <p role="status" className="text-sm text-gray-500">{t('admin_tools.loading')}</p>
        : error ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-200">{error}</p>
          : (
            <>
              <section className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
                {tarjetas.map((tarjeta) => (
                  <div key={tarjeta.etiqueta} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
                    <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">{tarjeta.etiqueta}</p>
                    <p className="mt-1 text-2xl font-bold text-eduai-deep dark:text-white">{tarjeta.valor}</p>
                  </div>
                ))}
              </section>

              {clases.length === 0 ? <p className="text-sm text-gray-500">{t('institution.no_classes')}</p> : (
                <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gray-700 dark:bg-eduai-surface">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead className="border-b border-gray-100 text-xs uppercase text-gray-500 dark:border-gray-700 dark:text-gray-400">
                      <tr>
                        <th className="px-4 py-3">{t('statistics.class')}</th>
                        <th className="px-4 py-3 text-right">{t('statistics.students')}</th>
                        <th className="px-4 py-3 text-right">{t('statistics.teachers')}</th>
                        <th className="px-4 py-3 text-right">{t('statistics.courses')}</th>
                        <th className="px-4 py-3 text-right">{t('statistics.assignments')}</th>
                        <th className="px-4 py-3">{t('statistics.delivery_rate')}</th>
                        <th className="px-4 py-3 text-right">{t('statistics.graded')}</th>
                        <th className="px-4 py-3 text-right">{t('statistics.late')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {clases.map((clase) => {
                        const entregadas = clase.submitted + clase.graded + clase.late
                        const tasa = porcentaje(entregadas, clase.expected)
                        return (
                          <tr key={`${clase.class_grade}-${clase.class_section}`} className="border-b border-gray-50 last:border-0 dark:border-gray-700/60">
                            <td className="px-4 py-3 font-semibold text-eduai-deep dark:text-white">{clase.class_grade} {clase.class_section}</td>
                            <td className="px-4 py-3 text-right">{clase.students}</td>
                            <td className="px-4 py-3 text-right">{clase.teachers}</td>
                            <td className="px-4 py-3 text-right">{clase.courses}</td>
                            <td className="px-4 py-3 text-right">{clase.assignments}</td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2" title={t('statistics.delivered_of', { delivered: entregadas, expected: clase.expected })}>
                                <div className="h-2 w-28 overflow-hidden rounded-full bg-gray-100 dark:bg-white/10">
                                  <div className={`h-full rounded-full ${tasa >= 75 ? 'bg-emerald-500' : tasa >= 40 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${tasa}%` }} />
                                </div>
                                <span className="text-xs font-semibold">{tasa}%</span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right">{clase.graded}</td>
                            <td className="px-4 py-3 text-right">{clase.late}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="text-xs text-gray-500 dark:text-gray-400">{t('statistics.note')}</p>
            </>
          )}
    </div>
  )
}
