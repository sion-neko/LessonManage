import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';

import { CHAPTERS_FROM_LINES } from './schema';

// 開発用：Web で見た目を確かめるための見本データ。
// 開発中の Web で http://localhost:8081/?seed を開くと、今のデータを全部消して入れ直す（iPhone では動かない）。
// 録音は file を「seed:秒数」にしておき、再生するときに無音の音声をその場で作る（lib/audio-files.ts）

/** ?seed 付きで開かれたら見本データを入れる。入れたら URL から ?seed を外す */
export async function seedIfAsked(db: SQLiteDatabase) {
  if (!__DEV__ || Platform.OS !== 'web' || typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has('seed')) return;
  await seed(db);
  // チャプターは、見本の行のトピックが変わるところで区切っておく
  await db.execAsync(CHAPTERS_FROM_LINES);
  url.searchParams.delete('seed');
  window.history.replaceState(null, '', url.toString());
}

function ymd(daysAgo: number) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

let n = 0;
const id = (p: string) => `${p}_seed${(n++).toString(36)}`;
let clock = Date.now() - 1e9;
const at = () => (clock += 1000);

type LessonSeed = {
  daysAgo: number;
  /** 曲は songs のキー、それ以外は言葉 */
  topics: string[];
  homework: string[];
  /** [トピックの番号（-1 はなし）, 文, 録音の時間（秒）]。時間なしは、録音していないときに書いた行 */
  learned: [number, string, number?][];
  /** レッスンの録音の長さ（分） */
  recMin?: number;
  /** 名前なしのしおり（秒） */
  bookmarks?: number[];
  memos?: string[];
  /** 個人練の録音：[何日後, 分, 曲のキー, メモ, しおり] */
  practice?: [number, number, string | null, string, [number, string][]][];
};

type FolderSeed = {
  name: string;
  songs: Record<string, string>;
  /** 曜日の色分けが見えるように、間隔は少しずつずらしてある */
  lessons: LessonSeed[];
  /** 曲ページのメモ：[曲のキー, 何日前, 文] */
  songMemos: [string, number, string][];
  /** 曲だけの録音：[曲のキー, 何日前, 分, メモ] */
  songRecs: [string, number, number, string][];
};

const VIOLIN: FolderSeed = {
  name: 'バイオリン',
  songs: {
    moz: 'モーツァルト 協奏曲第3番 1楽章',
    kay: 'カイザー 8番',
    gav: 'ゴセック ガヴォット',
    sev: 'セヴシック Op.1-1',
  },
  lessons: [
    {
      daysAgo: 2,
      topics: ['moz', 'kay', '音階'],
      homework: ['moz 1楽章 提示部を通して弾けるように', 'カイザー8番 ♩=80 でスタッカート', '3オクターブの音階 ト長調'],
      learned: [
        [2, 'ポジション移動の前に、指を軽くしてから滑らせる', 95],
        [0, '最初のトゥッティ明けは弓を元から。たっぷり', 410],
        [0, '16分の速いところは弓を少なく、弦の近くで', 780],
        [0, 'トリルは上の音から。拍に入れる', 1120],
        [0, '提示部の最後はテンポを落とさない'],
        [1, 'スタッカートは弓を止めてから次へ。手首を固めない', 1650],
        [1, '移弦は肘から先に動かす', 1980],
        [1, '次回は9番も持ってくる'],
        [-1, '肩当ての位置を少し外側へ', 2400],
      ],
      recMin: 45,
      bookmarks: [1300, 2150],
      memos: ['トリルの入り、メトロノーム60で確認。まだ遅れる', '肩当てを直したら首が楽になった'],
      practice: [
        [1, 8, 'moz', '提示部 通し', [[60, '入り 音程低い'], [300, 'ここから崩れる']]],
        [2, 5, 'kay', 'カイザー ♩=72', []],
      ],
    },
    {
      daysAgo: 8,
      topics: ['moz', 'gav'],
      homework: ['moz 1楽章 練習番号Bまで', 'ガヴォット 仕上げ（次で終わり）'],
      learned: [
        [0, '開放弦との重音で音程を取る', 300],
        [0, 'ビブラートは長い音だけでいい', 820],
        [1, '跳ねるところは弓の真ん中より少し先', 1500],
        [1, '最後の音は抜かずに、弓を残したまま止める', 1900],
        [0, '家では毎回、開放弦の重音から始める'],
      ],
      recMin: 40,
      memos: ['重音で音程を取る練習、毎回最初にやる'],
      practice: [[3, 12, 'gav', '通し 2回目がよかった', [[200, '跳ね']]]],
    },
    {
      daysAgo: 12,
      topics: ['gav', 'sev', 'ボウイング'],
      homework: ['ガヴォット 中間部', 'セヴシック 1-1 を半分の速さで'],
      learned: [
        [2, '弓はまっすぐ。鏡を見て', 120],
        [0, '中間部は柔らかく、弓を多めに', 900],
        [1, '指を落とすときに音を出すつもりで', 1600],
      ],
      recMin: 40,
    },
    {
      daysAgo: 21,
      topics: ['gav', 'sev'],
      homework: ['ガヴォット 前半を暗譜'],
      learned: [
        [0, 'アウフタクトは軽く', undefined],
        [1, '4の指は丸く', undefined],
      ],
    },
    {
      daysAgo: 27,
      topics: ['kay'],
      homework: ['カイザー 7番 仕上げ'],
      learned: [[0, 'デタシェは弓の真ん中で', 600]],
      recMin: 35,
    },
    {
      daysAgo: 33,
      topics: ['kay', '音階'],
      homework: ['音階 ニ長調 2オクターブ'],
      learned: [[1, '上がるときに音程が上ずる', undefined]],
    },
  ],
  songMemos: [
    ['moz', 2, '提示部の最後、カデンツァ前で息を吸う'],
    ['moz', 9, '練習番号Aの前、弓が足りない。ダウンから始める'],
    ['gav', 12, 'もう少しでおわり'],
  ],
  songRecs: [['moz', 20, 6, '先生の見本をまねて']],
};

