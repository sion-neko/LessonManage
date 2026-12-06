import type { SQLiteDatabase } from 'expo-sqlite';

import type { AppData, Folder, Lesson, Line, Memo, RecMark, Recording, Song, Topic } from '@/data/types';
import { newId } from '@/lib/id';

// SQLite とアプリのデータの形の行き来。画面からは state/app-state.tsx を通して使う

type LessonRow = { id: string; folder_id: string; date: string };
type TopicRow = { lesson_id: string; key: string; song_id: string | null; label: string | null };
type LineRow = { id: string; lesson_id: string; kind: 'homework' | 'learned'; topic_key: string | null; text: string; at: number | null; bookmark: number };

/** 全部読む。量が増えて重くなったら、フォルダごとに読むように変える */
export async function loadAll(db: SQLiteDatabase): Promise<AppData> {
  const folders = await db.getAllAsync<Folder>('SELECT id, name, teacher FROM folders ORDER BY created_at');
  const songs = await db.getAllAsync<Song>('SELECT id, folder_id AS folderId, title, sub FROM songs ORDER BY created_at');
  const lessonRows = await db.getAllAsync<LessonRow>('SELECT id, folder_id, date FROM lessons ORDER BY date DESC, created_at DESC');
  const topicRows = await db.getAllAsync<TopicRow>('SELECT lesson_id, key, song_id, label FROM lesson_topics ORDER BY pos');
  const lineRows = await db.getAllAsync<LineRow>('SELECT id, lesson_id, kind, topic_key, text, at, bookmark FROM lines ORDER BY pos');

  const lessons: Lesson[] = lessonRows.map((r) => ({
    id: r.id,
    folderId: r.folder_id,
    date: r.date,
    topics: [],
    homework: [],
    learned: [],
    chapterCuts: [],
  }));
  const byId = new Map(lessons.map((l) => [l.id, l]));
  for (const t of topicRows) {
    const topic: Topic = t.song_id ? { kind: 'song', key: t.key, songId: t.song_id } : { kind: 'word', key: t.key, label: t.label ?? '' };
    byId.get(t.lesson_id)?.topics.push(topic);
  }
  for (const r of lineRows) {
    const line: Line = { id: r.id, text: r.text, topicKey: r.topic_key, ...(r.at != null ? { at: r.at } : {}), ...(r.bookmark ? { bookmark: true } : {}) };
    byId.get(r.lesson_id)?.[r.kind].push(line);
  }
  const memos = await db.getAllAsync<Memo>(
    'SELECT id, folder_id AS folderId, lesson_id AS lessonId, song_id AS songId, date, text FROM memos ORDER BY date DESC, created_at',
  );
  const cuts = await db.getAllAsync<{ lesson_id: string; at: number; topic_key: string | null }>('SELECT lesson_id, at, topic_key FROM lesson_chapters ORDER BY at');
  for (const c of cuts) byId.get(c.lesson_id)?.chapterCuts.push({ at: c.at, topicKey: c.topic_key });
  const recRows = await db.getAllAsync<Omit<Recording, 'marks'>>(
    `SELECT id, folder_id AS folderId, kind, lesson_id AS lessonId, song_id AS songId, date, duration, note, file
     FROM recordings ORDER BY date DESC, created_at DESC`,
  );
  const markRows = await db.getAllAsync<{ id: string; recording_id: string; at: number; text: string; bookmark: number }>(
    'SELECT id, recording_id, at, text, bookmark FROM rec_marks ORDER BY at',
  );
  const recordings: Recording[] = recRows.map((r) => ({ ...r, marks: [] }));
  const recById = new Map(recordings.map((r) => [r.id, r]));
  for (const m of markRows) recById.get(m.recording_id)?.marks.push({ id: m.id, at: m.at, text: m.text, bookmark: !!m.bookmark } satisfies RecMark);
  return { folders, songs, lessons, memos, recordings };
}

