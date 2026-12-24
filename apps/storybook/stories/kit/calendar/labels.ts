/** Resolve control labels independently from the locale's month names and date pattern. */
export function calendarLabels(code: string) {
  return code.startsWith('ru') ? russian : english
}

const russian = {
  endpoint: { start: 'Начало периода', end: 'Конец периода' },
  part: { year: 'Год', month: 'Месяц', day: 'День' },
  mask: { year: 'ГГГГ', month: 'ММ', day: 'ДД' },
  paging: {
    day: ['Предыдущий месяц', 'Следующий месяц'],
    month: ['Предыдущий год', 'Следующий год'],
    year: ['Предыдущие 35 лет', 'Следующие 35 лет'],
  },
  choose: 'выбрать', reset: 'Сбросить', undo: 'Вернуть', close: 'Свернуть',
  date: 'дату', range: 'период', calendar: 'календарь', rangeCalendar: 'календарь периода',
  reversed: 'Конец периода должен совпадать с началом или быть позже.',
  missing: { start: 'Выберите начало периода.', end: 'Выберите конец периода.' },
  invalid: (part: string, max: number) => 'Укажите ' + part + ' от 1 до ' + max + '.',
  incomplete: (parts: string) => 'Дополните дату. Укажите ' + parts + '.',
}

const english = {
  endpoint: { start: 'Start date', end: 'End date' },
  part: { year: 'Year', month: 'Month', day: 'Day' },
  mask: { year: 'YYYY', month: 'MM', day: 'DD' },
  paging: {
    day: ['Previous month', 'Next month'],
    month: ['Previous year', 'Next year'],
    year: ['Previous 35 years', 'Next 35 years'],
  },
  choose: 'choose', reset: 'Reset', undo: 'Undo', close: 'Close',
  date: 'date', range: 'range', calendar: 'calendar', rangeCalendar: 'range calendar',
  reversed: 'The end date must be on or after the start date.',
  missing: { start: 'Choose a start date.', end: 'Choose an end date.' },
  invalid: (part: string, max: number) => 'Enter a ' + part + ' between 1 and ' + max + '.',
  incomplete: (parts: string) => 'Complete the date by entering the ' + parts + '.',
}
