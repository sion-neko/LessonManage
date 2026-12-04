import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDeleter } from '@/components/delete-sheet';
import { HeaderMore } from '@/components/header-more';
import { LsHeading, TopicHeading } from '@/components/lesson-parts';
import { RecordDock } from '@/components/play-bar';
import { Icon } from '@/components/icon';
import { LineList } from '@/components/line-list';
import { MemoDays } from '@/components/memo-days';
import { usePlayerSheet } from '@/components/player-sheet';
import { RecList } from '@/components/rec-list';
import { Segment } from '@/components/segment';
import { TopicPicker } from '@/components/topic-picker';
import { TopicSheet } from '@/components/topic-sheet';
import { TopicTags } from '@/components/topic-tags';
import { C } from '@/constants/colors';
import * as repo from '@/db/repo';
import type { Lesson, Recording, Topic } from '@/data/types';
import { chapterSegments } from '@/lib/chapters';
import { fmtDateLong, todayYmd } from '@/lib/date';
import { topicLabel, useLoadedState } from '@/state/app-state';
import { usePlayer } from '@/state/player';
import { fmtDur, useRecorder } from '@/state/recorder';

type View_ = 'sum' | 'pr';

// レッスンページ（docs/requirements.md「レッスンページ」）。
// 白一色。上から 日付 → このレッスンのトピック → 「まとめ／個人練」の切り替え
export default function LessonScreen() {
  // view=pr：個人練のタブから開く（ホームから曲なしで録った録音を保存したあと）
  const { id, view: initialView } = useLocalSearchParams<{ id: string; view?: string }>();
  const { data, act } = useLoadedState();
  const insets = useSafeAreaInsets();
  const lesson = data.lessons.find((l) => l.id === id);
  // 開くたびに「まとめ」から（view=pr のときだけ個人練から）
  const [view, setView] = useState<View_>(initialView === 'pr' ? 'pr' : 'sum');
  const [picker, setPicker] = useState(false);
  const [editTopic, setEditTopic] = useState<Topic | null>(null);
  const rec = useRecorder();
  const player = usePlayer();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const headingY = useRef<Record<string, number>>({});
  const del = useDeleter();

  if (!lesson) {
    return (
      <View style={styles.screen}>
        <Stack.Screen options={{ title: '' }} />
        <Text style={[styles.date, { padding: 20 }]}>レッスンが見つかりません</Text>
      </View>
    );
  }

  const tags = lesson.topics.map((t) => ({ key: t.key, label: topicLabel(data, t) }));
  const goTopic = (key: string) => {
    const scrollTo = () => {
      const y = headingY.current[key];
      if (y != null) scroll.current?.scrollTo({ y: Math.max(0, y - 120), animated: true });
    };
    if (view === 'sum') scrollTo();
    else {
      setView('sum');
      setTimeout(scrollTo, 80);
    }
  };

  // 学んだことの並び：トピックの順、最後に「トピックなし」（その行があるとき、またはトピックがひとつもないとき）
  const groups: (Topic | null)[] = [...lesson.topics];
  if (lesson.learned.some((n) => n.topicKey === null) || lesson.topics.length === 0) groups.push(null);

  const lineActions = {
    onEdit: (lineId: string, text: string) => act((db) => repo.updateLine(db, lineId, text)),
    onDelete: (lineId: string) => act((db) => repo.deleteLine(db, lineId)),
  };
  const memos = data.memos.filter((m) => m.lessonId === lesson.id);
  // このレッスンを録音中か。録音中に書いた学んだことの行には、経過時間を付ける
  const recordingHere = rec.target?.kind === 'lesson' && rec.target.lessonId === lesson.id;
  const lessonRec = data.recordings.find((r) => r.kind === 'lesson' && r.lessonId === lesson.id);
  const practiceRecs = data.recordings.filter((r) => r.kind === 'practice' && r.lessonId === lesson.id);
  const busy = () => {
    if (!rec.target) return false;
    Alert.alert('録音中です', 'ほかの録音を止めてから');
    return true;
  };
  const recordLesson = async () => {
    if (busy()) return;
    if (await rec.start({ kind: 'lesson', folderId: lesson.folderId, lessonId: lesson.id, songId: null })) router.push('/recording');
  };

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: '',
          headerRight: () => (
            <HeaderMore items={[{ key: 'del', label: 'このレッスンを削除', icon: 'trash', danger: true, onPress: () => del.lesson(lesson, { leave: () => router.back() }) }]} />
          ),
        }}
      />
      <ScrollView ref={scroll} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Text style={styles.date}>{fmtDateLong(lesson.date)}</Text>
        <TopicTags tags={tags} onTap={goTopic} onAdd={() => setPicker(true)} />
        <View style={styles.segWrap}>
          <Segment
            items={[
              ['sum', 'まとめ'],
              ['pr', '個人練'],
            ]}
            value={view}
            onChange={setView}
          />
        </View>

        {view === 'sum' ? (
          <>
            {lessonRec && <LessonPlayer recId={lessonRec.id} lesson={lesson} />}
            <LsHeading>やること</LsHeading>
            <LineList
              items={lesson.homework}
              variant="homework"
              onAdd={(text) => act((db) => repo.addLine(db, lesson.id, 'homework', null, text))}
              {...lineActions}
            />
            <LsHeading>学んだこと</LsHeading>
            {groups.map((t) => (
              <View
                key={t?.key ?? 'none'}
                onLayout={(e) => {
                  if (t) headingY.current[t.key] = e.nativeEvent.layout.y;
                }}>
                {(t || lesson.topics.length > 0) && (
                  <TopicHeading
                    label={t ? topicLabel(data, t) : 'トピックなし'}
                    song={t?.kind === 'song'}
                    onPress={t ? () => setEditTopic(t) : undefined}
                  />
                )}
                <LineList
                  items={lesson.learned.filter((n) => n.topicKey === (t ? t.key : null))}
                  variant="bullet"
                  onAdd={(text) =>
                    act((db) =>
                      recordingHere
                        ? repo.addLineAt(db, lesson.id, t ? t.key : null, text, Math.floor(rec.elapsed))
                        : repo.addLine(db, lesson.id, 'learned', t ? t.key : null, text),
                    )
                  }
                  atStyle={recordingHere ? 'live' : lessonRec ? 'saved' : undefined}
                  onAtPress={lessonRec ? (at) => player.play(lessonRec, at) : undefined}
                  {...lineActions}
                />
              </View>
            ))}
            {/* 学んだことのいちばん下にも、次の見出しを足す場所として（iPhone のリマインダーと同じ）。書いている最中は上のハッシュタグの「＋ 追加」が目に入らないため */}
            <Pressable onPress={() => setPicker(true)} style={({ pressed }) => [styles.addTopic, pressed && { opacity: 0.5 }]} accessibilityRole="button">
              <Text style={styles.addTopicText}>＋ トピックを追加</Text>
            </Pressable>
          </>
        ) : (
          <>
            <LsHeading>メモ</LsHeading>
            <MemoDays
              memos={memos}
              onAdd={(text) => act((db) => repo.addMemo(db, { folderId: lesson.folderId, lessonId: lesson.id, songId: null, date: todayYmd(), text }))}
              onEdit={(mid, text) => act((db) => repo.updateMemo(db, mid, text))}
              onDelete={(mid) => act((db) => repo.deleteMemo(db, mid))}
            />
            <LsHeading>録音</LsHeading>
            <RecList
              recs={practiceRecs}
              sub={(r) => {
                const song = r.songId ? data.songs.find((x) => x.id === r.songId) : undefined;
                return song ? { label: song.title, song: true } : { label: '曲なし' };
              }}
            />
          </>
        )}
      </ScrollView>

      {/* 画面の下：まとめ＝録る前は「レッスンを録音」、録音中は何も置かない（どの画面にも出る赤い帯があるため）、録り終わったら何も置かない。個人練＝「個人練を録音」 */}
      {recordingHere ? null : view === 'pr' ? (
        <RecordDock label="個人練を録音" onRecord={() => !busy() && router.push({ pathname: '/recording', params: { lessonId: lesson.id } })} shrink bottom={Math.max(insets.bottom, 16) + 8} />
      ) : (
        <RecordDock label={lessonRec ? undefined : 'レッスンを録音'} onRecord={lessonRec ? undefined : recordLesson} bottom={Math.max(insets.bottom, 16) + 8} />
      )}

      <TopicPicker lesson={lesson} visible={picker} onClose={() => setPicker(false)} />
      <TopicSheet lesson={lesson} topic={editTopic} onClose={() => setEditTopic(null)} />
      {del.sheet}
    </View>
  );
}

