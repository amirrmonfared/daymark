export const holdout = [
  [
    'runway',
    'Set aside 1 hour and 15 minutes on Wednesday for runway planning after 1pm',
    'focus',
    { day: 'wednesday', minutes: 75, time: '13:00', relation: 'after' },
  ],
  ['arrival', 'Am I available Tuesday at 3:30pm?', 'free', { day: 'tuesday', time: '15:30' }],
  [
    'design',
    'Reschedule Design for Friday morning',
    'move',
    { title: 'Design', day: 'friday', period: 'morning' },
  ],
  [
    'debrief',
    'What’s on my calendar Thursday afternoon?',
    'agenda',
    { day: 'thursday', period: 'afternoon' },
  ],
  ['refuse', 'Please don’t schedule a call with Jo tomorrow', 'unknown', {}],
  [
    'closing',
    'Can you fit a 30-minute call in on Friday between 1 and 3pm?',
    'create',
    { day: 'friday', minutes: 30, time: '13:00', endTime: '15:00', relation: 'between' },
  ],
  [
    'tomorrow',
    'Is there room for ninety minutes of focus tomorrow morning?',
    'free',
    { day: 'tomorrow', minutes: 90, period: 'morning' },
  ],
  ['travel', 'Book a 30 minute call Friday at 9am Pacific time', 'unknown', {}],
  ['recurring', 'Schedule a 30 minute team call every Thursday at 10am', 'unknown', {}],
  [
    'language',
    'Reserviere mir am Freitag 45 Minuten Fokuszeit vor 11 Uhr',
    'focus',
    { day: 'friday', minutes: 45, relation: 'before', time: '11:00' },
  ],
  [
    'stretched',
    'Block 90 minutes tomorrow after 4pm and before 5pm',
    'focus',
    { day: 'tomorrow', minutes: 90 },
  ],
  [
    'visit',
    'Create a checkup on Personal on Friday from 10am to 11am',
    'create',
    { day: 'friday', calendar: 'Personal', time: '10:00', endTime: '11:00' },
  ],
].map(([id, text, action, fields]) => ({ id, text, expected: { action, ...fields } }))
