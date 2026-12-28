export function processFile(payload) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./mongoFiles.worker.js', import.meta.url), { type: 'module' })
    w.onmessage = ({ data }) => {
      w.terminate()
      if (data.error) reject(Error(data.error))
      else resolve(data.result)
    }
    w.onerror = () => {
      w.terminate()
      reject(Error('文件处理失败，请检查格式和编码'))
    }
    w.postMessage(payload)
  })
}
