export type Armed = boolean
export type Queued = string

declare module 'claude-code' {
  interface PluginState {
    'prompt-master': { armed: Armed; queued: Queued }
  }
}
