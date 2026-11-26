import type { HostherApi } from '@shared/ipc'

declare global {
  interface Window {
    hosther: HostherApi
  }
}

export {}
