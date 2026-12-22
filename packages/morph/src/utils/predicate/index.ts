import type { Predicate, Rule, Situation } from '../../core/types.js'

/** Проверяет точное совпадение пути. Пустая строка обозначает корень. */
export const pathEq = <P extends string>(path: P) =>
  Object.assign(({ pathKey }: Situation) => pathKey === path, { paths: [path] as const })

/** Требует выполнения всех предикатов и сохраняет их пути для проверки типов. */
export const and = <F extends Predicate[]>(...tests: F) => combine(tests, true)

/** Проверяет, что хотя бы один предикат выполняется. Сохраняет пути всех правил. */
export const or = <F extends Predicate[]>(...tests: F) => combine(tests, false)

/** Инвертирует результат предиката, сохраняя проверку его путей. */
export const not = <F extends Predicate>(test: F) => {
  const paths = collect([test])
  return Object.assign((s: Situation) => !test(s), { combined: true as const, paths })
}

/** Проверяет строковый путь узла регулярным выражением. */
export const pathLike =
  (regex: RegExp) =>
  ({ pathKey }: Situation) =>
    regex.test(pathKey)

/** Сравнивает начало строкового пути с заданным префиксом. */
export const pathStarts =
  (prefix: string) =>
  ({ pathKey }: Situation) =>
    pathKey.startsWith(prefix)

/** Сравнивает значение узла с expected по строгому равенству. */
export const ofValue =
  (expected: unknown) =>
  ({ value }: Situation) =>
    value === expected

/** Проверяет точное совпадение поля type активной схемы с expected. */
export const modelOfType =
  (expected: string) =>
  ({ model }: Situation) =>
    model.type === expected

type Paths<F> = F extends { paths: readonly (infer P)[] } ? P : never
const collect = <F extends Predicate[]>(tests: F) =>
  tests.flatMap(test => (test as Partial<Rule<string>>).paths ?? []) as Paths<F[number]>[]

function combine<F extends Predicate[]>(tests: F, all: boolean) {
  return Object.assign((s: Situation) => (all ? tests.every(test => test(s)) : tests.some(test => test(s))), {
    combined: true as const,
    paths: collect(tests),
  })
}
