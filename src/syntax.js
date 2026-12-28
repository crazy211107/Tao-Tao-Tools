import python from 'highlight.js/lib/languages/python'
import hl from 'highlight.js/lib/core'
import javascript from 'highlight.js/lib/languages/javascript'
import css from 'highlight.js/lib/languages/css'
import xml from 'highlight.js/lib/languages/xml'
import json from 'highlight.js/lib/languages/json'
import typescript from 'highlight.js/lib/languages/typescript'
import java from 'highlight.js/lib/languages/java'
import sql from 'highlight.js/lib/languages/sql'
for (const [lang, grammar] of Object.entries({
  js: javascript,
  ts: typescript,
  css,
  xml,
  json,
  java,
  sql,
  python,
}))
  hl.registerLanguage(lang, grammar)
export const highlight = (language, code) => hl.highlight(code, { language }).value
