import { everythingSteps } from '../everythingSteps.js'
import { compose } from '../normalize.js'

/** Runs every built-in normalizer once on a discriminated schema. */
export const everything = compose(...everythingSteps)
