import type { Draft7Schema } from './schema.js'

/**
 * Infers the TypeScript shape of data accepted by a literal schema.
 * @typeParam S - The Draft-07 schema describing the data.
 */
export type Satisfies<S extends Draft7Schema> = Draft7Schema extends S ? unknown : Infer<S, S>

type Infer<S, Root, Seen extends string = never> =
  S extends false ? never :
  S extends true ? unknown :
  S extends object ? InferObjectSchema<S, ReferenceRoot<S, Root>, Seen> :
  unknown

// A nested $id may change the base URI. Stop following document pointers
// there instead of interpreting them against the wrong resource.
type ReferenceRoot<S, Root> = S extends { readonly $id: string }
  ? [Root] extends [S] ? Root : unknown
  : Root

type InferObjectSchema<S, Root, Seen extends string> =
  S extends { readonly $ref: infer Ref extends string } ? ResolveRef<Ref, Root, Seen> : (
    DeclaredType<S, Root, Seen>
    & (S extends { readonly const: infer V } ? Mutable<V> : unknown)
    & (S extends { readonly enum: readonly (infer V)[] } ? Mutable<V> : unknown)
    & (S extends { readonly allOf: infer Branches extends readonly unknown[] } ? AllOf<Branches, Root, Seen> : unknown)
    & (S extends { readonly anyOf: readonly (infer Branch)[] } ? Infer<Branch, Root, Seen> : unknown)
    & (S extends { readonly oneOf: readonly (infer Branch)[] } ? Infer<Branch, Root, Seen> : unknown)
    & Conditional<S, Root, Seen>
    & (S extends { readonly not: true } ? never : unknown)
  )

type Mutable<V> = V extends object ? { -readonly [K in keyof V]: Mutable<V[K]> } : V

type DeclaredType<S, Root, Seen extends string> =
  S extends { readonly type: infer T }
    ? InferType<T extends readonly unknown[] ? T[number] : T, S, Root, Seen>
    : unknown

type InferType<T, S, Root, Seen extends string> =
  T extends 'null' ? null :
  T extends 'boolean' ? boolean :
  T extends 'integer' | 'number' ? number :
  T extends 'string' ? string :
  T extends 'array' ? InferArray<S, Root, Seen> :
  T extends 'object' ? InferObject<S, Root, Seen> :
  unknown

type AllOf<Branches extends readonly unknown[], Root, Seen extends string> =
  Branches extends readonly [infer Head, ...infer Tail]
    ? Infer<Head, Root, Seen> & AllOf<Tail, Root, Seen>
    : unknown

type Keyword<S, K extends PropertyKey, Fallback = true> = K extends keyof S ? S[K] : Fallback

type Conditional<S, Root, Seen extends string> =
  S extends { readonly if: infer Condition }
    ? Condition extends true ? Infer<Keyword<S, 'then'>, Root, Seen>
      : Condition extends false ? Infer<Keyword<S, 'else'>, Root, Seen>
      : (Infer<Condition, Root, Seen> & Infer<Keyword<S, 'then'>, Root, Seen>)
        | Infer<Keyword<S, 'else'>, Root, Seen>
    : unknown

type Properties<S> = Keyword<S, 'properties', Record<never, never>>
type RequiredKeys<S> = S extends { readonly required: readonly (infer K extends string)[] }
  ? string extends K ? never : K
  : never
type ExtraValue<S, Root, Seen extends string> =
  S extends { readonly patternProperties: infer Patterns }
    ? keyof Patterns extends never ? Infer<Keyword<S, 'additionalProperties'>, Root, Seen> : unknown
    : Infer<Keyword<S, 'additionalProperties'>, Root, Seen>

type PropertyValue<S, K, Root, Seen extends string> =
  K extends keyof Properties<S> ? Infer<Properties<S>[K], Root, Seen> : ExtraValue<S, Root, Seen>