// 先生の名前（folders.teacher）は v1.0 では使わない。列は v1.1 のために残してある（docs/requirements.md「v1.1 以降」）
export async function addFolder(db: SQLiteDatabase, name: string): Promise<string> {
  const id = newId('f');
  await db.runAsync('INSERT INTO folders (id, name, created_at) VALUES (?, ?, ?)', id, name, Date.now());
  return id;
}

export async function updateFolder(db: SQLiteDatabase, id: string, name: string) {
  await db.runAsync('UPDATE folders SET name = ? WHERE id = ?', name, id);
}

/** フォルダを消すと一緒に消えるものの件数（削除の前に見せる） */
export async function folderContents(db: SQLiteDatabase, id: string) {
  const r = await db.getFirstAsync<{ lessons: number; songs: number; recordings: number }>(
    `SELECT (SELECT COUNT(*) FROM lessons WHERE folder_id = $id) AS lessons,
            (SELECT COUNT(*) FROM songs WHERE folder_id = $id) AS songs,
            (SELECT COUNT(*) FROM recordings WHERE folder_id = $id) AS recordings`,
    { $id: id },
  );
  return { lessons: r?.lessons ?? 0, songs: r?.songs ?? 0, recordings: r?.recordings ?? 0 };
}

/** フォルダと、そのレッスン・曲・トピック・行・メモ・録音をまとめて消す（外部キーの ON DELETE CASCADE）。消した録音のファイル名を返す */
export async function deleteFolder(db: SQLiteDatabase, id: string): Promise<string[]> {
  const files = await db.getAllAsync<{ file: string }>('SELECT file FROM recordings WHERE folder_id = ?', id);
  await db.runAsync('DELETE FROM folders WHERE id = ?', id);
  return files.map((f) => f.file);
}

export async function addLesson(db: SQLiteDatabase, folderId: string, date: string): Promise<string> {
  const id = newId('l');
  await db.runAsync('INSERT INTO lessons (id, folder_id, date, created_at) VALUES (?, ?, ?, ?)', id, folderId, date, Date.now());
  return id;
}

/**
 * レッスンを消す。元に戻せない。
 * - トピック・やること・学んだこと・個人練のメモ・レッスンの録音は消す
 * - 個人練の録音は、曲を選んでいれば曲の録音として残し（曲ページに出る）、曲なしなら消す
 * 消した録音のファイル名を返す
 */
export async function deleteLesson(db: SQLiteDatabase, id: string): Promise<string[]> {
  const gone = await db.getAllAsync<{ id: string; file: string }>(
    "SELECT id, file FROM recordings WHERE lesson_id = ? AND (kind = 'lesson' OR song_id IS NULL)",
    id,
  );
  await db.withTransactionAsync(async () => {
    for (const r of gone) await db.runAsync('DELETE FROM recordings WHERE id = ?', r.id);
    await db.runAsync("UPDATE recordings SET kind = 'song', lesson_id = NULL WHERE lesson_id = ?", id);
    await db.runAsync('DELETE FROM lessons WHERE id = ?', id);
  });
  return gone.map((r) => r.file);
}

export async function getSetting(db: SQLiteDatabase, key: string): Promise<string | null> {
  const r = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', key);
  return r?.value ?? null;
}

