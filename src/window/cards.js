export const keyOf = (text) => text.normalize('NFKC').toLowerCase().replace(/\s/g, '')
export const MAX_BYTES = 1024 * 1024
export function validate(rows, existing) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 500) throw Error('每批需有 1 至 500 条记录')
  const known = new Set(existing.map((r) => keyOf(r.text)))
  const cards = []
  let duplicates = 0
  rows.forEach((row, i) => {
    const field = (key, cn) => (typeof (row?.[key] ?? row?.[cn]) === 'string' ? (row[key] ?? row[cn]).trim() : '')
    const title = field('title', '标题'),
      text = field('text', '正文'),
      topic = field('topic', '分类') || '我的导入',
      url = field('url', '来源')
    if (
      !title ||
      !text ||
      !keyOf(text) ||
      title.length > 80 ||
      text.length > 600 ||
      topic.length > 20 ||
      url.length > 500 ||
      ['全部', '收藏'].includes(topic)
    )
      throw Error(
        '第 ' + (i + 1) + ' 条格式有误，标题 1–80 字，正文 1–600 字，分类最多 20 字且不能用「全部」或「收藏」',
      )
    if (url) {
      let link
      try {
        link = new URL(url)
      } catch {}
      if (!link || link.protocol !== 'https:' || link.username || link.password)
        throw Error('第 ' + (i + 1) + ' 条来源须为 HTTPS 网址或留空')
    }
    const k = keyOf(text)
    if (known.has(k)) {
      duplicates++
      return
    }
    known.add(k)
    cards.push({ title, text, topic, url, origin: '本机导入' })
  })
  return { cards, duplicates }
}