/** チャプターの帯の丸の大きさ */
const KNOB = 14;

const styles = StyleSheet.create({
  addTopic: { marginTop: 14, marginHorizontal: 20, paddingVertical: 8 },
  addTopicText: { fontSize: 15, fontWeight: '600', color: C.accent },
  screen: { flex: 1, backgroundColor: C.card },
  date: { paddingHorizontal: 20, fontSize: 28, fontWeight: '700', lineHeight: 35, color: C.fg },
  segWrap: { paddingTop: 14, paddingHorizontal: 20 },
  player: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18, marginHorizontal: 20, padding: 12, borderRadius: 14, backgroundColor: '#f7f3e6' },
  ppl: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  pTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cTrack: { height: 22, justifyContent: 'center' },
  cBar: { flexDirection: 'row', gap: 2, height: 6 },
  cKnob: { position: 'absolute', top: (22 - KNOB) / 2, width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: C.accent, borderWidth: 2, borderColor: '#fff' },
  cSeg: { borderRadius: 3, backgroundColor: '#e6dfc8', overflow: 'hidden' },
  cFill: { height: '100%', backgroundColor: C.accent },
  cLabel: { fontSize: 11, color: C.muted, paddingRight: 4 },
  openPlayer: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  openPlayerText: { fontSize: 13, fontWeight: '600', color: C.accentDark },
  playerDur: { fontSize: 15, fontWeight: '600', color: C.fg, fontVariant: ['tabular-nums'] },
});

