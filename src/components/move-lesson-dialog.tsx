import { useSQLiteContext } from 'expo-sqlite';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { C } from '@/constants/colors';
import * as repo from '@/db/repo';
import type { Lesson } from '@/data/types';
import { useLoadedState } from '@/state/app-state';
import { Dialog, DialogButtons, dialogStyles } from './dialog';
import { Icon } from './icon';
import { useNotice } from './notice';

type Plan = Awaited<ReturnType<typeof repo.lessonMovePlan>>;

// レッスンをほかのフォルダへ移す（docs/requirements.md「ほかのフォルダへ移す」）。
// 移す先を選ぶ → 移る件数と、付け替える曲・作る曲を曲名で出して確かめる。移す先が1つしかなければ、すぐ確かめる段から
export function MoveLessonDialog({ lesson, visible, onClose }: { lesson: Lesson; visible: boolean; onClose: () => void }) {
  const db = useSQLiteContext();
  const { data, act, setFolderId } = useLoadedState();
  const notice = useNotice();
  const others = data.folders.filter((f) => f.id !== lesson.folderId);
  const [to, setTo] = useState<string | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const moved = useRef<string | null>(null);

  const choose = async (id: string) => {
    setTo(id);
    setPlan(await repo.lessonMovePlan(db, lesson.id, id));
  };
  // 開いたとき：移す先が1つなら、選ぶ段を飛ばす
  const [was, setWas] = useState(false);
  if (was !== visible) {
    setWas(visible);
    if (visible) {
      setTo(null);
      setPlan(null);
      if (others.length === 1) choose(others[0].id);
    }
  }

  const target = data.folders.find((f) => f.id === to);
  const move = async () => {
    if (!target) return;
    moved.current = target.name;
    onClose();
    await act((db) => repo.moveLesson(db, lesson.id, target.id));
    // 移したレッスンが見えるように、今のフォルダも移す先にする
    setFolderId(target.id);
  };

  return (
    <Dialog
      visible={visible}
      onClose={onClose}
      onClosed={() => {
        if (moved.current) notice.show(`「${moved.current}」へ移しました`);
        moved.current = null;
      }}>
      {!plan || !target ? (
        <>
          <View style={dialogStyles.body}>
            <Text style={dialogStyles.title}>どのフォルダへ移しますか</Text>
          </View>
          {others.map((f) => (
            <Pressable
              key={f.id}
              onPress={() => choose(f.id)}
              style={({ pressed }) => [styles.opt, pressed && { backgroundColor: C.hl }]}
              accessibilityRole="button">
              <Text style={styles.optText} numberOfLines={1}>
                {f.name}
              </Text>
              <Icon name="chevron" size={14} color={C.chevron} />
            </Pressable>
          ))}
          <DialogButtons buttons={[{ label: 'やめる', onPress: onClose }]} />
        </>
      ) : (
        <>
          <View style={dialogStyles.body}>
            <Text style={dialogStyles.title}>「{target.name}」へ移す</Text>
            <Text style={styles.msg}>{summary(plan)}</Text>
            {plan.reuse.length > 0 && <Text style={styles.msg}>{quote(plan.reuse)}は、「{target.name}」の同じ名前の曲に付け替えます。</Text>}
            {plan.create.length > 0 && <Text style={styles.msg}>{quote(plan.create)}は、「{target.name}」に作ります。</Text>}
          </View>
          <DialogButtons
            buttons={[
              { label: 'やめる', onPress: onClose },
              { label: '移す', strong: true, onPress: move },
            ]}
          />
        </>
      )}
    </Dialog>
  );
}

function summary(p: Plan) {
  const parts = [p.lines > 0 && `やること・学んだこと${p.lines}行`, p.recordings > 0 && `録音${p.recordings}件`, p.memos > 0 && `個人練のメモ${p.memos}件`].filter(Boolean);
  return parts.length ? `${parts.join('、')}も一緒に移ります。` : 'このレッスンを移します。';
}

const quote = (titles: string[]) => titles.map((t) => `「${t}」`).join('');

const styles = StyleSheet.create({
  msg: { fontSize: 14, lineHeight: 20, color: C.fg, textAlign: 'center' },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 13, paddingHorizontal: 18, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  optText: { flex: 1, fontSize: 17, color: C.fg },
});