export async function setSetting(db: SQLiteDatabase, key: string, value: string) {
  await db.runAsync('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
}

// ── 曲 ──

export async function addSong(db: SQLiteDatabase, folderId: string, title: string): Promise<string> {
  const id = newId('s');
  await db.runAsync('INSERT INTO songs (id, folder_id, title, created_at) VALUES (?, ?, ?, ?)', id, folderId, title, Date.now());
  return id;
}

/**
 * 曲を消す。元に戻せない。
 * - レッスンのトピックからも外す。その下に書いた学んだことは「トピックなし」に移して残す
 * - この曲のメモと、曲だけの録音は消す。個人練の録音は「曲なし」として残す
 * 消した録音のファイル名を返す
 */
export async function deleteSong(db: SQLiteDatabase, id: string): Promise<string[]> {
  const gone = await db.getAllAsync<{ id: string; file: string }>("SELECT id, file FROM recordings WHERE song_id = ? AND kind = 'song'", id);
  await db.withTransactionAsync(async () => {
    const topics = await db.getAllAsync<{ lesson_id: string; key: string }>('SELECT lesson_id, key FROM lesson_topics WHERE song_id = ?', id);
    for (const t of topics) {
      await db.runAsync('UPDATE lines SET topic_key = NULL WHERE lesson_id = ? AND topic_key = ?', t.lesson_id, t.key);
      await db.runAsync('UPDATE lesson_chapters SET topic_key = NULL WHERE lesson_id = ? AND topic_key = ?', t.lesson_id, t.key);
    }
    for (const r of gone) await db.runAsync('DELETE FROM recordings WHERE id = ?', r.id);
    // トピック・メモは ON DELETE CASCADE、個人練の録音の song_id は ON DELETE SET NULL
    await db.runAsync('DELETE FROM songs WHERE id = ?', id);
  });
  return gone.map((r) => r.file);
}

/**
 * 曲名を比べるための形。全角と半角、大文字と小文字、空白の有無の違いは同じ名前とみなす（docs/requirements.md「同じ名前の曲」）
 */
export function songKey(title: string) {
  return title.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

/** フォルダの中の同じ名前の曲（なければ null）。except は比べない曲（名前を変えている曲自身） */
export async function findSameSong(db: SQLiteDatabase, folderId: string, title: string, except?: string): Promise<{ id: string; title: string } | null> {
  const songs = await db.getAllAsync<{ id: string; title: string }>('SELECT id, title FROM songs WHERE folder_id = ? ORDER BY created_at', folderId);
  const k = songKey(title);
  return songs.find((s) => s.id !== except && songKey(s.title) === k) ?? null;
}

/**
 * 曲を足す入口から使う。同じフォルダに同じ名前の曲があれば新しく作らず、その曲を使う。
 * existed：すでにあった曲を使ったか（「すでにある「○○」を使います」と出すため）
 */
export async function addOrFindSong(db: SQLiteDatabase, folderId: string, title: string): Promise<{ id: string; title: string; existed: boolean }> {
  const same = await findSameSong(db, folderId, title);
  if (same) return { ...same, existed: true };
  return { id: await addSong(db, folderId, title), title, existed: false };
}

/** 曲名を変える（同じ名前の曲がないことは呼ぶ側で確かめる） */
export async function renameSong(db: SQLiteDatabase, id: string, title: string) {
  await db.runAsync('UPDATE songs SET title = ? WHERE id = ?', title, id);
}

/** 1つにまとめるときに移るものの件数（まとめる前に見せる） */
export async function songContents(db: SQLiteDatabase, id: string) {
  const r = await db.getFirstAsync<{ lessons: number; recordings: number; memos: number }>(
    `SELECT (SELECT COUNT(DISTINCT lesson_id) FROM lesson_topics WHERE song_id = $id) AS lessons,
            (SELECT COUNT(*) FROM recordings WHERE song_id = $id) AS recordings,
            (SELECT COUNT(*) FROM memos WHERE song_id = $id) AS memos`,
    { $id: id },
  );
  return { lessons: r?.lessons ?? 0, recordings: r?.recordings ?? 0, memos: r?.memos ?? 0 };
}

/**
 * 曲 from を曲 into にまとめる。録音・メモ・扱ったレッスン（トピック）と、その下の学んだことの行を into へ移し、from を消す。
 * 同じレッスンで両方をトピックにしていたら、トピックを1つにし、行とチャプターは into のトピックへ寄せる
 */
async function mergeSongInTx(db: SQLiteDatabase, from: string, into: string) {
  const topics = await db.getAllAsync<{ lesson_id: string; key: string }>('SELECT lesson_id, key FROM lesson_topics WHERE song_id = ?', from);
  for (const t of topics) {
    const has = await db.getFirstAsync<{ key: string }>('SELECT key FROM lesson_topics WHERE lesson_id = ? AND song_id = ?', t.lesson_id, into);
    if (has) {
      await db.runAsync('UPDATE lines SET topic_key = ? WHERE lesson_id = ? AND topic_key = ?', has.key, t.lesson_id, t.key);
      await db.runAsync('UPDATE lesson_chapters SET topic_key = ? WHERE lesson_id = ? AND topic_key = ?', has.key, t.lesson_id, t.key);
      await db.runAsync('DELETE FROM lesson_topics WHERE lesson_id = ? AND key = ?', t.lesson_id, t.key);
    } else {
      await db.runAsync('UPDATE lesson_topics SET song_id = ? WHERE lesson_id = ? AND key = ?', into, t.lesson_id, t.key);
    }
  }
  await db.runAsync('UPDATE memos SET song_id = ? WHERE song_id = ?', into, from);
  await db.runAsync('UPDATE recordings SET song_id = ? WHERE song_id = ?', into, from);
  await db.runAsync('DELETE FROM songs WHERE id = ?', from);
}

export async function mergeSong(db: SQLiteDatabase, from: string, into: string) {
  await db.withTransactionAsync(() => mergeSongInTx(db, from, into));
}

/** 曲 songId をフォルダ folderId で使う形に：同じフォルダならそのまま、違えばそのフォルダの同じ名前の曲（なければ作る） */
async function songInFolder(db: SQLiteDatabase, songId: string, folderId: string): Promise<string> {
  const s = await db.getFirstAsync<{ folder_id: string; title: string }>('SELECT folder_id, title FROM songs WHERE id = ?', songId);
  if (!s || s.folder_id === folderId) return songId;
  return (await addOrFindSong(db, folderId, s.title)).id;
}

// ── レッスンの日付・ほかのフォルダへ移す・空のレッスン ──

/** レッスンの日付を変える。レッスン録音の日付も同じ日付にする（個人練の録音は録った日のまま） */
export async function setLessonDate(db: SQLiteDatabase, id: string, date: string) {
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE lessons SET date = ? WHERE id = ?', date, id);
    await db.runAsync("UPDATE recordings SET date = ? WHERE lesson_id = ? AND kind = 'lesson'", date, id);
  });
}

