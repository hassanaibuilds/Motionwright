import { mkdir, mkdtemp, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { recentVideos } from './history'

it('gives a new chat the last 5 finished videos of other chats, newest first', async () => {
  const all = await mkdtemp(join(tmpdir(), 'mw-history-'))
  const chat = async (id: string, lines: string[], time: number): Promise<string> => {
    const work = join(all, id, 'work')
    await mkdir(work, { recursive: true })
    const file = join(work, 'HISTORY.md')
    await writeFile(file, `# Finished videos\n\n${lines.map((l) => `- ${l}\n`).join('')}`)
    await utimes(file, time, time)
    return join(all, id)
  }
  await chat('old', ['o1', 'o2', 'o3', 'o4'], 100)
  await chat('new', ['n1', 'n2'], 200)
  const mine = await chat('mine', [], 300)
  await mkdir(join(all, 'empty-chat'))
  expect(await recentVideos(mine)).toEqual(['n2', 'n1', 'o4', 'o3', 'o2'])
  await chat('mine', ['my first'], 400)
  expect(await recentVideos(mine)).toEqual([])
})
