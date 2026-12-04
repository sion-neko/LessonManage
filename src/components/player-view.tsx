import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { GestureDetector, type PanGesture } from 'react-native-gesture-handler';

import { ChapterBar } from './chapter-bar';
import { Icon } from './icon';
import { Sheet } from './sheet';
import { LineList } from './line-list';
import { PopupMenu, type Anchor } from './popup-menu';
import { ConfirmDialog } from './dialog';
import { useScreenInsets } from './rec-bar';
import { C } from '@/constants/colors';
import * as repo from '@/db/repo';
import type { Recording } from '@/data/types';
import { deleteRecordingFiles } from '@/lib/audio-files';
import { chapterAt, chapterSegments } from '@/lib/chapters';
import { topicLabel, useLoadedState } from '@/state/app-state';
import { recSub, recTitle, usePlayer } from '@/state/player';
import { fmtDur } from '@/state/recorder';

export const DARK = '#1c1c1e';
const RATES = [0.5, 0.75, 1, 1.25, 1.5];

// 再生画面の中身。どの録音でも同じ画面で、違うのはチャプターの有無だけ（レッスン録音にだけある）。
// 上は録音の操作、下はしおりの一覧（音楽アプリの歌詞のように、全部並べて今の行を強調し、自動で追いかける）。
// 画面としては開かず、ミニプレーヤーから広がる層（player-sheet.tsx）の中に出す
// gesture：上の黒いところを下に引くと閉じる
export function PlayerView({ onClose, onGone, gesture }: { onClose: () => void; onGone: () => void; gesture: PanGesture }) {
  const { data, act } = useLoadedState();
  const p = usePlayer();
  const rec = data.recordings.find((r) => r.id === p.recId);
  // 録音が消えたら閉じる（削除したときなど）。再生バーには戻さない
  useEffect(() => {
    if (!rec) onGone();
  }, [rec, onGone]);
  if (!rec) return <View style={{ flex: 1, backgroundColor: DARK }} />;
  return <PlayerBody rec={rec} act={act} onClose={onClose} gesture={gesture} />;
}

