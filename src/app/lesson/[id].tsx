import { Stack, router, useLocalSearchParams, useNavigation, type NativeStackNavigationProp } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useDeleter } from '@/components/delete-sheet';
import { ChapterBar } from '@/components/chapter-bar';
import { DateDialog } from '@/components/date-dialog';
import { HeaderMore } from '@/components/header-more';
import { LsHeading, OrderSwitch, TopicHeading } from '@/components/lesson-parts';
import { RecordDock } from '@/components/play-bar';
import { StackTabBar } from '@/components/tab-bar';
import { Icon } from '@/components/icon';
import { LineList } from '@/components/line-list';
import { MemoDays } from '@/components/memo-days';
import { MoveLessonDialog } from '@/components/move-lesson-dialog';
import { usePlayerSheet } from '@/components/player-sheet';
import { RecList } from '@/components/rec-list';
import { Segment } from '@/components/segment';
import { TopicPicker } from '@/components/topic-picker';
import { TopicSheet } from '@/components/topic-sheet';
import { TopicTags } from '@/components/topic-tags';
import { C } from '@/constants/colors';
import * as repo from '@/db/repo';
import type { Lesson, Topic } from '@/data/types';
import { chapterSegments } from '@/lib/chapters';
import { blockStart, currentLineId, learnedBlocks, type Block } from '@/lib/learned-order';
import { colorOf, topicColors } from '@/lib/topic-color';
import { fmtDateLong, todayYmd } from '@/lib/date';
import { topicLabel, useLoadedState } from '@/state/app-state';
import { useLearnedOrder } from '@/state/learned-order';
import { usePlayer } from '@/state/player';
import { fmtDur, useRecorder } from '@/state/recorder';

type View_ = 'sum' | 'pr';

// レッスンページ（docs/requirements.md「レッスンページ」）。
// 白一色。上から 日付 → このレッスンのトピック → 「まとめ／個人練」の切り替え
export default function LessonScreen() {
  // view=pr：個人練のタブから開く（ホームから曲なしで録った録音を保存したあと）
  const { id, view: initialView } = useLocalSearchParams<{ id: string; view?: string }>();
  const { data, act } = useLoadedState();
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
  const [dateOpen, setDateOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [order, setOrder] = useLearnedOrder();

  // 何も書かず、トピックも選ばず、録音もしなかったレッスンは、ページを離れるときに捨てる
  // （＋を押して戻っただけで空のレッスンが直近のレッスンになり、ホームのやることが見えなくなるのを防ぐ）
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, object | undefined>>>();
  const recRef = useRef(rec.target);
  useEffect(() => {
    recRef.current = rec.target;
  });
  // 画面が取り除かれたあとに届く（戻る・スワイプで閉じたとき）。届く前に後片付けが走るので、購読を外すのは少し遅らせる
  useEffect(() => {
    const off = navigation.addListener('removed', () => {
      if (recRef.current?.lessonId === id) return;
      act((db) => repo.dropLessonIfEmpty(db, id));
    });
    return () => queueMicrotask(off);
  }, [navigation, act, id]);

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

  // 学んだことの並び（ホームと同じ。lib/learned-order.ts）。時間順かトピックごとかは、学んだことの見出しの右で切り替える
  const blocks = learnedBlocks(lesson, order, { empty: true });

  const lineActions = {
    onEdit: (lineId: string, text: string) => act((db) => repo.updateLine(db, lineId, text)),
    onDelete: (lineId: string) => act((db) => repo.deleteLine(db, lineId)),
  };
  const memos = data.memos.filter((m) => m.lessonId === lesson.id);
  // このレッスンを録音中か。録音中に書いた学んだことの行には、経過時間を付ける
  const recordingHere = rec.target?.kind === 'lesson' && rec.target.lessonId === lesson.id;
  const lessonRec = data.recordings.find((r) => r.kind === 'lesson' && r.lessonId === lesson.id);
  const practiceRecs = data.recordings.filter((r) => r.kind === 'practice' && r.lessonId === lesson.id);
  // トピックの色（このレッスンの中で同じ色が出ないように）と、左の時間の列
  const colors = topicColors(lesson.topics);
  const showTimes = !!lessonRec || recordingHere;
  const segs = lessonRec ? chapterSegments(lesson, lessonRec.duration) : [];
  // 見出しの左の時間：時間順はそのかたまりの最初の行の時間、トピックごとはそのトピックのチャプターの始まり
  const startOf = (b: Block) => {
    if (order === 'time') {
      const t = blockStart(b);
      return t != null ? fmtDur(t) : undefined;
    }
    const g = b.topic ? segs.find((x) => x.topicKey === b.topic?.key) : undefined;
    return g ? fmtDur(g.from) : undefined;
  };
  // いま流れている行（その行の ▶ だけ ❚❚ にする）
  const onRec = !!lessonRec && player.recId === lessonRec.id;
  const nowId = onRec ? currentLineId(lesson, player.position) : null;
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
            <HeaderMore
              items={[
                { key: 'date', label: '日付を変える', icon: 'calendar', onPress: () => setDateOpen(true) },
                // フォルダが1つなら移す先がないので出さない
                ...(data.folders.length > 1 ? [{ key: 'move', label: 'ほかのフォルダへ移す', icon: 'folder' as const, onPress: () => setMoveOpen(true) }] : []),
                { key: 'del', label: 'このレッスンを削除', icon: 'trash', danger: true, onPress: () => del.lesson(lesson, { leave: () => router.back() }) },
              ]}
            />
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
            {/* やることは左に紺の太い線（ホームと同じ） */}
            <View style={styles.hw}>
              <LineList
                items={lesson.homework}
                variant="homework"
                onAdd={(text) => act((db) => repo.addLine(db, lesson.id, 'homework', null, text))}
                {...lineActions}
              />
            </View>
            <View style={styles.learnedHead}>
              <LsHeading>学んだこと</LsHeading>
              {lesson.topics.length > 0 && (
                <View style={styles.orderWrap}>
                  <OrderSwitch value={order} onChange={setOrder} />
                </View>
              )}
            </View>
            {blocks.map((b) => {
              const t = b.topic;
              return (
              <View
                key={b.key}
                onLayout={(e) => {
                  if (t && b.first) headingY.current[t.key] = e.nativeEvent.layout.y;
                }}>
                {(t || lesson.topics.length > 0) && (
                  <TopicHeading
                    label={t ? topicLabel(data, t) : 'トピックなし'}
                    song={t?.kind === 'song'}
                    color={colorOf(colors, t?.key ?? null)}
                    times={showTimes}
                    at={startOf(b)}
                    onPress={t ? () => setEditTopic(t) : undefined}
                  />
                )}
                <LineList
                  items={b.lines}
                  variant="bullet"
                  // 時間順で同じトピックが何か所かに分かれたときは、いちばん下のかたまりにだけ書く場所を出す
                  canAdd={b.last}
                  onAdd={(text) =>
                    act((db) =>
                      recordingHere
                        ? repo.addLineAt(db, lesson.id, t ? t.key : null, text, Math.floor(rec.elapsed))
                        : repo.addLine(db, lesson.id, 'learned', t ? t.key : null, text),
                    )
                  }
                  atStyle={recordingHere ? 'live' : lessonRec ? 'saved' : undefined}
                  onAtPress={lessonRec ? (at, lineId) => (lineId === nowId ? player.toggle() : player.play(lessonRec, at)) : undefined}
                  playingId={player.playing ? nowId : null}
                  spine={{ color: colorOf(colors, t?.key ?? null), times: showTimes }}
                  {...lineActions}
                />
              </View>
              );
            })}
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
        <RecordDock label="個人練を録音" onRecord={() => !busy() && router.push({ pathname: '/recording', params: { lessonId: lesson.id } })} shrink bottom={12} />
      ) : (
        <RecordDock label={lessonRec ? undefined : 'レッスンを録音'} onRecord={lessonRec ? undefined : recordLesson} bottom={12} />
      )}
      {/* 下のタブは、レッスンページを開いている間も出しておく（ほかのタブへすぐ移れるように） */}
      <StackTabBar />

      <TopicPicker lesson={lesson} visible={picker} onClose={() => setPicker(false)} />
      <TopicSheet lesson={lesson} topic={editTopic} onClose={() => setEditTopic(null)} />
      <DateDialog
        visible={dateOpen}
        title="レッスンの日付"
        value={lesson.date}
        onChoose={(d) => act((db) => repo.setLessonDate(db, lesson.id, d))}
        onClose={() => setDateOpen(false)}
      />
      <MoveLessonDialog lesson={lesson} visible={moveOpen} onClose={() => setMoveOpen(false)} />
      {del.sheet}
    </View>
  );
}

