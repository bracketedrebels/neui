# Editing civil dates

The application owns the draft. It can keep unfinished segments when the inline calendar closes or a form is restored. The editor submits a hidden ISO date only after all three segments are valid. Supported years run from 0001 to 9999.

```tsx
function EventDates() {
  const [date, setDate] = useState(() => calendarDraft('2028-02-29'))
  const [period, setPeriod] = useState<CalendarRangeDraft>({ start: {}, end: {} })
  return <form>
    <CalendarField label="Event date" name="date" draft={date} onChange={setDate} locale={enUS} />
    <CalendarRangeField label="Booking period" name="booking" draft={period} onChange={setPeriod} locale={enUS} />
  </form>
}
```

Use React’s `useState` and the `enUS` locale from `date-fns/locale/en-US`. The default locale is Russian. The locale defines the segment order, month names, weekdays and first day of the week. Control labels are available in Russian and default to English for other locales. Set `today` to a Date for a fixed reference day.

- Type digits or choose a year, month and day. Down Arrow enters the grid. Arrow keys, Home and End move focus. Enter or Space selects. Escape returns to the active segment.
- Swipe, drag or press Page Up and Page Down to browse months, years or groups of 35 years. Browsing preserves the draft. Reset can be undone until the next edit.
- Either endpoint can come first. The inclusive interval submits `booking.start` and `booking.end` only when both dates are valid and ordered. The same day can be both endpoints.

For custom markup use `useCalendar`, `useCalendarGrid` and `useCalendarRange`. These hooks expose the active level, page data, editing and navigation. Use `calendarValue` and `calendarRangeValue` to read valid values directly. Both return `null` while the draft is incomplete or invalid.
