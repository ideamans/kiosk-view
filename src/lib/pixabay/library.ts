/**
 * Pixabay から世界の縦長動画を集め、手元（VIDEO_DIR）に保存しておく動画の棚
 *
 * - Pixabay の動画検索には向きの指定が無いので、結果の幅と高さを見て縦長だけを残す
 * - 動画は CDN から直接流さず、保存したものを流す（Pixabay は結果の 24 時間キャッシュを求め、直リンクにも制約がある。
 *   1080×1920・20 秒で 75MB ほどあるので、同じ動画を何度も流すなら手元に置く方が回線も食わない）
 * - 棚は LIBRARY_SIZE 本（既定 60）。24 時間ごとに古い順に ROTATE_COUNT 本（既定 15）を入れ替える
 * - API キーは URL のクエリに入るので、URL をログやエラーに出さない
 */

import { createWriteStream } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const QUERIES = [
  'nature', 'ocean', 'mountains', 'waterfall', 'forest', 'city', 'sunset', 'snow', 'beach', 'japan',
  'iceland', 'river', 'night sky', 'autumn', 'desert', 'clouds', 'lake', 'aerial', 'flowers', 'aurora',
]

const REFRESH_MS = 24 * 60 * 60 * 1000
const MIN_DURATION = 8
const MAX_HEIGHT = 1920
const MIN_HEIGHT = 1280
const MAX_BYTES = 150 * 1024 * 1024

const LIBRARY_SIZE = Number(process.env.LIBRARY_SIZE ?? 60)
const ROTATE_COUNT = Number(process.env.ROTATE_COUNT ?? 15)

export interface LibraryVideo {
  id: number
  file: string
  title: string
  author: string
  duration: number
  addedAt: string
}

interface PixabayRendition {
  url: string
  width: number
  height: number
  size: number
}

interface PixabayHit {
  id: number
  tags: string
  duration: number
  user: string
  videos: Record<'large' | 'medium' | 'small' | 'tiny', PixabayRendition>
}

interface Candidate {
  hit: PixabayHit
  rendition: PixabayRendition
}

export class MissingApiKeyError extends Error {}

export function videoDir(): string {
  return process.env.VIDEO_DIR ?? path.join(process.cwd(), '.video-cache')
}

const indexPath = () => path.join(videoDir(), 'library.json')

// Next の開発サーバーはモジュールを読み直すので、状態は globalThis に置く
const g = globalThis as typeof globalThis & {
  __kioskLibrary?: { videos: LibraryVideo[]; refreshing: Promise<void> | null; timer: NodeJS.Timeout | null; loaded: boolean }
}
const state = (g.__kioskLibrary ??= { videos: [], refreshing: null, timer: null, loaded: false })

/** 棚にある（再生できる）動画の一覧。初回は保存済みの棚を読み、入れ替えを裏で始める */
export async function getLibrary(): Promise<LibraryVideo[]> {
  if (!process.env.PIXABAY_API_KEY) throw new MissingApiKeyError('PIXABAY_API_KEY が設定されていません')
  if (!state.loaded) {
    state.loaded = true
    state.videos = await loadIndex()
    const last = state.videos.reduce((max, v) => Math.max(max, Date.parse(v.addedAt)), 0)
    const due = state.videos.length < LIBRARY_SIZE || Date.now() - last > REFRESH_MS
    if (due) startRefresh()
    state.timer = setInterval(startRefresh, REFRESH_MS)
    state.timer.unref?.()
  }
  return state.videos
}

export function findVideo(id: number): LibraryVideo | undefined {
  return state.videos.find((v) => v.id === id)
}

function startRefresh() {
  if (state.refreshing) return
  state.refreshing = refresh()
    .catch((e) => console.error('[library] 入れ替えに失敗:', (e as Error).message))
    .finally(() => {
      state.refreshing = null
    })
}

