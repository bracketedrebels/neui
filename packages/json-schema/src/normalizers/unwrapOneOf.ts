import { unwrap } from '../unwrap.js'

/** Replaces a single oneOf alternative with its constraints, preserving siblings. */
export const unwrapOneOf = unwrap('oneOf')
