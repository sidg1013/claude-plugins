/** One chat that needs the person: `url` is '' for a chat that is only on this computer. */
export type Waiting = { id: string; title: string; ask: string; at: number; url: string }

/** `account` the app's own list of chats; `computer` only the chats this computer has seen. */
export type Source = 'account' | 'computer'

declare module 'claude-code' {
  interface PluginState {
    'waiting-on-me': {
      list: Shaped<Waiting[]>
      source: Source
      isOpen: boolean
      firstAsk: string
    }
  }
}
