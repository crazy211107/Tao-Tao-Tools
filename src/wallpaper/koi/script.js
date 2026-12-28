// MIT © 2026 Rezaye Rabbi (RzX), github.com/rzrabbi/interactive-koi-pond.
// TaoTao adaptation: scope wallpaper events and playback to a mounted canvas.
export function pond(canvas) {
  const listeners = new AbortController()
  const listen = (event, fn) => window.addEventListener(event, fn, { signal: listeners.signal, passive: true })
  let frame,
    playing = true
  const ctx = canvas.getContext('2d')

  let config = {
    fishCount: 15,
    waterHue: 195,
    fishSpeed: 0.84,
    enableCaustics: true,
    enableFeeding: true,
    shyFish: true,
    fishTheme: 0,
    fishSize: window.innerWidth < 600 ? 0.75 : 1.18,
    rippleStrength: 1.0,
  }

  const FOOD_DETECT_RADIUS_SQ = 90000
  const EAT_RADIUS_SQ = 400
  const FEAR_RADIUS_SQ = 40000

  let width, height
  function resize() {
    let dpr = Math.min(1.5, window.devicePixelRatio || 1)
    width = window.innerWidth
    height = window.innerHeight
    canvas.width = width * dpr
    canvas.height = height * dpr
    ctx.scale(dpr, dpr)
  }
  listen('resize', resize)
  resize()

  let kois = []
  let foods = []
  let ripples = []
  let causticTime = 0

  let mouse = { x: null, y: null, active: false }
  listen('mousemove', (e) => {
    if (!playing) return
    mouse.x = e.clientX
    mouse.y = e.clientY
    mouse.active = true

    if (Math.random() < 0.1) {
      ripples.push(new Ripple(mouse.x, mouse.y, 0.5 * config.rippleStrength))
    }
  })
  listen('mouseout', () => {
    mouse.active = false
  })

  listen('click', (e) => {
    if (!playing || e.target.closest('header,button,a,dialog,label,form,input,textarea,select,.panel')) return
    if (config.enableFeeding) {
      foods.push(new Food(e.clientX, e.clientY))
    }
    ripples.push(new Ripple(e.clientX, e.clientY, 1.5 * config.rippleStrength))
  })

  // FPS cap in frames per second. 0 = uncapped (monitor refresh rate).
  // Wallpaper Engine sets this via applyGeneralProperties.
  let fpsLimit = 30
  let fpsAccumulator = 0
  let elapsedSinceRender = 0

  function distanceSq(a, b) {
    let dx = a.x - b.x
    let dy = a.y - b.y
    return dx * dx + dy * dy
  }

  const FISH_BASE_SIZES = [12, 14, 15, 14, 12, 9, 6, 4, 3, 2, 1, 1]

  class Ripple {
    constructor(x, y, power) {
      this.x = x
      this.y = y
      this.radius = 1
      this.power = power
      this.maxRadius = power * 100
      this.life = 1
    }
    update(dt) {
      let dtMult = dt * 60
      this.radius += 1 * this.power * dtMult
      this.life -= 0.01 * dtMult
    }
    draw(ctx) {
      ctx.beginPath()
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2)
      ctx.strokeStyle = `rgba(255, 255, 255, ${this.life * 0.3})`
      ctx.lineWidth = 2 * this.life
      ctx.stroke()
    }
  }

  class Food {
    constructor(x, y) {
      this.x = x
      this.y = y
      this.radius = 3
      this.life = 1000
    }
    update(dt) {
      let dtMult = dt * 60
      this.life -= 1 * dtMult
    }
    draw(ctx) {
      ctx.shadowBlur = 5
      ctx.shadowColor = 'rgba(0,0,0,0.5)'
      ctx.beginPath()
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2)
      ctx.fillStyle = '#f4a460'
      ctx.fill()
      ctx.shadowBlur = 0
    }
  }

  class Koi {
    constructor() {
      const start = [
        [0.62, 0.18],
        [0.8, 0.29],
        [0.93, 0.17],
        [0.55, 0.36],
        [0.73, 0.12],
      ][kois.length]
      this.x = (start?.[0] ?? Math.random()) * width
      this.y = (start?.[1] ?? Math.random()) * height
      this.vx = (Math.random() - 0.5) * 1
      this.vy = (Math.random() - 0.5) * 1
      this.baseSpeed = 0.4 + Math.random() * 0.4
      this.maxForce = 0.03

      this.updateColorTheme()
      this.spotColor = kois.length % 3 === 0 ? '#ff5836' : kois.length % 3 === 1 ? '#fffae5' : '#242c44'
      this.color = ['#fff7e3', '#ff7230', '#f1c358', '#f5e3d5', '#ff663e'][kois.length % 5]
      this.size = config.fishSize * (0.76 + Math.random() * 0.54)

      this.segments = []
      this.numSegments = 12
      for (let i = 0; i < this.numSegments; i++) {
        const angle = Math.atan2(this.vy, this.vx)
        this.segments.push({
          x: this.x - i * 7 * this.size * Math.cos(angle),
          y: this.y - i * 7 * this.size * Math.sin(angle),
        })
      }
      this.angle = Math.atan2(this.vy, this.vx)
      this.swimCycle = Math.random() * Math.PI * 2
      this.fedTimer = 0
    }

    updateColorTheme() {
      let colors
      if (config.fishTheme === 0) {
        colors = ['#ff5e00', '#e6e6e6', '#ffd700', '#ff2a00']
      } else if (config.fishTheme === 1) {
        colors = ['#00ffcc', '#ff00ff', '#ccff00', '#00ccff']
      } else {
        colors = ['#ffffff', '#cccccc', '#999999', '#666666']
      }
      this.color = colors[Math.floor(Math.random() * colors.length)]
    }

    update(dt) {
      let dtMult = dt * 60
      if (this.fedTimer > 0) this.fedTimer -= dtMult

      let target = null
      let minDistSq = Infinity
      for (let i = 0; i < foods.length; i++) {
        let dSq = distanceSq(this, foods[i])
        if (dSq < minDistSq) {
          minDistSq = dSq
          target = foods[i]
        }
      }

      let ax = 0,
        ay = 0
      let effectiveBaseSpeed = this.baseSpeed * config.fishSpeed
      let avoidForceApplied = false

      if (target && minDistSq < FOOD_DETECT_RADIUS_SQ) {
        let truedirX = target.x - this.x
        let truedirY = target.y - this.y
        let dirLen = Math.sqrt(truedirX * truedirX + truedirY * truedirY)
        if (dirLen > 0) {
          let desiredX = (truedirX / dirLen) * effectiveBaseSpeed * 2
          let desiredY = (truedirY / dirLen) * effectiveBaseSpeed * 2

          ax = (desiredX - this.vx) * this.maxForce * 2
          ay = (desiredY - this.vy) * this.maxForce * 2
        }

        if (minDistSq < EAT_RADIUS_SQ) {
          foods.splice(foods.indexOf(target), 1)
          ripples.push(new Ripple(this.x, this.y, 0.8 * config.rippleStrength))
          this.fedTimer = 180
        }
      } else {
        if (this.fedTimer <= 0 && config.shyFish && mouse.active) {
          let dMouseSq = distanceSq(this, mouse)
          if (dMouseSq < FEAR_RADIUS_SQ) {
            let avoidX = this.x - mouse.x
            let avoidY = this.y - mouse.y
            let avoidLen = Math.sqrt(avoidX * avoidX + avoidY * avoidY)

            if (avoidLen > 0) {
              let desiredX = (avoidX / avoidLen) * effectiveBaseSpeed * 2.5
              let desiredY = (avoidY / avoidLen) * effectiveBaseSpeed * 2.5

              ax = (desiredX - this.vx) * this.maxForce * 3
              ay = (desiredY - this.vy) * this.maxForce * 3
              avoidForceApplied = true
            }
          }
        }

        if (!avoidForceApplied) {
          let wanderAngle = (Math.random() - 0.5) * 0.16 * dtMult
          let curAngle = Math.atan2(this.vy, this.vx) + wanderAngle

          this.vx = Math.cos(curAngle) * effectiveBaseSpeed
          this.vy = Math.sin(curAngle) * effectiveBaseSpeed
        }
      }

      let margin = 100
      let turn = 0.1

      if (target && minDistSq < FOOD_DETECT_RADIUS_SQ) {
        margin = 0
      }

      if (this.x < margin) ax += turn
      if (this.x > width - margin) ax -= turn
      if (this.y < margin) ay += turn
      if (this.y > height - margin) ay -= turn

      // Hard boundary push for extreme resizes
      if (this.x < -150) this.x = -150
      if (this.x > width + 150) this.x = width + 150
      if (this.y < -150) this.y = -150
      if (this.y > height + 150) this.y = height + 150

      this.vx += ax * dtMult
      this.vy += ay * dtMult

      let speedSquared = this.vx * this.vx + this.vy * this.vy
      let cSpeed = Math.sqrt(speedSquared)

      let currentMax = effectiveBaseSpeed
      if (target && minDistSq < FOOD_DETECT_RADIUS_SQ) {
        currentMax = effectiveBaseSpeed * 2
      } else if (avoidForceApplied) {
        currentMax = effectiveBaseSpeed * 2.5
      }

      if (cSpeed > currentMax) {
        this.vx = (this.vx / cSpeed) * currentMax
        this.vy = (this.vy / cSpeed) * currentMax
      }

      this.x += this.vx * dtMult
      this.y += this.vy * dtMult

      this.swimCycle += cSpeed * 0.1 * dtMult
      let wiggle = Math.sin(this.swimCycle) * 0.2

      this.angle = Math.atan2(this.vy, this.vx) + wiggle

      this.segments[0].x = this.x
      this.segments[0].y = this.y

      let currentSpacing = 7 * this.size
      for (let i = 1; i < this.numSegments; i++) {
        let prev = this.segments[i - 1]
        let curr = this.segments[i]

        let dx = prev.x - curr.x
        let dy = prev.y - curr.y
        let dist = Math.sqrt(dx * dx + dy * dy)

        if (dist > 0) {
          curr.x = prev.x - (dx / dist) * currentSpacing
          curr.y = prev.y - (dy / dist) * currentSpacing
        }
      }
    }

    draw(ctx) {
      // Project the tapered body onto the swimming spine, then clip the markings to its outline.
      const S = this.size,
        pts = this.segments
      const spine = pts.map((p, i) => {
        const q = pts[Math.max(i - 1, 0)],
          r = pts[Math.min(i + 1, 11)]
        const angle = Math.atan2(q.y - r.y, q.x - r.x)
        const w = Math.sin(this.swimCycle * 0.78 - i * 0.45) * i * i * 0.061 * S
        return { x: p.x + w * Math.sin(angle), y: p.y - w * Math.cos(angle), angle }
      })
      function local(i, fn) {
        const p = spine[i]
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.angle)
        ctx.scale(S, S)
        fn()
        ctx.restore()
      }
      for (const side of [-1, 1]) {
        local(3, () => {
          ctx.scale(1, side)
          ctx.beginPath()
          ctx.moveTo(6, 7)
          ctx.bezierCurveTo(-3, 26, -20, 34, -17, 21)
          ctx.quadraticCurveTo(-14, 11, 6, 7)
          ctx.fillStyle = '#ffe8cfac'
          ctx.fill()
        })
        local(11, () => {
          ctx.scale(1, side)
          ctx.beginPath()
          ctx.moveTo(6, 2)
          ctx.bezierCurveTo(-2, 5, -9, 18, -29, 16)
          ctx.quadraticCurveTo(-16, 2, -12, -0.5)
          ctx.lineTo(4, -0.7)
          ctx.fillStyle = '#fff8dbcf'
          ctx.fill()
        })
      }
      ctx.save()
      ctx.beginPath()
      for (const side of [-1, 1]) {
        for (let n = 0; n < 12; n++) {
          const i = side < 0 ? n : 11 - n,
            p = spine[i],
            r = FISH_BASE_SIZES[i] * S * side
          ctx.lineTo(p.x - Math.sin(p.angle) * r, p.y + Math.cos(p.angle) * r)
        }
      }
      const h = spine[0]
      ctx.arc(h.x, h.y, 12 * S, h.angle + Math.PI / 2, h.angle + Math.PI * 1.5, true)
      ctx.closePath()
      ctx.shadowColor = '#00173370'
      ctx.shadowBlur = 7
      ctx.shadowOffsetY = 10
      ctx.fillStyle = this.color
      ctx.fill()
      ctx.shadowBlur = 0
      ctx.shadowOffsetY = 0
      ctx.clip()
      for (const [i, off, r] of [
        [0, 1, 7],
        [3, -7, 12],
        [5, 6, 9],
        [8, -2, 6],
      ]) {
        local(i, () => {
          ctx.beginPath()
          ctx.ellipse(0, off, r * 0.93, r, 0, 0, Math.PI * 2)
          ctx.fillStyle = this.spotColor
          ctx.fill()
        })
      }
      local(0, () => {
        for (const s of [-1, 1]) {
          ctx.beginPath()
          ctx.arc(3, s * 9.5, 1.8, 0, Math.PI * 2)
          ctx.fillStyle = '#142733'
          ctx.fill()
        }
      })
      ctx.restore()
    }
  }

  function syncKois() {
    while (kois.length < config.fishCount) {
      kois.push(new Koi())
    }
    while (kois.length > config.fishCount) {
      kois.pop()
    }
  }

  syncKois()

  function drawCaustics(dt) {
    causticTime += dt
    // Broken rings of reflected light. No readback or full-screen pixel operations.
    for (let i = 1; i < 118; i++) {
      const k = i * 13.725,
        t = causticTime * 0.5 + k
      const x = width * ((i * 0.61803) % 1) + Math.sin(t) * 8,
        y = height * ((i * 0.3172) % 1) + Math.cos(t) * 6
      ctx.strokeStyle = 'rgba(186,250,234,' + (0.13 + 0.1 * Math.sin(t)) + ')'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.ellipse(x, y, 1 + Math.abs(Math.sin(k)) * 2, 1.4, k, 0, Math.PI * 2)
      ctx.stroke()
      if (i % 13 === 0) {
        const phase = (causticTime * 0.14 + i * 0.32) % 1
        ctx.strokeStyle = 'rgba(182,244,237,' + 0.27 * (1 - phase) + ')'
        ctx.beginPath()
        ctx.ellipse(x, y, phase * 83, phase * 60, 0, 0, Math.PI * 2)
        ctx.stroke()
      }
    }
  }

  let lastTime = performance.now()

  function render(currentTime) {
    if (playing) frame = requestAnimationFrame(render)
    if (!currentTime) currentTime = performance.now()

    let frameDt = (currentTime - lastTime) / 1000
    lastTime = currentTime

    // Cap dt to prevent massive jumps if tab is inactive
    if (frameDt > 0.1) frameDt = 0.1

    elapsedSinceRender += frameDt

    // Wallpaper Engine supplies its global FPS setting. Other hosts (including
    // Lively and the web demo) leave this at 0 and render at the display rate.
    if (fpsLimit > 0) {
      const frameInterval = 1 / fpsLimit
      fpsAccumulator += frameDt
      if (fpsAccumulator < frameInterval) return

      // Keep fractional time so limits such as 30 FPS on a 144 Hz display
      // alternate frame intervals instead of drifting below the requested rate.
      fpsAccumulator %= frameInterval
    }

    let dt = Math.min(elapsedSinceRender, 0.1)
    elapsedSinceRender = 0

    ctx.clearRect(0, 0, width, height)

    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    if (config.enableCaustics) drawCaustics(dt)

    for (let i = foods.length - 1; i >= 0; i--) {
      foods[i].update(dt)
      foods[i].draw(ctx)
      if (foods[i].life <= 0) foods.splice(i, 1)
    }

    for (let fish of kois) {
      fish.update(dt)
      fish.draw(ctx)
    }

    for (let i = ripples.length - 1; i >= 0; i--) {
      ripples[i].update(dt)
      ripples[i].draw(ctx)
      if (ripples[i].life <= 0) ripples.splice(i, 1)
    }
  }

  render(lastTime + 34)
  return {
    play(on) {
      if (on === playing) return
      playing = on
      if (on) frame = requestAnimationFrame(render)
      else cancelAnimationFrame(frame)
    },
    close() {
      listeners.abort()
      cancelAnimationFrame(frame)
    },
  }
}
