import { parseBatch, serializeRows } from './mongoFiles'
self.onmessage = async ({ data: { file, rows, format } }) => {
  try {
    if (file && file.size > 4000000) throw Error('单次导入限 4 MB，请拆分文件')
    const result = file
      ? parseBatch(
          new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()),
          file.name.split('.').pop().toLowerCase(),
        )
      : new Blob([serializeRows(rows, format)], {
          type:
            format === 'csv'
              ? 'text/csv;charset=utf-8'
              : format === 'json'
                ? 'application/json'
                : 'application/x-ndjson',
        })
    self.postMessage({ result })
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
