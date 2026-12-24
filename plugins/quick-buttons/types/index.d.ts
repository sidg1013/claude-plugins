/** One button: what is written on it, and the message it sends. */
export type Quick = { label: string; say: string }

declare module 'claude-code' {
  interface PluginState {
    'quick-buttons': { buttons: Shaped<Quick[]> }
  }
}
