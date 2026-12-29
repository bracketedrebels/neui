/** A package guide discovered from its workspace and documentation manifest. */
export interface Guide {
  folder: string
  packageName: string
  /** Package name or package-qualified bundled guide key. */
  key: string
  title: string
  headline: string
  description: string
  id: string
  extends?: string
}

/** Discover and validate package guides before building the documentation. */
export function discoverGuides(appDirectory: string): Guide[]

/** Validate identities, routes and extension relationships. */
export function validateGuides(guides: Guide[]): Guide[]

/** Verify the generated Storybook documentation routes against the guide graph. */
export function validateGuideIndex(
  guides: Guide[],
  index: { entries: Record<string, { type: string; title: string; name: string; importPath: string }> }
): void
