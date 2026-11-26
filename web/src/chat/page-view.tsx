/** The HTML view in the conversation (#317, artboard 27 A3): the bot's page, read as text from its shown address and
 *  drawn in the two sandboxed frames `page-frame.ts` builds. It grows with its content up to `MAX_HEIGHT`, then scrolls
 *  inside. Only a height message from this view's own frame is read. */
import { useEffect, useRef, useState } from 'react'

import { FRAME_SANDBOX, frameDocument, frameHeight, MIN_HEIGHT } from './page-frame'

export type PageFailure = { status: number; size?: number }

export function PageView({ url, title, onFail }: { url: string; title: string; onFail: (failure: PageFailure) => void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [html, setHtml] = useState<string>()
  const [height, setHeight] = useState(MIN_HEIGHT * 4)
  const failed = useRef(onFail)
  failed.current = onFail
  useEffect(() => {
    let current = true
    fetch(url, { cache: 'no-store' }).then(
      async response => {
        if (!current) return
        if (!response.ok) return failed.current({ status: response.status, size: Number(response.headers.get('x-lilbot-file-size')) || undefined })
        const text = await response.text()
        if (current) setHtml(frameDocument(text))
      },
      () => current && failed.current({ status: 404 })
    )
    return () => {
      current = false
    }
  }, [url])
  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (!frame.current || event.source !== frame.current.contentWindow) return
      const next = frameHeight(event.data)
      if (next !== null) setHeight(next)
    }
    window.addEventListener('message', listen)
    return () => window.removeEventListener('message', listen)
  }, [])
  if (html === undefined) return <div data-shown-page="loading" className="h-40 w-full rounded-lg bg-card ring-1 ring-hairline" />
  return (
    <iframe
      ref={frame}
      title={title}
      data-shown-page="ready"
      sandbox={FRAME_SANDBOX}
      allow=""
      referrerPolicy="no-referrer"
      srcDoc={html}
      style={{ height }}
      className="block w-full rounded-lg bg-white ring-1 ring-hairline"
    />
  )
}