const VOICE: FolderSeed = {
  name: 'ボイトレ',
  songs: { mar: 'マリーゴールド', lem: 'Lemon' },
  lessons: [
    {
      daysAgo: 5,
      topics: ['mar', '発声'],
      homework: ['リップロール 毎日5分', 'サビの高い音を地声で張らない'],
      learned: [
        [1, '息を吐き切ってから吸う', 60],
        [0, 'サビ前で喉を上げない。あくびの形', 900],
        [0, '語尾を投げない', 1400],
      ],
      recMin: 30,
      memos: ['リップロールのあと声が出やすい'],
      practice: [[1, 4, 'mar', 'サビだけ', [[90, '高い音']]]],
    },
    {
      daysAgo: 19,
      topics: ['lem'],
      homework: ['Lemon Aメロを小さい声で'],
      learned: [[0, '子音を早めに', undefined]],
    },
  ],
  songMemos: [['lem', 15, 'キーを1つ下げるか先生に聞く']],
  songRecs: [],
};

async function seed(db: SQLiteDatabase) {
  await db.withTransactionAsync(async () => {
    // 外部キーで中身も一緒に消える
    await db.execAsync('DELETE FROM folders; DELETE FROM app_settings;');
    for (const f of [VIOLIN, VOICE]) await seedFolder(db, f);
  });
}

