import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import { loadEnv } from 'vite'

const execFileAsync = promisify(execFile)
const MAX_FILE_BYTES = 10_000_000
const MAX_PDF_BYTES = 50_000_000

export async function convertirWordLocal(contenido, executable) {
  if (!Buffer.isBuffer(contenido) || contenido.length < 4 || contenido.length > MAX_FILE_BYTES
    || !contenido.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
    throw new Error('Selecciona un documento DOCX válido de hasta 10 MB.')
  }
  const carpeta = await mkdtemp(join(tmpdir(), 'eduai-workspace-'))
  try {
    const entrada = join(carpeta, 'documento.docx')
    const perfil = pathToFileURL(join(carpeta, 'perfil')).href
    await writeFile(entrada, contenido)
    await execFileAsync(executable, [
      `-env:UserInstallation=${perfil}`,
      '--headless', '--convert-to', 'pdf:writer_pdf_Export', '--outdir', carpeta, entrada,
    ], { timeout: 60_000, maxBuffer: 64_000, windowsHide: true })
    const pdf = await readFile(join(carpeta, 'documento.pdf'))
    if (pdf.length > MAX_PDF_BYTES || pdf.subarray(0, 5).toString('ascii') !== '%PDF-') {
      throw new Error('LibreOffice no generó un PDF válido de tamaño permitido.')
    }
    return pdf
  } finally {
    await rm(carpeta, { recursive: true, force: true })
  }
}

async function leerArchivo(req) {
  const partes = []
  let total = 0
  for await (const parte of req) {
    total += parte.length
    if (total > MAX_FILE_BYTES) throw new Error('El documento supera 10 MB.')
    partes.push(parte)
  }
  return Buffer.concat(partes)
}

export function crearServidorConversion({ supabaseUrl, anonKey, origin, executable }) {
  const configuredOrigin = new URL(origin)
  if (configuredOrigin.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(configuredOrigin.hostname)
    || configuredOrigin.origin !== origin) {
    throw new Error('El conversor de desarrollo solo acepta un origen HTTP local exacto.')
  }
  const proyecto = new URL(supabaseUrl)
  if (proyecto.protocol !== 'https:' && !(proyecto.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(proyecto.hostname))) {
    throw new Error('La URL de Supabase debe usar HTTPS o apuntar al equipo local.')
  }
  let ocupado = false
  const server = createServer(async (req, res) => {
    const address = server.address()
    const port = typeof address === 'object' && address ? address.port : 4311
    if (req.headers.origin !== origin || ![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host || '')) {
      res.writeHead(403).end()
      return
    }
    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'authorization,content-type',
      'Access-Control-Allow-Methods': 'POST,OPTIONS',
      'Vary': 'Origin',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    }
    const responder = (status, error) => {
      res.writeHead(status, { ...headers, 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ error }))
    }
    if (req.method === 'OPTIONS' && req.url === '/convert') {
      res.writeHead(204, headers).end()
      return
    }
    if (req.method !== 'POST' || req.url !== '/convert') {
      responder(404, 'Ruta no disponible.')
      return
    }
    const token = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1]
    if (!token) {
      responder(401, 'Inicia sesión como docente.')
      return
    }
    const longitud = Number(req.headers['content-length'])
    if (!Number.isInteger(longitud) || longitud <= 0 || longitud > MAX_FILE_BYTES) {
      responder(413, 'El documento debe tener hasta 10 MB.')
      return
    }
    if (ocupado) {
      responder(429, 'Hay otra conversión en curso. Inténtalo de nuevo.')
      return
    }
    ocupado = true
    try {
      const supabase = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      })
      const { data: sesion, error: errorSesion } = await supabase.auth.getUser(token)
      if (errorSesion || !sesion.user) {
        responder(401, 'No se pudo verificar la sesión.')
        return
      }
      const { data: perfil, error: errorPerfil } = await supabase.from('profiles')
        .select('role').eq('id', sesion.user.id).maybeSingle()
      if (errorPerfil) {
        responder(503, 'No se pudo comprobar el perfil del docente.')
        return
      }
      if (perfil?.role !== 'teacher') {
        responder(403, 'Solo los docentes pueden convertir documentos.')
        return
      }
      const archivo = await leerArchivo(req)
      const pdf = await convertirWordLocal(archivo, executable)
      res.writeHead(200, {
        ...headers,
        'Content-Type': 'application/pdf',
        'Content-Length': pdf.length,
      })
      res.end(pdf)
    } catch (error) {
      console.error('Falló la conversión local:', error instanceof Error ? error.name : 'error desconocido')
      if (!res.headersSent) responder(422, 'No se pudo convertir el DOCX. Comprueba el archivo y la instalación de LibreOffice.')
    } finally {
      ocupado = false
    }
  })
  server.requestTimeout = 30_000
  server.headersTimeout = 10_000
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = { ...loadEnv('development', process.cwd(), ''), ...process.env }
  const executable = env.WORKSPACE_LIBREOFFICE_PATH || (process.platform === 'win32'
    ? join(env.ProgramFiles || 'C:\\Program Files', 'LibreOffice', 'program', 'soffice.com')
    : 'libreoffice')
  if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_ANON_KEY) {
    throw new Error('Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY antes de iniciar el conversor.')
  }
  const server = crearServidorConversion({
    supabaseUrl: env.VITE_SUPABASE_URL,
    anonKey: env.VITE_SUPABASE_ANON_KEY,
    origin: env.WORKSPACE_CONVERTER_ORIGIN || 'http://localhost:5173',
    executable,
  })
  server.listen(4311, '127.0.0.1', () => console.log('Conversor local de Workspace activo en 127.0.0.1:4311.'))
}
