import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { create } from 'fontkit'
import type { QualityItem } from '@shared/quality'
import { item, list } from '../item'
import type { ScreenMoment } from './probe'

const plain = (s: string): string =>
  s
    .trim()
    .replace(/^["']|["']$/g, '')
    .toLowerCase()

/** `@font-face` families of a composition folder with their local files. */
async function fontFaces(dir: string): Promise<Map<string, string[]>> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  const faces = new Map<string, string[]>()
  for (const e of entries.filter((x) => x.isFile() && /\.(html|css)$/i.test(x.name))) {
    const text = await readFile(join(e.parentPath, e.name), 'utf8')
    for (const [, body = ''] of text.matchAll(/@font-face\s*{([^}]*)}/gi)) {
      const family = /font-family\s*:\s*([^;]+)/i.exec(body)?.[1]
      const src = /url\(\s*["']?([^"')?#]+)/i.exec(body)?.[1]
      if (!family || !src || /^(data|https?):/i.test(src)) continue
      const file = resolve(dirname(join(e.parentPath, e.name)), src)
      if (relative(dir, file).startsWith('..')) continue
      faces.set(plain(family), [...(faces.get(plain(family)) ?? []), file])
    }
  }
  return faces
}

type Glyphs = { has: (codePoint: number) => boolean }
const openFont = async (file: string): Promise<Glyphs | undefined> => {
  const bytes = await readFile(file).catch(() => undefined)
  if (!bytes) return undefined
  try {
    const parsed = create(bytes)
    const font = 'fonts' in parsed ? parsed.fonts[0] : parsed
    return font && { has: (c) => font.hasGlyphForCodePoint(c) }
  } catch {
    return undefined
  }
}

/** Letters on screen that the chosen font does not have: another font would silently step in. */
export async function missingLetters(
  dir: string,
  moments: readonly ScreenMoment[],
): Promise<QualityItem | undefined> {
  const faces = await fontFaces(dir)
  const opened = new Map<string, Glyphs[]>()
  for (const [family, files] of faces)
    opened.set(
      family,
      (await Promise.all(files.map(openFont))).filter((f) => f !== undefined),
    )
  const missing = new Map<string, number>()
  for (const m of moments)
    for (const t of m.texts) {
      const family = plain(t.family.split(',')[0] ?? '')
      const fonts = opened.get(family)
      if (!fonts?.length) continue
      for (const letter of t.text.replace(/[\s\p{Cf}\p{Emoji_Presentation}]/gu, ''))
        if (!fonts.some((f) => f.has(letter.codePointAt(0) ?? 0)))
          missing.set(`${letter} (${family})`, m.at)
    }
  if (!missing.size) return undefined
  return item('fonts', 'failed', `The font has no letter for: ${list([...missing.keys()], 8)}.`, {
    at: [...missing.values()],
    fix: 'Use a font that has these letters.',
  })
}