function PlayerBody({
  rec,
  act,
  onClose,
  gesture,
}: {
  rec: Recording;
  act: ReturnType<typeof useLoadedState>['act'];
  onClose: () => void;
  gesture: PanGesture;
}) {
  const { data } = useLoadedState();
  const p = usePlayer();
  const insets = useScreenInsets();
  const lesson = rec.kind === 'lesson' ? data.lessons.find((l) => l.id === rec.lessonId) : undefined;
  const dur = p.duration || rec.duration;
  // 帯の丸を動かしている間は、その位置を「今」として見せる
  const [scrub, setScrub] = useState<number | null>(null);
  const pos = Math.min(scrub ?? p.position, dur);
  const [input, setInput] = useState('');
  const [rateMenu, setRateMenu] = useState<Anchor | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const rateRef = useRef<ComponentRef<typeof Pressable>>(null);
  const listRef = useRef<ComponentRef<typeof ScrollView>>(null);

  // しおり：レッスン録音なら学んだことの行（時間付き）、ほかの録音ならその録音のしおり。未来の分も全部並べる（音楽アプリの歌詞のように）
  const marks = lesson
    ? lesson.learned.filter((n) => n.at != null).map((n) => ({ id: n.id, at: n.at as number, text: n.text, topicKey: n.topicKey }))
    : rec.marks.map((m) => ({ id: m.id, at: m.at, text: m.text, topicKey: null as string | null }));
  marks.sort((a, b) => a.at - b.at);
  const current = [...marks].reverse().find((m) => m.at <= pos)?.id ?? null;
  const label = (key: string | null) => {
    const tp = lesson?.topics.find((x) => x.key === key);
    return tp ? topicLabel(data, tp) : 'トピックなし';
  };

  // 今の行まで一覧を動かす。自分で一覧を動かしたあと 4 秒は追いかけない（読んでいるところが勝手に動かないように）
  const groupY = useRef<Record<number, number>>({});
  const rowY = useRef<Record<string, { g: number; y: number }>>({});
  const touchedAt = useRef(0);
  useEffect(() => {
    if (!current || Date.now() - touchedAt.current < 4000) return;
    const r = rowY.current[current];
    if (!r) return;
    listRef.current?.scrollTo({ y: Math.max(0, (groupY.current[r.g] ?? 0) + r.y - 60), animated: true });
  }, [current]);

  // しおりを足す。名前を書かなければ「しおり 1」「しおり 2」…。レッスン録音なら、トピックは今の区間のもの
  const addMark = () => {
    const at = Math.floor(pos);
    const v = input.trim();
    const n = (lesson ? lesson.learned.filter((x) => x.bookmark).length : rec.marks.filter((x) => x.bookmark).length) + 1;
    const text = v || `しおり ${n}`;
    if (lesson) act((db) => repo.addLessonMark(db, lesson.id, chapterAt(lesson, at), text, at, !v));
    else act((db) => repo.addRecMark(db, rec.id, text, at, !v));
    setInput('');
  };
  const editMark = (id: string, text: string) =>
    act((db) => (lesson ? repo.updateLine(db, id, text) : repo.updateRecMark(db, id, text)));
  const deleteMark = (id: string) => act((db) => (lesson ? repo.deleteLine(db, id) : repo.deleteRecMark(db, id)));

  const segs = lesson ? chapterSegments(lesson, dur) : [{ from: 0, to: dur, topicKey: null }];
  // しおりの一覧は区間（チャプター）ごとに分け、見出しに時間の範囲とトピックを出す（YouTube のチャプターの一覧の形）。
  // 見出しを押すと、その範囲のトピックを選び直せる。レッスン録音以外は区間がないので、見出しなしの1つ
  const groups = segs.map((g, i) => ({ ...g, items: marks.filter((m) => m.at >= g.from && (m.at < g.to || i === segs.length - 1)) }));
  const segIndex = Math.max(0, segs.findIndex((g, i) => pos >= g.from && (pos < g.to || i === segs.length - 1)));
  // 区間のトピックを選び直すシート（一覧の見出しから）
  const [chap, setChap] = useState<{ from: number; to: number; topicKey: string | null } | null>(null);
  // 前・次の区切りへ飛ぶ。区間に入って3秒より後なら、まずその区間の頭へ（音楽アプリの「前の曲」と同じ）
  const prevChapter = () => p.seek(pos - segs[segIndex].from > 3 ? segs[segIndex].from : segs[Math.max(0, segIndex - 1)].from);
  const nextChapter = () => segIndex + 1 < segs.length && p.seek(segs[segIndex + 1].from);
  // 画面の下のモード（レッスン録音だけ）。区切りで選ぶトピックは、何も選んでいなければ今の区間の次のトピック
  const [mode, setMode] = useState<'mark' | 'cut'>('mark');
  const [cutPick, setCutPick] = useState<string | null | undefined>(undefined);
  const cutKeys: (string | null)[] = lesson ? [...lesson.topics.map((t) => t.key as string | null), null] : [];
  const nowKey = segs[segIndex]?.topicKey ?? null;
  const cutKey = cutPick !== undefined ? cutPick : (cutKeys[cutKeys.indexOf(nowKey) + 1] ?? cutKeys.find((k) => k !== nowKey) ?? null);
  // チャプターの位置を確かめている途中（まだ書き込まない）。at＝区切る位置、to＝その区間の終わり
  const [adjust, setAdjust] = useState<{ at: number; to: number; key: string | null; from: number } | null>(null);
  const BACK = 10;
  const startCut = () => {
    const g = segs[segIndex];
    // 押した時間の 10 秒前（今の区間の頭より前には行かない）に置いて、そこから流し直す
    const at = Math.max(Math.ceil(g.from) + 1, Math.floor(pos) - BACK);
    setAdjust({ at, to: g.to, key: cutKey, from: g.from });
    p.play(rec, at);
  };
  const moveAdjust = (d: number) => {
    if (!adjust) return;
    const at = Math.min(adjust.to - 1, Math.max(Math.ceil(adjust.from) + 1, adjust.at + d));
    setAdjust({ ...adjust, at });
    p.play(rec, at);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.card }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* 上の黒いところのどこを下に引いても閉じる（横に動かす帯の操作とは、縦か横かで分ける） */}
      <GestureDetector gesture={gesture}>
        <View style={[styles.top, { paddingTop: insets.top }]}>
          <View>
            <View style={styles.grip} />
            <View style={styles.bar}>
              <Pressable onPress={onClose} style={styles.close} hitSlop={8} accessibilityRole="button">
                <Icon name="closeDown" size={18} color="#fff" />
                <Text style={styles.closeText}>閉じる</Text>
              </Pressable>
              <Text style={styles.title} numberOfLines={1}>
                {recTitle(data, rec)}
              </Text>
              {/* 右上は録音の削除だけ（再生の速さは下の操作の右に出しっぱなしにしたので、メニューにまとめるものがなくなった） */}
              <Pressable onPress={() => setConfirmDelete(true)} style={styles.more} hitSlop={8} accessibilityLabel="録音を削除">
                <Icon name="trash" size={20} color="#fff" />
              </Pressable>
            </View>
          </View>

          <Text style={styles.now}>{fmtDur(pos)}</Text>
          <Text style={styles.sub} numberOfLines={1}>
            {recSub(data, rec, pos)}
          </Text>

          <View style={styles.barWrap}>
            <ChapterBar
              dark
              segs={segs}
              dur={dur}
              pos={pos}
              label={lesson ? label : undefined}
              marks={marks.map((m) => m.at)}
              onScrub={setScrub}
              onSeek={(t) => p.seek(t)}
            />
          </View>
          <View style={styles.ends}>
            <Text style={styles.endText}>0:00</Text>
            <Text style={styles.endText}>{fmtDur(dur)}</Text>
          </View>
          <View style={styles.ctl}>
            {lesson && (
              <Pressable onPress={prevChapter} hitSlop={8} accessibilityLabel="前の区切りへ">
                <Icon name="prevChapter" size={22} color="#fff" />
              </Pressable>
            )}
            <Pressable onPress={() => p.skip(-15)} hitSlop={8} accessibilityLabel="15秒戻る">
              <Icon name="back15" size={30} color="#fff" />
            </Pressable>
            <Pressable onPress={() => (p.playing ? p.toggle() : p.play(rec))} style={styles.pp} accessibilityLabel={p.playing ? '一時停止' : '再生'}>
              <Icon name={p.playing ? 'pause' : 'play'} size={30} color={DARK} />
            </Pressable>
            <Pressable onPress={() => p.skip(15)} hitSlop={8} accessibilityLabel="15秒進む">
              <Icon name="fwd15" size={30} color="#fff" />
            </Pressable>
            {lesson && (
              <Pressable onPress={nextChapter} hitSlop={8} disabled={segIndex + 1 >= segs.length} accessibilityLabel="次の区切りへ">
                <Icon name="nextChapter" size={22} color={segIndex + 1 >= segs.length ? '#5a5a5e' : '#fff'} />
              </Pressable>
            )}
          </View>
          <View style={styles.rateRow}>
            {/* 再生の速さ：いつも出しておき、押すと一覧から選ぶ */}
            <Pressable
              ref={rateRef}
              onPress={() => rateRef.current?.measureInWindow((x, y, w, h) => setRateMenu({ top: y + h + 6, right: 12 }))}
              style={({ pressed }) => [styles.rateBtn, pressed && { opacity: 0.6 }]}
              hitSlop={6}
              accessibilityLabel={`再生の速さ ${p.rate}倍`}>
              <Text style={[styles.rateText, p.rate !== 1 && { color: C.accent }]}>{p.rate}倍</Text>
              <Icon name="down" size={11} color={p.rate !== 1 ? C.accent : '#fff'} />
            </Pressable>
          </View>
        </View>
      </GestureDetector>

      <ScrollView
        ref={listRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: 8, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        onScrollBeginDrag={() => (touchedAt.current = Date.now())}
        onTouchStart={() => (touchedAt.current = Date.now())}>
        {marks.length === 0 && <Text style={styles.empty}>しおりはまだありません。下の欄から、今の時間に足せます</Text>}
        {groups.map((g, gi) => (
          <View key={gi} onLayout={(e) => (groupY.current[gi] = e.nativeEvent.layout.y)}>
            {lesson && (
              <View style={styles.chHead}>
                {/* 区間の頭の時間。押すとそこから流れるが、目立たせない（区切りへは ⏮ ⏭ でも飛べる） */}
                <Pressable onPress={() => p.seek(g.from)} hitSlop={8} accessibilityLabel={`${fmtDur(g.from)}から再生`}>
                  <Text style={styles.chAt}>{fmtDur(g.from)}〜</Text>
                </Pressable>
                <Pressable
                  onPress={() => setChap({ from: g.from, to: g.to, topicKey: g.topicKey })}
                  style={styles.chName}
                  hitSlop={6}
                  accessibilityLabel={`${fmtDur(g.from)}〜${fmtDur(g.to)}のトピックを選び直す`}>
                  <Text style={[styles.chNameText, gi === segIndex && { color: C.accentDark }]} numberOfLines={1}>
                    {label(g.topicKey)}
                  </Text>
                  <Icon name="down" size={12} color={C.muted} />
                </Pressable>
              </View>
            )}
            {lesson && g.items.length === 0 && <Text style={styles.chEmpty}>しおりなし</Text>}
            <LineList
              items={g.items}
              variant="bullet"
              canAdd={false}
              onAdd={() => {}}
              onEdit={editMark}
              onDelete={deleteMark}
              onAtPress={(at) => p.seek(at)}
              currentId={current}
              onRowLayout={(id, y) => (rowY.current[id] = { g: gi, y })}
            />
          </View>
        ))}
      </ScrollView>
      {/* 画面の下：レッスン録音では、左の丸いボタンで「しおり ⇄ チャプター」を切り替える（カメラの内カメ・外カメの切り替えの形）。
          しおり＝名前を書いて今の時間に足す。チャプター＝トピックを選んで、今の時間で区間を分ける。
          入力欄の隣に区切るボタンを並べると、書いた言葉と関係があるように見えたので、モードで分けた */}
      <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        {lesson && adjust ? (
          // チャプターの位置を確かめる。話が変わったと気づくのは少し聞いてからなので、押した時間の少し前に置いて、そこから流し直す。
          // −5秒・＋5秒で動かしながら聞いて、完了で決める
          <View style={styles.adjust}>
            <Text style={styles.adjustHead} numberOfLines={1}>
              <Text style={styles.adjustTime}>{fmtDur(adjust.at)}</Text> から {label(adjust.key)}
            </Text>
            <View style={styles.row}>
              <Pressable onPress={() => moveAdjust(-5)} style={({ pressed }) => [styles.nudge, pressed && { opacity: 0.6 }]} accessibilityLabel="5秒前へ">
                <Text style={styles.nudgeText}>−5秒</Text>
              </Pressable>
              <Pressable onPress={() => moveAdjust(5)} style={({ pressed }) => [styles.nudge, pressed && { opacity: 0.6 }]} accessibilityLabel="5秒後ろへ">
                <Text style={styles.nudgeText}>＋5秒</Text>
              </Pressable>
              <View style={{ flex: 1 }} />
              <Pressable onPress={() => setAdjust(null)} hitSlop={8} accessibilityRole="button">
                <Text style={styles.cancelText}>やめる</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  act((db) => repo.setChapterTopic(db, lesson.id, adjust.at, adjust.to, adjust.key));
                  setAdjust(null);
                  // 次に区切るときは、そのまた次のトピックを選んでおく（レッスンはトピックの順に進むことが多いため）
                  setCutPick(undefined);
                }}
                style={({ pressed }) => [styles.done, pressed && styles.roundPressed]}
                accessibilityRole="button">
                <Text style={styles.doneText}>完了</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.row}>
            {lesson && (
              <Pressable
                onPress={() => setMode(mode === 'mark' ? 'cut' : 'mark')}
                style={({ pressed }) => [styles.modeBtn, pressed && { opacity: 0.6 }]}
                accessibilityRole="button"
                accessibilityLabel={mode === 'mark' ? 'チャプターに切り替える' : 'しおりに切り替える'}>
                <Text style={styles.modeText}>{mode === 'mark' ? 'しおり' : 'チャプター'}</Text>
                <Icon name="swap" size={12} color={C.muted} />
              </Pressable>
            )}
            {lesson && mode === 'cut' ? (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={styles.cutList} keyboardShouldPersistTaps="handled">
                  {cutKeys.map((k) => {
                    const on = cutKey === k;
                    return (
                      <Pressable key={k ?? 'none'} onPress={() => setCutPick(k)} style={styles.cutOpt} hitSlop={4} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                        <Text style={[styles.cutOptText, on && styles.cutOptTextOn]} numberOfLines={1}>
                          {label(k)}
                        </Text>
                        <View style={[styles.cutDot, on && { backgroundColor: C.accent }]} />
                      </Pressable>
                    );
                  })}
                </ScrollView>
                <Pressable onPress={startCut} style={({ pressed }) => [styles.round, pressed && styles.roundPressed]} accessibilityRole="button" accessibilityLabel={`${label(cutKey)}のチャプターを作る`}>
                  <Icon name="cut" size={20} color="#fff" />
                </Pressable>
              </>
            ) : (
              <>
                <TextInput
                  value={input}
                  onChangeText={setInput}
                  placeholder={`${fmtDur(pos)} にしおり`}
                  placeholderTextColor={C.muted}
                  style={styles.input}
                  returnKeyType="done"
                  onSubmitEditing={addMark}
                  accessibilityLabel="しおりの名前（なくてもいい）"
                />
                <Pressable onPress={addMark} style={({ pressed }) => [styles.round, pressed && styles.roundPressed]} accessibilityRole="button" accessibilityLabel="しおりを追加">
                  <Icon name="send" size={20} color="#fff" />
                </Pressable>
              </>
            )}
          </View>
        )}
      </View>

      <PopupMenu
        visible={!!rateMenu}
        anchor={rateMenu}
        onClose={() => setRateMenu(null)}
        items={RATES.map((r) => ({ key: String(r), label: `${r}倍`, checked: p.rate === r, onPress: () => p.setRate(r) }))}
      />

      {lesson && (
        <Sheet visible={!!chap} onClose={() => setChap(null)}>
          {chap && (
            <>
              <Text style={styles.sheetTitle}>
                {`${fmtDur(chap.from)}〜${fmtDur(chap.to)} のトピック`}
              </Text>
              <Text style={styles.sheetNote}>この範囲のしおりも、選んだトピックに移ります</Text>
              {[...lesson.topics.map((t) => t.key as string | null), null].map((k) => (
                <Pressable
                  key={k ?? 'none'}
                  onPress={() => {
                    act((db) => repo.setChapterTopic(db, lesson.id, chap.from, chap.to, k));
                    setChap(null);
                  }}
                  style={styles.opt}>
                  <View style={styles.ck}>{chap.topicKey === k && <Icon name="check" size={15} color={C.accent} />}</View>
                  <Text style={styles.optText}>{label(k)}</Text>
                </Pressable>
              ))}
            </>
          )}
        </Sheet>
      )}

      {/* 消すと再生画面が閉じるので、確認が消えきってから消す */}
      <ConfirmDialog
        visible={confirmDelete}
        title={`「${recTitle(data, rec)}」の録音を削除`}
        message={
          lesson
            ? '元に戻せません。書いた行は残ります（録音の時間は外れます）。名前のないしおりは消えます。'
            : '元に戻せません。しおりも一緒に消えます。'
        }
        onConfirm={async () => {
          p.close();
          const file = await act((db) => repo.deleteRecording(db, rec.id));
          if (file) deleteRecordingFiles([file]);
        }}
        onClose={() => setConfirmDelete(false)}
      />
    </KeyboardAvoidingView>
  );
}

