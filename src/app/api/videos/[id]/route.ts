import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { findVideo, getLibrary, videoDir } from '@/lib/pixabay/library'

export const dynamic = 'force-dynamic'

/** 棚の動画を配信する。<video> がシークや先読みで使う Range に応える */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await getLibrary().catch(() => [])
  const video = findVideo(Number(id))
  if (!video) return new Response('Not Found', { status: 404 })

  const file = path.join(videoDir(), video.file)
  let size: number
  try {
    size = (await stat(file)).size
  } catch {
    return new Response('Not Found', { status: 404 })
  }

  const headers = {
    'Content-Type': 'video/mp4',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=86400',
  }
  const range = req.headers.get('range')?.match(/^bytes=(\d*)-(\d*)$/)
  if (!range) {
    return new Response(toWeb(createReadStream(file)), { headers: { ...headers, 'Content-Length': String(size) } })
  }
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
  }
  return new Response(toWeb(createReadStream(file, { start, end })), {
    status: 206,
    headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) },
  })
}

function toWeb(stream: import('node:fs').ReadStream): ReadableStream {
  return Readable.toWeb(stream) as ReadableStream
}
