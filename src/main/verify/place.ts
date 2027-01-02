import { lstat, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ToolOutcome } from '@shared/tools/manifest'
import { catalogueEntry } from '../fonts/catalogue'
import type { ElementResolver } from '../harness/ports'
import { defaultAssetName, placeElementFile } from './workspace'
import type { PlacedElement } from './workspace'

const FONT_LICENCES = 'FONT-LICENCES.txt'

/** A library element ready to copy: its absolute file and the name under `assets/`. */
export type ResolvedElement = { id: string; kind: string; source: string; as: string; name: string }

/**
 * Resolves every element before anything is written (spec 051 AC-17, AC-45): an unknown or gone element is an
 * error outcome naming its id, so the tool can refuse the call without touching the work folder.
 */
export async function resolveElements(
  elements: ElementResolver,
  placed: readonly PlacedElement[],
): Promise<{ ok: true; items: ResolvedElement[] } | { ok: false; outcome: ToolOutcome }> {
  const items: ResolvedElement[] = []
  for (const p of placed) {
    const element = await elements.get(p.ref).catch(() => undefined)
    const source = element ? await elements.resolve(p.ref).catch(() => undefined) : undefined
    if (!element || !source) {
      return {
        ok: false,
        outcome: {
          status: 'error',
          error: `The library element ${p.ref.id} (${p.ref.kind}) was not found.`,
          fix: 'Use an element id from the user\u2019s mentions or the library, or leave it out.',
        },
      }
    }
    items.push({
      id: p.ref.id,
      kind: p.ref.kind,
      source,
      name: element.name,
      as: p.as ?? defaultAssetName({ name: element.name, file: source }),
    })
  }
  return { ok: true, items }
}

/** Names each placed font's licence next to it, so the folder can move to another computer (spec 068). */
async function noteLicence(root: string, item: ResolvedElement): Promise<void> {
  const file = join(root, 'assets', FONT_LICENCES)
  const info = await lstat(file).catch(() => undefined)
  if (info && !info.isFile()) return
  const old = info ? await readFile(file, 'utf8') : ''
  const licence = catalogueEntry(item.name)?.licence ?? 'not known; the user added this file'
  const kept = old.split('\n').filter((l) => l && !l.startsWith(`${item.as}: `))
  await writeFile(file, [...kept, `${item.as}: ${item.name}, licence ${licence}`, ''].join('\n'))
}

/** Copies resolved elements into `<root>/assets/`; returns one line per file, or the first error. */
export async function placeAll(
  root: string,
  items: readonly ResolvedElement[],
): Promise<{ ok: true; lines: string[] } | { ok: false; error: string }> {
  const lines: string[] = []
  for (const item of items) {
    const r = await placeElementFile(root, item.source, item.as)
    if (!r.ok) return r
    if (item.kind === 'font') await noteLicence(root, item)
    const size = r.width && r.height ? ` (${r.width}x${r.height})` : ''
    lines.push(`${r.path}${size}`)
  }
  return { ok: true, lines }
}
