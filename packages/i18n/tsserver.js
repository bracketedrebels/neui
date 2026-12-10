import { isGlobalMarker, markerProblem } from './lib/marker.js'

const patterns = {
  'ICU argument': '{name}',
  'ICU plural': '{count, plural, one {# item} other {# items}}',
  'ICU select': '{role, select, admin {Administrator} other {User}}',
  'ICU selectordinal': '{rank, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}',
}

function init({ typescript: ts }) {
  function marked(node, checker) {
    return ts.isTaggedTemplateExpression(node) && ts.isIdentifier(node.tag) &&
      isGlobalMarker(ts, checker, node.tag, checker.getSymbolAtLocation(node.tag))
  }
  return {
    create({ languageService: service }) {
      return {
        ...service,
        getSemanticDiagnostics(fileName) {
          const diagnostics = service.getSemanticDiagnostics(fileName)
          const program = service.getProgram()
          const source = program?.getSourceFile(fileName)
          if (!source || source.isDeclarationFile) return diagnostics
          const checker = program.getTypeChecker()
          const extra = []
          function visit(node) {
            if (marked(node, checker)) {
              const problem = markerProblem(ts, node.template)
              if (problem) extra.push({ file: source, start: problem.start, length: problem.length,
                category: ts.DiagnosticCategory.Error, code: 98001, source: 'neui-i18n', messageText: problem.message })
            }
            ts.forEachChild(node, visit)
          }
          visit(source)
          return diagnostics.concat(extra)
        },
        getCompletionsAtPosition(fileName, position, ...options) {
          const base = service.getCompletionsAtPosition(fileName, position, ...options)
          const program = service.getProgram()
          const source = program?.getSourceFile(fileName)
          if (!source) return base
          const token = ts.getTokenAtPosition(source, position)
          if (!ts.isNoSubstitutionTemplateLiteral(token) || position <= token.getStart() || position >= token.end ||
            !marked(token.parent, program.getTypeChecker())) return base
          const entries = Object.entries(patterns).map(([name, insertText]) => ({ name, insertText,
            kind: ts.ScriptElementKind.string, sortText: '0', replacementSpan: { start: position, length: 0 } }))
          return { isGlobalCompletion: false, isMemberCompletion: false, isNewIdentifierLocation: false,
            ...base, entries: [...(base?.entries ?? []), ...entries] }
        },
      }
    },
  }
}

// tsserver loads a CommonJS factory. Node 24 supports this export from an ES module.
export { init as 'module.exports' }
