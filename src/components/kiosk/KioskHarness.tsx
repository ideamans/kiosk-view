'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { kioskPageRegistry } from './registry'

interface KioskHarnessProps {
  pages: string[]
  interval?: number
}

export function KioskHarness({ pages, interval = 10 }: KioskHarnessProps) {
  const [activeIndex, setActiveIndex] = useState(0)
  const initialVersion = useRef<string | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // 自動巡回タイマーの開始
  const startAutoRotation = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    if (pages.length <= 1) return

    timerRef.current = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % pages.length)
    }, interval * 1000)
  }, [pages.length, interval])

  useEffect(() => {
    startAutoRotation()
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [startAutoRotation])

  // 左右キーでページ切り替え + タイマーリセット
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        setActiveIndex((prev) => (prev + 1) % pages.length)
        startAutoRotation()
      } else if (e.key === 'ArrowLeft') {
        setActiveIndex((prev) => (prev - 1 + pages.length) % pages.length)
        startAutoRotation()
      }
    }

    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [pages.length, startAutoRotation])

  // 配布の監視: build（配布ごとに変わる）が変わったらリロード。サーバーの再起動中の失敗は無視
  useEffect(() => {
    const check = async () => {
      try {
        const res = await fetch('/api/app', { cache: 'no-store' })
        if (!res.ok) return
        const data = await res.json()
        const mark = data.build ?? data.version
        if (!mark) return
        if (initialVersion.current === null) {
          initialVersion.current = mark
        } else if (mark !== initialVersion.current) {
          window.location.reload()
        }
      } catch {
        // ネットワークエラーは無視
      }
    }

    check()
    const timer = setInterval(check, 10_000)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className="kiosk-harness">
      {pages.map((pageName, index) => {
        const PageComponent = kioskPageRegistry[pageName]
        if (!PageComponent) return null

        return (
          <div
            key={pageName}
            className="kiosk-harness-page"
            style={{ opacity: index === activeIndex ? 1 : 0 }}
          >
            <PageComponent />
          </div>
        )
      })}
    </div>
  )
}
