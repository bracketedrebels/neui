/** A Draft-07 schema with type-specific keywords gated by an explicit type. */
export type Draft7Schema = boolean | (CommonKeywords<Strict> & (
  | ({ readonly type?: never } & Forbidden<SpecificKeywords>)
  | SingleTypeSchema
  | MultipleTypeSchema
))

/** A Draft-07 schema before type-specific keywords are grouped by their applicable types. */
export type GeneralDraft7Schema = boolean | (
  CommonKeywords<General>
  & NumberKeywords
  & StringKeywords
  & ArrayKeywords<General>
  & ObjectKeywords<General>
  & { readonly type?: TypeName | readonly TypeName[] }
)

/** All primitive JSON types. Number includes integers. */
export const jsonTypes = ['null', 'boolean', 'number', 'string', 'array', 'object'] as const

/** Narrows the items keyword to positional schemas. */
export const isTuple = <S>(items: S | readonly S[] | undefined): items is readonly S[] =>
  Array.isArray(items)

/** Checks a JSON value against one or more Draft-07 primitive types. */
export function matchesType(type: TypeName | readonly TypeName[], value: JSONValue) {
  const types = typeof type === 'string' ? [type] : type
  const kind = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value
  return types.some(name => name === kind || (name === 'integer' && typeof value === 'number' && Number.isInteger(value)))
}

/** A JSON instance value, including nested arrays and objects. */
export type JSONValue =
  | null
  | boolean
  | number
  | string
  | readonly JSONValue[]
  | { readonly [key: string]: JSONValue }

type TypeName = 'null' | 'boolean' | 'integer' | 'number' | 'string' | 'array' | 'object'
type NonEmpty<T> = readonly [T, ...T[]]
// Indirect child types keep recursive keyword groups out of the mapped type's key calculation.
interface Strict {
  readonly schema: Draft7Schema
  readonly strict: true
}
interface General {
  readonly schema: GeneralDraft7Schema
  readonly strict: false
}
type Family = { readonly schema: unknown; readonly strict: boolean }

type SchemaMap<S> = { readonly [key: string]: S }
type List<T, S extends Family> = S['strict'] extends true ? NonEmpty<T> : readonly T[]

interface CommonKeywords<S extends Family> {
  readonly $id?: string
  readonly $schema?: string
  readonly $ref?: string
  readonly $comment?: string
  readonly title?: string
  readonly description?: string
  readonly default?: JSONValue
  readonly examples?: readonly JSONValue[]
  readonly readOnly?: boolean
  readonly writeOnly?: boolean
  readonly format?: string
  readonly definitions?: SchemaMap<S['schema']>
  readonly const?: JSONValue
  readonly enum?: List<JSONValue, S>
  readonly allOf?: List<S['schema'], S>
  readonly anyOf?: List<S['schema'], S>
  readonly oneOf?: List<S['schema'], S>
  readonly not?: S['schema']
  readonly if?: S['schema']
  readonly then?: S['schema']
  readonly else?: S['schema']
}

interface NumberKeywords {
  readonly multipleOf?: number
  readonly maximum?: number
  readonly exclusiveMaximum?: number
  readonly minimum?: number
  readonly exclusiveMinimum?: number
}

interface StringKeywords {
  readonly maxLength?: number
  readonly minLength?: number
  readonly pattern?: string
  readonly contentMediaType?: string
  readonly contentEncoding?: string
}

interface ArrayKeywords<S extends Family> {
  readonly items?: S['schema'] | List<S['schema'], S>
  readonly additionalItems?: S['schema']
  readonly maxItems?: number
  readonly minItems?: number
  readonly uniqueItems?: boolean
  readonly contains?: S['schema']
}

interface ObjectKeywords<S extends Family> {
  readonly maxProperties?: number
  readonly minProperties?: number
  readonly required?: readonly string[]
  readonly properties?: SchemaMap<S['schema']>
  readonly patternProperties?: SchemaMap<S['schema']>
  readonly additionalProperties?: S['schema']
  readonly dependencies?: { readonly [key: string]: S['schema'] | readonly string[] }
  readonly propertyNames?: S['schema']
}

type SpecificKeywords = NumberKeywords & StringKeywords & ArrayKeywords<Strict> & ObjectKeywords<Strict>
type Forbidden<T> = { readonly [K in keyof T]?: never }

type KeywordsFor<T> =
  T extends 'integer' | 'number' ? NumberKeywords :
  T extends 'string' ? StringKeywords :
  T extends 'array' ? ArrayKeywords<Strict> :
  T extends 'object' ? ObjectKeywords<Strict> :
  Record<never, never>

type SingleTypeSchema = {
  [T in TypeName]: { readonly type: T } & KeywordsFor<T> & Forbidden<Omit<SpecificKeywords, keyof KeywordsFor<T>>>
}[TypeName]

// Draft-07 has seven primitive type names. A keyword group needs a matching
// type at one of the tuple's positions, regardless of the order of its entries.
type TypeList = NonEmpty<TypeName> & { readonly length: 1 | 2 | 3 | 4 | 5 | 6 | 7 }
type MemberWitness<T extends TypeName, I = 0 | 1 | 2 | 3 | 4 | 5 | 6> =
  I extends number ? { readonly [K in I]: T } : never
type TypeGroups = readonly ['number' | 'integer', 'string', 'array', 'object']

// Keep the combinations of keyword groups on the schema and the combinations
// of tuple positions on its type property.
type ListCases<Groups extends readonly TypeName[], Enabled = Record<never, never>, Types = TypeList> =
  Groups extends readonly [infer Group extends TypeName, ...infer Tail extends TypeName[]]
    ? ListCases<Tail, Enabled, Types>
      | ListCases<Tail, Enabled & GroupKeywords<Group>, Types & MemberWitness<Group>>
    : { readonly type: Types } & Enabled & Forbidden<Omit<SpecificKeywords, keyof Enabled>>

type GroupKeywords<T> = [T] extends ['number' | 'integer'] ? NumberKeywords : KeywordsFor<T>
type MultipleTypeSchema = ListCases<TypeGroups>
