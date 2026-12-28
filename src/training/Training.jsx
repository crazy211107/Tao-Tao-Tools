import React, { useEffect, useRef } from 'react'
import layout from './layout.html?raw'
import { mountReader } from './reader.js'

// The frame contains static markup only. All interaction lives in the host bundle.
// This keeps the handbook's global styles, dialogs and anchors out of the toolbox.
export default function Training({ back }) {
  const cleanup = useRef()
  useEffect(() => () => cleanup.current?.(), [])
  return (
    <iframe
      title="云化开发手册"
      className="trainingFrame"
      sandbox="allow-same-origin"
      referrerPolicy="no-referrer"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        display: 'block',
        border: 0,
        background: 'white',
      }}
      srcDoc={layout}
      onLoad={(e) => {
        cleanup.current?.()
        cleanup.current = mountReader(e.currentTarget.contentWindow, back)
      }}
    />
  )
}
