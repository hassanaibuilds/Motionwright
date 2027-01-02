import type { RawPage } from '../../../browser/read-script'
import { cleanText, PAGE_MAX, sanitizeMarkdown, TITLE_MAX } from './text'

const NO_TEXT = '(This page shows almost no text. Look at it with research_look_at_page.)'

export const pageWords = (raw: RawPage): { title: string; text: string } => ({
  title: cleanText(raw.title, TITLE_MAX) || new URL(raw.url).hostname,
  text: sanitizeMarkdown(raw.text, PAGE_MAX) || NO_TEXT,
})

export const linkList = (links: RawPage['links']): string =>
  links
    .map((l, i) => `${String(i + 1)}. ${cleanText(l.text, 80)} (${cleanText(l.url, 150)})`)
    .join('\n')
