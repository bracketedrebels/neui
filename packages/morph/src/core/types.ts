import type { ReactNode } from 'react'
import type { Draft7Schema as Schema, Satisfies, Validator as SchemaValidator } from '@neui-tools/json-schema'
import type { Either } from 'fp-ts/lib/Either.js'

/** Путь от корня формы. Пустой массив обозначает сам корень. */
export type Path = (string | number)[]

/** Путь к узлу с ошибкой и сообщение валидатора. */
export type Error = [path: Path, message: string]

/** Результат изменения. Left содержит ошибки, Right — предложенное значение. */
export type Change<V> = Either<Error[], V>

/** Принимает схему и возвращает проверку значения. Пустой список ошибок означает успех. */
export type Validator = SchemaValidator<Error[]>

/** Данные текущего узла, включая корневую схему и значение формы. */
export type Situation = {
  errors: Error[]
  path: Path
  pathKey: string
  model: Exclude<Schema, boolean>
  rootModel: Schema
  rootValue: unknown
  value: unknown
}

/** Объединение допустимых ситуаций модели. Поле pathKey связывает путь с типами model и value. */
export type Situations<Model> = Pick<Situation, 'errors'> & {
  rootModel: Model
  rootValue: Model extends Schema ? Satisfies<Model> : unknown
} & Nodes<Model>

/** Проверяет, применим ли модуль к текущей ситуации. */
export type Predicate<State extends Situation = Situation> = (state: State) => boolean

/** Предикат с литеральными путями для проверки их существования в модели. */
export type Rule<Key extends string> = Predicate & { readonly paths: readonly Key[] }

/** Предикат для State, сохраняющий тип совпавшей ситуации Match для рендерера. */
export type Bound<State, Match extends State = State> = ((state: State) => boolean) & { readonly match?: Match }

/** Привязывает правило к модели. Точный путь сужает ситуацию, составное правило проверяет пути. */
export type Bind<State> = {
  <Key extends Keys<State>>(rule: Rule<Key> & { combined?: never }): Bound<State, Extract<State, { pathKey: Key }>>
  <Key extends Keys<State>>(rule: Rule<Key> & { combined: true }): Bound<State>
  (test: ((state: State) => boolean) & { paths?: never }): Bound<State>
}

/**
 * Данные одного вызова рендерера.
 * @typeParam Scope - Ситуация, отобранная предикатом.
 */
export type RendererProps<Scope extends Input = Situation> = Scope & {
  /** @param change - Right предлагает значение для проверки, Left передаёт готовые ошибки. */
  onChange: (change: Change<Scope['value']>) => void
}

/**
 * React-компонент для ситуации, отобранной предикатом.
 * @param props - Ситуация и обработчик изменения значения.
 */
export type Renderer<Scope extends Input = Situation> = (props: RendererProps<Scope>) => ReactNode

/** Полный вход продолжения. Путь pathKey выводится из path. */
export type Input = Omit<Situation, 'model' | 'pathKey'> & { model: Schema }

/** Статические компоненты обхода и сервисы конфигурации формы. */
export type Controls = Services & {
  /** Продолжает цепочку с переданными данными и обработчиком изменений. */
  Next: Continuation
  /** Начинает цепочку заново и проверяет изменения по переданной схеме. */
  Restart: Continuation
}

/**
 * Создаёт компонент для конфигурации формы.
 * @param controls - Компоненты Next и Restart, валидатор и логгер.
 */
export type RendererFactory<Scope extends Situation = Situation> = (controls: Controls) => Renderer<Scope>

/**
 * Создаёт функцию записи в журнал.
 * @param names - Сегменты имени источника сообщений.
 * @returns Функция, принимающая произвольные аргументы одной записи.
 */
export type Logger = (...names: string[]) => (...args: unknown[]) => void
/** Сервисы, общие для всех модулей конфигурации. */
export type Services = { validate: Validator; logger: Logger }

type Continuation = <Value>(props: RendererProps<Input & { value: Value }>) => ReactNode

type Join<Prefix extends string, Key extends string> = Prefix extends '' ? Key : `${Prefix}.${Key}`
type Fork = 'oneOf' | 'anyOf' | 'allOf' | 'then' | 'else'
type Branches<Model> = {
  [Key in keyof Model & Fork]: Model[Key] extends readonly (infer Branch)[] ? Branch : Model[Key]
}[keyof Model & Fork]

type Node<Model, Key extends string, Parts extends string[]> = {
  pathKey: Key
  path: Parts
  model: Model extends true ? {} : Model
  value: Model extends Schema ? Satisfies<Model> : unknown
}

type Children<Props, Prefix extends string, Parts extends string[]> = {
  [Key in keyof Props & string]: Nodes<Props[Key], Join<Prefix, Key>, [...Parts, Key]>
}[keyof Props & string]

// Branches share their parent's path. Only object properties consume a segment.
type Nodes<Model, Key extends string = '', Parts extends string[] = []> = Schema extends Model
  ? Situation
  : Model extends false
    ? never
    :
        | Node<Model, Key, Parts>
        | (Model extends { properties: infer Props } ? Children<Props, Key, Parts> : never)
        | (Model extends object ? Nodes<Branches<Model>, Key, Parts> : never)

type Keys<State> = State extends { pathKey: infer Key extends string } ? Key : never