const ROUND = 40;

const styles = StyleSheet.create({
  bottom: { paddingTop: 10, paddingHorizontal: 12, gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line, backgroundColor: C.card },
  modeBtn: { height: ROUND, paddingHorizontal: 12, borderRadius: ROUND / 2, borderWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', gap: 4 },
  modeText: { fontSize: 13, fontWeight: '700', color: '#48484a' },
  adjust: { gap: 8 },
  adjustHead: { fontSize: 14, color: '#48484a' },
  adjustTime: { fontSize: 16, fontWeight: '700', color: C.accentDark, fontVariant: ['tabular-nums'] },
  nudge: { height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: C.bg, justifyContent: 'center' },
  nudgeText: { fontSize: 14, fontWeight: '600', color: C.fg, fontVariant: ['tabular-nums'] },
  cancelText: { fontSize: 15, color: C.muted, paddingHorizontal: 4 },
  done: { height: ROUND, paddingHorizontal: 18, borderRadius: ROUND / 2, backgroundColor: C.accent, justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: C.accentDark },
  doneText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: ROUND + 4 },
  input: { flex: 1, minWidth: 0, height: ROUND, borderRadius: ROUND / 2, backgroundColor: C.bg, paddingHorizontal: 16, fontSize: 15, color: C.fg },
  round: {
    width: ROUND,
    height: ROUND,
    borderRadius: ROUND / 2,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
    // 同じ色を濃くした厚み。押すと沈む
    borderBottomWidth: 3,
    borderBottomColor: C.accentDark,
  },
  roundPressed: { borderBottomWidth: 0, marginTop: 3 },
  cutList: { gap: 18, alignItems: 'center', paddingHorizontal: 8 },
  cutOpt: { alignItems: 'center', gap: 4, maxWidth: 180 },
  cutOptText: { fontSize: 15, color: '#aeaeb2' },
  cutOptTextOn: { color: C.fg, fontWeight: '700' },
  cutDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: 'transparent' },
  top: { backgroundColor: DARK, paddingBottom: 16 },
  grip: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: '#48484a', marginTop: 6 },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10 },
  close: { width: 70, flexDirection: 'row', alignItems: 'center', gap: 2 },
  closeText: { color: '#fff', fontSize: 16 },
  title: { flex: 1, textAlign: 'center', color: '#fff', fontSize: 15, fontWeight: '700' },
  more: { width: 70, alignItems: 'flex-end' },
  now: { color: '#fff', fontSize: 44, fontWeight: '300', textAlign: 'center', fontVariant: ['tabular-nums'] },
  sub: { color: '#aeaeb2', fontSize: 13, textAlign: 'center', marginTop: 6 },
  barWrap: { marginTop: 18, marginHorizontal: 20 },
  ends: { flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: 20, marginTop: 2 },
  endText: { color: '#8e8e93', fontSize: 11, fontVariant: ['tabular-nums'] },
  ctl: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 26, marginTop: 10 },
  pp: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  rateRow: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 20, marginTop: 4 },
  rateBtn: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 14, backgroundColor: '#3a3a3c' },
  rateText: { color: '#fff', fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  empty: { paddingHorizontal: 20, paddingVertical: 8, color: C.muted, fontSize: 14 },
  chHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 2 },
  chAt: { fontSize: 12, color: C.muted, fontVariant: ['tabular-nums'] },
  chName: { flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 1 },
  chNameText: { flexShrink: 1, fontSize: 14, fontWeight: '700', color: '#48484a' },
  chEmpty: { paddingHorizontal: 20, paddingVertical: 4, fontSize: 13, color: C.chevron },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: C.fg },
  sheetNote: { marginTop: 6, marginBottom: 8, fontSize: 14, lineHeight: 21, color: C.muted },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 },
  ck: { width: 20, alignItems: 'center' },
  optText: { fontSize: 16, color: C.fg },
  group: { paddingHorizontal: 20, paddingTop: 10, fontSize: 12, fontWeight: '700', color: '#48484a' },
});
