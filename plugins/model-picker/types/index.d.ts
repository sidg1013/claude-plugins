export type Kind = 'lookup' | 'simple'

/** The person's last message, as the next turn starts with it. `text` is '' for one that isn't sorted. */
export type Ask = { text: string; mayPick: boolean }

/** The cheaper model a turn runs on. */
export type Pick = { turnId: string; model: string; kind: Kind }

declare module 'claude-code' {
  interface PluginState {
    'model-picker': {
      isOff: boolean
      ask: Shaped<Ask>
      pick: Shaped<Pick>
      tail: string
      lastModel: string
      isBestNext: boolean
      shown: Shaped<Pick>
      isBusy: boolean
    }
  }
}
