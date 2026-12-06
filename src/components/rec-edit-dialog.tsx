import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { C } from '@/constants/colors';
import * as repo from '@/db/repo';
import type { Recording } from '@/data/types';
import { fmtDate } from '@/lib/date';
import { lessonsOf, useLoadedState } from '@/state/app-state';
import { Dialog, DialogButtons, dialogStyles } from './dialog';
import { Icon } from './icon';
import { songOrder, songTitle } from './song-picker';

type Stage = 'main' | 'song' | 'lesson';

// 録音を直す（docs/requirements.md「録音を直す」）。個人練・レッスンと関係ない録音の、メモ・曲・どのレッスンの後か。
// 曲と「どのレッスンの後か」は、同じ枠の中で一覧に切り替えて選ぶ（枠の上に枠を重ねない）。
// レッスンにも曲にも付かない録音はどこにも出ないので、どちらかを選ぶまで保存できない
export function RecEditDialog({ rec, visible, onClose }: { rec: Recording; visible: boolean; onClose: () => void }) {
  const { data, act } = useLoadedState();
  const [stage, setStage] = useState<Stage>('main');
  const [note, setNote] = useState(rec.note);
  const [songId, setSongId] = useState(rec.songId);
  const [lessonId, setLessonId] = useState(rec.lessonId);
  const [newSong, setNewSong] = useState<string | null>(null);
  const [allLessons, setAllLessons] = useState(false);
  // 同じ名前の曲を使ったときの知らせ（枠の上には通知が出ないので、枠の中に書く）
  const [sameSong, setSameSong] = useState<string | null>(null);
  const [was, setWas] = useState(false);
  if (was !== visible) {
    setWas(visible);
    if (visible) {
      setStage('main');
      setNote(rec.note);
      setSongId(rec.songId);
      setLessonId(rec.lessonId);
      setNewSong(null);
      setAllLessons(false);
      setSameSong(null);
    }
  }

  const lessons = lessonsOf(data, rec.folderId);
  const lessonName = (id: string | null) => {
    const l = id ? lessons.find((x) => x.id === id) : undefined;
    return l ? `${fmtDate(l.date)}のレッスン後` : 'レッスンと関係なし';
  };
  const canSave = !!songId || !!lessonId;
  const save = async () => {
    if (!canSave) return;
    onClose();
    await act((db) => repo.updateRecording(db, rec.id, { songId, lessonId, note: note.trim() }));
  };
  const addSong = async () => {
    const t = newSong?.trim();
    if (!t) return;
    const r = await act((db) => repo.addOrFindSong(db, rec.folderId, t));
    setSongId(r.id);
    setNewSong(null);
    setStage('main');
    setSameSong(r.existed ? r.title : null);
  };

  // 「どのレッスンの後か」の並び：直近のレッスン → レッスンと関係なし → その前の2回 → 「前のレッスン（N）…」
  // 1年で50回分になると、ほとんど選ばない古いレッスンが並ぶため
  const older = lessons.slice(3);
  const lessonChoices: (string | null)[] = [...lessons.slice(0, 1), null, ...lessons.slice(1, 3), ...(allLessons ? older : [])].map((l) => (l ? l.id : null));
  if (lessonId && !lessonChoices.includes(lessonId)) lessonChoices.push(lessonId);

  return (
    <Dialog visible={visible} onClose={onClose} closeOnBackdrop={false}>
      {stage === 'main' && (
        <>
          <View style={dialogStyles.body}>
            <Text style={dialogStyles.title}>録音を直す</Text>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="メモ"
              placeholderTextColor={C.muted}
              style={styles.input}
              returnKeyType="done"
              accessibilityLabel="録音のメモ"
            />
          </View>
          <Field label="曲" value={songTitle(data.songs, songId)} song={!!songId} onPress={() => setStage('song')} />
          {!!sameSong && <Text style={styles.same}>すでにある「{sameSong}」を使います</Text>}
          <Field label="レッスン" value={lessonName(lessonId)} onPress={() => setStage('lesson')} />
          {!canSave && <Text style={styles.warn}>曲かレッスンのどちらかを選んでください（どちらもないと、どこにも出ません）</Text>}
          <DialogButtons
            buttons={[
              { label: 'やめる', onPress: onClose },
              { label: '保存', strong: true, disabled: !canSave, onPress: save },
            ]}
          />
        </>
      )}

      {stage === 'song' && (
        <>
          <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
            {songOrder(data, rec.folderId, lessonId).map((id) => (
              <Choice key={id} on={songId === id} onPress={() => (setSongId(id), setStage('main'))}>
                <Icon name="note" size={12} color={C.muted} />
                <Text style={styles.optText} numberOfLines={1}>
                  {songTitle(data.songs, id)}
                </Text>
              </Choice>
            ))}
            <Choice on={songId === null} onPress={() => (setSongId(null), setStage('main'))}>
              <Text style={styles.optText}>曲なし（スケール・基礎練習など）</Text>
            </Choice>
            {newSong === null ? (
              <Pressable onPress={() => setNewSong('')} style={styles.opt}>
                <View style={styles.ck} />
                <Text style={[styles.optText, { color: C.accentDark }]}>＋ 曲を追加…</Text>
              </Pressable>
            ) : (
              <View style={styles.newRow}>
                <TextInput
                  value={newSong}
                  onChangeText={setNewSong}
                  placeholder="曲名"
                  placeholderTextColor={C.muted}
                  autoFocus
                  style={styles.newInput}
                  returnKeyType="done"
                  onSubmitEditing={addSong}
                />
                <Pressable onPress={addSong} style={styles.newBtn}>
                  <Text style={styles.newBtnText}>追加</Text>
                </Pressable>
              </View>
            )}
          </ScrollView>
          <DialogButtons buttons={[{ label: 'もどる', onPress: () => setStage('main') }]} />
        </>
      )}

      {stage === 'lesson' && (
        <>
          <ScrollView style={styles.list}>
            {lessonChoices.map((id) => (
              <Choice key={id ?? 'none'} on={lessonId === id} onPress={() => (setLessonId(id), setStage('main'))}>
                <Text style={styles.optText}>{lessonName(id)}</Text>
              </Choice>
            ))}
            {!allLessons && older.length > 0 && (
              <Pressable onPress={() => setAllLessons(true)} style={styles.opt}>
                <View style={styles.ck} />
                <Text style={[styles.optText, { color: C.accentDark }]}>前のレッスン（{older.length}）…</Text>
              </Pressable>
            )}
          </ScrollView>
          <DialogButtons buttons={[{ label: 'もどる', onPress: () => setStage('main') }]} />
        </>
      )}
    </Dialog>
  );
}

