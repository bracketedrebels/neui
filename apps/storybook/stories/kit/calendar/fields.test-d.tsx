import { expectTypeOf } from 'vitest'
import { CalendarField, CalendarRangeField } from './fields.js'
import { calendarDraft, calendarRangeValue, calendarValue } from '@neui-tools/kit'
import type { CalendarDraft, CalendarRangeDraft } from '@neui-tools/kit'

const draft = calendarDraft('2024-02-29')
const range = { start: draft, end: {} }
expectTypeOf(calendarValue(draft)).toEqualTypeOf<string | null>()
expectTypeOf(calendarRangeValue(range)).toEqualTypeOf<{ start: string; end: string } | null>()
const date = <CalendarField label="Date" name="date" draft={draft}
  onChange={next => expectTypeOf(next).toEqualTypeOf<CalendarDraft>()} />
const dates = <CalendarRangeField label="Period" name="period" draft={range}
  onChange={next => expectTypeOf(next).toEqualTypeOf<CalendarRangeDraft>()} />
// @ts-expect-error The input keeps incomplete digits as text.
calendarValue({ year: 2024 })
// @ts-expect-error A range keeps both editable boundaries, even when the end is blank.
calendarRangeValue({ start: draft })
// @ts-expect-error A single-date callback cannot consume a range draft.
const invalid = <CalendarRangeField label="Period" name="period" draft={range} onChange={calendarValue} />
void [date, dates, invalid]
