import * as React from 'react'

/**
 * Fond interactif « maison connectée » (écran de connexion).
 * Des objets connectés dérivent et se relient entre eux ; des signaux circulent sur les liaisons ;
 * le curseur agit comme une box domotique qui relie et attire les objets proches ;
 * un clic (ou un toucher) envoie une onde qui illumine le réseau.
 * Couleurs du site e-life.ci : bleu canard #2C93B0 / #00546E, orange #E86C35.
 * Respecte « réduire les animations » (image fixe) et se met en pause quand l'onglet est masqué.
 */
type Node = { x: number; y: number; vx: number; vy: number; r: number; hot: boolean; flash: number }
type Packet = { a: number; b: number; t: number; speed: number }
type Ripple = { x: number; y: number; r: number; life: number }

const TEAL = '44,147,176'
const DEEP = '0,84,110'
const ORANGE = '232,108,53'
const LINK = 150
const HUB = 190

export function SmartHomeBackground({ className }: { className?: string }) {
  const ref = React.useRef<HTMLCanvasElement>(null)

  React.useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let w = 0
    let h = 0
    let nodes: Node[] = []
    const packets: Packet[] = []
    const ripples: Ripple[] = []
    const mouse = { x: -9999, y: -9999, active: false }
    let raf = 0
    let last = performance.now()
    let nextPacket = 0

    const seed = () => {
      const count = Math.min(110, Math.max(28, Math.round((w * h) / 13000)))
      nodes = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.25,
        vy: (Math.random() - 0.5) * 0.25,
        r: 1.2 + Math.random() * 1.8,
        hot: Math.random() < 0.14,
        flash: 0
      }))
    }

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = rect.width
      h = rect.height
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      seed()
      if (reduce) draw(0)
    }

    const step = (dt: number) => {
      for (const n of nodes) {
        // attraction douce vers la « box » (curseur)
        if (mouse.active) {
          const dx = mouse.x - n.x
          const dy = mouse.y - n.y
          const d = Math.hypot(dx, dy)
          if (d < HUB && d > 24) {
            n.vx += (dx / d) * 0.006 * dt
            n.vy += (dy / d) * 0.006 * dt
          }
        }
        n.vx *= 0.985
        n.vy *= 0.985
        // vitesse minimale : le réseau reste vivant
        const sp = Math.hypot(n.vx, n.vy)
        if (sp < 0.08) {
          n.vx += (Math.random() - 0.5) * 0.04
          n.vy += (Math.random() - 0.5) * 0.04
        }
        n.x += n.vx * dt * 0.06
        n.y += n.vy * dt * 0.06
        if (n.x < -20) n.x = w + 20
        if (n.x > w + 20) n.x = -20
        if (n.y < -20) n.y = h + 20
        if (n.y > h + 20) n.y = -20
        n.flash = Math.max(0, n.flash - dt * 0.0015)
      }
      for (const rp of ripples) {
        rp.r += dt * 0.45
        rp.life -= dt * 0.0009
        for (const n of nodes) {
          const d = Math.hypot(n.x - rp.x, n.y - rp.y)
          if (Math.abs(d - rp.r) < 14) n.flash = 1
        }
      }
      while (ripples.length && ripples[0].life <= 0) ripples.shift()
      // nouveaux signaux sur des liaisons existantes
      nextPacket -= dt
      if (nextPacket <= 0 && packets.length < 14) {
        nextPacket = 260 + Math.random() * 380
        const a = Math.floor(Math.random() * nodes.length)
        let best = -1
        let bestD = LINK
        for (let i = 0; i < nodes.length; i++) {
          if (i === a) continue
          const d = Math.hypot(nodes[i].x - nodes[a].x, nodes[i].y - nodes[a].y)
          if (d < bestD && Math.random() < 0.7) { best = i; bestD = d }
        }
        if (best >= 0) packets.push({ a, b: best, t: 0, speed: 0.0007 + Math.random() * 0.0008 })
      }
      for (const p of packets) p.t += dt * p.speed
      for (let i = packets.length - 1; i >= 0; i--) {
        const p = packets[i]
        const d = Math.hypot(nodes[p.a].x - nodes[p.b].x, nodes[p.a].y - nodes[p.b].y)
        if (p.t >= 1) { nodes[p.b].flash = Math.max(nodes[p.b].flash, 0.8); packets.splice(i, 1) }
        else if (d > LINK * 1.15) packets.splice(i, 1)
      }
    }

    const draw = (time: number) => {
      ctx.clearRect(0, 0, w, h)
      ctx.lineCap = 'round'
      // liaisons entre objets
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i]
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j]
          const dx = a.x - b.x
          if (dx > LINK || dx < -LINK) continue
          const d = Math.hypot(dx, a.y - b.y)
          if (d < LINK) {
            const k = 1 - d / LINK
            const lit = Math.max(a.flash, b.flash)
            ctx.strokeStyle = lit > 0.05 ? `rgba(${ORANGE},${(0.12 + lit * 0.4) * k})` : `rgba(${TEAL},${0.22 * k})`
            ctx.lineWidth = 0.8
            ctx.beginPath()
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(b.x, b.y)
            ctx.stroke()
          }
        }
      }
      // liaisons vers la « box » (curseur)
      if (mouse.active) {
        const g = ctx.createRadialGradient(mouse.x, mouse.y, 0, mouse.x, mouse.y, HUB)
        g.addColorStop(0, `rgba(${ORANGE},0.10)`)
        g.addColorStop(1, `rgba(${ORANGE},0)`)
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(mouse.x, mouse.y, HUB, 0, Math.PI * 2)
        ctx.fill()
        for (const n of nodes) {
          const d = Math.hypot(n.x - mouse.x, n.y - mouse.y)
          if (d < HUB) {
            ctx.strokeStyle = `rgba(${ORANGE},${0.5 * (1 - d / HUB)})`
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.moveTo(mouse.x, mouse.y)
            ctx.lineTo(n.x, n.y)
            ctx.stroke()
          }
        }
        const pulse = 4 + Math.sin(time / 300) * 1.5
        ctx.fillStyle = `rgba(${ORANGE},0.95)`
        ctx.beginPath()
        ctx.arc(mouse.x, mouse.y, 3, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = `rgba(${ORANGE},0.5)`
        ctx.beginPath()
        ctx.arc(mouse.x, mouse.y, 3 + pulse, 0, Math.PI * 2)
        ctx.stroke()
      }
      // signaux en transit
      for (const p of packets) {
        const a = nodes[p.a]
        const b = nodes[p.b]
        const x = a.x + (b.x - a.x) * p.t
        const y = a.y + (b.y - a.y) * p.t
        ctx.fillStyle = `rgba(${ORANGE},0.9)`
        ctx.shadowColor = `rgba(${ORANGE},0.9)`
        ctx.shadowBlur = 8
        ctx.beginPath()
        ctx.arc(x, y, 1.6, 0, Math.PI * 2)
        ctx.fill()
        ctx.shadowBlur = 0
      }
      // objets connectés
      for (const n of nodes) {
        const lit = n.flash
        const col = n.hot || lit > 0.05 ? ORANGE : TEAL
        if (n.hot || lit > 0.05) {
          ctx.fillStyle = `rgba(${col},${0.12 + lit * 0.25})`
          ctx.beginPath()
          ctx.arc(n.x, n.y, n.r * (3 + lit * 3), 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.fillStyle = `rgba(${col},${n.hot ? 0.9 : 0.55 + lit * 0.45})`
        ctx.beginPath()
        ctx.arc(n.x, n.y, n.r + lit * 1.2, 0, Math.PI * 2)
        ctx.fill()
      }
      // ondes (clic)
      for (const rp of ripples) {
        ctx.strokeStyle = `rgba(${ORANGE},${0.45 * rp.life})`
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2)
        ctx.stroke()
        ctx.strokeStyle = `rgba(${DEEP},${0.35 * rp.life})`
        ctx.lineWidth = 6
        ctx.beginPath()
        ctx.arc(rp.x, rp.y, Math.max(0, rp.r - 10), 0, Math.PI * 2)
        ctx.stroke()
      }
    }

    const loop = (now: number) => {
      const dt = Math.min(50, now - last)
      last = now
      step(dt)
      draw(now)
      raf = requestAnimationFrame(loop)
    }

    const local = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      return { x: e.clientX - rect.left, y: e.clientY - rect.top }
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      const p = local(e)
      mouse.x = p.x
      mouse.y = p.y
      mouse.active = true
    }
    const onLeave = () => { mouse.active = false }
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null
      if (t?.closest('input, button, a, label, form')) return // pas d'onde en remplissant le formulaire
      const p = local(e)
      ripples.push({ x: p.x, y: p.y, r: 0, life: 1 })
    }
    const onVisibility = () => {
      cancelAnimationFrame(raf)
      if (!document.hidden && !reduce) { last = performance.now(); raf = requestAnimationFrame(loop) }
    }

    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    resize()
    if (!reduce) {
      window.addEventListener('pointermove', onMove, { passive: true })
      document.addEventListener('pointerleave', onLeave)
      window.addEventListener('blur', onLeave)
      window.addEventListener('pointerdown', onDown, { passive: true })
      document.addEventListener('visibilitychange', onVisibility)
      raf = requestAnimationFrame(loop)
    }
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
      window.removeEventListener('pointerdown', onDown)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return <canvas ref={ref} aria-hidden className={className} />
}
