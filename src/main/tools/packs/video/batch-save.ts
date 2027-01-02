import { readFile, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { z } from 'zod'
import type { OutputVersion } from '@shared/outputs'
import { workDir } from '../../../verify/workspace'
import type { JobRunContext } from '../../types'
import type { VideoBatchPayload } from './batch-inputs'
import { compositionSeconds } from './batch-template'

const Saved = z.array(z.object({ outputId: z.string(), versionId: z.string() }))
export type Done = { label: string; file: string; dir: string }

/** Saves the finished rows as versions of one output. */
export async function saveBatch(
  p: VideoBatchPayload,
  ctx: JobRunContext,
  done: Done[],
  failed: string[],
  canvas: { width: number; height: number },
) {
  const seconds = compositionSeconds(
    await readFile(join(workDir(ctx.sessionDir, 'video', p.name), 'index.html'), 'utf8'),
  )
  const meta = (d: Done): Partial<OutputVersion> => ({
    ...canvas,
    ...(seconds ? { seconds } : {}),
    stage: p.stage,
    note: `${p.stage}: ${d.label}`.slice(0, 200),
    source: [relative(ctx.sessionDir, join(d.dir, 'index.html')).split('\\').join('/')],
  })
  // A retry after a restart must not add the same versions again.
  const note = join(workDir(ctx.sessionDir, 'video', p.name), 'batch', `saved-${ctx.job.id}.json`)
  const handles = await readFile(note, 'utf8').then(
    (t) => Saved.parse(JSON.parse(t)),
    (): z.infer<typeof Saved> => [],
  )
  let outputId = handles[0]?.outputId ?? p.outputId
  for (const d of done.slice(handles.length)) {
    const ref = outputId
      ? await ctx.outputs.addVersion({ sessionId: p.sessionId, outputId }, [d.file], meta(d))
      : await ctx.outputs.create({
          sessionId: p.sessionId,
          kind: 'video',
          title: p.title,
          destination: p.target,
          files: [d.file],
          meta: meta(d),
        })
    outputId = ref.id
    handles.push({ outputId: ref.id, versionId: ref.current })
    await writeFile(note, JSON.stringify(handles))
  }
  const list = done.map((d, i) => `${handles[i]!.versionId} ${d.label}`).join(', ')
  const miss = failed.length ? ` ${String(failed.length)} failed: ${failed.join('; ')}.` : ''
  return {
    summary: `Rendered ${String(done.length)} of ${String(p.rows.length)} ${p.stage} videos of "${p.title}" as one output (${list}).${miss}`,
    handles,
  }
}
