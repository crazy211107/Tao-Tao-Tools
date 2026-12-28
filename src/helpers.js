export function download(href, name) {
  const a = document.createElement('a')
  a.href = href
  a.download = name
  a.click()
}
export async function copy(text, notify) {
  try {
    await navigator.clipboard.writeText(text)
    notify('已复制到剪贴板')
  } catch {
    notify('浏览器阻止了复制，请手动选择并复制')
  }
}