type InferObject<S, Root, Seen extends string, Keys = keyof Properties<S> | RequiredKeys<S>> =
  & { [K in Extract<Keys, RequiredKeys<S>>]-?: PropertyValue<S, K, Root, Seen> }
  & { [K in Exclude<Extract<Keys, string>, RequiredKeys<S>>]?: PropertyValue<S, K, Root, Seen> }
  & ([ExtraValue<S, Root, Seen>] extends [never]
    ? [Keys] extends [never] ? Record<string, never> : unknown
    // An index signature also covers the declared properties.
    : Record<string, ExtraValue<S, Root, Seen> | PropertyValue<S, Keys, Root, Seen>>)

type InferArray<S, Root, Seen extends string> =
  Keyword<S, 'items'> extends infer Items
    ? Items extends readonly unknown[]
      ? ArrayOf<Items, Infer<Keyword<S, 'additionalItems'>, Root, Seen>, S, Root, Seen>
      : ArrayOf<[], Infer<Items, Root, Seen>, S, Root, Seen>
    : never

// Bound the number of tuple elements synthesized from length keywords.
type SmallLength = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16
type Minimum<S> = Keyword<S, 'minItems', 0> extends SmallLength ? Keyword<S, 'minItems', 0> : 0
// A union-valued maximum is widened rather than stopping at its smallest member.
type Maximum<S, N = Keyword<S, 'maxItems', never>, Entire = N> =
  N extends SmallLength ? [Entire] extends [N] ? N : never : never

type ArrayOf<
  Items extends readonly unknown[], Rest, S, Root, Seen extends string,
  Prefix extends unknown[] = [], PastMinimum extends boolean = false,
  CanStop extends boolean = PastMinimum extends true ? true : Prefix['length'] extends Minimum<S> ? true : false,
> =
  Prefix['length'] extends Maximum<S> ? (CanStop extends true ? Prefix : never) :
  Items extends readonly [infer Head, ...infer Tail]
    ? (CanStop extends true ? Prefix : never)
      | AppendItem<Infer<Head, Root, Seen>, Tail, Rest, S, Root, Seen, Prefix, CanStop>
    : Items extends readonly []
      ? [Rest] extends [never] ? (CanStop extends true ? Prefix : never)
        : CanStop extends true
          ? [Maximum<S>] extends [never] ? [...Prefix, ...Rest[]]
            : Prefix | AppendItem<Rest, [], Rest, S, Root, Seen, Prefix, CanStop>
          : AppendItem<Rest, [], Rest, S, Root, Seen, Prefix, CanStop>
      : [...Prefix, ...(Infer<Items[number], Root, Seen> | Rest)[]]

type AppendItem<
  Item, Tail extends readonly unknown[], Rest, S, Root, Seen extends string,
  Prefix extends unknown[], CanStop extends boolean,
> = [Item] extends [never] ? never : ArrayOf<Tail, Rest, S, Root, Seen, [...Prefix, Item], CanStop>

type ResolveRef<Ref extends string, Root, Seen extends string> =
  Ref extends Seen | `#${string}%${string}` ? unknown :
  Ref extends '#' ? Infer<Root, Root, Seen | Ref> :
  Ref extends `#/${infer Path}` ? Infer<Pointer<Root, Path>, Root, Seen | Ref> :
  unknown

type Pointer<T, Path extends string> =
  Path extends `${infer Key}/${infer Tail}` ? Pointer<Lookup<T, Unescape<Key>>, Tail> : Lookup<T, Unescape<Path>>

type Lookup<T, K extends string> = K extends keyof T ? T[K] : unknown

type Unescape<S extends string> =
  S extends `${infer Head}~${infer Escape}`
    ? Escape extends `0${infer Tail}` ? `${Head}~${Unescape<Tail>}`
      : Escape extends `1${infer Tail}` ? `${Head}/${Unescape<Tail>}`
      : S
    : S
