import { z } from 'zod'

export const MAX_LINKS = 40

export const RawPage = z.object({
  url: z.string().max(4000),
  html: z.string(),
  text: z.string(),
  links: z.array(z.object({ text: z.string(), url: z.string() })),
})
export type RawPage = z.infer<typeof RawPage>

/**
 * Runs in a world of its own inside the page: it sees the page, but the page's scripts cannot change what it uses.
 * Parts that are not shown are left out. Everything has a top size.
 */
export const READ_PAGE = `(() => {
  const body = document.body
  const all = body ? [...body.querySelectorAll('*')] : []
  const hidden = all.map((e) => !e.checkVisibility({ visibilityProperty: true }))
  const copy = document.documentElement.cloneNode(true)
  const twin = copy.querySelector('body')
  const twins = twin ? [...twin.querySelectorAll('*')] : []
  if (twins.length === all.length) twins.forEach((e, i) => { if (hidden[i]) e.remove() })
  copy.querySelectorAll('script,style,svg,noscript,template,iframe').forEach((e) => e.remove())
  const seen = new Set([location.href.split('#')[0]])
  const links = []
  for (const a of document.querySelectorAll('a[href]')) {
    if (links.length >= ${String(MAX_LINKS)}) break
    const url = a.href.split('#')[0]
    const text = (a.innerText || a.getAttribute('aria-label') || '').trim().slice(0, 200)
    if (!/^https?:/.test(url) || url.length > 2000 || seen.has(url) || !text || !a.checkVisibility()) continue
    seen.add(url)
    links.push({ text, url })
  }
  return {
    url: location.href.slice(0, 4000),
    html: copy.outerHTML.slice(0, 1000000),
    text: (body ? body.innerText : '').slice(0, 50000),
    links,
  }
})()`

/** Goes `down` screens down and says where that is. */
export const scrollTo = (down: number): string => `(() => {
  const h = window.innerHeight
  window.scrollTo({ top: ${String(down)} * h * 0.9, behavior: 'instant' })
  const tall = Math.max(document.documentElement.scrollHeight, h)
  return { at: Math.round(window.scrollY / (h * 0.9)) + 1, of: Math.ceil((tall - h) / (h * 0.9)) + 1 }
})()`
export const Scrolled = z.object({ at: z.number(), of: z.number() })
