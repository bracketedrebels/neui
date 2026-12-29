/** A package guide discovered from its workspace and documentation manifest. */
export interface Guide {
  folder: string
  packageName: string
  title: string
  id: string
  extends?: string
}

/** Discover and validate package guides before building the documentation. */
export function discoverGuides(appDirectory: string): Guide[]

/** Validate identities, routes and extension relationships. */
export function validateGuides(guides: Guide[]): Guide[]
