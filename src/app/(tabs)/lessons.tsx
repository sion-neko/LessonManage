import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SwipeDelete, useDeleter } from '@/components/delete-sheet';
import { FolderHeader } from '@/components/folder-header';
import { Blank, PlusButton } from '@/components/ui';
import { C } from '@/constants/colors';
import type { AppData, Lesson } from '@/data/types';
import { lessonsOf, topicLabel, useLoadedState } from '@/state/app-state';
import { fmtDur } from '@/state/recorder';

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
const parse = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** 一覧の1行に出すもの：トピック、レッスン録音の長さ、そのあとの個人練の回数 */
function summary(data: AppData, l: Lesson) {
  const recs = data.recordings.filter((r) => r.lessonId === l.id);
  const lessonRec = recs.find((r) => r.kind === 'lesson');
  return {
    topics: l.topics.map((t) => topicLabel(data, t)),
    rec: lessonRec ? fmtDur(lessonRec.duration) : null,
    practice: recs.filter((r) => r.kind === 'practice').length,
    homework: l.homework.length,
  };
}

export default function LessonsScreen() {
  const { data, folder, addLesson } = useLoadedState();
  const lessons = lessonsOf(data, folder?.id);
  const del = useDeleter();
  const newLesson = async () => {
    if (!folder) return;
    const id = await addLesson(folder.id);
    router.push({ pathname: '/lesson/[id]', params: { id } });
  };
  const open = (l: Lesson) => router.push({ pathname: '/lesson/[id]', params: { id: l.id } });

  // 月ごとに分ける（新しい順）。カードの日付の札には月を書かないので、月は見出しで示す
  const months: { label: string; lessons: Lesson[] }[] = [];
  for (const l of lessons) {
    const d = parse(l.date);
    const label = `${d.getFullYear()}年${d.getMonth() + 1}月`;
    const last = months[months.length - 1];
    if (last?.label === label) last.lessons.push(l);
    else months.push({ label, lessons: [l] });
  }

  return (
    <View style={styles.screen}>
      <FolderHeader />
      <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
        {lessons.length === 0 ? (
          <Blank title="レッスンはまだありません" body="右下の＋で、今日のレッスンを作れます。" />
        ) : (
          months.map((m) => (
            <View key={m.label}>
              <Text style={styles.month}>{m.label}</Text>
              <View style={styles.cards}>
                {m.lessons.map((l) => (
                  // 左へスワイプして出る削除が、カードの角丸からはみ出さないように
                  <View key={l.id} style={styles.cardClip}>
                    <SwipeDelete onDelete={() => del.lesson(l)}>
                      <LessonCard data={data} lesson={l} onPress={() => open(l)} />
                    </SwipeDelete>
                  </View>
                ))}
              </View>
            </View>
          ))
        )}
      </ScrollView>
      <PlusButton label="新しいレッスン" onPress={newLesson} />
      {del.sheet}
    </View>
  );
}

/** 録音の長さ・個人練の回数を、小さな灰色の文字で */
function Meta({ s }: { s: ReturnType<typeof summary> }) {
  const parts = [s.rec && `録音 ${s.rec}`, s.practice > 0 && `個人練 ${s.practice}回`].filter(Boolean) as string[];
  if (parts.length === 0) return null;
  return <Text style={styles.meta}>{parts.join('　·　')}</Text>;
}

// レッスン1回を1枚のカードに。左にカレンダーの札のような日にちと曜日、右にトピック（3つまで）と録音・個人練。
// 日付と学んだことの1行目だけの一覧では、どのレッスンで何をしたか分からなかったため
function LessonCard({ data, lesson, onPress }: { data: AppData; lesson: Lesson; onPress: () => void }) {
  const s = summary(data, lesson);
  const d = parse(lesson.date);
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [card.card, pressed && { backgroundColor: C.hl }]}>
      <View style={card.cal}>
        <Text style={card.week}>{WEEK[d.getDay()]}</Text>
        <Text style={card.day}>{d.getDate()}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        {s.topics.length === 0 && <Text style={card.none}>トピックなし</Text>}
        {s.topics.slice(0, 3).map((t, i) => (
          <Text key={i} style={card.topic} numberOfLines={1}>
            {t}
          </Text>
        ))}
        <Meta s={s} />
      </View>
    </Pressable>
  );
}
const card = StyleSheet.create({
  card: { flexDirection: 'row', gap: 14, padding: 14, backgroundColor: C.card },
  cal: { width: 48, alignItems: 'center', paddingTop: 2 },
  week: { fontSize: 12, fontWeight: '700', color: C.accent },
  day: { fontSize: 28, fontWeight: '700', color: C.fg, lineHeight: 32 },
  topic: { fontSize: 15, fontWeight: '600', color: C.fg },
  none: { fontSize: 15, color: C.muted },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  cards: { marginHorizontal: 16, gap: 10 },
  cardClip: { borderRadius: 16, overflow: 'hidden' },
  month: { fontSize: 13, color: C.muted, paddingTop: 22, paddingBottom: 7, paddingHorizontal: 32 },
  meta: { marginTop: 3, fontSize: 13, color: C.muted },
});
