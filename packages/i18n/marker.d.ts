export interface TranslationMarker {
  /** Static ICU MessageFormat. Use {name} for arguments and include other in every plural/select.
   * @example tr`{count, plural, one {# file} other {# files}}`
   */
  (parts: TemplateStringsArray): string
}
