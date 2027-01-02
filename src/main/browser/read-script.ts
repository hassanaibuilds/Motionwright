import { z } from 'zod'

export const MAX_LINKS = 40
const MAX_TEXT = 30_000

export const RawPage = z.object({
  url: z.string().max(4000),
  title: z.string().max(300),
  /** The text the page shows, main part only when it has one. */
  text: z.string().max(MAX_TEXT),
  links: z.array(z.object({ text: z.string(), url: z.string() })),
})
export type RawPage = z.infer<typeof RawPage>

/**
 * Runs in a world of its own inside the page: it sees the page, but the page's scripts cannot change what it uses.
 * It reads the shown text only, so the app never parses the page's HTML; a page that makes this slow is ended with
 * its browser. Everything has a top size.
 */
export const READ_PAGE = `(() => {
  const shown = (e) => (e ? e.innerText.trim() : '')
  const all = shown(document.body)
  const main = shown(document.querySelector('main, [role=main], article'))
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
    title: document.title.slice(0, 300),
    text: (main.length > all.length * 0.3 ? main : all).slice(0, ${String(MAX_TEXT)}),
    links,
  }
})()`

/** Goes `down` screens down and says where that is. */
export const scrollTo = (down: number): string => `(() => {
  const h = window.innerHeight
  window.scrollTo({ top: ${String(down)} * h * 0.9, behavior: 'instant' })
  const tall = Math.max(document.documentElement.scrollHeight, h)
  return { url: location.href.slice(0, 4000), at: Math.round(window.scrollY / (h * 0.9)) + 1, of: Math.ceil((tall - h) / (h * 0.9)) + 1 }
})()`
export const Scrolled = z.object({ url: z.string(), at: z.number(), of: z.number() })
