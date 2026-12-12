import { source } from '@/lib/source'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createRelativeLink } from 'fumadocs-ui/mdx'
import { getMDXComponents } from '@/mdx-components'
import { KioskHarness } from '@/components/kiosk/KioskHarness'

export default async function KioskPage(props: {
  params: Promise<{ slug: string }>
}) {
  const params = await props.params
  const page = source.getPage(['kiosk', params.slug])
  if (!page) notFound()

  if (page.data.kioskPages && page.data.kioskPages.length > 0) {
    return (
      <div className="kiosk-viewport">
        <KioskHarness pages={page.data.kioskPages} interval={page.data.kioskInterval ?? 10} />
      </div>
    )
  }

  const MDXContent = page.data.body

  return (
    <div className="kiosk-viewport">
      <MDXContent
        components={getMDXComponents({
          a: createRelativeLink(source, page),
        })}
      />
    </div>
  )
}

export function generateStaticParams() {
  return source
    .generateParams()
    .filter((params) => params.slug.length >= 2 && params.slug[0] === 'kiosk')
    .map((params) => ({
      slug: params.slug[1],
    }))
}

export async function generateMetadata(props: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const params = await props.params
  const page = source.getPage(['kiosk', params.slug])
  if (!page) notFound()

  return {
    title: page.data.title,
    description: page.data.description,
  }
}
