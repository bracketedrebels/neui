import { UTCDateMini } from '@date-fns/utc'
import { addDays, addMonths, format, getDaysInMonth, isWithinInterval, startOfWeek } from 'date-fns'
import type { Locale } from 'date-fns'

/** An independently editable Gregorian field. */
export type CalendarPart = 'year' | 'month' | 'day'
/** Digits are kept as entered, including incomplete or invalid segments. */
export type CalendarDraft = Partial<Record<CalendarPart, string>>
/** One end of an inclusive interval. */
export type RangeEndpoint = 'start' | 'end'
/** Both drafts remain editable even when only one date is complete. */
export type CalendarRangeDraft = Record<RangeEndpoint, CalendarDraft>

/** The two boundary drafts and the end currently being edited. */
export interface CalendarRangeContext { draft: CalendarRangeDraft; endpoint: RangeEndpoint }

/** A selectable value and its display, accessibility, and range metadata. */
export interface CalendarCell {
  value: number
  label: string
  accessibleLabel: string
  selected: boolean
  today: boolean
  inRange?: boolean
  rangeStart?: boolean
  rangeEnd?: boolean
  bandStart?: boolean
  bandEnd?: boolean
  disabled?: boolean
  column?: number
}
/** Number of years in a full page of the five-column year grid. */
export const yearsPerPage = 35
/** Find the first year on the page containing a civil year. */
export function yearPage(year: number) {
  return 1 + Math.floor((year - 1) / yearsPerPage) * yearsPerPage
}

/** Civil arithmetic must enumerate even dates skipped by a local clock change. */
export function monthStart(year: number, month: number) {
  const date = new UTCDateMini(2000, 0, 1, 12)
  date.setFullYear(year, month - 1, 1)
  return date
}

/** Read a fixed-width segment in isolation, independent of month length. */
export function partNumber(draft: CalendarDraft, part: CalendarPart) {
  const raw = draft[part] ?? ''
  if (!(part === 'year' ? /^\d{4}$/ : /^\d{2}$/).test(raw)) return undefined
  const max = part === 'year' ? 9999 : part === 'month' ? 12 : 31
  const value = Number(raw)
  return value >= 1 && value <= max ? value : undefined
}

/** Find the largest possible day, permitting leap days while the year is unknown. */
export function daysInDraft(draft: CalendarDraft) {
  const month = partNumber(draft, 'month')
  return month ? getDaysInMonth(monthStart(partNumber(draft, 'year') ?? 2000, month)) : 31
}

/** Return YYYY-MM-DD only when every segment forms a real Gregorian date. */
export function calendarValue(draft: CalendarDraft): string | null {
  const day = partNumber(draft, 'day')
  return day && day <= daysInDraft(draft) && partNumber(draft, 'month') && partNumber(draft, 'year')
    ? [draft.year, draft.month, draft.day].join('-') : null
}

/** Parse a complete ISO civil date. An empty or malformed value starts a blank draft. */
export function calendarDraft(iso: unknown): CalendarDraft {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return {}
  const [year, month, day] = iso.split('-')
  const draft = { year, month, day }
  return calendarValue(draft) ? draft : {}
}

/** Return two ordered ISO dates or null for a partial, invalid, or reversed interval. */
export function calendarRangeValue(range: CalendarRangeDraft) {
  const start = calendarValue(range.start), end = calendarValue(range.end)
  return start && end && start <= end ? { start, end } : null
}

/** Place the assistant at the draft month, using a local reference for missing parts. */
export function initialView(draft: CalendarDraft, today: Date) {
  return monthStart(partNumber(draft, 'year') ?? today.getFullYear(), partNumber(draft, 'month') ?? today.getMonth() + 1)
}

/** Step one page and return null beyond civil years 0001 to 9999. */
export function pageView(view: Date, part: CalendarPart, direction: -1 | 1) {
  const year = view.getFullYear()
  if (part === 'year') {
    const start = yearPage(year) + direction * yearsPerPage
    return start >= 1 && start <= 9999 ? monthStart(start, view.getMonth() + 1) : null
  }
  const next = addMonths(view, direction * (part === 'month' ? 12 : 1))
  return next.getFullYear() >= 1 && next.getFullYear() <= 9999 ? next : null
}

