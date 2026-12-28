import DOMPurify from 'dompurify'
import examples from '../../scripts/kafka-consume.html?raw'

const handbook = {
  docs: [
    {
      id: 'kafka',
      name: 'kemp_kafka 消费指南',
      group: 0,
      html: '<h1 id="s0">kemp_kafka 消费指南</h1><h2 id="s8">消费消息</h2>' + examples,
    },
  ],
}

// Use the outer hash for shareable chapters and one history stack for the whole app.
export function mountReader(view, back) {
  const document = view.document
  const route = () => '#' + (location.hash.match(/^#training\?doc=([a-z0-9]+(?:\/s\d+)?)$/)?.[1] || 'home')
  const $ = (selector, el = document) => el.querySelector(selector)
  const $$ = (selector, el = document) => [...el.querySelectorAll(selector)]
  const docs = handbook.docs.map((d) => ({
    ...d,
    html: DOMPurify.sanitize(d.html, {
      USE_PROFILES: { html: true },
      FORBID_TAGS: ['style', 'form', 'input', 'button', 'video', 'audio', 'source'],
      FORBID_ATTR: ['style', 'srcset', 'target'],
    }),
  }))
  const groups = [['Kafka 命令', 'terminal']]
  const icons = {
    menu: 'M3 6h18M3 12h18M3 18h18',
    search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
    star: 'M12 2.5l3 6 6.7 1-4.9 4.7 1.2 6.7-6-3.2-6 3.2 1.2-6.7-4.9-4.7 6.7-1Z',
    moon: 'M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z',
    sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1m0-14-1 1M6 18l-1 1',
    compass: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM16.4 7.6 14 14l-6.4 2.4L10 10Z',
    code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
    box: 'm12 2 9 5v10l-9 5-9-5V7Zm0 20V12l9-5M3 7l9 5m-4.5-7.5 9 5',
    layers: 'm12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5',
    terminal: 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM7 9l3 3-3 3m6 0h4',
    folder: 'M3 7V5q0-1 1-1h6l2 3h8q1 0 1 1v10q0 2-2 2H5q-2 0-2-2ZM3 10h18',
    down: 'm6 9 6 6 6-6',
    right: 'm9 6 6 6-6 6',
    arrow: 'M4 12h16m-7-7 7 7-7 7',
    back: 'M20 12H4m7-7-7 7 7 7',
    route:
      'M8 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm0 0h8.5a3.5 3.5 0 1 1 0 7h-9a3.5 3.5 0 1 0 0 7H16m4 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
    system: 'M3 4h18v6H3Zm0 10h18v6H3ZM7 7h.2M7 17h.2',
    node: 'M9 3h6v6H9ZM3 15h6v6H3Zm12 0h6v6h-6ZM6 15v-3h12v3m-6-3V9',
    process: 'M2 12h5l3-9 4 18 3-9h5',
    task: 'M10 6h11m-11 6h11m-11 6h11M2 5l1.5 1.5L6 4m-4 7 1.5 1.5L6 10m-4 7 1.5 1.5L6 16',
    kafka:
      'M8 12a3 3 0 1 1 6 0 3 3 0 1 1-6 0Zm1-8a2 2 0 1 1 4 0 2 2 0 1 1-4 0Zm0 16a2 2 0 1 1 4 0 2 2 0 1 1-4 0Zm8-13a2 2 0 1 1 4 0 2 2 0 1 1-4 0Zm0 10a2 2 0 1 1 4 0 2 2 0 1 1-4 0ZM11 6v3m0 6v3m2.5-7.5L17 8m-3.5 5.5L17 16',
    close: 'M6 6l12 12M18 6 6 18',
    copy: 'M9 9h11v12H9Zm6-3V3H4v12h2',
    list: 'M8 6h13M8 12h13M8 18h13M3 6h.3M3 12h.3M3 18h.3',
    clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
    up: 'M12 20V4m-7 7 7-7 7 7',
  }
  function icon(name) {
    return `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"/></svg>`
  }
  function decorate(el) {
    for (const n of $$('[data-icon]', el)) n.insertAdjacentHTML('afterbegin', icon(n.dataset.icon))
    for (const n of $$('[data-end]', el)) n.insertAdjacentHTML('beforeend', icon(n.dataset.end))
  }
  function read(k, fallback) {
    try {
      return JSON.parse(localStorage.getItem('kemp.guide.' + k)) ?? fallback
    } catch {
      return fallback
    }
  }
  function save(k, v) {
    try {
      localStorage.setItem('kemp.guide.' + k, JSON.stringify(v))
    } catch {
      toast('浏览器未允许本地保存，本次设置仅在当前窗口生效')
    }
  }
  const main = $('main'),
    nav = $('nav'),
    picker = $('#picker'),
    query = $('input'),
    results = $('#results')
  const docById = (id) => docs.find((d) => d.id === id)
  const saved = read('stars', [])
  const stars = new Set(Array.isArray(saved) ? saved.filter(docById) : [])
  let last = read('last', null),
    current,
    timer
  if (last && (!docById(last.id) || !/^#[a-z0-9]+(?:\/s\d+)?$/.test(last.hash))) last = null
  $('#exit').onclick = () => {
    const step = history.state?.trainingDepth || 0
    if (step && history.state?.fromTool) history.go(-step - 1)
    else back()
  }
  function toast(msg) {
    $('#status').textContent = msg
    clearTimeout(timer)
    timer = setTimeout(() => ($('#status').textContent = ''), 2400)
  }
  function theme(dark) {
    document.body.classList.toggle('dark', dark)
    $('#theme').innerHTML = icon(dark ? 'sun' : 'moon')
    $('#theme').title = dark ? '浅色模式' : '深色模式'
  }
  theme(read('dark', false))
  $('#theme').onclick = () => {
    theme(!document.body.classList.contains('dark'))
    save('dark', document.body.classList.contains('dark'))
  }
  nav.innerHTML = `<a class="navtop" href="#home">${icon('compass')}学习导览</a>
${groups
  .map(
    ([name, symbol], i) => `<details open><summary>${icon(symbol)}${name}${icon('down')}</summary>
${docs
  .filter((d) => d.group === i)
  .map((d) => `<a href="#${d.id}">${d.name}</a>`)
  .join('')}</details>`,
  )
  .join('')}
`
  decorate(document)
  function drawer(open) {
    document.body.classList.toggle('drawer', open)
    $('#menu').setAttribute('aria-expanded', open)
    if (open) revealNav()
  }
  function revealNav() {
    const active = $('[aria-current]', nav)
    if (!active) return
    const r = active.getBoundingClientRect()
    if (r.top < nav.getBoundingClientRect().top || r.bottom > view.innerHeight)
      nav.scrollTop += r.top - view.innerHeight / 2
  }
  $('#menu').onclick = () => drawer(!document.body.classList.contains('drawer'))
  $('#shade').onclick = () => drawer(false)
  function home() {
    main.innerHTML = $('#guide').innerHTML
    const sections = [...docs[0].html.matchAll(/<h3 id="(s\d+)">([^<]+)<\/h3>/g)]
    const links = sections.map(
      ([, id, name], i) =>
        `<a href="#kafka/${id}"><span class="number">${String(i + 1).padStart(2, '0')}</span><strong>${esc(name)}</strong>${icon('arrow')}</a>`,
    )
    $('#steps').innerHTML = links.slice(0, 5).join('')
    $('#commands').innerHTML = links.slice(5).join('')
    if (last && docById(last.id))
      $('.start').insertAdjacentHTML(
        'beforeend',
        `<a href="${last.hash}" class="resume">${icon('clock')}继续阅读 · ${docById(last.id).name}</a>`,
      )
    decorate(main)
  }
  function esc(s) {
    return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  }
  function highlight(s) {
    return esc(s).replace(
      /(^[ \t]*#.*$)|("[^"\n]*"|'[^'\n]*')|(\b(?:kemp(?:[-_]\w+)?|docker|kubectl|export|cd|sudo|true|false|null|return|public|class|FROM|COPY|RUN)\b)|(^[ \t]*[\w.-]+:)/gm,
      (m, comment, str, kw) =>
        `<span class="${comment ? 'comment' : str ? 'string' : kw ? 'kw' : 'key'}">${m}</span>`,
    )
  }
  async function copy(pre) {
    try {
      await navigator.clipboard.writeText(pre.textContent)
      toast('已复制代码')
    } catch {
      const r = document.createRange()
      r.selectNodeContents(pre)
      const sel = view.getSelection()
      sel.removeAllRanges()
      sel.addRange(r)
      if (document.execCommand('copy')) {
        sel.removeAllRanges()
        toast('已复制代码')
      } else toast('代码已选中，请手动复制')
    }
  }
  function starButton(d) {
    const b = $('#favorite'),
      yes = stars.has(d.id)
    b.innerHTML = icon('star') + (yes ? '已收藏' : '收藏')
    b.setAttribute('aria-pressed', yes)
    b.onclick = () => {
      if (yes) stars.delete(d.id)
      else stars.add(d.id)
      starButton(d)
      save('stars', [...stars])
    }
  }
  function article(d) {
    const i = docs.indexOf(d)
    const adjacent = (item, prev) =>
      item
        ? `<a href="#${item.id}">${prev ? icon('back') : ''}<span><small>${prev ? '上一篇' : '下一篇'}</small>${item.name}</span>${prev ? '' : icon('arrow')}</a>`
        : '<span></span>'
    main.innerHTML = `<div class="reader"><div class="paper"><div class="crumb"><a href="#home">学习导览</a>${icon('right')}${groups[d.group][0]}<button id="favorite"></button></div>
    <article>${d.html}</article><div class="pager">${adjacent(docs[i - 1], true)}${adjacent(docs[i + 1], false)}</div></div><aside></aside></div>`
    starButton(d)
    const headings = $$('article h2, article h3')
    if (headings.length) {
      const toc = headings
        .map((h) => `<a class="${h.localName}" href="#${d.id}/${h.id}">${esc(h.textContent)}</a>`)
        .join('')
      $('aside').innerHTML =
        `<strong>${icon('list')}本页目录</strong><div>${toc}</div><button id="top">${icon('up')}回到顶部</button>`
      $('#top').onclick = () => navigate('#' + d.id)
      $('article h1').insertAdjacentHTML(
        'afterend',
        `<details class="mobiletoc"><summary>本页目录 ${icon('down')}</summary>${toc}</details>`,
      )
    } else $('aside').remove()
    for (const pre of $$('article pre')) {
      const wrap = document.createElement('div')
      wrap.className = 'snippet'
      const raw = pre.textContent
      pre.before(wrap)
      wrap.append(pre)
      pre.innerHTML = highlight(raw)
      const b = document.createElement('button')
      b.innerHTML = icon('copy') + '复制'
      b.onclick = () => copy(pre)
      wrap.append(b)
      if (/^\s*kemp\s+\w+\s+delete(?:\s|_)/m.test(raw))
        wrap.insertAdjacentHTML('beforebegin', '<small class="warning">删除操作，请先确认目标和影响范围。</small>')
    }
    for (const t of $$('article table')) {
      const box = document.createElement('div')
      box.className = 'scroll'
      t.before(box)
      box.append(t)
    }
    const img = $('article img')
    if (img) {
      img.tabIndex = 0
      img.setAttribute('role', 'button')
      img.onclick = () => {
        $('#zoom img').src = img.src
        $('#zoom').showModal()
      }
      img.onkeydown = (e) => {
        if (e.key === 'Enter') img.click()
      }
    }
  }

  const index = []
  for (const d of docs) {
    const el = document.createElement('template')
    el.innerHTML = d.html
    let anchor = '',
      section = ''
    for (const e of $$('h1,h2,h3,p,li,pre,tr', el.content)) {
      if (/^H[123]$/.test(e.tagName)) {
        anchor = e.id
        section = e.textContent
      }
      const text = e.textContent.trim().replace(/\s+/g, ' ')
      if (text) index.push({ d, anchor, section, text, heading: /^H/.test(e.tagName), code: e.matches('pre') })
    }
  }
  function searchRows(q) {
    const hits = new Map()
    const words = q.split(/\s+/)
    for (const entry of index) {
      const { d, anchor, heading, text, code } = entry
      const s = text.toLowerCase()
      const at = s.indexOf(q)
      const title = heading && anchor === 's0' && d.name.toLowerCase().includes(q)
      if (!title && at === -1 && !words.every((w) => s.includes(w))) continue
      const score =
        Number(title) * 80 +
        Number(s === q) * 60 +
        Number(at === 0) * 15 +
        Number(at >= 0) * 20 +
        (heading ? 20 : code ? 10 : 0)
      const k = d.id + '/' + anchor
      if (hits.has(k) && hits.get(k).score >= score) continue
      const start = Math.max(0, (at >= 0 ? at : s.indexOf(words[0])) - 24)
      const snippet = (start ? '…' : '') + text.slice(start, start + 110) + (start + 110 < s.length ? '…' : '')
      const pos = snippet.toLowerCase().indexOf(q)
      const label =
        pos < 0
          ? esc(snippet)
          : esc(snippet.slice(0, pos)) +
            '<mark>' +
            esc(snippet.slice(pos, pos + q.length)) +
            '</mark>' +
            esc(snippet.slice(pos + q.length))
      hits.set(k, {
        score,
        html: `<a href="#${k}"><strong>${d.name}${anchor !== 's0' ? ' / ' + esc(entry.section) : ''}</strong><p>${label}</p></a>`,
      })
    }
    return [...hits.values()].sort((a, b) => b.score - a.score).map((row) => row.html)
  }
  let selected = 0
  function populate() {
    const fav = picker.classList.contains('saved')
    const q = query.value.trim().toLowerCase().replace(/\s+/g, ' ')
    const rows = q
      ? searchRows(q)
      : docs
          .filter((d) => !fav || stars.has(d.id))
          .map((d) => `<a href="#${d.id}">${d.name}<small>${groups[d.group][0]}</small></a>`)
    results.innerHTML =
      `<div class="caption">${fav ? '我的收藏' : q ? '搜索结果' : '全部文档'} · ${rows.length}</div>` +
      rows.join('') +
      (rows.length
        ? ''
        : fav
          ? '<p>暂无收藏。在文章右上角点击星标即可收藏。</p>'
          : '<p>未找到相关内容，试试更短的关键词。</p><button id="clear">清空搜索</button>')
    if ($('#clear'))
      $('#clear').onclick = () => {
        query.value = ''
        populate()
        query.focus()
      }
    results.scrollTop = 0
    selected = 0
    $('a', results)?.classList.add('chosen')
  }
  function openPicker(fav = false, value = '') {
    drawer(false)
    picker.classList.toggle('saved', fav)
    query.value = value
    populate()
    picker.showModal()
    if (!fav) query.focus()
  }
  $('#search').onclick = () => openPicker()
  $('#stars').onclick = () => openPicker(true)
  query.oninput = populate
  for (const dialog of $$('dialog')) {
    $('button', dialog).onclick = () => dialog.close()
    dialog.onclick = (e) => {
      if (e.target === dialog) dialog.close()
    }
  }
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      if (!$('#zoom').open) openPicker()
    }
    if (e.key === 'Escape' && !e.isComposing) {
      if (picker.open) {
        e.preventDefault()
        picker.close()
      }
      drawer(false)
    }
    if (!picker.open || e.isComposing || e.target !== query) return
    const rows = $$('a', results)
    if (!rows.length) return
    if (e.key === 'Enter') {
      e.preventDefault()
      rows[selected].click()
    }
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault()
      rows[selected].classList.remove('chosen')
      selected = (selected + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length
      rows[selected].classList.add('chosen')
      rows[selected].scrollIntoView({ block: 'nearest' })
    }
  })
  function track() {
    const links = $$('aside a')
    if (!links.length) return
    const headings = $$('article h2,article h3')
    let i = headings.findLastIndex((h) => h.getBoundingClientRect().top <= 115)
    if (view.innerHeight + view.scrollY >= document.documentElement.scrollHeight - 2 && view.scrollY > 0)
      i = links.length - 1
    const link = links[Math.max(0, i)]
    if (link.classList.contains('active')) return
    $('aside a.active')?.classList.remove('active')
    link.classList.add('active')
    const box = link.parentElement
    if (link.offsetTop < box.scrollTop || link.offsetTop + link.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = link.offsetTop - 60
  }

  function render(state = {}) {
    drawer(false)
    if (picker.open) picker.close()
    const [id, anchor] = route().slice(1).split('/')
    const d = docById(id)
    current = d?.id || 'home'
    for (const a of $$('nav a')) {
      if (a.hash === '#' + current) {
        a.setAttribute('aria-current', 'page')
        if (a.closest('details')) a.parentElement.open = true
      } else a.removeAttribute('aria-current')
    }
    revealNav()
    document.title = (d?.name || '学习导览') + ' · 云化开发手册'
    if (d) {
      article(d)
      last = { id, hash: route() }
      save('last', last)
    } else home()
    main.focus({ preventScroll: true })
    const target = d && anchor && /^s\d+$/.test(anchor) ? document.querySelector('article #' + anchor) : null
    if (state.y != null) view.scrollTo(0, state.y)
    else if (target) {
      target.scrollIntoView()
      target.classList.add('flash')
    } else view.scrollTo(0, 0)
    track()
    if (state.picker) {
      openPicker(state.fav, state.value)
      results.scrollTop = state.offset
    }
  }
  function navigate(hash) {
    if (!picker.open && hash === route()) {
      render()
      return
    }
    const state = { y: view.scrollY }
    if (picker.open)
      Object.assign(state, {
        picker: true,
        fav: picker.classList.contains('saved'),
        value: query.value,
        offset: results.scrollTop,
      })
    const prev = history.state || {}
    history.replaceState({ ...prev, ...state }, '')
    history.pushState(
      { fromTool: prev.fromTool, trainingDepth: (prev.trainingDepth || 0) + 1 },
      '',
      hash === '#home' ? '#training' : '#training?doc=' + hash.slice(1),
    )
    render()
  }
  document.addEventListener('click', (e) => {
    const link = e.target.closest('a')
    if (!link) return
    e.preventDefault()
    if (/^#[a-z0-9]+(?:\/s\d+)?$/.test(link.hash)) navigate(link.hash)
  })
  const restore = () => {
    if (/^#training(?:\?|$)/.test(location.hash)) render(history.state || {})
  }
  window.addEventListener('popstate', restore)
  view.addEventListener('scroll', track, { passive: true })
  view.addEventListener('resize', track)
  render(history.state || {})
  return () => {
    clearTimeout(timer)
    window.removeEventListener('popstate', restore)
  }
}
