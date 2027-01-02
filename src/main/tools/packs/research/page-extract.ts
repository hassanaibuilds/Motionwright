import { Defuddle } from 'defuddle/node'
import { parseHTML } from 'linkedom'
import { cleanText, sanitizeMarkdown } from './text'

export type ExtractedPage = { title: string; site: string; markdown: string }

export const EMPTY_PAGE =
  'This page has almost no text; it probably needs a browser to show its content.'
/** Deeper pages than any real one make the reader very slow, and it runs in the app itself. */
const MAX_DEPTH = 300
/** Tags that need no closing tag. */
const LOOSE =
  /^(?:area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr|p|li|td|th|tr|dt|dd|option|optgroup|thead|tbody|tfoot|colgroup|html|head|body|path|rect|circle|line|polygon|polyline|ellipse|use|stop)$/i

export function isTooDeep(html: string): boolean {
  let depth = 0
  for (const [tag, close, name = ''] of html.matchAll(/<(\/?)([a-z][a-z0-9-]*)[^<>]*>/gi)) {
    if (LOOSE.test(name) || tag.endsWith('/>')) continue
    depth = close ? Math.max(0, depth - 1) : depth + 1
    if (depth > MAX_DEPTH) return true
  }
  return false
}

const MIN_WORDS = 8

/**
 * Page HTML to title and Markdown with linkedom and Defuddle (ADR 0018). linkedom runs no scripts and loads
 * nothing (spec 011). The Markdown is sanitised here.
 */
export async function extractPage(html: string, url: string): Promise<ExtractedPage> {
  if (isTooDeep(html)) throw new Error('The page is built in a way that cannot be read.')
  const { document } = parseHTML(html)
  const result = await Defuddle(document, url, { markdown: true })
  const markdown = sanitizeMarkdown(result.content)
  return {
    title: cleanText(result.title || new URL(url).hostname, 200),
    site: cleanText(result.site || new URL(url).hostname, 100),
    markdown: markdown.split(/\s+/).filter(Boolean).length < MIN_WORDS ? EMPTY_PAGE : markdown,
  }
}
