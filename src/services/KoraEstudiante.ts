// src/services/KoraEstudiante.ts
// Carga el contexto académico real del estudiante (calificaciones y horario)
// para especializar a Kora y alimentar las páginas "Mis calificaciones" y "Mi horario".

import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { clasesPorGrado, type ClaseEduai } from '../data/clases'

export interface RegistroNotasEstudiante {
  teacherId: string
  evaluations: number[]
  observation: string
  motivationalMessage: string
}

export interface NotaActividadEstudiante {
  activityId: string
  titulo: string
  fecha: string
  nota: number | null
}

export interface ContextoAcademicoEstudiante {
  registros: RegistroNotasEstudiante[]
  actividades: NotaActividadEstudiante[]
  promedio: number | null
  clases: ClaseEduai[]
  errores: string[]
}

const NOMBRES_DIAS = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']

export const calcularPromedioNotas = (notas: number[]): number | null => {
  if (notas.length === 0) return null
  return parseFloat((notas.reduce((a, b) => a + b, 0) / notas.length).toFixed(1))
}

export const literalDeNota = (promedio: number): string => {
  if (promedio >= 18) return 'AD'
  if (promedio >= 14) return 'A'
  if (promedio >= 11) return 'B'
  return 'C'
}

export async function cargarContextoAcademico(
  studentId: string,
  grado?: string,
): Promise<ContextoAcademicoEstudiante> {
  const clases = clasesPorGrado(grado)
  const vacio: ContextoAcademicoEstudiante = {
    registros: [],
    actividades: [],
    promedio: null,
    clases,
    errores: [],
  }

  if (!isSupabaseConfigured || !studentId) return vacio

  const [registrosResult, actividadesResult] = await Promise.all([
    supabase
      .from('student_gradebooks')
      .select('teacher_id,evaluations,observation,motivational_message')
      .eq('student_id', studentId),
    grado
      ? supabase
        .from('gradebook_activities')
        .select('id,title,created_at,student_activity_grades(student_id,score)')
        .eq('grade', grado)
        .order('created_at', { ascending: true })
      : Promise.resolve({ data: [], error: null }),
  ])
  const errores = [registrosResult.error?.message, actividadesResult.error?.message]
    .filter((mensaje): mensaje is string => Boolean(mensaje))

  const registros: RegistroNotasEstudiante[] = (registrosResult.data || []).map((registro: any) => ({
    teacherId: registro.teacher_id,
    evaluations: Array.isArray(registro.evaluations)
      ? registro.evaluations.map((nota: unknown) => Number(nota) || 0)
      : [],
    observation: registro.observation || '',
    motivationalMessage: registro.motivational_message || '',
  }))

  const actividades: NotaActividadEstudiante[] = ((actividadesResult.data || []) as any[]).map((actividad) => {
    const notaPropia = (actividad.student_activity_grades || [])
      .find((nota: any) => nota.student_id === studentId)
    return {
      activityId: actividad.id,
      titulo: actividad.title,
      fecha: actividad.created_at,
      nota: notaPropia && notaPropia.score !== null ? Number(notaPropia.score) : null,
    }
  })

  const todasLasNotas = [
    ...registros.flatMap((registro) => registro.evaluations.filter(nota => nota > 0)),
    ...actividades
      .map((actividad) => actividad.nota)
      .filter((nota): nota is number => typeof nota === 'number'),
  ].filter((nota) => typeof nota === 'number')

  return {
    registros,
    actividades,
    promedio: calcularPromedioNotas(todasLasNotas),
    clases,
    errores,
  }
}

/**
 * Resumen en texto plano del horario y las calificaciones del estudiante,
 * pensado para inyectarse en el prompt de Kora.
 */
export function resumirContextoAcademico(contexto: ContextoAcademicoEstudiante): string {
  const partes: string[] = []

  if (contexto.clases.length > 0) {
    const lineasHorario = contexto.clases.map((clase) => {
      const dias = clase.dias.map((dia) => NOMBRES_DIAS[dia]).join(', ')
      return `- ${clase.materia} (${clase.seccion}): ${dias} de ${clase.horario}`
    })
    partes.push(`HORARIO SEMANAL DE CLASES:\n${lineasHorario.join('\n')}`)

    const hoy = ((new Date().getDay() + 6) % 7) + 1 // 1 = lunes … 7 = domingo
    const clasesHoy = contexto.clases.filter((clase) => clase.dias.includes(hoy))
    partes.push(clasesHoy.length > 0
      ? `CLASES DE HOY (${NOMBRES_DIAS[hoy]}): ${clasesHoy.map((clase) => `${clase.materia} ${clase.horario}`).join('; ')}`
      : `HOY (${NOMBRES_DIAS[hoy]}) el estudiante no tiene clases programadas.`)
  }

  if (contexto.errores.length > 0) {
    partes.push('CALIFICACIONES: no se pudieron cargar completamente; no inventes ni asumas que no existen.')
  } else if (contexto.registros.length > 0 || contexto.actividades.some((actividad) => actividad.nota !== null)) {
    const lineasNotas: string[] = []
    contexto.registros.forEach((registro, index) => {
      if (registro.evaluations.length > 0) {
        lineasNotas.push(`- Evaluaciones del docente ${index + 1}: ${registro.evaluations.join(', ')} (sobre 20)`)
      }
      if (registro.observation) lineasNotas.push(`  Observación del docente: ${registro.observation}`)
      if (registro.motivationalMessage) lineasNotas.push(`  Mensaje del docente: ${registro.motivationalMessage}`)
    })
    contexto.actividades.forEach((actividad) => {
      if (actividad.nota !== null) {
        lineasNotas.push(`- Actividad «${actividad.titulo}»: ${actividad.nota}/20`)
      }
    })
    if (contexto.promedio !== null) {
      lineasNotas.push(`- Promedio general: ${contexto.promedio}/20 (calificativo ${literalDeNota(contexto.promedio)})`)
    }
    if (lineasNotas.length > 0) {
      partes.push(`CALIFICACIONES REGISTRADAS DEL ESTUDIANTE:\n${lineasNotas.join('\n')}`)
    }
  } else {
    partes.push('CALIFICACIONES: aún no hay notas registradas para este estudiante.')
  }

  return partes.join('\n\n')
}