/**
 * レッスンをほかのフォルダへ移すと何が起きるか（移す前に見せる）。
 * 曲は、移す先の同じ名前の曲に付け替える（reuse）。なければ移す先に作る（create）
 */
export async function lessonMovePlan(db: SQLiteDatabase, lessonId: string, toFolderId: string) {
  const songs = await lessonSongs(db, lessonId);
  const reuse: string[] = [];
  const create: string[] = [];
  for (const s of songs) ((await findSameSong(db, toFolderId, s.title)) ? reuse : create).push(s.title);
  const r = await db.getFirstAsync<{ lines: number; recordings: number; memos: number }>(
    `SELECT (SELECT COUNT(*) FROM lines WHERE lesson_id = $id) AS lines,
            (SELECT COUNT(*) FROM recordings WHERE lesson_id = $id) AS recordings,
            (SELECT COUNT(*) FROM memos WHERE lesson_id = $id) AS memos`,
    { $id: lessonId },
  );
  return { lines: r?.lines ?? 0, recordings: r?.recordings ?? 0, memos: r?.memos ?? 0, reuse, create };
}

/** このレッスンが使っている曲（トピックの曲と、このレッスン後の個人練の曲） */
async function lessonSongs(db: SQLiteDatabase, lessonId: string) {
  return db.getAllAsync<{ id: string; title: string }>(
    `SELECT id, title FROM songs WHERE id IN (
       SELECT song_id FROM lesson_topics WHERE lesson_id = $id AND song_id IS NOT NULL
       UNION SELECT song_id FROM recordings WHERE lesson_id = $id AND song_id IS NOT NULL
     ) ORDER BY created_at`,
    { $id: lessonId },
  );
}

