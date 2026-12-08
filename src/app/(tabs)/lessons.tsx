import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SwipeDelete, useDeleter } from '@/components/delete-sheet';
import { FolderHeader } from '@/components/folder-header';
import { Blank, PlusButton } from '@/components/ui';
import { C } from '@/constants/colors';
import type { AppData, Lesson } from '@/data/types';
import { isHoliday } from '@/lib/holidays';
import { colorOf, topicColors } from '@/lib/topic-color';
import { lessonsOf, topicLabel, useLoadedState } from '@/state/app-state';

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
const parse = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
};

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

// レッスン1回を1枚のカードに。左にカレンダーの札のような日にちと曜日、右にトピックを1行に1つずつ（2つまで。3つ目からは「ほか○つ」）。
// - 日付と学んだことの1行目だけの一覧では、どのレッスンで何をしたか分からなかったため、トピックを出す
// - トピックを1行につなげると、曲名の中の空白と切れ目の区別がつかないので、1行に1つにする
// - どのカードも2行分の高さにそろえる（トピックの数で高さが変わると、一覧ががたつくため）
// - 録音の長さなどは出さない（一覧で探す手がかりは日付とトピック。録音はページを開けば分かる）
function LessonCard({ data, lesson, onPress }: { data: AppData; lesson: Lesson; onPress: () => void }) {
  // トピックの色（レッスンページと同じ色）の小さな四角を、名前の前に
  const colors = topicColors(lesson.topics);
  const topics = lesson.topics.map((t) => ({ label: topicLabel(data, t), color: colorOf(colors, t.key) }));
  const shown = topics.slice(0, 2);
  const rest = topics.length - shown.length;
  const d = parse(lesson.date);
  // 曜日の色：土曜は青、日曜・祝日は赤、平日は紺。祝日は「火・祝」のように書き添える
  const holiday = isHoliday(d);
  const weekColor = d.getDay() === 0 || holiday ? C.sunday : d.getDay() === 6 ? C.saturday : C.accent;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [card.card, pressed && { backgroundColor: C.hl }]}>
      <View style={card.cal}>
        <Text style={[card.week, { color: weekColor }]}>
          {WEEK[d.getDay()]}
          {holiday && '・祝'}
        </Text>
        <Text style={card.day}>{d.getDate()}</Text>
      </View>
      <View style={card.body}>
        {shown.length === 0 && <Text style={[card.topic, { color: C.muted }]}>トピックなし</Text>}
        {shown.map((t, i) => (
          <View key={i} style={card.row}>
            <View style={[card.dot, { backgroundColor: t.color }]} />
            <Text style={card.topic} numberOfLines={1}>
              {t.label}
            </Text>
            {i === shown.length - 1 && rest > 0 && <Text style={card.rest}>ほか{rest}つ</Text>}
          </View>
        ))}
      </View>
    </Pressable>
  );
}
const card = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: C.card },
  cal: { width: 44, alignItems: 'center' },
  week: { fontSize: 12, fontWeight: '700' },
  day: { fontSize: 26, fontWeight: '700', color: C.fg, lineHeight: 30 },
  body: { flex: 1, minWidth: 0, minHeight: 52, justifyContent: 'center', gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 2.5 },
  // 太くするとどの行も主張が強すぎるので、ふつうの太さに。日にちの札より一段控えめな黒
  topic: { flexShrink: 1, fontSize: 16, lineHeight: 24, color: '#3a3a3c' },
  rest: { fontSize: 13, color: C.muted },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  cards: { marginHorizontal: 16, gap: 10 },
  cardClip: { borderRadius: 16, overflow: 'hidden' },
  month: { fontSize: 13, color: C.muted, paddingTop: 22, paddingBottom: 7, paddingHorizontal: 32 },
});
