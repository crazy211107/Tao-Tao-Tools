import React, { useEffect, useState, useRef } from 'react'
import {
  Plus,
  FolderOpen,
  Copy,
  Trash2,
  Download,
  FileUp,
  Search,
  Workflow,
  Pencil,
  ArrowUpRight,
} from 'lucide-react'
import { works, startFlow, saveFile, exportGraph } from './runtime'
import { sanitize } from './graph'
import './library.css'
export default function Library({ notify }) {
  const [list, set] = useState(null),
    [q, filter] = useState(''),
    [error, fail] = useState('')
  const picker = useRef()
  async function refresh() {
    try {
      set(await works.list())
      fail('')
    } catch (e) {
      fail(e.message)
    }
  }
  useEffect(() => {
    refresh()
  }, [])
  async function change({ doc, result, cache }, action) {
    try {
      if (action === 'delete') {
        if (!confirm('永久删除「' + doc.title + '」及其本地工作流？')) return
        await works.remove(doc.id)
      } else if (action === 'rename') {
        const title = prompt('作品名称', doc.title)?.trim().slice(0, 64)
        if (!title) return
        await works.put({ ...doc, title }, result, cache)
      } else
        await works.put(
          { ...doc, id: crypto.randomUUID(), title: doc.title.slice(0, 58) + ' · 副本' },
          result,
          cache,
        )
      refresh()
    } catch (e) {
      notify(e.message)
    }
  }
  async function load(file) {
    if (!file) return
    try {
      if (file.size > 12000000) throw Error('文件应小于 12 MB')
      const doc = sanitize(JSON.parse(await file.text()))
      startFlow(doc)
    } catch (e) {
      notify('导入失败 · ' + e.message)
    }
  }
  const visible = list?.filter((v) => v.doc.title.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <div className="shelf">
      <div className="shelfTop">
        <div>
          <h1>我的作品</h1>
          <p>保存在当前浏览器 · {list?.length || 0} 件</p>
        </div>
        <div className="space" />
        <button className="secondary importFlow" onClick={() => picker.current.click()}>
          <FileUp />
          导入工作流
        </button>
        <input
          hidden
          type="file"
          accept=".json"
          ref={picker}
          onChange={(e) => {
            load(e.target.files[0])
            e.target.value = ''
          }}
        />
        <a className="inkBtn" href="#canvas?template=blank">
          <Plus />
          新建画布
        </a>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !list ? (
        <div className="skeleton" />
      ) : !list.length ? (
        <div className="empty">
          <FolderOpen />
          <h2>第一件作品，从画布开始</h2>
          <p>保存后，成品和制作步骤会一起留在这里。</p>
          <a className="inkBtn" href="#canvas?template=print">
            试试海报印刷室 <ArrowUpRight />
          </a>
        </div>
      ) : (
        <>
          <label className="shelfFind">
            <Search />
            <input placeholder="搜索作品名称" value={q} onChange={(e) => filter(e.target.value)} />
          </label>
          <div className="pieces">
            {visible.map((row) => {
              const { doc, result, time } = row
              return (
                <div className="piece" key={doc.id}>
                  <a className="openWork" href={'#canvas?id=' + doc.id}>
                    <div
                      className={
                        result?.cover
                          ? 'siteCover'
                          : result?.palette
                            ? 'swatchCover'
                            : result?.uri
                              ? ''
                              : 'codeCover'
                      }
                    >
                      {result?.cover ? (
                        <>
                          <img src={result.cover} alt="" />
                          <b>{result.headline}</b>
                        </>
                      ) : result?.palette ? (
                        result.palette.map((color, i) => <i key={i} style={{ background: color }} />)
                      ) : result?.uri ? (
                        <img alt="" src={result.uri} />
                      ) : result?.text ? (
                        <>
                          <span>{result.ext?.toUpperCase()}</span>
                          <pre>{result.text.slice(0, 360)}</pre>
                        </>
                      ) : (
                        <Workflow />
                      )}
                    </div>
                    <b>{doc.title}</b>
                    <small>
                      {doc.nodes.length} 个节点 · {new Date(time).toLocaleString()}
                    </small>
                  </a>
                  <div className="pieceActions">
                    <button className="icon" title="重命名" onClick={() => change(row, 'rename')}>
                      <Pencil />
                    </button>
                    <button className="icon" title="复制作品" onClick={() => change(row, 'copy')}>
                      <Copy />
                    </button>
                    <button className="icon" title="导出工作流" onClick={() => exportGraph(doc)}>
                      <Workflow />
                    </button>
                    <button className="icon" title="删除作品" onClick={() => change(row, 'delete')}>
                      <Trash2 />
                    </button>
                    <div className="space" />
                    {result && (
                      <button className="link" onClick={() => saveFile(result, doc.title)}>
                        <Download />
                        成品
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
          {!visible.length && <p className="empty">未找到作品</p>}
        </>
      )}
    </div>
  )
}
