import { StringDecoder } from 'node:string_decoder'
import { stripVTControlCharacters } from 'node:util'

const START = 6_000
const END = 12_000

/** Collects a command's output without growing: the start and the end stay, the middle is counted. */
export function createOutputTail() {
  const decoder = new StringDecoder('utf8')
  let start = ''
  let end = ''
  let total = 0
  let bytes = 0
  return {
    add: (chunk: Buffer): void => {
      bytes += chunk.length
      let text = decoder.write(chunk)
      total += text.length
      const room = START - start.length
      start += text.slice(0, room)
      text = text.slice(room)
      end = (end + text).slice(-END)
    },
    bytes: (): number => bytes,
    text: (): string => {
      const left = total - start.length - end.length
      const middle = left > 0 ? `\n… ${left} characters left out …\n` : ''
      return stripVTControlCharacters(`${start}${middle}${end}`).trimEnd()
    },
  }
}

export type OutputTail = ReturnType<typeof createOutputTail>
