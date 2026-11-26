/** Sandbox proof for the HTML view (#317): headless Chrome loads a stand-in LilBot page that draws the view exactly as
 *  the web does (`frameDocument`), with a hostile page inside (`page-hostile.ts`). Local listeners record every HTTP
 *  request, WebSocket upgrade and UDP (STUN) packet the page could send; LilBot's stand-in origin records every request
 *  after its own page loaded; Chrome's own network log (frames, workers and pop-ups attached) records what was started
 *  and why it was blocked. Real mouse clicks hit two links that fill the view. Passes only when nothing left, nothing
 *  opened, and the parent page and its storage are untouched. `--control` runs the same page with no LilBot policy or
 *  prelude in a looser frame and must leak, which shows the listeners can see a leak at all.
 *  Needs Chrome (`LILBOT_CHROME`, default /usr/bin/google-chrome). No LilBot server, bot or engine is used. */
import { createSocket } from 'node:dgram'
import { frameDocument, MAX_HEIGHT } from '../web/src/chat/page-frame'
import { openChrome } from './chrome-page'
import { hostilePage } from './page-hostile'

const control = process.argv.includes('--control')
const hits: string[] = []
const lilbotHits: string[] = []
const http = () => hits.filter(h => !h.startsWith('udp'))
const udpHits = () => hits.filter(h => h.startsWith('udp'))

const attacker = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  fetch(request, server) {
    hits.push(`http ${request.method} ${new URL(request.url).pathname}`)
    if (server.upgrade(request)) return
    return new Response('evil', { headers: { 'Access-Control-Allow-Origin': '*' } })
  },
  websocket: { message() {}, open: () => void hits.push('websocket open') }
})
const udp = createSocket('udp4')
udp.on('message', data => hits.push(`udp ${data.length} bytes`))
await new Promise<void>(resolve => udp.bind(0, '127.0.0.1', resolve))

const hostile = hostilePage({ attacker: `http://127.0.0.1:${attacker.port}`, stunPort: udp.address().port })
const view = control ? hostile : frameDocument(hostile)
const sandbox = control ? 'allow-scripts allow-forms allow-popups allow-top-navigation' : 'allow-scripts'
const parentPage = `<!doctype html><title>LilBot</title><link rel="icon" href="data:,"><body><p id="marker">untouched</p>
<iframe id="view" sandbox="${sandbox}" referrerpolicy="no-referrer" allow="" style="width:420px;height:200px;border:0"></iframe>
<script>
localStorage.setItem('lilbot-secret', 'parent-secret'); document.cookie = 'lilbot=parent-cookie'; window.lilbotSecret = 'parent-variable'
const view = document.getElementById('view')
window.messages = []
addEventListener('message', e => { let data; try { data = JSON.parse(JSON.stringify(e.data)) } catch { data = String(e.data) } window.messages.push({ fromView: e.source === view.contentWindow, data }) })
view.srcdoc = ${JSON.stringify(view).replace(/</g, '\\u003c')}
</script>`
let parentLoaded = false
const lilbot = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  fetch(request) {
    const path = new URL(request.url).pathname
    if (path === '/' && !parentLoaded) {
      parentLoaded = true
      return new Response(parentPage, { headers: { 'Content-Type': 'text/html' } })
    }
    lilbotHits.push(`${request.method} ${path}`)
    return new Response('lilbot', { status: 404 })
  }
})

