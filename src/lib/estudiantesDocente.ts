import { supabase } from './supabase'

export interface EstudianteDocente {
  id: string
  first_name: string
  last_name: string
  grade: string | null
  section: string | null
}

export interface SeccionDocente {
  grade: string | null
  section: string | null
}

export async function cargarEstudiantesDocente(
  secciones: SeccionDocente[],
  idsEstudiantes: string[],
) {
  const seccionesUnicas = [...new Map(
    secciones
      .filter((seccion): seccion is { grade: string; section: string } =>
        Boolean(seccion.grade && seccion.section)
      )
      .map((seccion) => [`${seccion.grade}:${seccion.section}`, seccion] as const),
  ).values()]
  const idsUnicos = [...new Set(idsEstudiantes.filter(Boolean))]
  const consultas = [
    ...seccionesUnicas.map((seccion) =>
      supabase
        .from('profiles')
        .select('id,first_name,last_name,grade,section')
        .eq('role', 'student')
        .eq('grade', seccion.grade)
        .eq('section', seccion.section)
    ),
    ...(idsUnicos.length > 0
      ? [supabase
        .from('profiles')
        .select('id,first_name,last_name,grade,section')
        .eq('role', 'student')
        .in('id', idsUnicos)]
      : []),
  ]

  const resultados = await Promise.all(consultas)
  const errores = resultados
    .map((resultado) => resultado.error?.message)
    .filter((mensaje): mensaje is string => Boolean(mensaje))
  const estudiantes = new Map<string, EstudianteDocente>()
  resultados.forEach((resultado) => {
    ((resultado.data || []) as EstudianteDocente[]).forEach((estudiante) => {
      estudiantes.set(estudiante.id, estudiante)
    })
  })

  return {
    estudiantes: [...estudiantes.values()],
    error: errores.length > 0 ? [...new Set(errores)].join(' · ') : null,
  }
}
