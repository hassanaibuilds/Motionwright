import { lookup } from 'node:dns/promises'
import type { ModelChoice } from '../../../claude/models'
import { createClaudeSearcher } from './claude-searcher'
import { createResearchBrowser } from '../../../browser/browser'
import type { ResearchBrowser } from '../../../browser/browser'
import { createLiveRobots, createPageFetcher } from './live-fetcher'
import type { Resolver } from './guard'
import type { PageFetcher, Searcher } from './ports'
import { createNodeTransport } from './transport'

/**
 * The real research ports (spec 052 Phase 2): the user's own Claude CLI for search, Node http(s) with the
 * checked address for pages. A fresh page fetcher per read, so robots.txt is read again each time.
 */
export function createLiveResearch(o: {
  claudePath: () => Promise<string | undefined>
  env: () => NodeJS.ProcessEnv
  appVersion: string
  /** Who passes the search on (spec 102). */
  model?: () => ModelChoice | undefined
}): { searcher: Searcher; fetcher: PageFetcher; browser: ResearchBrowser } {
  const userAgent = `Motionwright/${o.appVersion}`
  const resolve: Resolver = (host) => lookup(host, { all: true })
  const options = { userAgent, resolve, transport: createNodeTransport(userAgent) }
  return {
    searcher: createClaudeSearcher({ claudePath: o.claudePath, env: o.env, model: o.model }),
    fetcher: {
      fetch: (url, signal) => createPageFetcher(options).fetch(url, signal),
    },
    browser: createResearchBrowser({
      resolve,
      userAgent,
      refuse: async (url, signal) => {
        const may = await createLiveRobots(options).check(url, signal)
        return may.ok ? undefined : may.error
      },
    }),
  }
}
