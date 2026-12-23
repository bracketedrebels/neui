/** Paint a deterministic shift on the current 24-unit mask. */
export function shift(frame: {
  ctx: Pick<CanvasRenderingContext2D, 'save' | 'restore' | 'translate'>
  from: () => void
  to: () => void
  progress: number
}): void
