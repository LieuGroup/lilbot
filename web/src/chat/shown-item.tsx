/** A file a bot showed in its reply (#317, Paper artboard 27, row A): an image that opens in the viewer, a video that
 *  plays in place, or an HTML page in its sandboxed view. One width rule for every kind: the reply's width, at most
 *  420. A file that cannot be drawn (gone, grown past its limit, or one this browser cannot play) is one plain line
 *  with its name and why (A4). The file's name and the caption are the bot's text, drawn as plain text. */
import { FileXIcon } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'

import type { ViewedImage } from '@/ui/image-viewer'
import { formatBytes } from '../../../shared/client/attachments/attachment-rules'
import { problemFrom, problemText, type ShownProblem } from '../../../shared/client/chat/shown-problem'
import type { ShownFile } from '../../../shared/shown-schema'
import { PageView } from './page-view'

const ImageViewer = lazy(() => import('@/ui/image-viewer'))

/** Why the file did not draw: the route answers 404 (gone) or 413 (too large, with its size); a 200 means it is there. */
async function whyNotShown(url: string): Promise<ShownProblem> {
  const response = await fetch(url, { method: 'HEAD', cache: 'no-store' }).catch(() => null)
  if (!response) return problemFrom(404)
  return problemFrom(response.status, Number(response.headers.get('x-lilbot-file-size')) || undefined)
}

export function ShownItem({ file, botName }: { file: ShownFile; botName?: string }) {
  const [problem, setProblem] = useState<ShownProblem>()
  const [viewed, setViewed] = useState<ViewedImage>()
  const fail = () => void whyNotShown(file.url).then(setProblem)
  if (problem) return <ShownLine file={file} detail={problemText(problem, file, botName)} />
  return (
    <figure data-shown={file.kind} className="m-0 flex w-full max-w-[420px] flex-col gap-1.5">
      {file.kind === 'image' ? (
        <button
          type="button"
          onClick={() => setViewed({ url: file.url, name: file.name })}
          aria-label={`Open ${file.name}`}
          className="block w-fit max-w-full overflow-hidden rounded-lg ring-1 ring-foreground/8 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <img src={file.url} alt={file.caption ?? file.name} onError={fail} className="block max-h-[420px] max-w-full object-contain" />
        </button>
      ) : file.kind === 'video' ? (
        // biome-ignore lint/a11y/useMediaCaption: a bot's own clip has no caption track; the caption line names it.
        <video src={file.url} controls preload="metadata" playsInline onError={fail} className="block max-h-[420px] w-full rounded-lg bg-black" />
      ) : (
        <PageView url={file.url} title={file.caption ?? file.name} onFail={({ status, size }) => setProblem(problemFrom(status, size))} />
      )}
      <figcaption className="flex min-w-0 gap-1.5 pl-0.5 text-[13px]/[18px]">
        {file.caption && <span className="min-w-0 truncate text-foreground">{file.caption}</span>}
        <span className={`truncate text-muted-foreground${file.caption ? ' flex-none max-w-[60%]' : ''}`}>
          {file.caption ? '· ' : ''}
          {file.name} · {formatBytes(file.size)}
        </span>
      </figcaption>
      {viewed && (
        <Suspense fallback={null}>
          <ImageViewer image={viewed} onClose={() => setViewed(undefined)} />
        </Suspense>
      )}
    </figure>
  )
}

/** One plain line, never an error colour (A4): the file's name and why it is not drawn. A4 draws no caption here. */
function ShownLine({ file, detail }: { file: ShownFile; detail: string }) {
  return (
    <div data-shown-line className="flex w-full max-w-[420px] items-center gap-2.5 rounded-md bg-card px-3 py-2.25 ring-1 ring-hairline">
      <span className="flex-none text-muted-foreground [&_svg]:size-4">
        <FileXIcon />
      </span>
      <span className="flex min-w-0 flex-col gap-px">
        <span className="truncate text-[13px]/[18px] font-medium text-foreground">{file.name}</span>
        <span className="text-xs/4 text-muted-foreground">{detail}</span>
      </span>
    </div>
  )
}
