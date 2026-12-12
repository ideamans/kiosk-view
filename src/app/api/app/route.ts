import { readFileSync } from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import packageJson from '../../../../package.json'

// 端末（KioskHarness）は build が変わったら自分でリロードする。
// version だけを見ていると、版を上げずに配り直したときに端末が古い画面のまま残るので、
// next build が毎回作り直す .next/BUILD_ID を印にする（next dev では無いので 'dev'）
export const dynamic = 'force-dynamic'

let build: string | null = null
function buildId(): string {
  if (build === null) {
    try {
      build = readFileSync(path.join(process.cwd(), '.next', 'BUILD_ID'), 'utf8').trim()
    } catch {
      build = 'dev'
    }
  }
  return build
}

export function GET() {
  return NextResponse.json(
    { version: packageJson.version, build: buildId() },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
