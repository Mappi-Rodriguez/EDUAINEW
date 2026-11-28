import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import vm from 'node:vm'

const source = await readFile(new URL('../src/lib/workspaceTextInput.ts', import.meta.url), 'utf8')
const javascript = stripTypeScriptTypes(source).replace('export function ', 'function ')
class Element {
  isContentEditable = false
}
class TextArea extends Element {}
class Input extends Element {
  constructor(type) { super(); this.type = type }
}
const context = { HTMLElement: Element, HTMLTextAreaElement: TextArea, HTMLInputElement: Input }
vm.runInNewContext(`${javascript}\nglobalThis.block = blockWorkspaceTextInsertion`, context)

function attempt(target, student) {
  let prevented = false
  const blocked = context.block({ target, preventDefault: () => { prevented = true } }, student)
  return { blocked, prevented }
}

test('bloquea inserciones en campos de texto del estudiante', () => {
  for (const target of [new TextArea(), new Input('text'), Object.assign(new Element(), { isContentEditable: true })]) {
    assert.deepEqual(attempt(target, true), { blocked: true, prevented: true })
  }
})

test('no afecta campos del docente ni controles no textuales', () => {
  for (const [target, student] of [[new TextArea(), false], [new Input('number'), true], [new Element(), true], [null, true]]) {
    assert.deepEqual(attempt(target, student), { blocked: false, prevented: false })
  }
})
