/** What this chat has done so far, and the note that tells it. */
export type Log = {
  /** When the chat's work began to count, and the commit it began from ('' outside a project). */
  startedAt: number
  startHead: string
  /** The commit the last look found: another one means that work was saved. */
  head: string
  asks: string[]
  answers: string[]
  /** The files Claude changed, from the project's folder. */
  files: string[]
  /** The note's file and title once there is one. */
  file: string
  title: string
  /** Work was done that the note doesn't tell yet. */
  isBehind: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'auto-notes': {
      log: Shaped<Log>
      isBusy: boolean
      isOff: boolean
      turn: number
    }
  }
}
