import { describe, expect, it } from 'vitest'
import { createOutputTail } from './output-tail'

describe('output of a command', () => {
  it('keeps the start and the end of long output, without colour codes', () => {
    const tail = createOutputTail()
    tail.add(Buffer.from('\u001b[31mfirst\u001b[0m'))
    for (let i = 0; i < 100; i++) tail.add(Buffer.from('x'.repeat(1000)))
    tail.add(Buffer.from('last\n'))
    expect(tail.text()).toMatch(/^firstx+\n… \d+ characters left out …\nx+last$/)
    expect(tail.text().length).toBeLessThan(18_100)
  })
})
