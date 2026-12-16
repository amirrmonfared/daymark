// Canonicalize time words before matching calendar constraints. Keep titles in the original text.
const words: Record<string, string> = {
  montag: 'monday',
  dienstag: 'tuesday',
  mittwoch: 'wednesday',
  donnerstag: 'thursday',
  freitag: 'friday',
  samstag: 'saturday',
  sonntag: 'sunday',
  heute: 'today',
  morgen: 'tomorrow',
  vormittag: 'morning',
  nachmittag: 'afternoon',
  reserviere: 'reserve',
  blockiere: 'block',
  fokuszeit: 'focus',
  minuten: 'minutes',
  stunde: 'hour',
  stunden: 'hours',
  vor: 'before',
  nach: 'after',
  zwischen: 'between',
  und: 'and',
  um: 'at',
  bis: 'until',
  fifteen: '15',
  thirty: '30',
  forty: '40',
  sixty: '60',
  ninety: '90',
}
export function normalize(text: string) {
  return text
    .trim()
    .toLowerCase()
    .replaceAll('’', "'")
    .replace(/\bforty[- ]five\b/g, '45')
    .replace(/\b[a-z]+\b/g, (w) => (Object.hasOwn(words, w) ? words[w] : w))
    .replace(/\b(\d{1,2}) uhr\b/g, '$1:00')
}

export function unsupported(q: string, zone: string) {
  if (
    /^(?:please )?(?:email|message|reply|forward|text)\b|\b(?:do not|don't|never|not|cannot|can't|cancel|delete|remove|send|invite|decline|accept|skip|avoid|exclude|except|excluding|without|nicht|kein\w*)\b/.test(
      q,
    )
  )
    return 'No changes made. I can check availability, draft options or plan a new block.'
  if (
    /\b(?:every|recurring|repeat\w*|daily|monthly|each|biweekly|weekdays|weekends)\b/.test(q) ||
    (/\bweekly\b/.test(q) && !/\b(?:focus goal|focus target|review|week|overview|audit)\b/.test(q))
  )
    return 'I can plan a one-off block. Repeating events need a recurring calendar entry.'
  if (
    /\b(?:utc|gmt|cet|cest|est|edt|cst|cdt|mst|mdt|pst|pdt|bst|ist|eastern|pacific|central|mountain|[epmc]t|[a-z]+ time zone)\b|\b[a-z_]+\/[a-z_]+\b|\b(?:london|berlin|new york|tokyo|paris|sydney|san francisco|india|dubai) time\b/.test(
      q,
    )
  )
    return (
      'Please give the time in your calendar zone (' +
      zone +
      '). I can’t convert time zones in this request.'
    )
  if (
    /\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d|\b\d{1,2}(st|nd|rd|th)\b|\d[/-]\d|\b(?:next month|day after tomorrow|yesterday|tonight|evening|weekend)\b/.test(
      q,
    )
  )
    return 'Please choose today, tomorrow or a weekday, with a specific time or window.'
  if (/\b(?:and|then|also)\s+(?:move|reschedule|book|schedule|add|create|plan|block)\b/.test(q))
    return 'Let’s plan one change at a time. Which should come first?'
  return undefined
}