// まとめのいちばん上のプレーヤー（レッスン録音があるときだけ）。左の再生ボタンで流し、右上の「全画面 ›」で再生画面を開く。
// 波形は出さず、録音をトピックごとの区間に分けた帯を出す（波形は本物の音の形ではなく、45分を棒で刻んでも進みが見えなかったため）
function LessonPlayer({ recId, lesson }: { recId: string; lesson: Lesson }) {
  const { data } = useLoadedState();
  const p = usePlayer();
  const sheet = usePlayerSheet();
  const r = data.recordings.find((x) => x.id === recId);
  if (!r) return null;
  const on = p.recId === r.id;
  const dur = on && p.duration ? p.duration : r.duration;
  return (
    <View style={styles.player}>
      <Pressable onPress={() => (on ? p.toggle() : p.play(r))} style={styles.ppl} accessibilityLabel={on && p.playing ? '一時停止' : '再生'}>
        <Icon name={on && p.playing ? 'pause' : 'play'} size={18} color="#fff" />
      </Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={styles.pTop}>
          <Text style={styles.playerDur}>{on && p.position > 0 ? `${fmtDur(p.position)} / ${fmtDur(dur)}` : fmtDur(dur)}</Text>
          {/* 再生画面は、帯のどこを押しても開くのではなく、右上のこれから開く（帯の丸を動かすときに誤って開かないように） */}
          <Pressable
            onPress={() => {
              if (!on) p.open(r);
              sheet.expand();
            }}
            hitSlop={10}
            style={({ pressed }) => [styles.openPlayer, pressed && { opacity: 0.5 }]}
            accessibilityRole="button">
            <Text style={styles.openPlayerText}>全画面</Text>
            <Icon name="chevron" size={12} color={C.accentDark} />
          </Pressable>
        </View>
        <ChapterBar lesson={lesson} rec={r} dur={dur} pos={on ? p.position : 0} />
      </View>
    </View>
  );
}

// 録音をトピックごとの区間に分けた帯。流した分は金色。区間の下にトピック名（狭い区間は名前を省く）。
// 丸をつまんで（または帯を押して）動かすと、その位置へ飛ぶ。まだ読み込んでいない録音なら、流さずに読み込んでから動かす
function ChapterBar({ lesson, rec, dur, pos }: { lesson: Lesson; rec: Recording; dur: number; pos: number }) {
  const { data } = useLoadedState();
  const p = usePlayer();
  const [w, setW] = useState(0);
  const segs = chapterSegments(lesson, dur);
  const name = (k: string | null) => {
    const t = lesson.topics.find((x) => x.key === k);
    return t ? topicLabel(data, t) : 'トピックなし';
  };
  const seekAt = (e: GestureResponderEvent) => {
    if (w <= 0) return;
    if (p.recId !== rec.id) p.open(rec);
    p.seek((Math.max(0, Math.min(w, e.nativeEvent.locationX)) / w) * dur);
  };
  const pct = dur > 0 ? Math.min(1, pos / dur) : 0;
  return (
    <View style={{ marginTop: 4 }}>
      <View
        style={styles.cTrack}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={seekAt}
        onResponderMove={seekAt}
        accessibilityLabel="再生する位置">
        <View style={styles.cBar} pointerEvents="none">
          {segs.map((g, i) => {
            const played = Math.min(1, Math.max(0, (pos - g.from) / (g.to - g.from)));
            return (
              <View key={i} style={[styles.cSeg, { flex: (g.to - g.from) / dur }]}>
                <View style={[styles.cFill, { width: `${played * 100}%` }]} />
              </View>
            );
          })}
        </View>
        {w > 0 && <View pointerEvents="none" style={[styles.cKnob, { left: pct * w - KNOB / 2 }]} />}
      </View>
      <View style={{ flexDirection: 'row' }} pointerEvents="none">
        {segs.map((g, i) => (
          <Text key={i} style={[styles.cLabel, { flex: (g.to - g.from) / dur }]} numberOfLines={1}>
            {(g.to - g.from) / dur > 0.12 ? name(g.topicKey) : ''}
          </Text>
        ))}
      </View>
    </View>
  );
}
