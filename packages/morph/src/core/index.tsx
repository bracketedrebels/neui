import { constNull, identity } from 'fp-ts/lib/function.js'
import { chain, left, right } from 'fp-ts/lib/Either.js'
import { standardValidator } from '../utils/validator/index.js'

import type { Module } from './module.js'
import type { ReactNode } from 'react'
import type { Draft7Schema as Schema, Satisfies } from '@neui-tools/json-schema'
import type {
  Bind,
  Change,
  Controls,
  Error,
  Logger,
  Renderer,
  RendererFactory,
  RendererProps,
  Input,
  Services,
  Situation,
  Situations,
  Validator,
} from './types.js'

/** Конструкторы и комбинаторы предикатов для модулей формы. */
export { and, or, not, pathEq, pathLike, pathStarts, ofValue, modelOfType } from '../utils/predicate/index.js'

/**
 * Настраивает формы и связывает пайплайн с конкретной JSON-схемой.
 * @param settings - Преобразования настроек слева направо. Последнее значение одноимённой настройки имеет приоритет.
 * @returns Функция привязки схемы, возвращающая predicate, configure и общий валидатор validate.
 *
 * @example
 * ```tsx
 * const { predicate, configure } = morph()({
 *   type: 'number',
 *   minimum: 0,
 * })
 * const isRoot = predicate(pathEq(''))
 * const Form = configure(module(isRoot)(() => ({ value }) => <span>{value}</span>))
 * ```
 */
export default function morph(...settings: Setting[]): <const Model extends Schema>(model: Model) => Builder<Model>
export default function morph(...settings: Setting[]): unknown {
  const services = settings.reduce<Settings>((current, apply) => apply(current), defaults())
  return compose(services)
}

/**
 * Задаёт проверку значений при обработке изменений и во внешних операциях со схемами.
 * @param validate - Принимает схему и возвращает проверку значения. Пустой массив означает успех.
 * @returns Преобразование настроек для первого вызова morph.
 */
export const validate = (validate: Validator) => (settings: Settings) => ({ ...settings, validate })

/**
 * Подключает журналирование для фабрик модулей.
 * @param logger - Создаёт функцию записи по имени источника. По умолчанию записи игнорируются.
 * @returns Преобразование настроек для morph.
 */
export const logger = (logger: Logger) => (settings: Settings) => ({ ...settings, logger })

/**
 * Настраивает создание обработчиков.
 * @param fabricate - Принимает фабрику и её статические параметры. По умолчанию вызывает factory(services).
 * @returns Преобразование настроек для morph.
 */
export const fabricate = (fabricate: Settings['fabricate']) => (settings: Settings) => ({ ...settings, fabricate })

/** Создаёт модуль в два вызова: module(test)(factory). */
export { bind as module } from './module.js'

/** Привязывает предикаты и конфигураторы к типу корневой схемы Model. */
type Builder<Model extends Schema> = {
  /** Принимает функцию от ситуации или правило пути. Проверяет путь на уровне типов и сохраняет функцию во время выполнения. */
  predicate: Bind<Situations<Model>>
  /** Общий валидатор для любой схемы, в том числе для traversal(validate). */
  validate: Validator
  /** Принимает модули для JSX. Если цепочка исчерпана, результат узла равен null. */
  configure: Configure<Situations<Model>, Satisfies<Model>>
}

type Settings = Services & {
  /**
   * Создаёт обработчик при сборке конфигурации формы.
   * @param factory - Фабрика обработчика.
   * @param services - Валидатор, логгер и продолжения для фабрики.
   * @returns Обработчик, который будет использоваться при обходе.
   */
  fabricate: (factory: RendererFactory, services: Controls) => Renderer
}
/** @param current - Настройки после применения всех предыдущих преобразований. */
type Setting = (current: Settings) => Settings

