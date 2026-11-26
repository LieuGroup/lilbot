/** Why a shown file is drawn as a plain line instead of itself (#317, artboard 27 A4), and that line's words. Shared by
 *  the web and the iPhone. The route says which: 404 the file is gone, 413 it grew past its kind's limit (with its size
 *  now), and a file the route serves (200) that the browser still cannot draw is one it cannot play or decode. */

import { SHOW_LIMITS, type ShownFile } from '../../shown-schema'
import { formatBytes } from '../attachments/attachment-rules'

export type ShownProblem = { kind: 'gone' } | { kind: 'too_large'; size?: number } | { kind: 'unplayable' }

/** What a failed load means, from the route's answer to a HEAD for the same address. */
export function problemFrom(status: number, size?: number): ShownProblem {
  if (status === 413) return { kind: 'too_large', ...(size && size > 0 ? { size } : {}) }
  if (status >= 200 && status < 300) return { kind: 'unplayable' }
  return { kind: 'gone' }
}

/** The line's second row. The first row is the file's name. */
export function problemText(problem: ShownProblem, file: Pick<ShownFile, 'kind' | 'size'>, botName?: string) {
  switch (problem.kind) {
    case 'too_large': {
      const limit = formatBytes(SHOW_LIMITS.bytes[file.kind])
      return problem.size ? `Too large to show here (${formatBytes(problem.size)}, limit ${limit})` : `Too large to show here (limit ${limit})`
    }
    case 'unplayable':
      return `${file.kind === 'video' ? 'Cannot be played' : 'Cannot be shown'} in this browser · ${formatBytes(file.size)}`
    case 'gone':
      return `No longer in ${botName || 'the bot'}'s folder`
  }
}
