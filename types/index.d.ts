export type Veil = number

declare module 'claude-code' {
  interface PluginState {
    'native-themes': { current: string; isStripOpen: boolean; veil: number; isMoving: boolean; stamp: number }
  }
}

