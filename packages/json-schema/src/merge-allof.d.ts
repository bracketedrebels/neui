declare module 'json-schema-merge-allof' {
  type Draft7Schema = import('./schema.js').Draft7Schema

  /** Combines a base schema with the constraints in its allOf group. */
  export default function merge(
    schema: { allOf: readonly Draft7Schema[] },
    options: { ignoreAdditionalProperties: boolean },
  ): Draft7Schema
}
