import React, { useEffect, useRef, useState } from 'react'
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js'
import 'monaco-editor/esm/vs/editor/contrib/find/browser/findController.js'
import 'monaco-editor/esm/vs/editor/contrib/folding/browser/folding.js'
import 'monaco-editor/esm/vs/editor/contrib/linesOperations/browser/linesOperations.js'
import 'monaco-editor/esm/vs/editor/contrib/bracketMatching/browser/bracketMatching.js'
// 短生命周期的编辑器不挂载异步单词标注器，避免切换工具时遗留取消任务。
import 'monaco-editor/esm/vs/editor/contrib/hover/browser/hoverContribution.js'
import 'monaco-editor/esm/vs/language/json/monaco.contribution.js'
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker.js?worker'
import JsonWorker from 'monaco-editor/esm/vs/language/json/json.worker.js?worker'
import { Search, WrapText, Maximize2, Minimize2 } from 'lucide-react'
import 'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/css/css.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/scss/scss.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/less/less.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/sql/sql.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/xml/xml.contribution.js'
import 'monaco-editor/esm/vs/basic-languages/markdown/markdown.contribution.js'

// Keep the editor and the result renderer on the same ink and paper colors.
for (const dark of [false, true]) {
  monaco.editor.defineTheme(dark ? 'desk-night' : 'desk-day', {
    base: dark ? 'vs-dark' : 'vs',
    inherit: true,
    rules: [
      { token: 'string.key.json', foreground: dark ? '8EB7FA' : '3059A2' },
      { token: 'string.value.json', foreground: dark ? 'FFB78D' : 'AF430E' },
      { token: 'number', foreground: dark ? '8DE6C4' : '097655' },
      { token: 'keyword', foreground: dark ? 'DBB4F9' : '8356A6' },
    ],
    colors: {
      'editor.background': dark ? '#192237' : '#ffffff',
      'editor.foreground': dark ? '#f4f7ff' : '#101b3b',
      'editorLineNumber.foreground': dark ? '#8e958f' : '#858a85',
      'editor.lineHighlightBorder': '#00000000',
      'editor.lineHighlightBackground': dark ? '#243652' : '#f3f7fd',
      'editorCursor.foreground': '#ed5422',
    },
  })
}
self.MonacoEnvironment = {
  getWorker(_, label) {
    return label === 'json' ? new JsonWorker() : new EditorWorker()
  },
}
monaco.languages.json.jsonDefaults.setDiagnosticsOptions({
  validate: true,
  enableSchemaRequest: false,
  // 离线校验由 Ajv 处理，避免把禁止联网误报为规则错误。
  schemaRequest: 'ignore',
  schemas: [],
  allowComments: false,
})
export default function CodeEditor({ value, update, language, dark, indent, issues, target, label }) {
  const ref = useRef(),
    instance = useRef(),
    latest = useRef(update)
  latest.current = update
  const [wrap, toggle] = useState(true),
    [large, maximize] = useState(false)
  useEffect(() => {
    const editor = monaco.editor.create(ref.current, {
      value,
      language,
      ariaLabel: label,
      theme: dark ? 'desk-night' : 'desk-day',
      automaticLayout: true,
      minimap: { enabled: false },
      fontSize: 14,
      lineHeight: 25,
      fontFamily: 'Consolas, monospace',
      scrollBeyondLastLine: false,
      padding: { top: 12 },
      lineNumbersMinChars: 2,
      wordWrap: 'on',
      fixedOverflowWidgets: false,
      detectIndentation: false,
      tabSize: Number(indent),
      unicodeHighlight: { ambiguousCharacters: false },
      stickyScroll: { enabled: false },
      contextmenu: false,
    })
    instance.current = editor
    let syncing = false
    const change = editor.onDidChangeModelContent(() => {
      if (!syncing) latest.current(editor.getValue())
    })
    editor.sync = (v) => {
      syncing = true
      editor.setValue(v)
      syncing = false
    }
    return () => {
      change.dispose()
      const model = editor.getModel()
      editor.dispose()
      model?.dispose()
    }
  }, [])
  useEffect(() => {
    const editor = instance.current
    if (editor.getValue() !== value) editor.sync(value)
  }, [value])
  useEffect(() => {
    const e = instance.current
    if (e.getModel().getLanguageId() !== language) monaco.editor.setModelLanguage(e.getModel(), language)
    e.updateOptions({ wordWrap: wrap ? 'on' : 'off', theme: dark ? 'desk-night' : 'desk-day', ariaLabel: label })
    e.getModel().updateOptions({ tabSize: Number(indent) })
  }, [dark, language, wrap, indent, label])
  useEffect(() => {
    const model = instance.current.getModel()
    monaco.editor.setModelMarkers(
      model,
      'schema',
      (issues || []).map(({ offset, length, message }) => {
        const a = model.getPositionAt(offset),
          b = model.getPositionAt(offset + length)
        return {
          severity: monaco.MarkerSeverity.Error,
          message,
          startLineNumber: a.lineNumber,
          startColumn: a.column,
          endLineNumber: b.lineNumber,
          endColumn: b.column,
        }
      }),
    )
  }, [issues])
  useEffect(() => {
    if (!target) return
    const editor = instance.current,
      pos = editor.getModel().getPositionAt(target.offset)
    editor.setPosition(pos)
    editor.revealPositionInCenter(pos)
    editor.focus()
  }, [target])
  return (
    <div
      className={'codeHost' + (large ? ' zoom' : '')}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          maximize(false)
        }
      }}
    >
      <div className="codeBar">
        <b>{label}</b>
        <div className="space" />
        <button title="查找与替换 Ctrl+F" onClick={() => instance.current.getAction('actions.find').run()}>
          <Search />
        </button>
        <button title="自动换行" aria-pressed={wrap} onClick={() => toggle(!wrap)}>
          <WrapText />
        </button>
        <button title={large ? '退出全屏' : '全屏编辑'} onClick={() => maximize(!large)}>
          {large ? <Minimize2 /> : <Maximize2 />}
        </button>
      </div>
      <div className="monacoHost" ref={ref} />
    </div>
  )
}