const styles = StyleSheet.create({
  learnedHead: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  orderWrap: { marginRight: 20, marginBottom: 4 },
  addTopic: { marginTop: 14, marginHorizontal: 20, paddingVertical: 8 },
  addTopicText: { fontSize: 15, fontWeight: '600', color: C.accent },
  screen: { flex: 1, backgroundColor: C.card },
  date: { paddingHorizontal: 20, fontSize: 28, fontWeight: '700', lineHeight: 35, color: C.fg },
  segWrap: { paddingTop: 14, paddingHorizontal: 20 },
  hw: { marginLeft: 20, borderLeftWidth: 3, borderLeftColor: C.accent, borderRadius: 1.5 },
  player: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 20, marginHorizontal: 20 },
  ppl: { width: 46, height: 46, borderRadius: 23, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  pTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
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
  // 帯の丸を動かしている間の位置（時間の表示を一緒に動かす）
  const [scrub, setScrub] = useState<number | null>(null);
  const r = data.recordings.find((x) => x.id === recId);
  if (!r) return null;
  const on = p.recId === r.id;
  const dur = on && p.duration ? p.duration : r.duration;
  const pos = scrub ?? (on ? p.position : 0);
  const colors = topicColors(lesson.topics);
  const label = (k: string | null) => {
    const t = lesson.topics.find((x) => x.key === k);
    return t ? topicLabel(data, t) : 'トピックなし';
  };
  return (
    <View style={styles.player}>
      <Pressable onPress={() => (on ? p.toggle() : p.play(r))} style={styles.ppl} accessibilityLabel={on && p.playing ? '一時停止' : '再生'}>
        <Icon name={on && p.playing ? 'pause' : 'play'} size={20} color="#fff" />
      </Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={styles.pTop}>
          <Text style={styles.playerDur}>{pos > 0 ? `${fmtDur(pos)} / ${fmtDur(dur)}` : fmtDur(dur)}</Text>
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
        <View style={{ marginTop: 4 }}>
          <ChapterBar
            segs={chapterSegments(lesson, dur)}
            dur={dur}
            pos={pos}
            label={label}
            marks={lesson.learned.filter((n) => n.at != null).map((n) => n.at as number)}
            colorOf={(k) => colorOf(colors, k)}
            onScrub={setScrub}
            onSeek={(t) => {
              // まだ読み込んでいない録音なら、流さずに読み込んでから位置を変える
              if (!on) p.open(r);
              p.seek(t);
            }}
          />
        </View>
      </View>
    </View>
  );
}

