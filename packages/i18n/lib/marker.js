import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parse } from '@formatjs/icu-messageformat-parser'

const markerFile = realpathSync(fileURLToPath(new URL('../marker.d.ts', import.meta.url)))

// The editor supplies its own TypeScript instance and already-resolved symbols.
export function isGlobalMarker(ts, checker, tag, symbol) {
  const global = symbol?.declarations?.some(decl => {
    if (!ts.isVariableDeclaration(decl)) return false
    const scope = decl.parent.parent.parent
    if (ts.isSourceFile(scope)) return scope.isDeclarationFile && !ts.isExternalModule(scope)
    return ts.isModuleBlock(scope) && Boolean(scope.parent.flags & ts.NodeFlags.GlobalAugmentation)
  })
  if (!global) return false
  const type = checker.getTypeOfSymbolAtLocation(symbol, tag)
  return type.symbol?.declarations?.some(decl => decl.name?.text === 'TranslationMarker' &&
    ts.sys.realpath(decl.getSourceFile().fileName) === markerFile)
}

export function markerProblem(ts, template) {
  const start = template.getStart()
  const span = { start, length: template.end - start }
  if (!ts.isNoSubstitutionTemplateLiteral(template)) {
    return { ...span, message: 'Use an ICU argument such as {name} in a static marker. JavaScript substitutions are dynamic.' }
  }
  if (template.templateFlags & ts.TokenFlags.ContainsInvalidEscape) return { ...span, message: 'Invalid template escape.' }
  try {
    parse(template.text, { requiresOtherClause: true, ignoreTag: true })
  } catch (error) {
    if (!(error instanceof SyntaxError) || !error.location) throw error
    const message = error.message === 'MISSING_OTHER_CLAUSE' ? 'Add an other {...} branch.' : error.message
    // FormatJS reports UTF-16 offsets in the cooked string. An escape or CRLF can change the source offsets.
    if (template.getText().slice(1, -1) === template.text) {
      span.start = start + 1 + error.location.start.offset
      span.length = Math.max(1, error.location.end.offset - error.location.start.offset)
    }
    return { ...span, message: `Invalid ICU MessageFormat: ${message}` }
  }
}
