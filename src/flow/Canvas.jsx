import React, { useState, useRef, useEffect, useMemo } from 'react'
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  useReactFlow,
  useNodesState,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  ArrowLeft,
  Plus,
  Sun,
  Moon,
  Play,
  Square,
  Undo2,
  Redo2,
  Download,
  Workflow,
  Images,
  Save,
  Trash2,
  Maximize,
  ChevronDown,
  X,
  Focus,
  CircleHelp,
} from 'lucide-react'
import { Tile, Inspector, ToolBox } from './Node'
import { unit, ports, output, supports, link, wire, execute, affected, label, templates } from './graph'
import { worker, compute, works, initial, exportGraph, saveFile } from './runtime'
import './canvas.css'
const types = { craft: Tile }
const asNode = (n) => ({ id: n.id, type: 'craft', position: { x: n.x, y: n.y }, data: { n } })
const model = (n) => ({ ...n.data.n, x: n.position.x, y: n.position.y })
const param = () => new URLSearchParams(location.hash.split('?')[1])
export default function Canvas(props) {
  const [record, ready] = useState(null),
    [error, fail] = useState('')
  useEffect(() => {
    const p = param(),
      id = p.get('id')
    if (!id) {
      try {
        ready({ doc: initial(p), fresh: true, auto: !p.has('new') || p.has('auto') })
      } catch (e) {
        fail(e.message)
      }
      return
    }
    works
      .get(id)
      .then((r) => (r ? ready(r) : fail('这件作品在当前浏览器里不存在')))
      .catch((e) => fail(e.message))
  }, [])
  if (error)
    return (
      <div className="empty">
        {error}{' '}
        <a className="link" href="#library">
          返回作品库
        </a>
      </div>
    )
  if (!record) return <div className="skeleton">正在恢复工作流…</div>
  return (
    <ReactFlowProvider>
      <Board record={record} {...props} />
    </ReactFlowProvider>
  )
}
function Board({ record, notify, dark, theme }) {
  const { doc: base } = record
  const flow = useReactFlow(),
    view = useRef(base.viewport),
    stage = useRef(),
    abort = useRef(),
    dialog = useRef(),
    undo = useRef([]),
    redo = useRef([])
  const [nodes, setNodes, onChanges] = useNodesState(base.nodes.map(asNode)),
    [links, setLinks] = useState(base.edges)
  const [title, name] = useState(base.title),
    [dirty, mark] = useState(!!record.fresh),
    [selected, pick] = useState(''),
    [edge, choose] = useState(''),
    [mode, menu] = useState(!nodes.length ? 'add' : '')
  const [results, publish] = useState(record.cache || {}),
    [busy, wait] = useState(false),
    [saving, lock] = useState(false),
    [pinned, pin] = useState(base.final || '')
  const [, tick] = useState(0)
  const doc = { version: 1, id: base.id, title, nodes: nodes.map(model), edges: links, final: pinned }
  const active = doc.nodes.find((n) => n.id === selected)
  const done = doc.nodes.filter((n) => results[n.id]?.done)
  const last = pinned
    ? done.find((n) => n.id === pinned)
    : done.filter((n) => !links.some((e) => e.source === n.id)).at(-1)
  const result = last ? results[last.id] : !dirty ? record.result : null
  const show = useMemo(
    () => nodes.map((n) => ({ ...n, selected: selected === n.id, data: { n: n.data.n, r: results[n.id] } })),
    [nodes, selected, results],
  )
  const edges = useMemo(
    () =>
      links.map((e, i) => ({
        id: 'link' + i,
        source: e.source,
        target: e.target,
        targetHandle: e.port,
        sourceHandle: 'out',
        selected: edge === 'link' + i,
        animated: !!results[e.target]?.busy,
        style: {
          stroke: edge === 'link' + i ? '#f1843b' : results[e.source]?.done ? '#5186d2' : '#8b9eb8',
          strokeWidth: 2.2,
        },
      })),
    [links, edge, results],
  )
  function clear() {
    pick('')
    choose('')
    menu('')
  }
  function inspect(id) {
    pick(id)
    choose('')
    menu('inspect')
    const target = doc.nodes.find((n) => n.id === id)
    if (target && stage.current.clientWidth < 740)
      flow.setCenter(target.x + 134, target.y + stage.current.clientHeight * 0.36, { zoom: 0.84, duration: 240 })
  }
  function remember() {
    undo.current = [...undo.current.slice(-39), doc]
    redo.current = []
    tick((v) => v + 1)
    mark(true)
  }
  function jump(back) {
    const from = back ? undo : redo,
      to = back ? redo : undo
    if (!from.current.length || busy || saving) return
    const d = from.current.pop()
    to.current.push(doc)
    setNodes(d.nodes.map(asNode))
    setLinks(d.edges)
    name(d.title)
    pin(d.final)
    publish({})
    mark(true)
    tick((v) => v + 1)
    clear()
  }
  function invalidate(id) {
    const changed = affected(doc, id)
    publish((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !changed.has(k))))
  }
  function change(n, values) {
    if (busy) return
    remember()
    invalidate(n.id)
    setNodes((ns) => ns.map((v) => (v.id === n.id ? { ...v, data: { n: { ...v.data.n, ...values } } } : v)))
  }
  function connect(source, target, port) {
    if (busy) return
    try {
      const updated = source
        ? wire(doc, link(source, target, port)).edges
        : links.filter((e) => e.target !== target || e.port !== port)
      remember()
      invalidate(target)
      setLinks(updated)
      choose('')
    } catch (e) {
      notify(e.message)
    }
  }
  function remove() {
    if (busy || saving) return
    if (edge) {
      const e = links[+edge.slice(4)]
      if (e) connect('', e.target, e.port)
    } else if (active) {
      remember()
      invalidate(selected)
      setLinks(links.filter((e) => e.source !== selected && e.target !== selected))
      setNodes(nodes.filter((n) => n.id !== selected))
      if (pinned === selected) pin('')
    }
    clear()
  }
  function add(k, clone = false) {
    if (nodes.length >= 60) return notify('每个画布最多 60 个节点')
    const rect = stage.current.getBoundingClientRect(),
      center = flow.screenToFlowPosition({
        x: rect.x + rect.width * (rect.width < 760 ? 0.5 : 0.43),
        y: rect.y + rect.height * 0.36,
      })
    const item = unit(k, active ? active.x + 350 : center.x - 135, active ? active.y : center.y - 80)
    if (clone) {
      item.text = active.text
      item.opts = active.opts
    }
    while (doc.nodes.some((v) => Math.abs(v.x - item.x) < 280 && Math.abs(v.y - item.y) < 245)) item.y += 290
    remember()
    setNodes((ns) => [...ns, asNode(item)])
    const port = active && !clone && ports(k).find((p) => supports(output(active.kind), p[2]))
    if (port) setLinks([...links, link(active.id, item.id, port[0])])
    inspect(item.id)
    const small = rect.width < 760
    flow.setCenter(item.x + 136 + (small ? 0 : 155), item.y + (small ? 290 : 85), {
      zoom: small ? 0.8 : 1,
      duration: 280,
    })
  }
  async function run(end) {
    if (busy || !nodes.length || saving) return
    const ctrl = (abort.current = new AbortController())
    wait(true)
    if (end) invalidate(end)
    else publish({})
    try {
      const out = await execute(
        doc,
        end,
        compute,
        results,
        (id, r) => {
          if (!ctrl.signal.aborted) publish((prev) => ({ ...prev, [id]: r }))
        },
        ctrl.signal,
      )
      if (ctrl.signal.aborted) return
      const failed = end ? out[end]?.error : Object.values(out).filter((r) => r.error).length
      if (failed) notify(end ? '节点失败，请查看提示' : failed + ' 个节点需要检查')
      else if (end) notify('已完成 · ' + label(active.kind))
      mark(true)
      if (!end && !view.current && stage.current)
        requestAnimationFrame(() =>
          requestAnimationFrame(() => flow.fitView({ padding: 0.27, maxZoom: 1.12, duration: 220 })),
        )
    } catch (e) {
      if (!ctrl.signal.aborted) notify(e.message)
    } finally {
      wait(false)
    }
  }
  function stop() {
    abort.current?.abort()
    publish((prev) => Object.fromEntries(Object.entries(prev).filter(([, v]) => !v.busy)))
    notify('已停止运行')
  }
  function snapshot() {
    return { ...doc, title: title.trim() || '未命名画布', viewport: flow.getViewport() }
  }
  async function save() {
    if (saving || busy) return
    lock(true)
    try {
      const d = snapshot()
      if (JSON.stringify(d).length > 11500000) throw Error('请减少图片，工作流上限为 11 MB')
      const cache = Object.fromEntries(Object.entries(results).filter(([, r]) => r.done))
      await works.put(d, result, cache)
      window.history.replaceState(null, '', '#canvas?id=' + doc.id)
      mark(false)
      name(d.title)
      notify('已存入作品库')
    } catch (e) {
      notify(e.message)
    } finally {
      lock(false)
    }
  }
  async function bundle() {
    try {
      const archive = done.map((n) => ({ name: label(n.kind), ...results[n.id] }))
      archive.push({ name: 'workflow', text: JSON.stringify(snapshot(), null, 2), ext: 'tao.json' })
      const data = await worker({ archive })
      saveFile({ blob: data.zip, ext: 'zip' }, title)
    } catch (e) {
      notify(e.message)
    }
  }
  function leave(e) {
    if (dirty && undo.current.length && !confirm('离开会丢失未保存的更改，仍要继续吗？')) e.preventDefault()
  }
  useEffect(() => {
    if (record.auto && nodes.length) run()
    return () => abort.current?.abort()
  }, [])
  useEffect(() => {
    function key(e) {
      if (dialog.current?.open) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        save()
        return
      }
      if (['TEXTAREA', 'INPUT', 'SELECT'].includes(e.target.tagName)) return
      if (e.key === 'Escape') clear()
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        jump(!e.shiftKey)
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        remove()
      }
    }
    function unload(e) {
      if (dirty && undo.current.length) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('keydown', key)
    window.addEventListener('beforeunload', unload)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('beforeunload', unload)
    }
  })
  const fit = () => flow.fitView({ padding: 0.28, duration: 320, maxZoom: 1.16 })
  return (
    <div className="board">
      <div className="boardTop">
        <a className="icon" title="返回首页" onClick={leave} href="#all">
          <ArrowLeft />
        </a>
        <img src="./mark.svg" alt="" width="29" />
        <input
          aria-label="作品名称"
          value={title}
          disabled={saving}
          maxLength={64}
          onChange={(e) => {
            remember()
            name(e.target.value)
          }}
        />
        <small>{dirty ? '未保存' : '已保存'}</small>
        <div className="space" />
        <a className="icon" href="#library" onClick={leave} title="作品库">
          <Images />
        </a>
        <button className="icon" title="切换主题" onClick={theme}>
          {dark ? <Sun /> : <Moon />}
        </button>
        <button className="secondary saveWork" title="保存到作品库" disabled={busy || saving} onClick={save}>
          <Save />
          <span>保存</span>
        </button>
        <button
          className="inkBtn runAll"
          disabled={saving || !nodes.length}
          onClick={() => (busy ? stop() : run())}
        >
          {busy ? <Square /> : <Play />}
          {busy ? '停止' : '运行全部'}
        </button>
      </div>
      <div className="stage" ref={stage}>
        <ReactFlow
          nodes={show}
          edges={edges}
          nodeTypes={types}
          onNodesChange={onChanges}
          minZoom={0.1}
          maxZoom={2.5}
          fitView={!base.viewport}
          defaultViewport={base.viewport}
          fitViewOptions={{ padding: 0.27, maxZoom: 1.12 }}
          colorMode={dark ? 'dark' : 'light'}
          deleteKeyCode={null}
          multiSelectionKeyCode={null}
          onNodeDragStart={remember}
          onNodeClick={(_, n) => inspect(n.id)}
          onNodeDoubleClick={(_, n) => flow.fitView({ nodes: [n], maxZoom: 1.18, duration: 200, padding: 0.24 })}
          onPaneClick={clear}
          onEdgeClick={(_, e) => {
            clear()
            choose(e.id)
          }}
          nodesConnectable={!busy && !saving}
          nodesDraggable={!saving}
          onConnect={(e) => connect(e.source, e.target, e.targetHandle)}
          onMoveEnd={(e, v) => {
            if (e) {
              view.current = v
              mark(true)
            }
          }}
        >
          <Background gap={21} size={1.25} color={dark ? '#344a70' : '#c5d6ec'} />
          <Controls
            showInteractive={false}
            position="bottom-left"
            fitViewOptions={{ padding: 0.27, maxZoom: 1.16 }}
          />
          <MiniMap
            pannable
            zoomable
            position="bottom-right"
            nodeColor={(n) => (n.data.r?.error ? '#c44028' : n.data.r?.done ? '#6796db' : '#8b9eb8')}
          />
        </ReactFlow>
        <div className="floater kit">
          <button
            className="addNode inkBtn"
            disabled={busy || saving}
            onClick={() => menu(mode === 'add' ? '' : 'add')}
          >
            <Plus />
            节点
          </button>
          <button className="icon" title="撤销" onClick={() => jump(true)} disabled={busy || !undo.current.length}>
            <Undo2 />
          </button>
          <button
            className="icon"
            title="重做"
            onClick={() => jump(false)}
            disabled={busy || !redo.current.length}
          >
            <Redo2 />
          </button>
          <button className="icon" title="适配全图" onClick={fit}>
            <Maximize />
          </button>
          <button className="icon" title="使用说明" onClick={() => dialog.current.showModal()}>
            <CircleHelp />
          </button>
        </div>
        {!nodes.length && (
          <p className="boardHint">
            添加第一个节点，或{' '}
            <a className="link" href="#canvas?template=print">
              从海报模板开始
            </a>
          </p>
        )}
        {mode === 'add' && <ToolBox add={add} close={clear} />}
        {edge && (
          <button className="floater detach" disabled={busy} onClick={remove}>
            <Trash2 />
            断开连线
          </button>
        )}
        {mode === 'inspect' && active && !saving && !busy && (
          <Inspector
            key={active.id}
            n={active}
            doc={doc}
            r={results[active.id]}
            connect={connect}
            close={clear}
            run={() => run(selected)}
            update={(v) => change(active, v)}
            remove={remove}
            clone={() => add(active.kind, true)}
            notify={notify}
            pinned={pinned === active.id}
            pin={() => {
              remember()
              pin(active.id)
              notify('成品已设置，保存后更新作品库')
            }}
          />
        )}
        <div className="floater exportKit">
          <button className="icon" title="导出工作流 JSON" onClick={() => exportGraph(snapshot())}>
            <Workflow />
          </button>
          <span>
            {done.length} / {nodes.length} 节点
          </span>
          <button
            title="将全部已完成节点与工作流打包"
            className="zipAll"
            onClick={bundle}
            disabled={!done.length || busy}
          >
            ZIP
          </button>
          <button className="link finalFile" disabled={!result || busy} onClick={() => saveFile(result, title)}>
            <Download />
            导出{result ? ' ' + result.ext.toUpperCase() : '成品'}
          </button>
        </div>
      </div>
      <dialog className="popup" aria-label="画布指南" ref={dialog}>
        <section>
          <div className="row">
            <h2>画布指南</h2>
            <div className="space" />
            <button className="icon" onClick={() => dialog.current.close()}>
              <X />
            </button>
          </div>
          <p className="explain">
            拖动画布平移，滚轮或双指缩放。双击节点定位，点击节点修改输入、选择上游、局部运行或设置成品。
          </p>
          <p className="explain">
            从右侧圆点拖向下一节点的左侧圆点。节点可分支，每个输入仅接一条线。选中节点后新增兼容节点会自动连接。点击连线可断开。
          </p>
          <p className="explain">
            Ctrl + S 保存，Ctrl + Z 撤销。保存包含所有输入，导出的 JSON 可在作品库导入。只使用无敏感信息的素材。ZIP
            包括完成节点和输入。打开存档可查看保存时的结果。
          </p>
        </section>
      </dialog>
    </div>
  )
}