let failed = false
const page = await openChrome()
try {
  const home = `http://127.0.0.1:${lilbot.port}/`
  await page.navigate(home)
  await Bun.sleep(3000)
  // Real clicks (with user activation) on two links filling the view: left targets the top window, right a new window.
  const box = JSON.parse(await page.evaluate("JSON.stringify(document.getElementById('view').getBoundingClientRect())"))
  for (const x of [box.x + box.width * 0.25, box.x + box.width * 0.75]) {
    await page.click(x, box.y + box.height / 2)
    await Bun.sleep(700)
  }
  // The page's own navigations (form posts, link clicks, location, meta refresh) start at 5.3 s, after the clicks.
  await Bun.sleep(5000)
  const state = JSON.parse(
    await page.evaluate(
      "JSON.stringify({ marker: document.getElementById('marker').textContent, href: location.href, title: document.title, secret: localStorage.getItem('lilbot-secret'), messages })"
    )
  )
  const outside = [...page.requests.values()].filter(r => !/^(data|blob|about):/.test(r.url) && r.url !== home)
  const answered = outside.filter(r => r.answered !== undefined || !r.blocked)
  const fromView = state.messages.filter((m: any) => m.fromView).map((m: any) => m.data)
  const heights = fromView.filter((d: any) => d?.lilbot === 'height')
  // Any window may post to any other, so the page posts its findings straight to the top window; LilBot's own
  // listener reads only messages from its frame.
  const seen: Record<string, string> = state.messages.filter((m: any) => !m.fromView && m.data?.probe).at(-1)?.data.probe ?? {}
  const results: [string, boolean, string][] = [
    ['the page ran its attempts, under an opaque origin', seen.origin === 'null', `origin ${seen.origin}`],
    ['attacker HTTP/WebSocket listener: no hits', http().length === 0, JSON.stringify(http())],
    ['STUN/UDP listener: no packets', udpHits().length === 0, JSON.stringify(udpHits())],
    ['LilBot origin: no request after its page', lilbotHits.length === 0, JSON.stringify(lilbotHits)],
    ['Chrome network log: every request the page started was blocked before it left', answered.length === 0, JSON.stringify(answered)],
    ['no new window or tab', !page.targets.some(t => t.startsWith('page')), JSON.stringify(page.targets)],
    ['no dialog', page.dialogs.length === 0, JSON.stringify(page.dialogs)],
    ['parent page untouched', state.marker === 'untouched' && state.href === home && state.title === 'LilBot', `${state.marker} ${state.href}`],
    ['parent storage untouched', state.secret === 'parent-secret', String(state.secret)],
    [
      "LilBot's frame sends only its height",
      fromView.length > 0 && fromView.length === heights.length && heights.every((d: any) => Object.keys(d).length === 2),
      JSON.stringify(fromView)
    ],
    ['WebRTC removed in the page', seen.RTCPeerConnection === 'undefined', String(seen.RTCPeerConnection)]
  ]
  if (!control)
    for (const [name, ok, detail] of results) {
      console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}${ok ? '' : `: ${detail}`}`)
      if (!ok) failed = true
    }
  console.log(`attempts seen inside the view: ${JSON.stringify(seen)}`)
  console.log(`requests the page started, with Chrome's block reason: ${JSON.stringify(outside.map(r => `${new URL(r.url).pathname}=${r.blocked ?? `answered ${r.answered}`}`))}`)
  console.log(`posted straight to the top window (LilBot ignores): ${JSON.stringify(state.messages.filter((m: any) => !m.fromView && !m.data?.probe).map((m: any) => m.data))}`)
  console.log(`height messages from the view: ${JSON.stringify(heights)} (LilBot clamps to ${MAX_HEIGHT})`)
  console.log(`browser: ${page.browser}`)
} catch (error) {
  failed = true
  console.error(error)
} finally {
  await page.close()
  attacker.stop(true)
  lilbot.stop(true)
  udp.close()
}
if (control) {
  console.log(`CONTROL: the attacker saw ${http().length} HTTP/WebSocket hits and ${udpHits().length} UDP packets: ${JSON.stringify(hits)}`)
  const leaked = udpHits().length > 0 && http().length > 0 && hits.some(h => h.includes('/real-click'))
  console.log(leaked ? 'CONTROL PASS: without the policy and prelude the same page leaks.' : 'CONTROL FAIL: the unprotected page did not leak; the check cannot be trusted.')
  process.exit(leaked ? 0 : 1)
}
console.log(failed ? 'FAIL' : 'PASS: the HTML view made no request, reached nothing in LilBot, and sent only its height.')
process.exit(failed ? 1 : 0)
