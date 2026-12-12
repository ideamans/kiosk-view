import type { ComponentType } from 'react'
import WorldVideosPage from './pages/world-videos'

export const kioskPageRegistry: Record<string, ComponentType> = {
  'world-videos': WorldVideosPage,
}
