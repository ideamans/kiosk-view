'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * 世界の縦長動画を全画面で流す（縦置きのキオスク向け）
 *
 * - 1 本を 5 分ほど（URL の ?hold=秒 で変えられる）繰り返し再生する。繰り返しのつなぎ目（終わり → 始まり）もクロスフェードさせる
 * - クロスフェードは「新しい方を上に重ねて 0 → 1」だけで行い、消えていく方は下で不透明のまま残す。
 *   両方の不透明度を同時に動かすと、途中で黒い背景が透けて画面が一瞬暗くなる（中間点で明るさ約 75%）
 * - <video> を 2 枚重ね、再生中でない方に「次の 1 回」を用意しておく。次の 1 回が始まる時刻で 5 分を
 *   過ぎるなら次の動画を、過ぎないなら同じ動画を入れる
 * - 1 回は最後まで。極端に長い動画だけ MAX_PASS_SECONDS で打ち切る
 * - 読み込めない・止まった動画は STALL_MS で飛ばす
 * - 一覧は 1 時間ごとに取り直す（サーバーの棚は 24 時間ごとに一部が入れ替わる）
 */

interface KioskVideo {
  id: number
  src: string
  duration: number
  title: string
  author: string
}

interface Slot {
  video: KioskVideo
  /** この回から新しい動画になる（5 分の数え始め） */
  fresh: boolean
  /** 同じ動画の 2 回目以降でも <video> を作り直さず頭出しするための通し番号 */
  seq: number
}

const DEFAULT_HOLD_MS = 5 * 60 * 1000
const MAX_PASS_SECONDS = 120
const FADE_MS = 2000
const STALL_MS = 15_000
const REFRESH_MS = 60 * 60 * 1000
const RETRY_MS = 60_000

