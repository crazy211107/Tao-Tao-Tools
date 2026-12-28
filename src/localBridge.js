// Each desktop runtime owns a private origin. Linux serves fetch requests inside Electron.
export const linuxDesktop =
  typeof window !== 'undefined' && window.location.protocol === 'taotao:' && window.location.host === 'desktop'
const webview =
  typeof window !== 'undefined' &&
  window.location.origin === 'https://taotao.invalid' &&
  Boolean(window.chrome?.webview)
export const desktop = linuxDesktop || webview
export const local = desktop ? window.location.origin : 'http://127.0.0.1:5195'
const pending = new Map()

if (webview) {
  window.chrome.webview.addEventListener('message', ({ data }) => {
    const { id, status, body } = JSON.parse(data)
    const task = pending.get(id)
    if (!task) return
    task.finish()
    task.resolve(new Response(body, { status, headers: { 'Content-Type': 'application/json' } }))
  })
}

export function localRequest(path, options) {
  if (!webview) return fetch(path, options)
  const { body, signal } = options
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID()
    const send = (message) => window.chrome.webview.postMessage(JSON.stringify({ id, ...message }))
    function finish() {
      clearTimeout(timer)
      pending.delete(id)
      signal?.removeEventListener('abort', abort)
    }
    function abort() {
      finish()
      reject(new DOMException('请求已取消', 'AbortError'))
      send({ cancel: true })
    }
    const timer = setTimeout(abort, 105000)
    if (signal?.aborted) return abort()
    signal?.addEventListener('abort', abort, { once: true })
    pending.set(id, { resolve, finish })
    try {
      send({ path, body })
    } catch (e) {
      finish()
      reject(e)
    }
  })
}
