export const BOT_UUIDS = {
  easy: 'bot-easy',
  medium: 'bot-medium',
  hard: 'bot-hard',
} as const

export const BOT_PLAYERS = [
  { uuid: BOT_UUIDS.easy, username: 'Bot Easy' },
  { uuid: BOT_UUIDS.medium, username: 'Bot Medium' },
  { uuid: BOT_UUIDS.hard, username: 'Bot Hard' },
]
