import { Bot, ShieldCheck, Brain, Sparkles, Lock } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export default function TransparenciaIA() {
  const { t } = useTranslation()
  return (
    <div className="p-8 max-w-5xl mx-auto space-y-10">
      
      {/* ENCABEZADO */}
      <div className="text-center space-y-4">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-eduai-primary/10 text-eduai-primary mb-2">
          <ShieldCheck className="w-8 h-8" />
        </div>
        <h1 className="text-3xl font-bold text-eduai-deep">{t('transparency.title')}</h1>
        <p className="text-gray-500 max-w-2xl mx-auto">
          {t('transparency.intro')}
        </p>
      </div>

      {/* PRESENTACIÓN DE KORA */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="grid md:grid-cols-3 gap-0">
          
          {/* Lado Izquierdo: Avatar de Kora */}
          <div className="bg-gradient-to-br from-indigo-50 to-purple-50 p-8 flex flex-col items-center justify-center text-center border-b md:border-b-0 md:border-r border-gray-100">
            <div className="w-32 h-32 rounded-full bg-white shadow-lg flex items-center justify-center mb-4 relative">
              <Bot className="w-16 h-16 text-indigo-600" />
              <div className="absolute -bottom-2 -right-2 bg-green-500 w-6 h-6 rounded-full border-4 border-white"></div>
            </div>
            <h2 className="text-2xl font-bold text-gray-800">{t('transparency.hello_kora')}</h2>
            <p className="text-indigo-600 font-medium mt-1">{t('transparency.pedagogical_assistant')}</p>
          </div>

          {/* Lado Derecho: Descripción y Funciones */}
          <div className="md:col-span-2 p-8 space-y-6">
            <div>
              <h3 className="text-xl font-bold text-gray-800 mb-2 flex items-center gap-2">
                <Brain className="w-5 h-5 text-eduai-primary" /> {t('transparency.role_question')}
              </h3>
              <p className="text-gray-600 leading-relaxed">
                {t('transparency.role_description')}
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="p-4 bg-gray-50 rounded-xl border border-gray-100">
                <Sparkles className="w-6 h-6 text-yellow-500 mb-2" />
                <h4 className="font-bold text-gray-800 text-sm">{t('transparency.content_generation')}</h4>
                <p className="text-xs text-gray-500 mt-1">{t('transparency.content_description')}</p>
              </div>
              <div className="p-4 bg-gray-50 rounded-xl border border-gray-100">
                <Lock className="w-6 h-6 text-red-500 mb-2" />
                <h4 className="font-bold text-gray-800 text-sm">{t('transparency.privacy')}</h4>
                <p className="text-xs text-gray-500 mt-1">{t('transparency.privacy_description')}</p>
              </div>
            </div>

            <div className="pt-4 border-t border-gray-100">
              <p className="text-sm text-gray-500 italic">
                “{t('transparency.quote')}”
                <span className="block mt-1 font-bold text-gray-700 not-italic">— Kora</span>
              </p>
            </div>
          </div>

        </div>
      </div>

      {/* PRINCIPIOS ÉTICOS (Opcional pero recomendado) */}
      <div className="grid md:grid-cols-3 gap-6">
        {[
          { title: t('transparency.human_oversight'), desc: t('transparency.human_description'), icon: '👨‍🏫' },
          { title: t('transparency.bias_free'), desc: t('transparency.bias_description'), icon: '⚖️' },
          { title: t('transparency.explainability'), desc: t('transparency.explainability_description'), icon: '💡' }
        ].map((item, i) => (
          <div key={i} className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 text-center hover:shadow-md transition">
            <div className="text-3xl mb-3">{item.icon}</div>
            <h3 className="font-bold text-gray-800 mb-2">{item.title}</h3>
            <p className="text-sm text-gray-500">{item.desc}</p>
          </div>
        ))}
      </div>

    </div>
  )
}