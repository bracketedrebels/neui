import { singletonEnumToConst } from './normalizers/singletonEnumToConst.js'
import { simplifyBooleans } from './normalizers/simplifyBooleans.js'
import { unwrapAnyOf } from './normalizers/unwrapAnyOf.js'
import { unwrapOneOf } from './normalizers/unwrapOneOf.js'
import { simplifyIf } from './normalizers/simplifyIf.js'
import { mergeAllOf } from './normalizers/mergeAllOf.js'
import { hoistCommonProperties } from './normalizers/hoistCommonProperties.js'
import { hoistEnum } from './normalizers/hoistEnum.js'
import { constantsToEnum } from './normalizers/constantsToEnum.js'
import type { Normalizer } from './normalize.js'

/** The ordered steps used by everything, shared with the completeness check. */
export const everythingSteps = [
  // Expose singleton choices and resolve conditions before combining constraints.
  singletonEnumToConst,
  simplifyBooleans,
  unwrapAnyOf,
  unwrapOneOf,
  simplifyIf,
  mergeAllOf,
  // Lift common requirements before projecting tags and collecting scalar choices.
  hoistCommonProperties,
  hoistEnum,
  constantsToEnum,
] as const satisfies readonly Normalizer[]
