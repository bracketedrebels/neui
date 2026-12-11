export interface FocusTrackerOptions {
  trackerClass?: string
  trackableClass?: string
  prefix?: string
}
export interface FocusTracker {
  refresh(): void
  dispose(): void
}
export function mountFocusTracker(document: Document, options?: FocusTrackerOptions): FocusTracker
