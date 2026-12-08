// 色（design/prototypes/look-5-navy.html の N1「紺だけ」）。
// 文字・ボタン・やることの線は紺。トピック（曲）ごとの色は lib/topic-color.ts。
// 押せるボタンは紺の単色に、少し濃い紺の厚みを付ける（押すと沈む）
export const C = {
  bg: '#f4f5f7',
  card: '#ffffff',
  fg: '#1e2d4a',
  muted: '#6b7280',
  line: '#dde1e7',
  /** ボタン・リンク・選んでいるもの */
  accent: '#1e2d4a',
  /** ボタンの厚み、濃い紺の文字 */
  accentDark: '#0f1a2e',
  rec: '#ff3b30',
  /** 曜日の色（レッスンの一覧の日にちの札） */
  saturday: '#007aff',
  sunday: '#ff3b30',
  bullet: '#b8bfca',
  /** 押している間・書いている行の地 */
  hl: '#e8ebf0',
  /** 書いている行・今の行の地（薄い紺） */
  edit: '#eef2f8',
  /** 先生に言われたこと・やることの時間の文字（濃い灰色） */
  time: '#3d4352',
  topic: '#3b5b8f',
  chevron: '#c3c8d0',
  tabBar: 'rgba(250,250,251,0.96)',
} as const;
