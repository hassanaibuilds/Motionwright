import type { ReactNode } from 'react'
import { Card } from '@astryxdesign/core/Card'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Stack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import type { ChatBlock } from '@shared/chat-blocks'
import { GoBackButton } from './GoBackButton'

type Block = Extract<ChatBlock, { type: 'changes' }>

const WORD = { added: 'New', changed: 'Changed', deleted: 'Deleted' } as const

/** "Changed 2 files" under a turn, "Put back 2 files" under a "Go back". */
export const changesTitle = ({ source, total }: Pick<Block, 'source' | 'total'>): string =>
  total === 0
    ? 'Put back the plan'
    : `${source === 'turn' ? 'Changed' : 'Put back'} ${total} ${total === 1 ? 'file' : 'files'}`

type Props = { block: Block; isBusy?: boolean; onGoBack?: (pointId: string) => void }

/** Spec 066: the project files a turn or a "Go back" changed, folded behind one line, with its undo. */
export function ChangesCard({ block, isBusy, onGoBack }: Props): ReactNode {
  const more = block.total - block.files.length
  return (
    <Card>
      <Stack gap={2} hAlign="start">
        <Collapsible defaultIsOpen={false} trigger={<Text>{changesTitle(block)}</Text>}>
          <Stack gap={0.5}>
            {block.files.map((f) => (
              <Text key={f.path} type="supporting">{`${WORD[f.change]} · ${f.path}`}</Text>
            ))}
            {more > 0 && <Text type="supporting">{`and ${more} more`}</Text>}
          </Stack>
        </Collapsible>
        {onGoBack && (
          <GoBackButton
            source={block.source}
            isBusy={isBusy}
            onGoBack={() => onGoBack(block.pointId)}
          />
        )}
      </Stack>
    </Card>
  )
}
