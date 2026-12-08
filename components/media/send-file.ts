import type { SignedUpload } from '@/lib/media/cloudinary'

/**
 * Sends one file straight from the browser to storage (the store's own Cloudinary or the platform's built-in
 * storage) with the short-lived signature the server made, reporting progress. Resolves with storage's reply,
 * which the server then verifies before anything is saved.
 */
export function sendFile(u: SignedUpload, file: File, onProgress: (percent: number) => void): Promise<Record<string, unknown>> {
  const form = new FormData()
  form.append('file', file); form.append('api_key', u.apiKey); form.append('timestamp', String(u.timestamp))
  form.append('folder', u.folder); form.append('signature', u.signature)
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', u.uploadUrl)
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100))
    xhr.onerror = () => reject(new Error('The upload was interrupted. Check your connection and try again.'))
    xhr.onload = () => {
      let body: Record<string, unknown> = {}
      try { body = JSON.parse(xhr.responseText) } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body)
      else reject(new Error((body.error as { message?: string } | undefined)?.message ?? `The file was refused (${xhr.status}). Please try again.`))
    }
    xhr.send(form)
  })
}
