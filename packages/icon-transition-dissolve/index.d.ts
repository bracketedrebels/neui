/** Paint a deterministic dissolve on the current 24-unit mask. */
export function dissolve(frame: {
  ctx: Pick<CanvasRenderingContext2D, 'save' | 'restore' | 'rect' | 'beginPath' | 'clip'>
  from: () => void
  to: () => void
  progress: number
}): void