/** Apply a segment, optionally inheriting the containing month or year from a grid. */
export function selectPart(draft: CalendarDraft, part: CalendarPart, value: number, view?: Date): CalendarDraft {
  const next = { ...draft }
  if (view && part !== 'year') next.year = pad(view.getFullYear(), 4)
  if (view && part === 'day') next.month = pad(view.getMonth() + 1)
  next[part] = pad(value, part === 'year' ? 4 : 2)
  if (part !== 'day' && Number(next.day) > daysInDraft(next)) delete next.day
  return next
}

/** Build one localized grid, including inclusive range edges and inaccessible cells. */
export function calendarGrid(part: CalendarPart, dateInView: Date, draft: CalendarDraft, locale: Locale, today: Date,
  range?: CalendarRangeContext) {
  const year = dateInView.getFullYear(), month = dateInView.getMonth() + 1
  const view = monthStart(year, month)
  const first = part === 'year' ? yearPage(year) : 1
  const end = part === 'year' ? Math.min(first + yearsPerPage - 1, 9999) : part === 'month' ? 12 : getDaysInMonth(view)
  const firstDay = startOfWeek(view, { locale })
  const offset = (view.getDay() - firstDay.getDay() + 7) % 7
  const selected = (part === 'year' || draft.year === pad(year, 4)) && (part !== 'day' || draft.month === pad(month))
    ? partNumber(draft, part) : undefined
  const number = new Intl.NumberFormat(locale.code, { useGrouping: false, minimumIntegerDigits: part === 'year' ? 4 : 1 })
  const start = range && civilDate(range.draft.start), endDate = range && civilDate(range.draft.end)
  const interval = start && endDate && start <= endDate ? { start, end: endDate } : null
  const cells: CalendarCell[] = Array.from({ length: end - first + 1 }, (_, i) => {
    const value = first + i
    const date = part === 'month' ? monthStart(year, value) : part === 'day' ? addDays(view, i) : view
    const label = part === 'month' ? format(date, 'LLLL', { locale }) : number.format(value)
    let rangeState: Partial<CalendarCell> | undefined
    if (range && part !== 'day') {
      const bound = range.endpoint === 'end' ? start : endDate
      if (bound) {
        const candidate = part === 'year' ? value : year * 12 + value
        const limit = part === 'year' ? bound.getFullYear() : bound.getFullYear() * 12 + bound.getMonth() + 1
        rangeState = { disabled: range.endpoint === 'end' ? candidate < limit : candidate > limit }
      }
    }
    if (range && part === 'day') {
      const rangeStart = !!start && +date === +start, rangeEnd = !!endDate && +date === +endDate
      const inRange = !!interval && isWithinInterval(date, interval)
      const column = (offset + i) % 7
      rangeState = { rangeStart, rangeEnd, inRange,
        bandStart: inRange && (rangeStart || i === 0 || column === 0),
        bandEnd: inRange && (rangeEnd || value === end || column === 6),
        disabled: range.endpoint === 'end' ? !!start && date < start : !!endDate && date > endDate }
    }
    return { ...rangeState, value, label, selected: selected === value, today: part === 'day' && year === today.getFullYear() && month === today.getMonth() + 1 && value === today.getDate(),
      accessibleLabel: part === 'day' ? format(date, 'PPPP', { locale }) : label,
      column: part === 'day' && i === 0 ? offset + 1 : undefined }
  })
  const weekdays = part === 'day' ? weekHeaders(firstDay, locale) : []
  const caption = part === 'year' ? number.format(first) + ' – ' + number.format(end)
    : format(view, part === 'day' ? 'LLLL yyyy' : 'yyyy', { locale })
  const pageIndex = part === 'year' ? (first - 1) / yearsPerPage : part === 'month' ? year - 1 : (year - 1) * 12 + month - 1
  return { pageIndex, first, cells, weekdays, caption, columns: part === 'year' ? 5 : part === 'month' ? 3 : 7 }
}

function pad(n: number, width = 2) {
  return String(n).padStart(width, '0')
}

function civilDate(draft: CalendarDraft) {
  return calendarValue(draft) ? addDays(monthStart(Number(draft.year), Number(draft.month)), Number(draft.day) - 1) : null
}

function weekHeaders(start: Date, locale: Locale) {
  const region = new Intl.Locale(locale.code) as Intl.Locale & {
    getWeekInfo?: () => { weekend: number[] }; weekInfo?: { weekend: number[] }
  }
  const weekend = region.getWeekInfo?.().weekend ?? region.weekInfo?.weekend ?? [6, 7]
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i)
    return { label: format(date, 'EEEEEE', { locale }), fullLabel: format(date, 'EEEE', { locale }),
      weekend: weekend.includes(date.getDay() || 7) }
  })
}
