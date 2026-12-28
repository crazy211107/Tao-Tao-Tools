// 首页缩略图与画布共用坐标系。噪点由题目确定，重跑不会改变纸张纹理。
export const editions = [
  ['潮汐之间', 'TIDAL', '海岸海报', ['#f5edda', '#102f61', '#ff572e', '#287ab6', '#8bcfcf']],
  ['午夜频率', 'FREQ.', '唱片封面', ['#191822', '#fbeaf8', '#ff6c37', '#a885ef', '#ffb7d1']],
  ['春日来信', 'BLOOM', '花卉印刷', ['#ffb9cf', '#1c3f2c', '#ff4825', '#faffad', '#638040']],
  ['群山回响', 'RIDGE', '山野画报', ['#ebf1ce', '#133e38', '#ffaa22', '#399367', '#a6ca6b']],
  ['轨道档案', 'ORBIT', '数据图形', ['#233dd1', '#feffea', '#ffbd49', '#88eff9', '#6685ef']],
]
export function hash(s) {
  let h = 2166136261
  for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619)
  return h >>> 0
}
export function pigment(s, mode) {
  const known = editions.find((d) => s.trim() === d[0])
  if (known && editions[mode] === known) return [...known[3]]
  const p = [...editions[mode][3]]
  const hues = ['#ff5b29', '#f772b7', '#f8ad31', '#ff7258', '#ed4946', '#fcc63d']
  p[2] = hues[hash(s) % hues.length]
  return p
}
export function drawPrint(
  canvas,
  {
    mode = 0,
    title = editions[mode][0],
    palette = editions[mode][3],
    wide = false,
    caption = '',
    artOnly = false,
  } = {},
) {
  const [paper, ink, fire, sea, fog] = palette
  const c = canvas.getContext('2d', { willReadFrequently: true })
  const W = wide ? 1600 : 800,
    H = 1000
  c.save()
  c.scale(canvas.width / W, canvas.height / H)
  let seed = hash(title + mode)
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  function box(x, y, w, h, col) {
    c.fillStyle = col
    c.fillRect(x, y, w, h)
  }
  function dot(x, y, r, col) {
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fillStyle = col
    c.fill()
  }
  function curve(points, col, size = 0) {
    c.beginPath()
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
    if (size) {
      c.strokeStyle = col
      c.lineWidth = size
      c.stroke()
    } else {
      c.fillStyle = col
      c.fill()
    }
  }
  function text(s, x, y, z, col = ink, weight = 800, max = W - 100) {
    c.font = weight + ' ' + z + 'px Arial,"Microsoft YaHei",sans-serif'
    c.fillStyle = col
    c.fillText(s, x, y, max)
  }
  box(0, 0, W, H, paper)
  const x = W * 0.5
  if (mode === 0 || mode === 3) {
    const coast = mode === 0
    dot(W * 0.64, 394, wide ? 232 : 176, fire)
    for (let i = 0; i < 4; i++) {
      const a = []
      let j = 0
      const phase = random() * 2
      for (let v = 0; v <= W + 4; v += 3) {
        j = (j + random() * 13 - 6.5) * 0.96
        const y =
          445 +
          i * 78 +
          88 * Math.sin(v / 204 + phase + i * 1.2) +
          48 * Math.cos(v / 71 + i) +
          19 * Math.cos(v / 31) +
          j
        a.push([v, y])
      }
      curve([...a, [W, 1020], [0, 1020]], [fog, sea, ink, coast ? sea : ink][i])
      if (!coast)
        for (const [u, y] of a)
          if (random() > 0.7) {
            const h = 6 + random() * 29
            curve(
              [
                [u - 6, y + 5],
                [u, y - h],
                [u + 6, y + 6],
              ],
              i === 0 ? fog : i === 1 ? sea : ink,
            )
          }
    }
    if (coast) {
      box(0, 662, W, 350, ink)
      for (let i = 0; i < 2800; i++) {
        const y = 664 + random() * 355,
          u = random() * W
        box(
          u,
          y,
          random() * 57,
          random() * 4.5,
          Math.abs(u - W * 0.64) < random() * 155 ? fire : random() < 0.8 ? sea : fog,
        )
      }
      for (let j = 0; j < 2; j++) {
        const u = W * (0.39 + j * 0.45),
          v = 742 + j * 70,
          z = j ? 0.66 : 1
        curve(
          [
            [u - 46 * z, v],
            [u - 2, v - z * 116],
            [u - 2, v],
          ],
          paper,
        )
        curve(
          [
            [u + 4, v],
            [u + 4, v - z * 94],
            [u + 37 * z, v],
          ],
          fire,
        )
        curve(
          [
            [u - 54 * z, v + 5],
            [u + 51 * z, v + 5],
            [u + 36 * z, v + 18],
            [u - 42 * z, v + 17],
          ],
          ink,
        )
      }
    } else {
      for (let i = 0; i < 70; i++) {
        const a = []
        for (let v = 0; v <= W; v += 10) a.push([v, 750 + i * 6 + Math.sin(v / 180 + i * 0.05) * 63])
        curve(a, sea, 2)
      }
    }
    for (let i = 0; i < 7; i++) {
      const u = W * (0.21 + random() * 0.24),
        v = 250 + random() * 118
      curve(
        [
          [u - 16, v - 3],
          [u, v + 3],
          [u + 12, v - 6],
          [u, v + 9],
        ],
        ink,
      )
    }
  } else if (mode === 1) {
    c.save()
    c.translate(x, 514)
    c.rotate(-0.38)
    for (let j = 0; j < 50; j++) {
      c.beginPath()
      c.ellipse(0, 0, wide ? 505 : 359, 64 + j * 6, (Math.PI * j) / 51, 0, 2 * Math.PI)
      c.lineWidth = 5
      c.strokeStyle = j < 16 ? sea : j < 35 ? fog : fire
      c.stroke()
    }
    dot(0, 0, 74, fire)
    dot(0, 0, 20, paper)
    c.restore()
  } else if (mode === 2) {
    for (const [u, v, r, col, center, count] of [
      [x * 0.36, 510, 277, ink, fire, 13],
      [x * 1.49, 364, 246, fire, ink, 9],
      [x * 1.4, 812, 308, sea, ink, 16],
      [x * 0.12, 946, 191, fire, sea, 8],
    ]) {
      c.save()
      c.translate(u, v)
      for (let i = 0; i < count; i++) {
        c.rotate((2 * Math.PI) / count)
        c.beginPath()
        c.ellipse(0, r * 0.51, (r * 1.5) / count, r * 0.5, 0, 0, 2 * Math.PI)
        c.fillStyle = col
        c.fill()
      }
      dot(0, 0, r * 0.24, center)
      c.restore()
    }
  } else {
    for (let i = 0; i < 35; i++) {
      c.beginPath()
      c.ellipse(x, 520, 170, wide ? 665 : 393, i / 11, 0, Math.PI * 2)
      c.lineWidth = 2
      c.strokeStyle = i % 4 === 0 ? sea : ink
      c.stroke()
    }
    dot(x - 77, 493, 148, fire)
    dot(x + 148, 378, 88, sea)
    dot(x + 20, 683, 62, ink)
  }
  if (!artOnly) {
    const last = mode === 0 || mode === 3 ? paper : ink
    text(editions[mode][1], 38, 158, 139, ink, 900, W - 110)
    text('0' + (mode + 1), W - 103, 72, 39, ink, 700)
    const short = Array.from(title.trim().split('\n')[0]).slice(0, 30).join('')
    text(short, 43, 241, 50, ink, 700)
    text(caption || 'TAOTAO    /    PRINT SERIES', 45, 951, 21, last, 600, W * 0.7)
    for (let i = 0; i < 40; i++) box(W - 151 + i * 2.7, 914, 1 + random() * 2, 39, last)
  }
  c.restore()
  const im = c.getImageData(0, 0, canvas.width, canvas.height)
  for (let i = 0; i < im.data.length; i += 4) {
    const grain = (random() - 0.5) * 34
    for (let k = 0; k < 3; k++) im.data[i + k] += grain
  }
  c.putImageData(im, 0, 0)
}
