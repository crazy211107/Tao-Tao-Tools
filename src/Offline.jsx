import { desktop, linuxDesktop } from './localBridge'
import React, { useEffect, useState } from 'react'
export function useOffline() {
  const [state, status] = useState(
    desktop
      ? (linuxDesktop ? 'Linux' : 'Windows') + ' 桌面版 · 离线资源已内置'
      : import.meta.env.DEV
        ? '开发环境 · 请在生产预览中启用离线功能'
        : '正在准备离线资源',
  )
  const [prompt, ask] = useState(null)
  useEffect(() => {
    if (desktop) return
    const capture = (e) => {
      e.preventDefault()
      ask(e)
    }
    window.addEventListener('beforeinstallprompt', capture)
    if (import.meta.env.PROD) {
      if (!('serviceWorker' in navigator)) status('当前浏览器或连接不支持离线安装')
      else
        navigator.serviceWorker
          .register('./sw.js', { updateViaCache: 'none' })
          .then((reg) => {
            const installed = () => status('离线资源已就绪')
            const watch = () => {
              const w = reg.installing
              if (w)
                w.onstatechange = () => {
                  if (w.state === 'redundant' && !reg.active) status('离线资源未完整缓存，请联网刷新')
                  if (w.state === 'installed' && reg.active) status('新版本就绪，请关闭所有工具箱标签页后重新打开')
                }
            }
            reg.onupdatefound = watch
            watch()
            navigator.serviceWorker.ready.then(installed)
          })
          .catch(() => status('无法启用离线模式，请联网刷新'))
    }
    return () => window.removeEventListener('beforeinstallprompt', capture)
  }, [])
  return {
    state,
    button: prompt ? (
      <button
        className="secondary"
        onClick={async () => {
          await prompt.prompt()
          ask(null)
        }}
      >
        安装工具箱
      </button>
    ) : null,
  }
}
