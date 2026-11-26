import { expect, test } from 'bun:test'
import { problemFrom, problemText } from '../../shared/client/chat/shown-problem'
import { SHOW_LIMITS } from '../../shared/shown-schema'
import { FRAME_SANDBOX, frameDocument, frameHeight, MAX_HEIGHT, MIN_HEIGHT, pageDocument } from '../../web/src/chat/page-frame'

const MIB = 1024 * 1024
const video = { kind: 'video' as const, size: 6.8 * MIB }

test('a file that does not draw says why: 404 gone, 413 too large with its size now, 200 there but not playable here', () => {
  expect(problemText(problemFrom(404), video, 'FillLight Bot')).toBe("No longer in FillLight Bot's folder")
  expect(problemText(problemFrom(413, 212 * MIB), video)).toBe('Too large to show here (212 MB, limit 50 MB)')
  expect(problemText(problemFrom(413), video)).toBe('Too large to show here (limit 50 MB)')
  expect(problemText(problemFrom(200), video)).toBe('Cannot be played in this browser · 6.8 MB')
  expect(problemText(problemFrom(206), { kind: 'image', size: 10 })).toBe('Cannot be shown in this browser · 10 B')
  expect(problemText(problemFrom(500), video)).toBe("No longer in the bot's folder")
  expect(SHOW_LIMITS.bytes.video).toBe(50 * MIB)
})

test('the HTML view never gets allow-same-origin, and the bot page sits below LilBot policy and prelude', () => {
  expect(FRAME_SANDBOX).toBe('allow-scripts')
  const inner = pageDocument('<p>chart</p>')
  const policy = inner.indexOf('Content-Security-Policy')
  const prelude = inner.indexOf('RTCPeerConnection')
  expect(policy).toBeGreaterThan(0)
  expect(prelude).toBeGreaterThan(policy)
  expect(inner.indexOf('<p>chart</p>')).toBeGreaterThan(prelude)
  for (const directive of ["default-src 'none'", "connect-src 'none'", "form-action 'none'", "frame-src 'none'", "worker-src 'none'", "base-uri 'none'"])
    expect(inner).toContain(directive)
  const outer = frameDocument('<p>"quoted" & </p>')
  expect(outer).toContain(`sandbox="${FRAME_SANDBOX}"`)
  expect(outer).toContain('frame-src about:')
  expect(outer).not.toContain('<p>"quoted"')
  expect(outer).not.toContain('allow-same-origin')
})

test('only a height message is read, and its height is clamped to the view', () => {
  expect(frameHeight({ lilbot: 'height', h: 120.2 })).toBe(121)
  expect(frameHeight({ lilbot: 'height', h: 99_999 })).toBe(MAX_HEIGHT)
  expect(frameHeight({ lilbot: 'height', h: -5 })).toBe(MIN_HEIGHT)
  for (const bad of [null, 'height', { lilbot: 'height', h: '200' }, { lilbot: 'height', h: Number.NaN }, { lilbot: 'send', h: 1 }]) expect(frameHeight(bad)).toBeNull()
})
