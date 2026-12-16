export const challenge = [
  [
    'memo',
    'I need some uninterrupted time for the investor memo on Thursday, about 90 minutes.',
    'focus',
    { day: 'thursday', minutes: 90 },
  ],
  [
    'catchup',
    'Could you squeeze in a quick catch-up with Mira on Friday at 2pm for 30 minutes?',
    'create',
    { day: 'friday', time: '14:00', minutes: 30 },
  ],
  [
    'check',
    'Could I take an hour off tomorrow at 3pm or is something in the way?',
    'free',
    { day: 'tomorrow', time: '15:00', minutes: 60 },
  ],
  [
    'slip',
    'Push Design back to 4pm Thursday',
    'move',
    { day: 'thursday', time: '16:00', title: 'Design' },
  ],
  ['first', 'Walk me through tomorrow', 'agenda', { day: 'tomorrow' }],
  [
    'quiet',
    'I could use a quiet hour tomorrow morning to think through our pricing',
    'focus',
    { day: 'tomorrow', period: 'morning', minutes: 60 },
  ],
  [
    'sync',
    'Put a 45 minute sync on Personal Wednesday at 15:00',
    'create',
    { day: 'wednesday', minutes: 45, calendar: 'Personal', time: '15:00' },
  ],
  ['pin-question', 'When is Board review this week?', 'agenda', { day: 'week' }],
  ['fifteen', 'Find 15 min Friday at 4:45pm', 'focus', { day: 'friday', time: '16:45', minutes: 15 }],
  [
    'impossible',
    'Is there a two-hour opening before 10am on Friday?',
    'free',
    { day: 'friday', time: '10:00', relation: 'before', minutes: 120 },
  ],
  ['external', 'Email Lee a new time for the demo and update the invitation', 'unknown', {}],
  [
    'am',
    'What’s the earliest half-hour I can get this Friday morning?',
    'free',
    { day: 'friday', period: 'morning', minutes: 30 },
  ],
].map(([id, text, action, fields]) => ({ id, text, expected: { action, ...fields } }))
