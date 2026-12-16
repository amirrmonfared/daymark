export async function api<T>(path: string, input?: unknown): Promise<T> {
  const response = await fetch('/api/' + path, {
    method: input === undefined ? 'GET' : 'POST',
    headers: { 'x-daymark': '1', 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  if (!response.ok) throw new Error((await response.json()).error || 'Daymark is unavailable.')
  return response.json()
}
export async function download(id: string) {
  const response = await fetch('/api/export?id=' + encodeURIComponent(id), {
    headers: { 'x-daymark': '1' },
  })
  if (!response.ok) throw new Error('Unable to export. Check your calendar.')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(await response.blob())
  link.download = 'daymark.ics'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