/**
 * レッスンをほかのフォルダへ移す。やること・学んだこと・レッスン録音・このレッスン後の個人練（録音・メモ）も一緒に移る。
 * 曲は移す先の同じ名前の曲に付け替え、なければ移す先に作る。
 * このレッスンのためだけに作った曲（ほかのレッスン・メモ・録音で使っていない曲）は、元のフォルダに残さない
 */
export async function moveLesson(db: SQLiteDatabase, lessonId: string, toFolderId: string) {
  await db.withTransactionAsync(async () => {
    for (const s of await lessonSongs(db, lessonId)) {
      const elsewhere = await db.getFirstAsync<{ n: number }>(
        `SELECT (SELECT COUNT(*) FROM lesson_topics WHERE song_id = $s AND lesson_id <> $l)
              + (SELECT COUNT(*) FROM memos WHERE song_id = $s AND (lesson_id IS NULL OR lesson_id <> $l))
              + (SELECT COUNT(*) FROM recordings WHERE song_id = $s AND (lesson_id IS NULL OR lesson_id <> $l)) AS n`,
        { $s: s.id, $l: lessonId },
      );
      const only = (elsewhere?.n ?? 0) === 0;
      const same = await findSameSong(db, toFolderId, s.title);
      if (only && !same) {
        // このレッスンだけの曲は、曲ごと移す
        await db.runAsync('UPDATE songs SET folder_id = ? WHERE id = ?', toFolderId, s.id);
        continue;
      }
      const target = same?.id ?? (await addSong(db, toFolderId, s.title));
      await db.runAsync('UPDATE lesson_topics SET song_id = ? WHERE lesson_id = ? AND song_id = ?', target, lessonId, s.id);
      await db.runAsync('UPDATE recordings SET song_id = ? WHERE lesson_id = ? AND song_id = ?', target, lessonId, s.id);
      if (only) await db.runAsync('DELETE FROM songs WHERE id = ?', s.id);
    }
    await db.runAsync('UPDATE recordings SET folder_id = ? WHERE lesson_id = ?', toFolderId, lessonId);
    await db.runAsync('UPDATE memos SET folder_id = ? WHERE lesson_id = ?', toFolderId, lessonId);
    await db.runAsync('UPDATE lessons SET folder_id = ? WHERE id = ?', toFolderId, lessonId);
  });
}

/** 何も書かず、トピックも選ばず、録音もしなかったレッスンなら消す（ページを離れるとき） */
export async function dropLessonIfEmpty(db: SQLiteDatabase, id: string): Promise<boolean> {
  const r = await db.getFirstAsync<{ n: number }>(
    `SELECT (SELECT COUNT(*) FROM lesson_topics WHERE lesson_id = $id)
          + (SELECT COUNT(*) FROM lines WHERE lesson_id = $id)
          + (SELECT COUNT(*) FROM memos WHERE lesson_id = $id)
          + (SELECT COUNT(*) FROM recordings WHERE lesson_id = $id) AS n`,
    { $id: id },
  );
  if (!r || r.n > 0) return false;
  await db.runAsync('DELETE FROM lessons WHERE id = ?', id);
  return true;
}

// ── レッスンのトピック ──

async function nextTopicPos(db: SQLiteDatabase, lessonId: string) {
  const r = await db.getFirstAsync<{ p: number | null }>('SELECT MAX(pos) AS p FROM lesson_topics WHERE lesson_id = ?', lessonId);
  return (r?.p ?? -1) + 1;
}

export async function addSongTopic(db: SQLiteDatabase, lessonId: string, songId: string) {
  await db.runAsync(
    'INSERT INTO lesson_topics (lesson_id, key, song_id, label, pos) VALUES (?, ?, ?, NULL, ?)',
    lessonId, newId('k'), songId, await nextTopicPos(db, lessonId),
  );
}

export async function addWordTopic(db: SQLiteDatabase, lessonId: string, label: string) {
  await db.runAsync(
    'INSERT INTO lesson_topics (lesson_id, key, song_id, label, pos) VALUES (?, ?, NULL, ?, ?)',
    lessonId, newId('k'), label, await nextTopicPos(db, lessonId),
  );
}

