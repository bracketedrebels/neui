/** Связывает настройки и схему с конструктором формы. */
export { default } from './core/index.js'
/** Настройки валидатора, журнала и создания рендереров. */
export { validate, logger, fabricate } from './core/index.js'
/** Создаёт модуль из предиката и фабрики рендерера. */
export { module } from './core/index.js'
/** Предикаты узлов и их логические комбинации. */
export { pathEq, pathLike, pathStarts, modelOfType, ofValue, and, or, not } from './core/index.js'
