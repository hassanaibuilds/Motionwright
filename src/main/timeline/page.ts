import type { Times } from '@shared/timeline'

const setAttribute = (tag: string, name: string, value: number): string => {
  const has = new RegExp(`\\s${name}\\s*=\\s*("[^"]*"|'[^']*'|[^\\s>]+)`)
  const text = ` ${name}="${String(value)}"`
  return has.test(tag) ? tag.replace(has, text) : tag.replace(/\s*\/?>$/, (end) => text + end)
}

const six = (n: number): number => Math.round(n * 1e6) / 1e6

/**
 * Writes the worked-out times into the page: the root's length, and start and length of every element with
 * `data-scene`. The renderer reads these before any script runs, so a script alone would be too late.
 */
export function timePage(html: string, times: Times): { html: string; problems: string[] } {
  const problems: string[] = []
  const timed = html.replace(/<[a-z][^<>]*>/gi, (tag) => {
    if (/\sdata-composition-id\s*=\s*["']main["']/.test(tag))
      return setAttribute(tag, 'data-duration', times.seconds)
    const id = /\sdata-scene\s*=\s*["']([^"']*)["']/.exec(tag)?.[1]
    if (id === undefined) return tag
    const scene = times.scenes.find((s) => s.id === id)
    if (!scene) {
      problems.push(`The page uses scene ${id}, which is not in TIMELINE.json.`)
      return tag
    }
    const started = setAttribute(tag, 'data-start', scene.start)
    return setAttribute(started, 'data-duration', six(scene.end - scene.start))
  })
  return { html: timed, problems }
}

/** The small file a page loads before its own script: `at("event-id")` and `scene("scene-id")`. */
export const timesScript = (times: Times): string =>
  `// Written by Motionwright from TIMELINE.json. Do not edit.
;(() => {
  const times = ${JSON.stringify({ seconds: times.seconds, scenes: times.scenes, events: times.events })}
  const pick = (list, kind) => (id) => {
    const found = list.find((x) => x.id === id)
    if (!found) throw new Error('No ' + kind + ' "' + id + '" in TIMELINE.json')
    return found
  }
  window.filmSeconds = times.seconds
  window.scene = pick(times.scenes, 'scene')
  window.moment = pick(times.events, 'event')
  window.at = (id) => window.moment(id).at
})()
`
