/** Download `blob` to this device as `name`. */
export function saveFile(blob, name, page = document) {
  const url = URL.createObjectURL(blob)
  const link = page.createElement('a')
  link.href = url
  link.download = name.replace(/[/\\:*?"<>|]/g, '_')
  link.click()
  // Phones can take a moment to start on a large file.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