async function seedFolder(db: SQLiteDatabase, f: FolderSeed) {
  const folderId = id('f');
  await db.runAsync('INSERT INTO folders (id, name, created_at) VALUES (?, ?, ?)', folderId, f.name, at());
  const songIds: Record<string, string> = {};
  for (const [key, title] of Object.entries(f.songs)) {
    songIds[key] = id('s');
    await db.runAsync('INSERT INTO songs (id, folder_id, title, created_at) VALUES (?, ?, ?, ?)', songIds[key], folderId, title, at());
  }

  const addRec = async (r: { kind: string; lessonId: string | null; songId: string | null; date: string; sec: number; note: string }) => {
    const rid = id('r');
    await db.runAsync(
      `INSERT INTO recordings (id, folder_id, kind, lesson_id, song_id, date, duration, note, file, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      rid, folderId, r.kind, r.lessonId, r.songId, r.date, r.sec, r.note, `seed:${r.sec}`, at(),
    );
    return rid;
  };

  // 古い順に入れる（作った順も日付どおりにするため）
  for (const l of [...f.lessons].reverse()) {
    const lessonId = id('l');
    const date = ymd(l.daysAgo);
    await db.runAsync('INSERT INTO lessons (id, folder_id, date, created_at) VALUES (?, ?, ?, ?)', lessonId, folderId, date, at());
    const keys: string[] = [];
    for (const [pos, t] of l.topics.entries()) {
      const key = id('k');
      keys.push(key);
      const songId = songIds[t] ?? null;
      await db.runAsync(
        'INSERT INTO lesson_topics (lesson_id, key, song_id, label, pos) VALUES (?, ?, ?, ?, ?)',
        lessonId, key, songId, songId ? null : t, pos,
      );
    }
    let pos = 0;
    const line = (kind: string, topic: string | null, text: string, sec: number | null, bookmark = 0) =>
      db.runAsync(
        'INSERT INTO lines (id, lesson_id, kind, topic_key, text, at, pos, bookmark) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        id('n'), lessonId, kind, topic, text, sec, pos++, bookmark,
      );
    for (const h of l.homework) {
      // やることの文の頭に曲のキーがあれば、曲名に置き換える
      const [head, ...rest] = h.split(' ');
      await line('homework', null, f.songs[head] ? [f.songs[head].split(' ')[0], ...rest].join(' ') : h, null);
    }
    const timed = !!l.recMin;
    for (const [ti, text, sec] of l.learned) await line('learned', ti >= 0 ? keys[ti] : null, text, timed && sec != null ? sec : null);
    // しおりは、その時間の区間のトピックに入る（アプリと同じ）
    for (const [i, sec] of (l.bookmarks ?? []).entries()) {
      const before = l.learned.filter(([, , s]) => s != null && s <= sec).sort((x, y) => (y[2] ?? 0) - (x[2] ?? 0))[0];
      await line('learned', before && before[0] >= 0 ? keys[before[0]] : null, `しおり ${i + 1}`, sec, 1);
    }
    if (l.recMin) await addRec({ kind: 'lesson', lessonId, songId: null, date, sec: l.recMin * 60, note: '' });

    for (const text of l.memos ?? []) {
      await db.runAsync(
        'INSERT INTO memos (id, folder_id, lesson_id, song_id, date, text, created_at) VALUES (?, ?, ?, NULL, ?, ?, ?)',
        id('m'), folderId, lessonId, ymd(Math.max(0, l.daysAgo - 1)), text, at(),
      );
    }
    for (const [after, min, song, note, marks] of l.practice ?? []) {
      const rid = await addRec({
        kind: 'practice', lessonId, songId: song ? songIds[song] : null, date: ymd(Math.max(0, l.daysAgo - after)), sec: min * 60, note,
      });
      for (const [sec, text] of marks) {
        await db.runAsync('INSERT INTO rec_marks (id, recording_id, at, text, bookmark, created_at) VALUES (?, ?, ?, ?, 0, ?)', id('k'), rid, sec, text, at());
      }
    }
  }

  for (const [song, daysAgo, text] of f.songMemos) {
    await db.runAsync(
      'INSERT INTO memos (id, folder_id, lesson_id, song_id, date, text, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?)',
      id('m'), folderId, songIds[song], ymd(daysAgo), text, at(),
    );
  }
  for (const [song, daysAgo, min, note] of f.songRecs) {
    await addRec({ kind: 'song', lessonId: null, songId: songIds[song], date: ymd(daysAgo), sec: min * 60, note });
  }
}

const silent = new Map<number, string>();

/** 見本の録音（seed:秒数）を鳴らすための、無音の WAV の URL。8kHz・8bit・モノラル */
export function silentWavUrl(sec: number): string {
  const cached = silent.get(sec);
  if (cached) return cached;
  const rate = 8000;
  const len = Math.round(sec * rate);
  const buf = new ArrayBuffer(44 + len);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + len, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  str(36, 'data');
  v.setUint32(40, len, true);
  new Uint8Array(buf, 44).fill(128);
  const url = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  silent.set(sec, url);
  return url;
}
