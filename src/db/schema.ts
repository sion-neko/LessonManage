import type { SQLiteDatabase } from 'expo-sqlite';

// データは端末の SQLite に置く（docs/adr/0001）。
// 形を変えるときは、下の MIGRATIONS の最後に足す。すでにある分は書き換えない（使っている人のデータが壊れるため）
/**
 * 時間の付いた行のトピックが変わるところを、チャプターの区切りとして書き出す（すでにある区切りはそのまま）。
 * いちばん初めの区間は 0 秒から始める
 */
export const CHAPTERS_FROM_LINES = `
  INSERT OR IGNORE INTO lesson_chapters (lesson_id, at, topic_key)
  SELECT lesson_id, CASE WHEN rn = 1 THEN 0 ELSE at END, topic_key FROM (
    SELECT lesson_id, at, topic_key,
      LAG(topic_key) OVER (PARTITION BY lesson_id ORDER BY at, pos) AS prev,
      ROW_NUMBER() OVER (PARTITION BY lesson_id ORDER BY at, pos) AS rn
    FROM lines WHERE kind = 'learned' AND at IS NOT NULL
  ) WHERE rn = 1 OR prev IS NOT topic_key;
`;

const MIGRATIONS: string[] = [
  // 1：フォルダ・曲・レッスン・トピック・行
  `
  CREATE TABLE folders (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    teacher TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );
  CREATE TABLE songs (
    id TEXT PRIMARY KEY NOT NULL,
    folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    sub TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX songs_folder ON songs(folder_id);
  CREATE TABLE lessons (
    id TEXT PRIMARY KEY NOT NULL,
    folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX lessons_folder ON lessons(folder_id, date);
  -- レッスンのトピック：曲（song_id）か、曲以外の言葉（label）
  CREATE TABLE lesson_topics (
    lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    song_id TEXT REFERENCES songs(id) ON DELETE CASCADE,
    label TEXT,
    pos INTEGER NOT NULL,
    PRIMARY KEY (lesson_id, key)
  );
  -- やること（kind = 'homework'）と学んだこと（kind = 'learned'）の1行
  CREATE TABLE lines (
    id TEXT PRIMARY KEY NOT NULL,
    lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('homework', 'learned')),
    topic_key TEXT,
    text TEXT NOT NULL,
    at REAL,
    pos INTEGER NOT NULL
  );
  CREATE INDEX lines_lesson ON lines(lesson_id);
  -- 今のフォルダなど、アプリの小さな設定
  CREATE TABLE app_settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  `,
  // 2：メモ（レッスン後の個人練のメモ、曲ページの自分のメモ）。日付ごとにまとめて見せる
  `
  CREATE TABLE memos (
    id TEXT PRIMARY KEY NOT NULL,
    folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    lesson_id TEXT REFERENCES lessons(id) ON DELETE CASCADE,
    song_id TEXT REFERENCES songs(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX memos_lesson ON memos(lesson_id);
  CREATE INDEX memos_song ON memos(song_id);
  `,
  // 3：録音
  `
  CREATE TABLE recordings (
    id TEXT PRIMARY KEY NOT NULL,
    folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('lesson', 'practice', 'song')),
    lesson_id TEXT REFERENCES lessons(id) ON DELETE SET NULL,
    song_id TEXT REFERENCES songs(id) ON DELETE SET NULL,
    date TEXT NOT NULL,
    duration REAL NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    file TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX recordings_lesson ON recordings(lesson_id);
  CREATE INDEX recordings_song ON recordings(song_id);
  `,
  // 4：しおりとチャプター
  //  - レッスン録音のしおりは、学んだことの行として入る（時間付き）。名前を書かなかったしおり（しおり 1…）は bookmark = 1
  //  - 個人練などほかの録音のしおりは、その録音に付く（rec_marks）
  //  - チャプターは時間の付いた行のトピックから作る。違っていたら「この時間からのトピック」を選び直す（lesson_chapters）
  `
  ALTER TABLE lines ADD COLUMN bookmark INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE rec_marks (
    id TEXT PRIMARY KEY NOT NULL,
    recording_id TEXT NOT NULL REFERENCES recordings(id) ON DELETE CASCADE,
    at REAL NOT NULL,
    text TEXT NOT NULL,
    bookmark INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX rec_marks_recording ON rec_marks(recording_id);
  CREATE TABLE lesson_chapters (
    lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    at REAL NOT NULL,
    topic_key TEXT,
    PRIMARY KEY (lesson_id, at)
  );
  `,
  // 5：チャプターは手で打った区切りだけにする（しおりのトピックから区間を作るのをやめる）。
  //  これまで行のトピックから作っていた区間を、区切りとして書き出しておく
  CHAPTERS_FROM_LINES,
];

export async function migrate(db: SQLiteDatabase) {
  // 接続ごとの設定はトランザクションの外で
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  if (!row) throw new Error('データベースの版が読めない');
  const current = row.user_version;
  if (current > MIGRATIONS.length) throw new Error('このアプリより新しい形のデータベース');
  if (current === MIGRATIONS.length) return;
  await db.withTransactionAsync(async () => {
    for (let v = current; v < MIGRATIONS.length; v++) await db.execAsync(MIGRATIONS[v]);
    await db.execAsync(`PRAGMA user_version = ${MIGRATIONS.length}`);
  });
}
