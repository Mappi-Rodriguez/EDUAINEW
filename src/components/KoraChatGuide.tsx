import { useState } from 'react'
import { Send, Bot } from 'lucide-react'
// 👇 Importamos el cerebro de IA que creamos en el paso anterior
import { obtenerRespuestaKora } from '../services/KoraAI'
import { useTranslation } from 'react-i18next'

type Message = { id: number; text: string; sender: 'user' | 'kora' }

export default function KoraChatGuide() {
  const { t } = useTranslation()
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<Message[]>([
    { 
      id: 1, 
      text: t('chat_guide.welcome'),
      sender: 'kora' 
    }
  ])

  // ✅ FUNCIÓN ACTUALIZADA PARA USAR IA REAL
  const handleSend = async () => {
    if (!input.trim()) return
    
    // 1. Mostrar mensaje del usuario inmediatamente
    const userMsg: Message = { id: Date.now(), text: input, sender: 'user' }
    setMessages(prev => [...prev, userMsg])
    setInput('')
    
    // 2. Mostrar indicador de "pensando..."
    const loadingId = Date.now() + 1
    setMessages(prev => [...prev, { 
      id: loadingId, 
      text: t('chat_guide.thinking'),
      sender: 'kora' 
    }])

    try {
      // 3. Obtener contexto actual (del localStorage o valores por defecto)
      const contextoGuardado = localStorage.getItem('kora_class_context')
      const contextoActual = contextoGuardado 
        ? JSON.parse(contextoGuardado) 
        : { salon: "Aula Principal", curso: "Sin asignar", tema: undefined }

      // 4. ¡LLAMAR A LA IA REAL DE GEMINI!
      const respuestaIA = await obtenerRespuestaKora(input, contextoActual)
      
      // 5. Reemplazar el mensaje de carga con la respuesta real
      setMessages(prev => prev.map(msg => 
        msg.id === loadingId 
          ? { ...msg, text: respuestaIA } 
          : msg
      ))
      
    } catch (error) {
      // Manejo de errores visual
      setMessages(prev => prev.map(msg => 
        msg.id === loadingId 
          ? { ...msg, text: t('chat_guide.connection_error') }
          : msg
      ))
    }
  }

  return (
    <div className="flex flex-col h-[calc(100vh-80px)] max-w-4xl mx-auto bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
      {/* Header */}
      <div className="p-4 bg-eduai-deep text-white flex items-center gap-3">
        <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
          <Bot className="w-6 h-6" />
        </div>
        <div>
          <h2 className="font-bold">Kora - Tu Asistente Pedagógica</h2>
          <p className="text-xs text-blue-200 flex items-center gap-1">
            <span className="w-2 h-2 bg-green-400 rounded-full animate-pulse"></span> Conectada
          </p>
        </div>
      </div>

      {/* Área de Mensajes */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-gray-50">
        {messages.map((msg) => (
          <div key={msg.id} className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[80%] p-3 rounded-2xl text-sm leading-relaxed whitespace-pre-line ${
              msg.sender === 'user' 
                ? 'bg-eduai-primary text-white rounded-br-none' 
                : 'bg-white border border-gray-200 text-gray-700 rounded-bl-none shadow-sm'
            }`}>
              {msg.id === 1 && msg.sender === 'kora' ? t('chat_guide.welcome') : msg.text}
            </div>
          </div>
        ))}
      </div>

      {/* Input */}
      <div className="p-4 bg-white border-t border-gray-100">
        <div className="flex gap-2">
          <input 
            type="text" 
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder={t('chat_guide.placeholder')}
            className="flex-1 px-4 py-3 bg-gray-100 rounded-xl outline-none focus:ring-2 focus:ring-eduai-primary/50 transition"
          />
          <button onClick={handleSend} aria-label={t('chat_guide.send')} className="bg-eduai-primary hover:bg-blue-700 text-white p-3 rounded-xl transition shadow-md">
            <Send className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  )
}