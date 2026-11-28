import assert from 'node:assert/strict'
import { test } from 'node:test'
import { understandVoice } from '../src/data/voiceGuide.ts'

test('navega solo con intención o nombre exacto y respeta el rol', () => {
  assert.equal(understandVoice('Abre mis calificaciones', 'student', 'es')?.path, '/mis-calificaciones')
  assert.equal(understandVoice('Open grades', 'teacher', 'en')?.path, '/calificaciones')
  assert.equal(understandVoice('clases', 'student', 'es')?.path, '/clases')
  assert.equal(understandVoice('necesito mejorar mis clases', 'student', 'es'), null)
  assert.equal(understandVoice('abre asistencia', 'student', 'es'), null)
  assert.equal(understandVoice('abre cronómetro', 'teacher', 'es')?.path, '/cronometro')
  assert.equal(understandVoice('open stopwatch', 'teacher', 'en')?.path, '/cronometro')
  assert.equal(understandVoice('abre cuenta regresiva', 'teacher', 'es')?.path, '/cronometro')
  assert.equal(understandVoice('open countdown', 'student', 'en'), null)
  assert.equal(understandVoice('abre rincón musical', 'student', 'es')?.path, '/pausa-sonora')
  assert.equal(understandVoice('open music corner', 'teacher', 'en')?.path, '/pausa-sonora')
  assert.equal(understandVoice('abre pausa sonora', 'teacher', 'es')?.path, '/pausa-sonora')
  assert.equal(understandVoice('abre cronómetro', 'student', 'es'), null)
  assert.equal(understandVoice('abre historia', 'student', 'es'), null)
})

test('explica secciones sin navegar y usa el idioma elegido', () => {
  const grades = understandVoice('¿Cómo funcionan mis calificaciones?', 'student', 'es')
  assert.equal(grades?.path, undefined)
  assert.match(grades.message, /notas y promedio/)
  const music = understandVoice('How does music work?', 'teacher', 'en')
  assert.equal(music?.path, undefined)
  assert.match(music.message, /music/)
  assert.doesNotMatch(music.message, /favorites/)
  assert.equal(understandVoice('open workspace', 'student', 'en')?.path, undefined)
  assert.equal(understandVoice('open plus ai', 'teacher', 'en')?.path, '/presentaciones')
  assert.equal(understandVoice('abre gama', 'teacher', 'es')?.path, '/presentaciones')
  assert.equal(understandVoice('abre presentaciones', 'teacher', 'es')?.path, '/presentaciones')
  assert.equal(understandVoice('open plus ai', 'student', 'en'), null)
})
