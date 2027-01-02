const flat = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()

const MIN_WORDS = 3

/** True when the user really wrote these words in this chat. A word or two would match by chance. */
export const userSaid = (texts: readonly string[], quote: string): boolean => {
  const wanted = flat(quote)
  return wanted.split(' ').length >= MIN_WORDS && texts.some((t) => flat(t).includes(wanted))
}
