import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import * as repo from '@/db/repo';
import { seedIfAsked } from '@/db/seed';
import { deleteRecordingFiles } from '@/lib/audio-files';
import type { AppData, Folder, Lesson, Line, Song, Topic } from '@/data/types';
import { todayYmd } from '@/lib/date';

const CURRENT_FOLDER = 'currentFolderId';

type AppState = {
  /** 読み込みが終わるまで null */
  data: AppData | null;
  folder: Folder | undefined;
  setFolderId: (id: string) => void;
  addFolder: (name: string) => Promise<void>;
  updateFolder: (id: string, name: string) => Promise<void>;
  folderContents: (id: string) => Promise<{ lessons: number; songs: number; recordings: number }>;
  deleteFolder: (id: string) => Promise<void>;
  /** 今日のレッスンを作り、その ID を返す */
  addLesson: (folderId: string) => Promise<string>;
  /** db/repo.ts の書き込みを走らせ、読み直す。例：act((db) => repo.addLine(db, ...)) */
  act: <T>(write: (db: SQLiteDatabase) => Promise<T>) => Promise<T>;
};

const Ctx = createContext<AppState | null>(null);

// データは SQLite に置き、書いたら全部読み直す（量が少ないうちはこれで足りる）
export function AppStateProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [data, setData] = useState<AppData | null>(null);
  const [folderId, setFolderIdState] = useState<string | null>(null);

  const reload = useCallback(async () => setData(await repo.loadAll(db)), [db]);

  useEffect(() => {
    (async () => {
      await seedIfAsked(db);
      setFolderIdState(await repo.getSetting(db, CURRENT_FOLDER));
      await reload();
    })();
  }, [db, reload]);

  const setFolderId = useCallback(
    (id: string) => {
      setFolderIdState(id);
      repo.setSetting(db, CURRENT_FOLDER, id);
    },
    [db],
  );

  const value = useMemo<AppState>(() => {
    // 保存していたフォルダが消えていたら、最初のフォルダにする
    const folder = data?.folders.find((f) => f.id === folderId) ?? data?.folders[0];
    return {
      data,
      folder,
      setFolderId,
      addFolder: async (name) => {
        const id = await repo.addFolder(db, name);
        setFolderId(id);
        await reload();
      },
      updateFolder: async (id, name) => {
        await repo.updateFolder(db, id, name);
        await reload();
      },
      folderContents: (id) => repo.folderContents(db, id),
      deleteFolder: async (id) => {
        const files = await repo.deleteFolder(db, id);
        deleteRecordingFiles(files);
        await reload();
      },
      addLesson: async (fid) => {
        const id = await repo.addLesson(db, fid, todayYmd());
        await reload();
        return id;
      },
      act: async (write) => {
        const r = await write(db);
        await reload();
        return r;
      },
    };
  }, [data, folderId, db, reload, setFolderId]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppState() {
  const v = useContext(Ctx);
  if (!v) throw new Error('AppStateProvider の外で useAppState が呼ばれた');
  return v;
}

/** 読み込みが終わった後の画面で使う */
export function useLoadedState() {
  const s = useAppState();
  if (!s.data) throw new Error('データの読み込み前に使われた');
  return { ...s, data: s.data };
}

/** フォルダのレッスンを新しい順に */
export function lessonsOf(data: AppData, folderId: string | undefined): Lesson[] {
  return data.lessons.filter((l) => l.folderId === folderId).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export function songsOf(data: AppData, folderId: string | undefined): Song[] {
  return data.songs.filter((s) => s.folderId === folderId);
}

/**
 * 学んだことの行の並び：録音の時間がある行は時間順、時間のない行（録音の外で書いたもの）はそのあとに書いた順。
 * 書いた順のままだと、聞き返しながら足したしおりが時間とばらばらに並んで読みにくいため
 */
export function byTime(lines: Line[]): Line[] {
  const timed = lines.filter((n) => n.at != null).sort((a, b) => (a.at as number) - (b.at as number));
  return [...timed, ...lines.filter((n) => n.at == null)];
}

export function topicLabel(data: AppData, t: Topic): string {
  if (t.kind === 'word') return t.label;
  return data.songs.find((s) => s.id === t.songId)?.title ?? '（消えた曲）';
}
