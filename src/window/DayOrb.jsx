import React, { useEffect, useRef, useState } from 'react'
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { MarchingCubes } from 'three/examples/jsm/objects/MarchingCubes.js'

// A small transparent WebGL surface, redrawn only on input. The rest of the page stays DOM.
export default function DayOrb({ night, neon }) {
  const host = useRef(null)
  const [fallback, fail] = useState(false)
  useEffect(() => {
    if (
      !host.current ||
      !host.current.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' })
    ) {
      fail(true)
      return
    }
    let gl
    try {
      gl = new T.WebGLRenderer({
        canvas: host.current,
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
      })
    } catch {
      fail(true)
      return
    }
    gl.setSize(364, 320, false)
    const scene = new T.Scene(),
      camera = new T.OrthographicCamera(-2.09, 2.09, 1.84, -1.84, 0.1, 30)
    camera.position.z = 8
    const group = new T.Group()
    scene.add(group, new T.HemisphereLight(0xfff7ef, 0x9ba7ed, 1.8))
    const light = (x, y, z, c, p) => {
      let lamp = new T.DirectionalLight(c, p)
      lamp.position.set(x, y, z)
      scene.add(lamp)
    }
    light(-4, 6, 3, 0xfff3d6, 2.3)
    light(3, 1, -3, 0xfffbdd, 2.8)
    function material(color, emissive = 0) {
      return new T.MeshStandardMaterial({ color, emissive, roughness: 0.46 })
    }
    function add(g, m, x, y, z) {
      const mesh = new T.Mesh(g, m)
      mesh.position.set(x, y, z)
      group.add(mesh)
      return mesh
    }
    if (neon) {
      // Fresnel bands and tilted orbits, drawn only when the pointer moves.
      const globe = new T.ShaderMaterial({
        vertexShader:
          'varying vec3 n; varying vec3 p; void main(){n=normalize(normalMatrix*normal);p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `varying vec3 n; varying vec3 p;
          void main(){
            vec3 v=normalize(n);
            float rim=pow(1.-max(0.,v.z),2.);
            float band=p.y-.3*p.x+.035*sin(p.z*9.+p.x*4.);
            float lines=.4+.6*sin(16.*band+sin(10.*band)+.3*sin(28.*band));
            vec3 col=mix(vec3(.024,.06,.25),vec3(.016,.84,1.),smoothstep(-.25,1.,band))*(.82+.18*lines);
            col+=vec3(.89,.018,.37)*smoothstep(.17,1.15,-band);
            col+=rim*vec3(.5,1.1,1.);
            gl_FragColor=vec4(col,1.);
          }`,
      })
      add(new T.SphereGeometry(1.02, 64, 48), globe, 0, 0, 0)
      for (const [r, t, color] of [
        [1.46, 0.025, 0xff4b79],
        [1.62, 0.055, 0x57eeff],
        [1.78, 0.013, 0xc7faff],
      ]) {
        const orbit = add(new T.TorusGeometry(r, t, 10, 128), new T.MeshBasicMaterial({ color }), 0, 0, 0)
        orbit.rotation.order = 'ZXY'
        orbit.rotation.set(1.27, 0, 0.49)
      }
      add(new T.SphereGeometry(0.115, 20, 16), new T.MeshBasicMaterial({ color: 0xff7946 }), 1.12, 1.12, 0.45)
    } else {
      const sun = material(night ? 0xffdd91 : 0xffac09, night ? 0x963a07 : 0xad3600)
      add(new T.SphereGeometry(1.01, 52, 38), sun, -0.29, 0.19, 0)
      if (night) {
        const dim = material(0xdc8b51, 0x602902)
        for (const [x, y, r] of [
          [-0.76, 0.57, 0.19],
          [-0.28, 0.91, 0.09],
          [0.03, 0.45, 0.12],
          [-0.77, 0.09, 0.07],
        ]) {
          const dot = add(
            new T.SphereGeometry(r, 20, 12),
            dim,
            x,
            y,
            Math.sqrt(1 - (x + 0.29) ** 2 - (y - 0.19) ** 2),
          )
          dot.lookAt(2 * x + 0.29, 2 * y - 0.19, 2 * dot.position.z)
          dot.scale.z = 0.1
        }
      } else {
        const ray = new RoundedBoxGeometry(0.19, 0.42, 0.22, 5, 0.094)
        for (let i = 0; i < 11; i++) {
          const a = (i * 2 * Math.PI) / 11 + 0.17
          add(ray, sun, Math.sin(a) * 1.42 - 0.29, Math.cos(a) * 1.42 + 0.19, 0).rotation.z = -a
        }
      }
      const cloud = new MarchingCubes(56, material(0xe2eeff, 0x25273a), false, false, 28000)
      cloud.isolation = 56
      for (const [x, y, r] of [
        [0.27, 0.43, 1.15],
        [0.45, 0.46, 1.6],
        [0.54, 0.56, 2.05],
        [0.73, 0.43, 1.2],
        [0.57, 0.43, 1.25],
        [0.36, 0.43, 0.98],
      ])
        cloud.addBall(x, y, 0.5, r, 31)
      cloud.update()
      cloud.scale.set(1.63, 1.53, 1.33)
      cloud.position.set(0.47, -0.61, 1.28)
      group.add(cloud)
    }
    const sparkle = new T.Shape()
    sparkle.moveTo(0, 0.22)
    for (const [x, y, u, v] of [
      [0.015, 0.04, 0.16, 0],
      [0.015, -0.04, 0, -0.22],
      [-0.015, -0.04, -0.16, 0],
      [-0.015, 0.04, 0, 0.22],
    ])
      sparkle.quadraticCurveTo(x, y, u, v)
    const star = new T.ExtrudeGeometry(sparkle, {
      depth: 0.045,
      bevelSize: 0.01,
      bevelThickness: 0.01,
      bevelSegments: 3,
    })
    for (const [x, y, s] of [
      [1.49, 0.94, 1],
      [1.79, 0.58, 0.48],
      [-1.55, -1.15, 0.64],
    ]) {
      add(star, new T.MeshBasicMaterial({ color: 0xfff7cf }), x, y, 1).scale.setScalar(s)
    }
    let frame = 0
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    function draw(x = 0, y = 0) {
      frame = 0
      group.rotation.set(0.08 + y * 0.14, -0.16 + x * 0.2, -0.1)
      gl.render(scene, camera)
    }
    function point(e) {
      if (frame || motion.matches || document.hidden) return
      frame = requestAnimationFrame(() => draw(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5))
    }
    draw()
    window.addEventListener('pointermove', point)
    return () => {
      window.removeEventListener('pointermove', point)
      cancelAnimationFrame(frame)
      group.traverse((o) => {
        o.geometry?.dispose()
        o.material?.dispose()
      })
      gl.dispose()
    }
  }, [night, neon])
  return (
    <span aria-hidden="true" className="winOrb">
      {fallback ? <i /> : <canvas ref={host} />}
    </span>
  )
}
