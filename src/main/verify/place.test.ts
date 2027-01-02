import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { placeAll } from './place'

it('names the licence of every placed font once, and says when it is not known', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mw-place-'))
  const source = join(root, 'font.woff2')
  await writeFile(source, 'font')
  const font = (id: string, name: string, as: string) => ({ id, kind: 'font', source, name, as })
  const inter = font('a', 'Inter', 'inter.woff2')
  await placeAll(root, [inter, font('b', 'My Own Font', 'own.woff2')])
  await placeAll(root, [inter])
  expect(
    (await readFile(join(root, 'assets/FONT-LICENCES.txt'), 'utf8')).trim().split('\n'),
  ).toEqual([
    'own.woff2: My Own Font, licence not known; the user added this file',
    'inter.woff2: Inter, licence OFL-1.1',
  ])
})
