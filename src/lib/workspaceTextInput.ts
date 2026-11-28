import type { ClipboardEvent, DragEvent } from 'react'

export function blockWorkspaceTextInsertion(
  event: ClipboardEvent<HTMLDivElement> | DragEvent<HTMLDivElement>,
  isStudent: boolean,
): boolean {
  const target = event.target
  if (!isStudent || !(target instanceof HTMLElement)) return false
  const textField = target instanceof HTMLTextAreaElement
    || (target instanceof HTMLInputElement && ['text', 'search', 'email', 'url', 'tel'].includes(target.type))
    || target.isContentEditable
  if (!textField) return false
  event.preventDefault()
  return true
}
