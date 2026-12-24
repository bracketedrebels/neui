/** A Draft-07 schema with type-specific keywords gated by an explicit type. */
export type Draft7Schema = boolean | (CommonKeywords & (
  | ({ readonly type?: never } & Forbidden<SpecificKeywords>)
  | SingleTypeSchema
  | MultipleTypeSchema
))

/** Narrows the items keyword to positional schemas. */
export const isTuple = (items: Draft7Schema | readonly Draft7Schema[] | undefined): items is readonly Draft7Schema[] =>
  Array.isArray(items)

type JSONValue =
  | null
  | boolean
  | number
  | string
  | readonly JSONValue[]
  | { readonly [key: string]: JSONValue }

type TypeName = 'null' | 'boolean' | 'integer' | 'number' | 'string' | 'array' | 'object'
type NonEmpty<T> = readonly [T, ...T[]]
type SchemaMap = { readonly [key: string]: Draft7Schema }

interface CommonKeywords {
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
  readonly definitions?: SchemaMap
  readonly const?: JSONValue
  readonly enum?: NonEmpty<JSONValue>
  readonly allOf?: NonEmpty<Draft7Schema>
  readonly anyOf?: NonEmpty<Draft7Schema>
  readonly oneOf?: NonEmpty<Draft7Schema>
  readonly not?: Draft7Schema
  readonly if?: Draft7Schema
  readonly then?: Draft7Schema
  readonly else?: Draft7Schema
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

interface ArrayKeywords {
  readonly items?: Draft7Schema | NonEmpty<Draft7Schema>
  readonly additionalItems?: Draft7Schema
  readonly maxItems?: number
  readonly minItems?: number
  readonly uniqueItems?: boolean
  readonly contains?: Draft7Schema
}

interface ObjectKeywords {
  readonly maxProperties?: number
  readonly minProperties?: number
  readonly required?: readonly string[]
  readonly properties?: SchemaMap
  readonly patternProperties?: SchemaMap
  readonly additionalProperties?: Draft7Schema
  readonly dependencies?: { readonly [key: string]: Draft7Schema | readonly string[] }
  readonly propertyNames?: Draft7Schema
}

type SpecificKeywords = NumberKeywords & StringKeywords & ArrayKeywords & ObjectKeywords
type Forbidden<T> = { readonly [K in keyof T]?: never }

type KeywordsFor<T> =
  T extends 'integer' | 'number' ? NumberKeywords :
  T extends 'string' ? StringKeywords :
  T extends 'array' ? ArrayKeywords :
  T extends 'object' ? ObjectKeywords :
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