export default function WorldVideosPage() {
  const [videos, setVideos] = useState<KioskVideo[]>([])
  const [error, setError] = useState<string | null>(null)
  const [slots, setSlots] = useState<[Slot | null, Slot | null]>([null, null])
  const [active, setActive] = useState<0 | 1>(0)
  /** フェード中は、消えていく方を新しい方の下に不透明のまま置いておく */
  const [fading, setFading] = useState(false)
  const videoRefs = [useRef<HTMLVideoElement>(null), useRef<HTMLVideoElement>(null)]
  const videosRef = useRef<KioskVideo[]>([])
  const cursor = useRef(0)
  const seq = useRef(0)
  const clipStartedAt = useRef(0)
  const advancing = useRef(false)
  const holdMs = useRef(DEFAULT_HOLD_MS)

  useEffect(() => {
    const hold = Number(new URLSearchParams(window.location.search).get('hold'))
    if (hold > 0) holdMs.current = hold * 1000
  }, [])

  // 一覧の取得
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const load = async () => {
      try {
        const res = await fetch('/api/videos', { cache: 'no-store' })
        const body = await res.json()
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`)
        if (body.videos.length === 0) throw new Error('動画を準備しています（初回は数分かかります）')
        setVideos(body.videos)
        setError(null)
        // 棚がまだ揃っていないうち（初回の取り込み中）は早めに取り直す
        timer = setTimeout(load, body.videos.length < 20 ? RETRY_MS : REFRESH_MS)
      } catch (e) {
        setError((e as Error).message)
        timer = setTimeout(load, RETRY_MS)
      }
    }
    load()
    return () => clearTimeout(timer)
  }, [])

  const takeNext = useCallback((): KioskVideo => {
    const list = videosRef.current
    const v = list[cursor.current % list.length]
    cursor.current = (cursor.current + 1) % list.length
    return v
  }, [])

  const makeSlot = (video: KioskVideo, fresh: boolean): Slot => ({ video, fresh, seq: ++seq.current })

  /** いま再生中の回のあとに来る 1 回を決める */
  const planFollowing = useCallback(
    (current: Slot, el: HTMLVideoElement | null): Slot => {
      const passSeconds = Math.min(el?.duration || current.video.duration, MAX_PASS_SECONDS)
      const remainingMs = Math.max(0, passSeconds - (el?.currentTime ?? 0)) * 1000
      const nextStartsAt = Date.now() + remainingMs - FADE_MS
      const switchVideo = nextStartsAt - clipStartedAt.current >= holdMs.current && videosRef.current.length > 1
      return switchVideo ? makeSlot(takeNext(), true) : makeSlot(current.video, false)
    },
    [takeNext],
  )

  // 一覧が届いたら次の動画から新しい一覧を使う。最初の 1 回だけ再生を始める
  useEffect(() => {
    if (videos.length === 0) return
    videosRef.current = videos
    cursor.current = 0
    setSlots((prev) => {
      if (prev[0] !== null) return prev
      clipStartedAt.current = Date.now()
      const first = makeSlot(takeNext(), true)
      return [first, makeSlot(first.video, false)]
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videos, takeNext])

  const advance = useCallback(() => {
    if (advancing.current) return
    const next = (1 - active) as 0 | 1
    const nextSlot = slots[next]
    if (!nextSlot) return
    advancing.current = true
    if (nextSlot.fresh) clipStartedAt.current = Date.now()
    setActive(next)
    setFading(true)
    // フェードが終わったら、見えなくなった方に次の次の 1 回を用意する
    setTimeout(() => {
      setSlots((prev) => {
        const updated: [Slot | null, Slot | null] = [...prev]
        updated[1 - next] = planFollowing(prev[next]!, videoRefs[next].current)
        return updated
      })
      setFading(false)
      advancing.current = false
    }, FADE_MS)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, slots, planFollowing])

  // 用意した側は頭に戻して止めておく（同じ動画の 2 回目もここで頭出しされる）。
  // 切り替えた瞬間に消えていく側を止めないよう、中身が差し替わったときだけ、かつ見えていない側だけに行う
  const activeRef = useRef<0 | 1>(0)
  activeRef.current = active
  const prepare = (i: 0 | 1) => {
    const el = videoRefs[i].current
    if (!el || !slots[i] || i === activeRef.current) return
    el.pause()
    el.currentTime = 0
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => prepare(0), [slots[0]?.seq])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => prepare(1), [slots[1]?.seq])

  // 再生中の回の監視: 終わりの FADE_MS 前に次へ。止まったら飛ばす
  const current = slots[active]
  useEffect(() => {
    const el = videoRefs[active].current
    if (!el || !current) return
    el.play().catch(() => {})

    let lastTime = -1
    let lastProgressAt = Date.now()
    const tick = setInterval(() => {
      if (el.currentTime !== lastTime) {
        lastTime = el.currentTime
        lastProgressAt = Date.now()
      }
      const passSeconds = Math.min(el.duration || current.video.duration, MAX_PASS_SECONDS)
      const remaining = passSeconds - el.currentTime
      if (remaining <= FADE_MS / 1000 || Date.now() - lastProgressAt > STALL_MS) advance()
    }, 200)
    const onError = () => advance()
    el.addEventListener('error', onError)
    el.addEventListener('ended', advance)
    return () => {
      clearInterval(tick)
      el.removeEventListener('error', onError)
      el.removeEventListener('ended', advance)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, current?.seq, advance])

  return (
    <div className="world-videos">
      {[0, 1].map((i) => {
        const slot = slots[i]
        // 上: 再生中（フェードで 0 → 1）。その下: フェード中だけ、消えていく方を不透明のまま。ほかは隠す（瞬時に）
        const isActive = i === active
        const underneath = !isActive && fading
        return (
          <video
            key={i}
            ref={videoRefs[i]}
            className="world-videos-video"
            style={{
              opacity: isActive || underneath ? 1 : 0,
              zIndex: isActive ? 2 : underneath ? 1 : 0,
              transitionDuration: isActive ? `${FADE_MS}ms` : '0ms',
            }}
            src={slot?.video.src}
            muted
            playsInline
            preload="auto"
          />
        )
      })}

      {current && (
        // 題は動画が替わったときだけ出す（繰り返しの回では出さない）
        <div key={`${current.video.id}-${clipStartedAt.current}`} className="world-videos-caption">
          {current.video.title && <div className="world-videos-title">{current.video.title}</div>}
          <div className="world-videos-credit">撮影 {current.video.author} ・ Pixabay</div>
        </div>
      )}

      {error && videos.length === 0 && <div className="world-videos-error">{error}</div>}
    </div>
  )
}
