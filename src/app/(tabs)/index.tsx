import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { FolderHeader } from '@/components/folder-header';
import { Icon } from '@/components/icon';
import { RecordDock } from '@/components/play-bar';
import { Blank, GoButton } from '@/components/ui';
import { C } from '@/constants/colors';
import type { Line, Topic } from '@/data/types';
import { fmtDate, todayYmd } from '@/lib/date';
import { lessonsOf, topicLabel, useLoadedState } from '@/state/app-state';
import { useRecorder } from '@/state/recorder';

// ホーム：選んでいるフォルダの直近のレッスンを1画面で
export default function HomeScreen() {
  const { data, folder, addLesson } = useLoadedState();
  const lesson = lessonsOf(data, folder?.id)[0];
  const rec = useRecorder();
  const today = useToday();
  // 個人練：録る前の録音の画面を開き、そこで曲を選んで録り始める
  const recordPractice = () => {
    if (rec.target) Alert.alert('録音中です', 'ほかの録音を止めてから');
    else if (lesson) router.push({ pathname: '/recording', params: { lessonId: lesson.id, from: 'home' } });
  };

  // 連打で同じ日のレッスンが2つできないように、作っている間は受け付けない
  const creating = useRef(false);
  const newLesson = async () => {
    if (!folder || creating.current) return;
    creating.current = true;
    try {
      const id = await addLesson(folder.id);
      router.push({ pathname: '/lesson/[id]', params: { id } });
    } finally {
      creating.current = false;
    }
  };

  if (!lesson) {
    return (
      <View style={styles.screen}>
        <FolderHeader />
        <ScrollView>
          <Blank title={`${folder?.name ?? ''}のレッスンはまだありません`} body="レッスンの日に作ると、学んだこととやることがここに出ます。">
            <GoButton label="最初のレッスン" icon="plus" onPress={newLesson} />
          </Blank>
        </ScrollView>
      </View>
    );
  }

  // 学んだことをトピックごとに（トピックなしの行を先頭に）
  const groups: { topic: Topic | null; lines: Line[] }[] = [null, ...lesson.topics]
    .map((t) => ({ topic: t, lines: lesson.learned.filter((n) => n.topicKey === (t ? t.key : null)) }))
    .filter((g) => g.lines.length > 0);

  return (
    <View style={styles.screen}>
      <FolderHeader />
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        {/* レッスンの日に開いたとき、ほかのタブへ行かずに今日のレッスンを作れるように。今日のぶんを作ったら消える */}
        {lesson.date !== today && (
          <Pressable
            onPress={newLesson}
            style={({ pressed }) => [styles.today, pressed && { backgroundColor: C.hl }]}
            accessibilityRole="button">
            <Icon name="plus" size={16} color={C.accentDark} />
            <Text style={styles.todayText}>今日のレッスン</Text>
          </Pressable>
        )}
        <View style={styles.hero}>
          <View style={styles.cap}>
            <Text style={styles.capText}>{fmtDate(lesson.date)}</Text>
            <Pressable onPress={() => router.push({ pathname: '/lesson/[id]', params: { id: lesson.id } })} style={styles.capLink}>
              <Text style={[styles.capText, { fontWeight: '600' }]}>レッスンのページ</Text>
              <Icon name="chevron" size={12} color={C.heroCap} />
            </Pressable>
          </View>
          <Text style={styles.heroTitle}>やること</Text>
          {lesson.homework.length === 0 && <Text style={styles.hwEmpty}>レッスンのページで書くと、ここに出ます</Text>}
          {lesson.homework.map((h) => (
            <View key={h.id} style={styles.hwRow}>
              <View style={styles.hwDot} />
              <Text style={styles.hwText}>{h.text}</Text>
            </View>
          ))}
        </View>
        <View style={styles.groups}>
          {groups.map((g) => (
            <GroupCard key={g.topic?.key ?? 'none'} topic={g.topic}>
              {g.topic && (
                <View style={styles.groupHead}>
                  <Text style={styles.groupTitle} numberOfLines={1}>
                    {topicLabel(data, g.topic)}
                  </Text>
                  {g.topic.kind === 'song' && <Icon name="chevron" size={13} color={C.chevron} />}
                </View>
              )}
              {g.lines.map((n) => (
                <View key={n.id} style={styles.lrRow}>
                  <View style={styles.lrBar} />
                  <Text style={styles.lrText}>{n.text}</Text>
                </View>
              ))}
            </GroupCard>
          ))}
        </View>
      </ScrollView>
      <RecordDock label="個人練を録音" onRecord={recordPractice} shrink bottom={12} />
    </View>
  );
}

// 今日の日付。開いたまま日をまたいでも古いままにならないよう、アプリに戻ったときとホームを開いたときに見直す
function useToday() {
  const [today, setToday] = useState(todayYmd);
  useFocusEffect(useCallback(() => setToday(todayYmd()), []));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && setToday(todayYmd()));
    return () => sub.remove();
  }, []);
  return today;
}

// 学んだことの白い枠。曲の枠は押すとその曲のページへ
function GroupCard({ topic, children }: { topic: Topic | null; children: ReactNode }) {
  if (topic?.kind !== 'song') return <View style={styles.group}>{children}</View>;
  const songId = topic.songId;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/song/[id]', params: { id: songId } })}
      style={({ pressed }) => [styles.group, pressed && { backgroundColor: C.hl }]}
      accessibilityRole="button">
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  hero: { marginTop: 12, marginHorizontal: 16, borderRadius: 18, backgroundColor: C.heroBg, padding: 18 },
  cap: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  capText: { fontSize: 13, color: C.heroCap },
  capLink: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  heroTitle: { marginTop: 4, marginBottom: 6, fontSize: 22, fontWeight: '800', color: C.fg },
  hwRow: { flexDirection: 'row', paddingVertical: 5 },
  hwDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.accent, marginTop: 10, marginLeft: 2, marginRight: 8 },
  hwEmpty: { paddingVertical: 5, fontSize: 15, color: '#b8a36a' },
  hwText: { flex: 1, fontSize: 17, fontWeight: '600', lineHeight: 25, color: C.fg },
  groups: { marginTop: 14, marginHorizontal: 16, gap: 10 },
  group: { backgroundColor: C.card, borderRadius: 14, paddingTop: 12, paddingHorizontal: 14, paddingBottom: 8 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4 },
  groupTitle: { flexShrink: 1, fontSize: 15, fontWeight: '700', color: C.fg },
  today: {
    marginTop: 12,
    marginHorizontal: 16,
    height: 44,
    borderRadius: 14,
    backgroundColor: C.card,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  todayText: { fontSize: 16, fontWeight: '700', color: C.accentDark },
  lrRow: { flexDirection: 'row', paddingVertical: 5, gap: 9 },
  lrBar: { width: 3, borderRadius: 2, backgroundColor: C.bullet, marginVertical: 3 },
  lrText: { flex: 1, fontSize: 15, lineHeight: 22, color: C.fg },
  dock: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, backgroundColor: C.bg },
});
