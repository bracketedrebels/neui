import { unwrap } from '../unwrap.js'

/** Replaces a single anyOf alternative with its constraints, preserving siblings. */
export const unwrapAnyOf = unwrap('anyOf')
