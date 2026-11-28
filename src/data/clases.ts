export interface ClaseEduai {
  id: number
  materia: string
  grado: string
  seccion: string
  etiqueta: string
  horario: string
  color: string
  filtro: '8vo' | '9vo'
  /** Días de la semana en que se dicta la clase (1 = lunes … 5 = viernes). */
  dias: number[]
}

export const CLASES_EDUAI: ClaseEduai[] = [
  {
    id: 1,
    materia: 'Biología',
    grado: '9th',
    seccion: 'Thinkers — Biología',
    etiqueta: '9.° THINKERS',
    horario: '8:50 - 10:00',
    color: 'text-green-700 bg-green-50 border-green-200',
    filtro: '9vo',
    dias: [1, 3, 5],
  },
  {
    id: 3,
    materia: 'Matemática',
    grado: '8th',
    seccion: 'Reflective — Matemática',
    etiqueta: '8.° REFLECTIVE',
    horario: '12:00 - 2:00',
    color: 'text-purple-700 bg-purple-50 border-purple-200',
    filtro: '8vo',
    dias: [1, 2, 4],
  },
  {
    id: 5,
    materia: 'Física',
    grado: '9th',
    seccion: 'Communicators — Física',
    etiqueta: '9.° COMMUNICATORS',
    horario: '2:00 - 4:00',
    color: 'text-orange-700 bg-orange-50 border-orange-200',
    filtro: '9vo',
    dias: [2, 4],
  },
]

export const DIAS_SEMANA_IDS = [1, 2, 3, 4, 5] as const

/** Clases del grado del estudiante (por ejemplo '8th' o '9th'). */
export const clasesPorGrado = (grado?: string): ClaseEduai[] =>
  grado ? CLASES_EDUAI.filter((clase) => clase.grado === grado) : []