function Field({ label, value, song, onPress }: { label: string; value: string; song?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.field, pressed && { backgroundColor: C.hl }]} accessibilityRole="button" accessibilityLabel={`${label} ${value}`}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.fieldValue}>
        {song && <Icon name="note" size={12} color={C.muted} />}
        <Text style={styles.fieldText} numberOfLines={1}>
          {value}
        </Text>
      </View>
      <Icon name="chevron" size={13} color={C.chevron} />
    </Pressable>
  );
}

function Choice({ on, onPress, children }: { on: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.opt, pressed && { backgroundColor: C.hl }]} accessibilityRole="radio" accessibilityState={{ checked: on }}>
      <View style={styles.ck}>{on && <Icon name="check" size={15} color={C.accent} />}</View>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  input: { marginTop: 8, height: 40, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line, backgroundColor: C.bg, paddingHorizontal: 10, fontSize: 16, color: C.fg },
  field: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 18, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  fieldLabel: { width: 60, fontSize: 14, color: C.muted },
  fieldValue: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 4 },
  fieldText: { flexShrink: 1, fontSize: 16, color: C.fg },
  same: { paddingHorizontal: 18, paddingBottom: 8, fontSize: 13, color: C.muted },
  warn: { paddingHorizontal: 18, paddingBottom: 12, fontSize: 13, lineHeight: 18, color: C.rec, textAlign: 'center' },
  list: { maxHeight: 360, paddingVertical: 6 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 12, paddingHorizontal: 14 },
  ck: { width: 20, alignItems: 'center' },
  optText: { flexShrink: 1, fontSize: 16, color: C.fg },
  newRow: { flexDirection: 'row', gap: 8, padding: 10 },
  newInput: { flex: 1, minWidth: 0, height: 42, borderRadius: 12, backgroundColor: C.bg, paddingHorizontal: 12, fontSize: 16, color: C.fg },
  newBtn: { backgroundColor: C.accent, borderRadius: 12, paddingHorizontal: 14, justifyContent: 'center' },
  newBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
