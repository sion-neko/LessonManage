import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useSyncExternalStore } from 'react';

import * as repo from '@/db/repo';
import type { LearnedOrder } from '@/lib/learned-order';

// 学んだことの並べ方（時間順／トピックごと）。ホームとレッスンページで同じ設定を使い、次に開いたときも覚えておく
const KEY = 'learned_order';
let value: LearnedOrder = 'time';
let loaded = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function useLearnedOrder(): [LearnedOrder, (v: LearnedOrder) => void] {
  const db = useSQLiteContext();
  const v = useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => value,
  );
  useEffect(() => {
    if (loaded) return;
    loaded = true;
    repo.getSetting(db, KEY).then((s) => {
      if (s === 'time' || s === 'topic') {
        value = s;
        emit();
      }
    });
  }, [db]);
  const set = useCallback(
    (next: LearnedOrder) => {
      value = next;
      emit();
      repo.setSetting(db, KEY, next);
    },
    [db],
  );
  return [v, set];
}
