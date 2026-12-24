/** `idle` nothing made yet; `writing` a summary is on its way; `ready` it can be pasted; `failed` none came. */
export type Step = 'idle' | 'writing' | 'ready' | 'failed'

declare module 'claude-code' {
  interface PluginState {
    'fresh-start': {
      tokens: number
      step: Step
      summary: string
      isCopied: boolean
      quietUntil: number
    }
  }
}
