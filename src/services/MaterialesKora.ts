import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { extraerTextoDeDocumento } from './Documentos'

export interface MaterialKora {
  titulo: string
  contenido: string
}

interface AdjuntoPublicado {
  nombre: string
  ruta: string
  tamaño: number
  tipo: string
}

interface ResultadoMaterialesKora {
  materiales: MaterialKora[]
  archivosNoDisponibles: string[]
  fuentesNoDisponibles: string[]
}

const FORMATOS_COMPATIBLES = new Set(['txt', 'md', 'csv', 'json', 'pdf', 'docx'])
const TAMANO_MAXIMO_ARCHIVO = 10_000_000

const esTablaNoDisponible = (error: { code?: string }) =>
  error.code === 'PGRST205' || error.code === '42P01'

const leerAdjuntos = (valor: unknown): AdjuntoPublicado[] => {
  if (!Array.isArray(valor)) return []

  return valor.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const adjunto = item as Record<string, unknown>
    const { nombre, ruta, tamaño, tipo } = adjunto
    if (
      typeof nombre !== 'string'
      || typeof ruta !== 'string'
      || typeof tamaño !== 'number'
      || typeof tipo !== 'string'
    ) return []

    return [{ nombre, ruta, tamaño, tipo }]
  })
}

const leerArchivoPublicado = async (
  adjunto: AdjuntoPublicado,
  archivosNoDisponibles: string[],
): Promise<MaterialKora | null> => {
  const extension = adjunto.nombre.split('.').pop()?.toLowerCase() || ''
  if (!FORMATOS_COMPATIBLES.has(extension) || adjunto.tamaño > TAMANO_MAXIMO_ARCHIVO) {
    archivosNoDisponibles.push(adjunto.nombre)
    return null
  }

  try {
    const { data, error } = await supabase.storage
      .from('class-content')
      .download(adjunto.ruta)

    if (error) throw new Error(error.message)

    const archivo = new File([data], adjunto.nombre, { type: adjunto.tipo })
    const contenido = await extraerTextoDeDocumento(archivo)
    if (!contenido.trim()) {
      archivosNoDisponibles.push(adjunto.nombre)
      return null
    }

    return { titulo: adjunto.nombre, contenido }
  } catch (error) {
    console.error(`No se pudo leer el material de clase "${adjunto.nombre}":`, error)
    archivosNoDisponibles.push(adjunto.nombre)
    return null
  }
}

export async function cargarMaterialesKora(
  grado: string,
  seccion: string,
): Promise<ResultadoMaterialesKora> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase no está configurado.')
  }

  if (!grado || !seccion) {
    return { materiales: [], archivosNoDisponibles: [], fuentesNoDisponibles: [] }
  }

  const [materialesResult, contenidosResult, carpetasResult] = await Promise.all([
    supabase
      .from('class_lesson_materials')
      .select('title,source_filename,extracted_text')
      .eq('class_grade', grado)
      .eq('class_section', seccion)
      .eq('is_active', true)
      .order('created_at', { ascending: false }),
    supabase
      .from('class_contents')
      .select('id,folder_id,title,instructions,attachments')
      .eq('class_grade', grado)
      .eq('class_section', seccion)
      .eq('is_private', false)
      .order('created_at', { ascending: false }),
    supabase
      .from('class_content_folders')
      .select('id,name')
      .eq('class_grade', grado)
      .eq('class_section', seccion),
  ])

  const materiales: MaterialKora[] = []
  const archivosNoDisponibles: string[] = []
  const fuentesNoDisponibles: string[] = []
  const adjuntos: AdjuntoPublicado[] = []

  for (const [nombre, resultado] of [
    ['materiales de clase', materialesResult],
    ['publicaciones de clase', contenidosResult],
    ['carpetas de clase', carpetasResult],
  ] as const) {
    if (resultado.error) {
      if (esTablaNoDisponible(resultado.error)) {
        fuentesNoDisponibles.push(nombre)
      } else {
        throw new Error(`No se pudieron cargar ${nombre}: ${resultado.error.message}`)
      }
    }
  }

  for (const material of materialesResult.data || []) {
    materiales.push({
      titulo: material.title || material.source_filename,
      contenido: material.extracted_text || '',
    })
  }

  for (const contenido of contenidosResult.data || []) {
    const instrucciones = contenido.instructions?.trim()
    if (instrucciones) {
      materiales.push({
        titulo: contenido.title,
        contenido: instrucciones,
      })
    }
    adjuntos.push(...leerAdjuntos(contenido.attachments))
  }

  const carpetas = carpetasResult.error ? [] : carpetasResult.data || []
  const idsCarpetas = carpetas.map((carpeta) => carpeta.id)
  if (idsCarpetas.length > 0) {
    const { data, error } = await supabase
      .from('class_content_files')
      .select('name,storage_path,size_bytes,mime_type')
      .in('folder_id', idsCarpetas)

    if (error) {
      if (esTablaNoDisponible(error)) {
        fuentesNoDisponibles.push('archivos de las carpetas de clase')
      } else {
        throw new Error(`No se pudieron cargar los archivos de clase: ${error.message}`)
      }
    }

    for (const archivo of data || []) {
      adjuntos.push({
        nombre: archivo.name,
        ruta: archivo.storage_path,
        tamaño: archivo.size_bytes,
        tipo: archivo.mime_type,
      })
    }
  }

  for (const adjunto of adjuntos) {
    const material = await leerArchivoPublicado(adjunto, archivosNoDisponibles)
    if (material) materiales.push(material)
  }

  return { materiales, archivosNoDisponibles, fuentesNoDisponibles }
}
