/** The last question and answer of the chat, and whether it was already redone. */
export type Last = { question: string; answer: string; isRedone: boolean }

declare module 'claude-code' {
  interface PluginState {
    'plain-english': { last: Shaped<Last>; isBusy: boolean }
  }
}
