import type { Tombstone } from '@shared/tools/manifest'

/**
 * Removed tools (ADR 0021). Append when a tool is removed; never delete an entry. The
 * pre-harness tool names need none: legacy sessions were wiped (PRD R9).
 */
export const TOMBSTONES: readonly Tombstone[] = [
  {
    name: 'studio_update_brief',
    removedIn: '0.2.0',
    note: 'Edit DIRECTION.md in the project folder with your file tools.',
  },
  {
    name: 'studio_note',
    removedIn: '0.2.0',
    note: 'Add a line to DECISIONS.md in the project folder with your file tools.',
  },
]