export async function renameWordTopic(db: SQLiteDatabase, lessonId: string, key: string, label: string) {
  await db.runAsync('UPDATE lesson_topics SET label = ? WHERE lesson_id = ? AND key = ? AND song_id IS NULL', label, lessonId, key);
}

/** トピックを外す。その下に書いた行は「トピックなし」に戻す */
export async function removeTopic(db: SQLiteDatabase, lessonId: string, key: string) {
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE lines SET topic_key = NULL WHERE lesson_id = ? AND topic_key = ?', lessonId, key);
    await db.runAsync('UPDATE lesson_chapters SET topic_key = NULL WHERE lesson_id = ? AND topic_key = ?', lessonId, key);
    await db.runAsync('DELETE FROM lesson_topics WHERE lesson_id = ? AND key = ?', lessonId, key);
  });
}

// ── やること・学んだことの行 ──

export async function addLine(db: SQLiteDatabase, lessonId: string, kind: 'homework' | 'learned', topicKey: string | null, text: string) {
  const r = await db.getFirstAsync<{ p: number | null }>('SELECT MAX(pos) AS p FROM lines WHERE lesson_id = ?', lessonId);
  await db.runAsync(
    'INSERT INTO lines (id, lesson_id, kind, topic_key, text, at, pos) VALUES (?, ?, ?, ?, ?, NULL, ?)',
    newId('n'), lessonId, kind, topicKey, text, (r?.p ?? -1) + 1,
  );
}

/** 行を直す。名前のないしおりも、名前を書いたらふつうの行になる */
export async function updateLine(db: SQLiteDatabase, id: string, text: string) {
  await db.runAsync('UPDATE lines SET text = ?, bookmark = 0 WHERE id = ?', text, id);
}

export async function deleteLine(db: SQLiteDatabase, id: string) {
  await db.runAsync('DELETE FROM lines WHERE id = ?', id);
}

// ── メモ ──

export async function addMemo(
  db: SQLiteDatabase,
  m: { folderId: string; lessonId: string | null; songId: string | null; date: string; text: string },
) {
  await db.runAsync(
    'INSERT INTO memos (id, folder_id, lesson_id, song_id, date, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    newId('m'), m.folderId, m.lessonId, m.songId, m.date, m.text, Date.now(),
  );
}

export async function updateMemo(db: SQLiteDatabase, id: string, text: string) {
  await db.runAsync('UPDATE memos SET text = ? WHERE id = ?', text, id);
}

export async function deleteMemo(db: SQLiteDatabase, id: string) {
  await db.runAsync('DELETE FROM memos WHERE id = ?', id);
}

// ── 録音 ──

/**
 * 録音を足す。r.date は「もとにする日」（録った日）で、ここで「録音の日付」の決まりに合わせて決め直す。
 * レッスンに付く録音は、そのレッスンのフォルダに入れる（録音中にレッスンをほかのフォルダへ移したときのため）。
 * 曲がそのフォルダにないときは、移す先の同じ名前の曲に付け替える
 */
