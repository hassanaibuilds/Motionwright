import { useState, type ReactNode } from 'react'
import { AlertDialog } from '@astryxdesign/core/AlertDialog'
import { Button } from '@astryxdesign/core/Button'
import type { ChatBlock } from '@shared/chat-blocks'

type Props = {
  source: Extract<ChatBlock, { type: 'changes' }>['source']
  /** A turn runs, so the files may not change now. */
  isBusy?: boolean
  onGoBack: () => void
}

const TEXT = {
  turn: {
    button: 'Go back',
    title: 'Go back to before this turn?',
    body: 'The project files return to how they were before this turn. Everything since then is undone too: later turns, your own edits and files made by jobs. Finished videos and the chat stay. You can undo this.',
  },
  'go-back': {
    button: 'Undo',
    title: 'Undo this "Go back"?',
    body: 'The project files return to how they were just before you went back. Changes made since then are undone. Finished videos and the chat stay.',
  },
} as const

/** "Go back" under a turn, "Undo" under a "Go back"; both ask first (spec 066). */
export function GoBackButton({ source, isBusy, onGoBack }: Props): ReactNode {
  const [asking, setAsking] = useState(false)
  const text = TEXT[source]
  return (
    <>
      <Button
        label={text.button}
        variant="secondary"
        size="sm"
        isDisabled={isBusy}
        onClick={() => setAsking(true)}
      />
      <AlertDialog
        isOpen={asking}
        onOpenChange={setAsking}
        title={text.title}
        description={text.body}
        actionLabel={text.button}
        actionVariant="primary"
        onAction={() => {
          setAsking(false)
          onGoBack()
        }}
      />
    </>
  )
}
