// Keep both the empty-state preview and all three sample buttons in sync with the selected mode.
export function exampleText({ id, sample }, m) {
  if (!m) return sample
  switch (id) {
    case 'base64':
      return btoa(String.fromCharCode(...new TextEncoder().encode(sample)))
    case 'timestamp':
      return '2024-01-01T00:00:00Z'
    case 'url':
      return m === 1 ? encodeURIComponent(sample) : m === 3 ? encodeURI(sample) : sample
    case 'json':
      return m === 4 ? JSON.stringify(sample) : sample
    case 'unicode':
      return m === 1
        ? sample
            .split('')
            .map((c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
            .join('')
        : sample
    case 'html':
      return m === 1 ? '&lt;div class=&quot;box&quot;&gt;A &amp; B&lt;/div&gt;' : sample
    case 'radix':
      return (255).toString([10, 16, 8, 2][m]).toUpperCase()
    case 'csv':
      return '[{"id":"1","name":"Tao","city":"上海"},{"id":"2","name":"Lin","city":"杭州"}]'
    case 'hextext':
      return Array.from(new TextEncoder().encode(sample), (b) => b.toString(16).padStart(2, '0')).join(' ')
    case 'morse':
      return '... --- ... / - .- --- - .- --- / ..--- ----- ..--- -....'
    case 'hant':
      return m === 1 ? '春風吹過山谷，開發軟件。' : m === 3 ? '春風吹過山谷，開發軟體。' : sample
    case 'asciitable':
      return sample.replaceAll(',', '\t')
    case 'yaml':
      return m === 1 ? '{"name":"TaoTao","tools":["json","csv"]}' : sample
    case 'js':
      return m === 1 ? 'const sum=(a:number,b:number):number=>a+b;' : sample
    case 'paintcode':
      return [
        sample,
        'class Main { int count = 3; }',
        '{"name":"TaoTao","local":true}',
        '<h1>TaoTao</h1>',
        'h1 { color: #12675f; }',
        'SELECT name FROM tools WHERE active = 1;',
        'def greet(name):\n    return f"Hello {name}"',
      ][m]
    default:
      return sample
  }
}
