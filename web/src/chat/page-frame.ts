/** The HTML view (#317, artboard 27 A3): a page a bot showed runs in two nested sandboxed frames, never on LilBot's
 *  origin. The web reads the file's text from `/api/shown/` (which itself only ever sends it as a download with
 *  `CSP: sandbox`) and builds both documents as strings here; nothing else reaches the frames.
 *
 *  - The outer frame (`sandbox="allow-scripts"`, no `allow-same-origin`) gets a unique opaque origin, so it cannot read
 *    LilBot's cookies, storage or DOM. Its only content is LilBot's own `WRAPPER` script and the inner frame. Its policy
 *    allows child frames from `about:` only, so the inner page cannot navigate itself (a link, `location`, a meta
 *    refresh) to any address: that navigation is checked against this `frame-src`.
 *  - The inner frame holds the bot's page under its own opaque origin, behind a policy that refuses every request
 *    (`default-src 'none'`; only inline scripts and styles and `data:`/`blob:` images, media and fonts), forms, `<base>`,
 *    child frames and workers. The sandbox refuses pop-ups, top navigation, modals and pointer lock.
 *  - A CSP cannot stop WebRTC (tested): `PRELUDE` runs first and removes the WebRTC constructors from the page and from
 *    any child window it reaches, before the bot's markup is parsed.
 *  - The only message out is the page's height: the inner page posts it to the outer frame, which checks the sender and
 *    passes on one number. LilBot accepts it only from its own outer frame and clamps it to `MAX_HEIGHT`. */

export const MAX_HEIGHT = 480
export const MIN_HEIGHT = 40
/** The only flag either frame gets. Never add `allow-same-origin`: with `allow-scripts` it would undo the sandbox. */
export const FRAME_SANDBOX = 'allow-scripts'

const PAGE_POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'media-src data: blob:',
  'font-src data:',
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-src 'none'",
  "child-src 'none'",
  "worker-src 'none'",
  "manifest-src 'none'",
  "object-src 'none'"
].join('; ')

const WRAPPER_POLICY = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-src about:; form-action 'none'; base-uri 'none'"

/** Runs first in the page. Removes WebRTC (a CSP does not stop its UDP traffic), also from any same-origin child window
 *  the page reaches, and reports the page's height to the outer frame. */
const PRELUDE = `(() => {
  const names = ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'RTCSessionDescription', 'RTCIceCandidate', 'RTCRtpSender', 'RTCRtpReceiver', 'RTCRtpTransceiver', 'RTCIceTransport', 'RTCDtlsTransport', 'RTCSctpTransport', 'RTCCertificate', 'RTCPeerConnectionIceEvent', 'RTCDataChannelEvent', 'RTCTrackEvent', 'RTCDTMFSender', 'RTCError', 'RTCErrorEvent']
  const strip = w => {
    for (const name of names) {
      try { delete w[name] } catch {}
      try { Object.defineProperty(w, name, { value: undefined, writable: false, configurable: false }) } catch {}
    }
  }
  strip(window)
  for (const type of [HTMLIFrameElement, HTMLFrameElement, HTMLObjectElement, HTMLEmbedElement]) {
    for (const key of ['contentWindow', 'contentDocument']) {
      const own = Object.getOwnPropertyDescriptor(type.prototype, key)
      if (!own || !own.get) continue
      const get = own.get
      Object.defineProperty(type.prototype, key, { configurable: false, get() {
        const value = get.call(this)
        const w = key === 'contentWindow' ? value : value && value.defaultView
        if (w) try { strip(w) } catch {}
        return value
      } })
    }
  }
  const post = parent.postMessage.bind(parent)
  const root = document.documentElement
  let last = -1
  const send = () => {
    const h = Math.ceil(Math.max(root.scrollHeight, document.body ? document.body.scrollHeight : 0))
    if (h !== last) { last = h; post({ lilbot: 'height', h }, '*') }
  }
  new ResizeObserver(send).observe(root)
  addEventListener('load', send)
})()`

/** Runs in the outer frame: passes on the inner page's height, as one number, and nothing else. */
const WRAPPER = `(() => {
  const frame = document.querySelector('iframe')
  const post = parent.postMessage.bind(parent)
  addEventListener('message', e => {
    if (e.source !== frame.contentWindow) return
    const d = e.data
    if (!d || typeof d !== 'object' || d.lilbot !== 'height' || typeof d.h !== 'number' || !isFinite(d.h)) return
    post({ lilbot: 'height', h: Math.max(0, Math.min(100000, Math.ceil(d.h))) }, '*')
  })
})()`

const attribute = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
/** Closing tags inside a script would end it early; none of LilBot's own scripts contain one. */
const script = (code: string) => `<script>${code}</script>`

/** The inner document: LilBot's head (policy first, then the prelude), then the bot's page as written. */
export function pageDocument(html: string) {
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${PAGE_POLICY}">${script(PRELUDE)}<style>html{color-scheme:light;background:#fff}body{margin:16px;font:14px/1.5 Inter,system-ui,sans-serif;color:#1b1c1f}</style>${html}`
}

/** The outer document, for the `srcDoc` of LilBot's frame. */
export function frameDocument(html: string) {
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${WRAPPER_POLICY}"><style>html,body{margin:0;height:100%;overflow:hidden;background:#fff}iframe{display:block;border:0;width:100%;height:100%}</style><iframe sandbox="${FRAME_SANDBOX}" referrerpolicy="no-referrer" allow="" srcdoc="${attribute(pageDocument(html))}"></iframe>${script(WRAPPER)}`
}

/** The height LilBot's frame takes, from a message, or null when the message is not the frame's height. */
export function frameHeight(data: unknown): number | null {
  if (!data || typeof data !== 'object') return null
  const { lilbot, h } = data as { lilbot?: unknown; h?: unknown }
  if (lilbot !== 'height' || typeof h !== 'number' || !Number.isFinite(h)) return null
  return Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.ceil(h)))
}
