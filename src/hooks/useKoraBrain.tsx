import { useState, useEffect } from 'react'

interface ClassContext {
  materia: string
  tema: string
  fecha: string
  timestamp: number
}

export function useKoraBrain() {
  const [contextoActual, setContextoActual] = useState<ClassContext | null>(null)

  useEffect(() => {
    // Cargar contexto guardado al iniciar
    const guardado = localStorage.getItem('kora_class_context')
    if (guardado) {
      setContextoActual(JSON.parse(guardado))
    }
  }, [])

  // Simulación de respuesta basada en contexto (Aquí conectarías con IA real)
  const responderDudaAlumno = (pregunta: string): string => {
    if (!contextoActual) return "Aún no tengo información sobre la clase de hoy. Pídele al profesor que me cuente el tema."
    
    // Lógica simple de keywords (en producción usarías embeddings/IA)
    const preguntaLower = pregunta.toLowerCase()
    const temaLower = contextoActual.tema.toLowerCase()
    
    if (preguntaLower.includes(temaLower.split(' ')[0])) {
      return `Según lo que explicó el profesor sobre "${contextoActual.tema}", la respuesta está relacionada con ese tema. Te sugiero revisar los apuntes de hoy.`
    }
    
    return `Esa duda parece interesante, pero no está directamente relacionada con el tema de hoy: "${contextoActual.tema}". ¿Quieres que busque información general sobre eso?`
  }

  return { contextoActual, responderDudaAlumno }
}