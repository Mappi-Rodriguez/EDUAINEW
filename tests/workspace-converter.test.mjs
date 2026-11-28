import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { convertirWordLocal, crearServidorConversion } from '../scripts/workspace-converter.mjs'

const execFileAsync = promisify(execFile)
const executable = process.env.WORKSPACE_LIBREOFFICE_PATH || (process.platform === 'win32'
  ? join(process.env.ProgramFiles || 'C:\\Program Files', 'LibreOffice', 'program', 'soffice.com')
  : 'libreoffice')

test('convierte DOCX localmente y limita el acceso a docentes autenticados', async () => {
  const carpeta = await mkdtemp(join(tmpdir(), 'eduai-test-'))
  let mock
  let servidor
  try {
    const entrada = join(carpeta, 'documento.rtf')
    const imagen = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64').toString('hex')
    await writeFile(entrada, `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}}\\f0\\fs32 Actividad de prueba\\par\\trowd\\cellx2000\\cellx4000\\intbl Pregunta\\cell Respuesta\\cell\\row\\pard\\par{\\pict\\pngblip\\picw1\\pich1\\picwgoal400\\pichgoal400 ${imagen}}}`)
    await execFileAsync(executable, [
      `-env:UserInstallation=${pathToFileURL(join(carpeta, 'perfil')).href}`,
      '--headless', '--convert-to', 'docx:Office Open XML Text', '--outdir', carpeta, entrada,
    ], { timeout: 60_000, windowsHide: true })
    const docx = await readFile(join(carpeta, 'documento.docx'))
    const pdf = await convertirWordLocal(docx, executable)
    const carga = pdfjs.getDocument({ data: new Uint8Array(pdf) })
    const documento = await carga.promise
    const pagina = await documento.getPage(1)
    const contenido = await pagina.getTextContent()
    const texto = contenido.items.map((item) => 'str' in item ? item.str : '').join(' ')
    assert.match(texto, /Actividad de prueba/)
    assert.match(texto, /Pregunta/)
    assert.match(texto, /Respuesta/)
    const operaciones = await pagina.getOperatorList()
    assert.ok(operaciones.fnArray.some((op) => op === pdfjs.OPS.paintImageXObject || op === pdfjs.OPS.paintInlineImageXObject))
    await carga.destroy()
    await assert.rejects(() => convertirWordLocal(Buffer.from('no es un DOCX'), executable))

    mock = createServer((req, res) => {
      res.setHeader('content-type', 'application/json')
      if (req.url === '/auth/v1/user') {
        res.end(JSON.stringify({ id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', user_metadata: {} }))
      } else if (req.url?.startsWith('/rest/v1/profiles')) {
        res.end(JSON.stringify([{ role: req.headers.authorization === 'Bearer teacher-token' ? 'teacher' : 'student' }]))
      } else {
        res.writeHead(404).end('{}')
      }
    })
    await new Promise((resolve) => mock.listen(0, '127.0.0.1', resolve))
    const origin = 'http://localhost:5173'
    servidor = crearServidorConversion({
      supabaseUrl: `http://127.0.0.1:${mock.address().port}`,
      anonKey: 'test-key',
      origin,
      executable,
    })
    await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve))
    const endpoint = `http://127.0.0.1:${servidor.address().port}/convert`
    const enviar = (token, sourceOrigin = origin) => fetch(endpoint, {
      method: 'POST',
      headers: { Origin: sourceOrigin, Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream' },
      body: docx,
    })
    assert.equal((await enviar('teacher-token', 'http://sitio-no-autorizado.invalid')).status, 403)
    assert.equal((await enviar('student-token')).status, 403)
    const resultado = await enviar('teacher-token')
    assert.equal(resultado.status, 200)
    assert.equal(Buffer.from(await resultado.arrayBuffer()).subarray(0, 5).toString(), '%PDF-')
  } finally {
    if (servidor) await new Promise((resolve, reject) => servidor.close((error) => error ? reject(error) : resolve()))
    if (mock) await new Promise((resolve, reject) => mock.close((error) => error ? reject(error) : resolve()))
    await rm(carpeta, { recursive: true, force: true })
  }
})