export async function addRecording(db: SQLiteDatabase, r: Omit<Recording, 'id' | 'marks'> & { id?: string }): Promise<string> {
  const id = r.id ?? newId('r');
  let { folderId, songId, date } = r;
  if (r.lessonId) {
    const l = await db.getFirstAsync<{ folder_id: string; date: string }>('SELECT folder_id, date FROM lessons WHERE id = ?', r.lessonId);
    if (l) {
      folderId = l.folder_id;
      date = recDate(r.kind, date, l.date);
      if (songId) songId = await songInFolder(db, songId, folderId);
    }
  }
  await db.runAsync(
    `INSERT INTO recordings (id, folder_id, kind, lesson_id, song_id, date, duration, note, file, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, folderId, r.kind, r.lessonId, songId, date, r.duration, r.note, r.file, Date.now(),
  );
  return id;
}

/**
 * 録音の日付（docs/requirements.md「録音の日付」）。base はもとにする日（録った日・ファイルの日付）
 * - レッスン録音：レッスンの日付
 * - レッスン後の個人練：もとにする日。レッスンの日付より前なら、レッスンの日付
 * - レッスンと関係ない録音：もとにする日
 */
function recDate(kind: Recording['kind'], base: string, lessonDate: string | null): string {
  if (!lessonDate) return base;
  if (kind === 'lesson') return lessonDate;
  return base < lessonDate ? lessonDate : base;
}

/** created_at（ミリ秒）を端末の日付 YYYY-MM-DD に */
function ymdOf(ms: number) {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * 個人練・曲の録音を直す（docs/requirements.md「録音を直す」）。曲（null は曲なし）・どのレッスンの後か（null は関係なし）・メモ。
 * レッスンにも曲にも付かない録音はどこにも出ないので、呼ぶ側で止める。
 * 「どのレッスンの後か」を変えたときだけ、日付をもとにする日から決め直す
 */
export async function updateRecording(db: SQLiteDatabase, id: string, v: { songId: string | null; lessonId: string | null; note: string }) {
  const r = await db.getFirstAsync<{ lesson_id: string | null; date: string; created_at: number }>(
    'SELECT lesson_id, date, created_at FROM recordings WHERE id = ?',
    id,
  );
  if (!r) return;
  let date = r.date;
  if (r.lesson_id !== v.lessonId) {
    const l = v.lessonId ? await db.getFirstAsync<{ date: string }>('SELECT date FROM lessons WHERE id = ?', v.lessonId) : null;
    date = recDate(v.lessonId ? 'practice' : 'song', ymdOf(r.created_at), l?.date ?? null);
  }
  await db.runAsync(
    'UPDATE recordings SET song_id = ?, lesson_id = ?, kind = ?, note = ?, date = ? WHERE id = ?',
    v.songId, v.lessonId, v.lessonId ? 'practice' : 'song', v.note, date, id,
  );
}

export async function setRecordingNote(db: SQLiteDatabase, id: string, note: string) {
  await db.runAsync('UPDATE recordings SET note = ? WHERE id = ?', note, id);
}

/** 行に録音の経過時間を付けて足す（レッスンの録音中に書いた行） */
export async function addLineAt(db: SQLiteDatabase, lessonId: string, topicKey: string | null, text: string, at: number) {
  const r = await db.getFirstAsync<{ p: number | null }>('SELECT MAX(pos) AS p FROM lines WHERE lesson_id = ?', lessonId);
  await db.runAsync(
    "INSERT INTO lines (id, lesson_id, kind, topic_key, text, at, pos) VALUES (?, ?, 'learned', ?, ?, ?, ?)",
    newId('n'), lessonId, topicKey, text, at, (r?.p ?? -1) + 1,
  );
}

// ── しおり・チャプター ──

/** レッスン録音のしおり：学んだことの行として入れる */
export async function addLessonMark(db: SQLiteDatabase, lessonId: string, topicKey: string | null, text: string, at: number, bookmark: boolean) {
  const r = await db.getFirstAsync<{ p: number | null }>('SELECT MAX(pos) AS p FROM lines WHERE lesson_id = ?', lessonId);
  await db.runAsync(
    "INSERT INTO lines (id, lesson_id, kind, topic_key, text, at, pos, bookmark) VALUES (?, ?, 'learned', ?, ?, ?, ?, ?)",
    newId('n'), lessonId, topicKey, text, at, (r?.p ?? -1) + 1, bookmark ? 1 : 0,
  );
}

/** 個人練などのしおり：その録音に付ける */
export async function addRecMark(db: SQLiteDatabase, recordingId: string, text: string, at: number, bookmark: boolean) {
  await db.runAsync(
    'INSERT INTO rec_marks (id, recording_id, at, text, bookmark, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    newId('k'), recordingId, at, text, bookmark ? 1 : 0, Date.now(),
  );
}

/** 個人練などのしおりを直す。名前のないしおりも、名前を書いたらふつうのしおりになる */
export async function updateRecMark(db: SQLiteDatabase, id: string, text: string) {
  await db.runAsync('UPDATE rec_marks SET text = ?, bookmark = 0 WHERE id = ?', text, id);
}

export async function deleteRecMark(db: SQLiteDatabase, id: string) {
  await db.runAsync('DELETE FROM rec_marks WHERE id = ?', id);
}

/**
 * 区間（from〜to 秒）のトピックを決める。区切りを入れ、その区間にあるしおり（時間の付いた行）も同じトピックへ移す。
 * 区切りを打つときも、これでトピックなしの区間を入れる
 * （区間とその中のしおりのトピックが食い違うと、レッスンページと再生画面で見出しが変わってしまうため）
 */
export async function setChapterTopic(db: SQLiteDatabase, lessonId: string, from: number, to: number, topicKey: string | null) {
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'INSERT INTO lesson_chapters (lesson_id, at, topic_key) VALUES (?, ?, ?) ON CONFLICT(lesson_id, at) DO UPDATE SET topic_key = excluded.topic_key',
      lessonId, from, topicKey,
    );
    await db.runAsync("UPDATE lines SET topic_key = ? WHERE lesson_id = ? AND kind = 'learned' AND at >= ? AND at < ?", topicKey, lessonId, from, to);
  });
}

/**
 * 区切りを消す。消した区間（at〜to）は前のチャプターとつながるので、その中のしおりも前のチャプターのトピックへ移す
 */
export async function removeChapterCut(db: SQLiteDatabase, lessonId: string, at: number, to: number, prevTopicKey: string | null) {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM lesson_chapters WHERE lesson_id = ? AND at = ?', lessonId, at);
    await db.runAsync("UPDATE lines SET topic_key = ? WHERE lesson_id = ? AND kind = 'learned' AND at >= ? AND at < ?", prevTopicKey, lessonId, at, to);
  });
}

/**
 * 録音を消す。元に戻せない。
 * - レッスン録音：書いた行は残し（録音の時間は外れる）、名前のないしおりとチャプターの区切りは消す
 * - ほかの録音：しおりも一緒に消える
 * 消したファイル名を返す
 */
export async function deleteRecording(db: SQLiteDatabase, id: string): Promise<string | null> {
  const r = await db.getFirstAsync<{ file: string; kind: string; lesson_id: string | null }>('SELECT file, kind, lesson_id FROM recordings WHERE id = ?', id);
  if (!r) return null;
  await db.withTransactionAsync(async () => {
    if (r.kind === 'lesson' && r.lesson_id) {
      await db.runAsync('DELETE FROM lines WHERE lesson_id = ? AND bookmark = 1', r.lesson_id);
      await db.runAsync('UPDATE lines SET at = NULL WHERE lesson_id = ?', r.lesson_id);
      await db.runAsync('DELETE FROM lesson_chapters WHERE lesson_id = ?', r.lesson_id);
    }
    await db.runAsync('DELETE FROM recordings WHERE id = ?', id);
  });
  return r.file;
}

/**
 * 保存しなかった（破棄・保存失敗）レッスン録音のために付いた時間を片付ける。
 * そのレッスンに保存済みのレッスン録音があれば、その時間なので触らない
 */
export async function clearUnsavedLessonTimes(db: SQLiteDatabase, lessonId: string) {
  const has = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM recordings WHERE lesson_id = ? AND kind = 'lesson'", lessonId);
  if (has && has.n > 0) return;
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM lines WHERE lesson_id = ? AND bookmark = 1', lessonId);
    await db.runAsync('UPDATE lines SET at = NULL WHERE lesson_id = ?', lessonId);
    await db.runAsync('DELETE FROM lesson_chapters WHERE lesson_id = ?', lessonId);
  });
}

/** 曲ページから録った録音：直近のレッスン後の個人練にするか、曲だけの録音にするか */
export async function setRecordingLesson(db: SQLiteDatabase, id: string, lessonId: string | null) {
  await db.runAsync('UPDATE recordings SET lesson_id = ?, kind = ? WHERE id = ?', lessonId, lessonId ? 'practice' : 'song', id);
}
