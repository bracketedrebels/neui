/** Parse complete decimal drafts on a bounded scale, allowing a dot or comma. */
export function parseScale({ min, max, step }: { min: number; max: number; step: number }) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min || !Number.isFinite(step) || step <= 0) {
    throw new RangeError('Expected finite min < max and a positive finite step.')
  }
  return (draft: string) => {
    if (!/^[+-]?\d+(?:[.,]\d+)?$/.test(draft.trim())) return undefined
    const value = Number(draft.replace(',', '.'))
    if (value < min || value > max) return undefined
    const units = (value - min) / step
    const tolerance = Number.EPSILON * 8 * Math.max(1, Math.abs(units))
    return Math.abs(units - Math.round(units)) <= tolerance ? value : undefined
  }
}
