import type { RawPage } from '../../../browser/read-script'
import { EMPTY_PAGE, extractPage } from './page-extract'
import { cleanText, PAGE_MAX, sanitizeMarkdown } from './text'

const words = (s: string): number => s.split(/\s+/).filter(Boolean).length

/** The main text as Markdown; all shown text when the reader finds little of it. */
export async function readable(raw: RawPage): Promise<{ title: string; markdown: string }> {
  const plain = sanitizeMarkdown(raw.text, PAGE_MAX)
  const found = await extractPage(raw.html, raw.url).catch(() => undefined)
  const title = found?.title ?? new URL(raw.url).hostname
  const thin = !found || found.markdown === EMPTY_PAGE
  const markdown = thin || words(found.markdown) < words(plain) * 0.3 ? plain : found.markdown
  return { title, markdown: markdown || EMPTY_PAGE }
}

export const linkList = (links: RawPage['links']): string =>
  links
    .map((l, i) => `${String(i + 1)}. ${cleanText(l.text, 80)} (${cleanText(l.url, 150)})`)
    .join('\n')
