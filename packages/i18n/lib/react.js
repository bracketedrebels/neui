import ts from 'typescript'
import { fail } from './project.js'

function declaration(expr, checker) {
  return checker.getSymbolAtLocation(expr)?.declarations?.[0]
}

function hookCall(expr, checker) {
  if (!expr || !ts.isCallExpression(expr)) return
  const callee = expr.expression
  if (ts.isIdentifier(callee)) {
    const decl = declaration(callee, checker)
    if (decl && ts.isImportSpecifier(decl) && (decl.propertyName ?? decl.name).text === 'useTranslation' &&
      decl.parent.parent.parent.moduleSpecifier.text === 'react-i18next') return expr
  } else if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'useTranslation') {
    const decl = declaration(callee.expression, checker)
    if (decl && ts.isNamespaceImport(decl) && decl.parent.parent.moduleSpecifier.text === 'react-i18next') return expr
  }
}

function translatorHook(callee, checker) {
  if (ts.isPropertyAccessExpression(callee) && callee.name.text === 't') {
    const receiver = callee.expression
    if (ts.isCallExpression(receiver)) return hookCall(receiver, checker)
    const decl = declaration(receiver, checker)
    if (decl && ts.isVariableDeclaration(decl) && decl.parent.flags & ts.NodeFlags.Const) return hookCall(decl.initializer, checker)
  }
  if (!ts.isIdentifier(callee)) return
  const decl = declaration(callee, checker)
  if (!decl || !ts.isBindingElement(decl) || decl.dotDotDotToken || decl.initializer) return
  const pattern = decl.parent
  const variable = pattern.parent
  if (!ts.isVariableDeclaration(variable) || !(variable.parent.flags & ts.NodeFlags.Const)) return
  const isTranslator = ts.isObjectBindingPattern(pattern)
    ? (decl.propertyName ?? decl.name).text === 't'
    : pattern.elements[0] === decl
  if (!isTranslator) return
  return hookCall(variable.initializer, checker)
}

function literal(node, description) {
  if (!ts.isStringLiteralLike(node)) fail(node, `Expected a static ${description}.`)
  return node.text
}

// A variable or spread containing only ICU arguments cannot redirect the catalog entry.
function onlyArguments(node, checker, names) {
  const type = checker.getTypeAtLocation(node)
  const alternatives = type.isUnion() ? type.types : [type]
  return alternatives.every(part => (part.flags & ts.TypeFlags.Object) &&
    !checker.getIndexTypeOfType(part, ts.IndexKind.String) &&
    !names.some(name => checker.getPropertyOfType(part, name)))
}

function options(node, names, checker) {
  const result = {}
  if (!node) return result
  const routing = [...names, 'nsSeparator', 'keySeparator']
  if (!ts.isObjectLiteralExpression(node)) {
    if (onlyArguments(node, checker, routing)) return result
    fail(node, 'Expected inline translation options to resolve the catalog key.')
  }
  for (const prop of node.properties) {
    if (ts.isSpreadAssignment(prop) && onlyArguments(prop.expression, checker, routing)) continue
    if (!prop.name || ts.isComputedPropertyName(prop.name)) fail(prop, 'Cannot resolve spread or computed translation options.')
    const name = prop.name.text
    if (name === 'nsSeparator' || name === 'keySeparator') fail(prop, 'Set catalog separators in the shared configuration.')
    if (!names.includes(name)) continue
    if (!ts.isPropertyAssignment(prop)) fail(prop, `Expected a static ${name}.`)
    result[name] = literal(prop.initializer, name)
  }
  return result
}

export function reactKey(call, checker, config) {
  const [key, second, third] = call.arguments
  if (!key || !ts.isStringLiteralLike(key)) return
  const hook = translatorHook(call.expression, checker)
  if (!hook) return
  const [ns, hookOptions] = hook.arguments
  const firstNS = ns && ts.isArrayLiteralExpression(ns) ? ns.elements[0] : ns
  const defaultValue = second && ts.isStringLiteralLike(second) ? second.text : undefined
  const props = options(defaultValue === undefined ? second : third, ['ns', 'keyPrefix', 'defaultValue'], checker)
  const prefix = props.keyPrefix ?? options(hookOptions, ['keyPrefix'], checker).keyPrefix
  const hasNamespace = firstNS && !(ts.isIdentifier(firstNS) && firstNS.text === 'undefined')
  return {
    key: key.text,
    prefix,
    ns: props.ns ?? (hasNamespace ? literal(firstNS, 'hook namespace') : config.defaultNS),
    value: props.defaultValue ?? defaultValue,
  }
}