type FormProps<Value> = {
  /** Текущее значение всей формы, которое хранит вызывающий компонент. */
  value: Value
  /** Ошибки с путями от корня. По умолчанию список пуст. */
  errors?: Error[]
  /** @param change - Right содержит проверенное корневое значение, Left содержит ошибки. */
  onChange: (change: Change<Value>) => void
}
/**
 * Собирает форму для выбранной схемы.
 * @param modules - Модули в порядке обработки. Декораторы ставятся перед терминальными рендерерами.
 * @returns Компонент управляемой формы.
 */
type Configure<Scope, Value> = (...modules: Module<Scope & Situation>[]) => (props: FormProps<Value>) => ReactNode

/**
 * Привязывает проверку к значению и пути узла. Готовые ошибки проходят без повторной валидации.
 */
const commit =
  (check: ReturnType<Validator>) =>
  ({ path, value: previous, onChange }: RendererProps<Input>) => {
    const locate = ([relative, message]: Error) => [[...path, ...relative], message] satisfies Error
    const verify = chain((candidate: unknown) => {
      const value = share(previous, candidate)
      const issues = check(value)
      return issues.length ? left(issues.map(locate)) : right(value)
    })

    return (change: Change<unknown>) => onChange(verify(change))
  }

const normalize = (model: Schema) => (typeof model === 'boolean' ? {} : model)

// A heterogeneous pipeline erases the input value type after the caller has paired it with onChange.
const prepare = <Value,>(props: RendererProps<Input & { value: Value }>) =>
  ({
    ...props,
    model: normalize(props.model),
    pathKey: props.path.join('.'),
  }) as RendererProps

const compose = ({ fabricate, logger, validate }: Settings) => {
  /** @param rootModel - Схема корня для всех конфигураций формы. */
  return (rootModel: Schema) => {
    const bindChange = commit(validate(rootModel))
    const root = { rootModel, model: normalize(rootModel), pathKey: '' }

    const configure = (...modules: Module[]) => {
      // React owns the recursive component boundary, including the first step of the chain.
      const Restart: Controls['Restart'] = props => {
        const node = prepare(props)
        return <Visit {...node} onChange={commit(validate(props.model))(node)} />
      }
      const instantiate: Parameters<Module>[0] = (factory, Continue) =>
        fabricate(factory, {
          Next: props => <Continue {...prepare(props)} />,
          Restart,
          validate,
          logger,
        })

      const Visit = modules.reduceRight<Renderer>((Continue, install) => install(instantiate)(Continue), constNull)

      return function Form({ value, errors = [], onChange }: FormProps<unknown>) {
        const props = { ...root, rootValue: value, path: [], errors, value, onChange }
        return <Visit {...props} onChange={bindChange(props)} />
      }
    }

    return { configure, predicate: identity, validate }
  }
}

/** Создаёт настройки экземпляра формы с валидатором Ajv, пустым логгером и прямым вызовом фабрики. */
const defaults = () =>
  ({
    validate: standardValidator(),
    logger: () => () => {},
    fabricate: (factory, services) => factory(services),
  }) satisfies Settings

/**
 * Сохраняет ссылки на структурно неизменившиеся части JSON-дерева.
 * @param previous - Предыдущее значение узла.
 * @param next - Предложенное значение узла.
 * @returns Исходная ссылка при полном совпадении или значение с переиспользованными поддеревьями.
 */
function share(previous: unknown, next: unknown): unknown {
  if (Object.is(previous, next)) return previous
  if (
    !previous ||
    !next ||
    typeof previous !== 'object' ||
    typeof next !== 'object' ||
    Array.isArray(previous) !== Array.isArray(next)
  )
    return next
  const old = previous as Record<string, unknown>
  const entries = Object.entries(next).map(([key, value]) => [key, share(old[key], value)] as const)
  if (
    entries.length === Object.keys(old).length &&
    entries.every(([key, value]) => Object.prototype.hasOwnProperty.call(old, key) && Object.is(value, old[key]))
  )
    return previous
  if (entries.every(([key, value]) => Object.is(value, (next as Record<string, unknown>)[key]))) return next
  return Array.isArray(next) ? entries.map(([, value]) => value) : Object.fromEntries(entries)
}
