import { NextResponse } from 'next/server'
import { getLibrary, MissingApiKeyError } from '@/lib/pixabay/library'

export const dynamic = 'force-dynamic'

/** 棚にある動画を毎回シャッフルして返す */
export async function GET() {
  try {
    const library = await getLibrary()
    const videos = shuffle(library).map((v) => ({
      id: v.id,
      src: `/api/videos/${v.id}`,
      title: v.title,
      author: v.author,
      duration: v.duration,
    }))
    return NextResponse.json({ videos }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    const status = e instanceof MissingApiKeyError ? 503 : 500
    console.error('[api/videos]', (e as Error).message)
    return NextResponse.json({ error: (e as Error).message }, { status, headers: { 'Cache-Control': 'no-store' } })
  }
}

function shuffle<T>(items: T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
