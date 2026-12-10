import type {} from '@neui-tools/i18n/globals'
import type { TranslationMarker } from '@neui-tools/i18n'
import neuiI18n from '@neui-tools/i18n/vite'

declare const loc: TranslationMarker
const keys: string[] = [tr`Save`, loc`Cancel`]
// @ts-expect-error Substitutions cannot produce a static catalog entry.
tr`Hello ${keys[0]}`
neuiI18n('neui-i18n.json')