async function refresh() {
  const apiKey = process.env.PIXABAY_API_KEY!
  await mkdir(videoDir(), { recursive: true })

  // 満杯なら古い順に ROTATE_COUNT 本を外す（ファイルは新しい動画が揃ってから消す）
  const sorted = [...state.videos].sort((a, b) => a.addedAt.localeCompare(b.addedAt))
  const retiring = state.videos.length >= LIBRARY_SIZE ? sorted.slice(0, ROTATE_COUNT) : []
  const keep = state.videos.filter((v) => !retiring.includes(v))
  const need = LIBRARY_SIZE - keep.length
  if (need <= 0) return

  const known = new Set(state.videos.map((v) => v.id))
  const candidates = shuffle((await searchAll(apiKey)).filter((c) => !known.has(c.hit.id)))
  console.log(`[library] 候補 ${candidates.length} 本から ${need} 本を取り込む`)

  const added: LibraryVideo[] = []
  for (const c of candidates) {
    if (added.length >= need) break
    try {
      const v = await download(c)
      added.push(v)
      // 1 本ずつ棚に並べ、端末が待たずに見られるようにする
      state.videos = [...keep, ...added]
      await saveIndex(state.videos)
    } catch (e) {
      console.error(`[library] ${c.hit.id} の取得に失敗:`, (e as Error).message)
    }
  }
  if (added.length === 0) {
    // 1 本も取れなければ外さない
    state.videos = [...keep, ...retiring]
    await saveIndex(state.videos)
    return
  }
  for (const v of retiring) await rm(path.join(videoDir(), v.file), { force: true })
  console.log(`[library] ${added.length} 本を足し、${retiring.length} 本を外した（棚 ${state.videos.length} 本）`)
}

async function searchAll(apiKey: string): Promise<Candidate[]> {
  const seen = new Set<number>()
  const out: Candidate[] = []
  for (const q of QUERIES) {
    try {
      for (const c of await search(apiKey, q)) {
        if (seen.has(c.hit.id)) continue
        seen.add(c.hit.id)
        out.push(c)
      }
    } catch (e) {
      console.error(`[library] 検索 ${q} に失敗:`, (e as Error).message)
    }
  }
  return out
}

async function search(apiKey: string, q: string): Promise<Candidate[]> {
  const params = new URLSearchParams({ key: apiKey, q, video_type: 'film', per_page: '200', safesearch: 'true', order: 'popular' })
  const res = await fetch(`https://pixabay.com/api/videos/?${params}`, { cache: 'no-store' })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const body = (await res.json()) as { hits: PixabayHit[] }
  return body.hits.flatMap((hit) => {
    if (hit.duration < MIN_DURATION) return []
    const portrait = Object.values(hit.videos).filter(
      (r) => r.url && r.height > r.width && r.height >= MIN_HEIGHT && r.size > 0 && r.size <= MAX_BYTES,
    )
    // 縦 1920 以下でいちばん大きいもの。4K は縦置きの画面では差が出ず、重いだけ
    const rendition = portrait.filter((r) => r.height <= MAX_HEIGHT).sort((a, b) => b.height - a.height)[0]
    return rendition ? [{ hit, rendition }] : []
  })
}

async function download({ hit, rendition }: Candidate): Promise<LibraryVideo> {
  const file = `${hit.id}.mp4`
  const dest = path.join(videoDir(), file)
  const tmp = `${dest}.part`
  const res = await fetch(rendition.url, { cache: 'no-store' })
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
  await pipeline(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream), createWriteStream(tmp))
  if ((await stat(tmp)).size === 0) throw new Error('空のファイル')
  await rename(tmp, dest)
  return {
    id: hit.id,
    file,
    title: titleFromTags(hit.tags),
    author: hit.user,
    duration: hit.duration,
    addedAt: new Date().toISOString(),
  }
}

/** "waterfall, mountain stream, flow, ..." → "Waterfall · Mountain stream · Flow" */
function titleFromTags(tags: string): string {
  return tags
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 3)
    .map((t) => t.charAt(0).toUpperCase() + t.slice(1))
    .join(' · ')
}

async function loadIndex(): Promise<LibraryVideo[]> {
  try {
    const list = JSON.parse(await readFile(indexPath(), 'utf8')) as LibraryVideo[]
    const present: LibraryVideo[] = []
    for (const v of list) {
      try {
        await stat(path.join(videoDir(), v.file))
        present.push(v)
      } catch {
        // ファイルが消えていれば棚から外す
      }
    }
    return present
  } catch {
    return []
  }
}

async function saveIndex(videos: LibraryVideo[]) {
  const tmp = `${indexPath()}.tmp`
  await writeFile(tmp, JSON.stringify(videos, null, 2))
  await rename(tmp, indexPath())
}

function shuffle<T>(items: T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
