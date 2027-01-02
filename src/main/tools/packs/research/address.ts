import type { ToolContext } from '../../types'
import type { ResearchDeps } from './ports'
import { readSearches } from './store'

export const norm = (raw: string): string | undefined => {
  try {
    return new URL(raw.trim()).href
  } catch {
    return undefined
  }
}

/** Addresses the user typed in this session's chat. */
const urlsIn = (texts: string[]): string[] =>
  texts.flatMap((t) =>
    (t.match(/https?:\/\/[^\s<>"')\]]+/gi) ?? []).flatMap(
      (u) => norm(u.replace(/[.,;:!?]+$/, '')) ?? [],
    ),
  )

/** The agent writes no address of its own: only the user's words and search results count. */
export const allowed = async (
  deps: Pick<ResearchDeps, 'userTexts'>,
  ctx: ToolContext,
  url: string,
): Promise<boolean> => {
  if (urlsIn(await deps.userTexts(ctx.session.id)).includes(url)) return true
  const searches = await readSearches(ctx.sessionDir)
  return Object.values(searches).some((s) => s.results.some((r) => norm(r.url) === url))
}

export const NOT_ALLOWED = {
  status: 'error' as const,
  error: 'That address is not one the user wrote or a search in this session returned.',
  fix: 'Ask the user for the address, or search first.',
}
