export const WORKBOOK_STORAGE_KEY = 'money-manager-visualizer:workbook'

interface StoredWorkbook {
  filename: string
  content: ArrayBuffer
}

export function loadWorkbook(uid: string): StoredWorkbook | null {
  const stored = localStorage.getItem(`${WORKBOOK_STORAGE_KEY}:${uid}`)
  if (stored === null) return null
  const value: unknown = JSON.parse(stored)
  if (typeof value !== 'object' || value === null
    || !('version' in value) || value.version !== 1
    || !('filename' in value) || typeof value.filename !== 'string' || !/\.xlsx?$/i.test(value.filename)
    || !('content' in value) || typeof value.content !== 'string' || !value.content) {
    throw new Error('The saved workbook is invalid or from an unsupported version. Upload your file again or clear saved data.')
  }
  const binary = atob(value.content)
  const content = Uint8Array.from(binary, (character) => character.charCodeAt(0)).buffer
  return { filename: value.filename, content }
}

export function saveWorkbook(uid: string, { filename, content }: StoredWorkbook): void {
  const bytes = new Uint8Array(content)
  let binary = ''
  // Chunk the conversion to avoid exceeding the function argument limit on larger files.
  for (let offset = 0; offset < bytes.length; offset += 32768) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768))
  }
  const stored = JSON.stringify({ version: 1, filename, content: btoa(binary) })
  try {
    localStorage.setItem(`${WORKBOOK_STORAGE_KEY}:${uid}`, stored)
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'QuotaExceededError') {
      throw new Error('Browser storage is full or this workbook is too large to save. Free some space or upload a smaller export.', { cause })
    }
    throw new Error('Cannot save the workbook to browser storage. Check this site\'s storage permissions and try again.', { cause })
  }
}

export function clearWorkbook(uid: string): void {
  localStorage.removeItem(`${WORKBOOK_STORAGE_KEY}:${uid}`)
}
