import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { C } from '@/constants/colors';
import type { Lesson, Recording } from '@/data/types';
import { currentLineId } from '@/lib/learned-order';
import { usePlayer } from '@/state/player';
import { fmtDur } from '@/state/recorder';
import { PauseGlyph, PlayGlyph } from './glyphs';
import { Icon } from './icon';

export type EditableItem = { id: string; text: string; at?: number };

// 1行1項目の箇条書き。
// - いちばん下の余白をタップすると、そこに1行書ける。Enter で同じ場所に続けて書ける
// - 書いた行はタップで直せる。直している間は右にごみ箱が出て、押すと消える。
//   中身を空にしても消さない（書き換えの途中でフォーカスが外れて消えるのを防ぐ）。空のまま閉じたら元に戻す
// - 何も書いていないときは、薄く「タップして書く」
export function LineList({
  items,
  variant,
  canAdd = true,
  onAdd,
  onEdit,
  onDelete,
  atStyle = 'saved',
  onAtPress,
  playingId,
  currentId,
  onRowLayout,
  spine,
}: {
  items: EditableItem[];
  /** homework＝やること（太字・点なし）、bullet＝学んだこと・メモ（灰色の小さな丸） */
  variant: 'homework' | 'bullet';
  canAdd?: boolean;
  onAdd: (text: string) => void;
  onEdit: (id: string, text: string) => void;
  onDelete: (id: string) => void;
  /** 行の時間（▶12:40）の見せ方。live＝録音中に書いたばかり（赤）、saved＝録音あり（▶付きで押せる） */
  atStyle?: 'live' | 'saved';
  /** 行の時間を押したとき（その位置から流す。流れている行なら止める） */
  onAtPress?: (at: number, id: string) => void;
  /** いま流れている行。時間の前の ▶ が ❚❚ になる */
  playingId?: string | null;
  /** 今の行（再生画面で、いま流れているところのしおり）。太字にして薄い紺を敷く */
  currentId?: string | null;
  /** 行の位置（この一覧の中での y）。再生画面で今の行まで動かすため */
  onRowLayout?: (id: string, y: number) => void;
  /** 学んだこと（レッスンページ）：左に時間の列と、トピックの色の縦線を引く。時間のある行は線の上に白い丸。times＝時間の列を出す（レッスン録音があるとき） */
  spine?: { color: string; times: boolean };
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const hw = variant === 'homework';
  return (
    <View>
      {items.map((it) =>
        editing === it.id ? (
          <EditRow
            key={it.id}
            hw={hw}
            spine={spine}
            at={it.at}
            initial={it.text}
            onDone={(v) => {
              setEditing(null);
              if (v && v !== it.text) onEdit(it.id, v);
            }}
            onDelete={() => {
              setEditing(null);
              onDelete(it.id);
            }}
          />
        ) : (
          <Pressable
            key={it.id}
            onPress={() => setEditing(it.id)}
            onLayout={onRowLayout ? (e) => onRowLayout(it.id, e.nativeEvent.layout.y) : undefined}
            style={[styles.row, spine && styles.spineRow, currentId === it.id && styles.current]}
            accessibilityHint="タップで直す">
            {spine ? (
              <Rail
                spine={spine}
                at={it.at}
                live={atStyle === 'live'}
                playing={playingId === it.id}
                onAtPress={atStyle === 'saved' && onAtPress && it.at != null ? () => onAtPress(it.at as number, it.id) : undefined}
              />
            ) : (
              !hw && <Dot />
            )}
            <Text style={[styles.text, hw && styles.hwText, spine && styles.spineText, currentId === it.id && { fontWeight: '700' }]}>{it.text}</Text>
            {!spine &&
              it.at != null &&
              (atStyle === 'saved' && onAtPress ? (
                <Pressable onPress={() => onAtPress(it.at as number, it.id)} hitSlop={8} accessibilityLabel={playingId === it.id ? '一時停止' : `${fmtDur(it.at)}から再生`}>
                  <AtPlay at={it.at} playing={playingId === it.id} />
                </Pressable>
              ) : (
                <Text style={[styles.at, atStyle === 'live' ? { color: C.rec } : { color: C.muted }]}>{fmtDur(it.at)}</Text>
              ))}
          </Pressable>
        ),
      )}
      {canAdd &&
        (adding ? (
          <AddRow hw={hw} spine={spine} onSubmit={onAdd} onClose={() => setAdding(false)} />
        ) : (
          <Pressable
            onPress={() => setAdding(true)}
            style={({ pressed }) => [styles.gap, spine && styles.spineRow, pressed && { backgroundColor: C.hl }]}
            accessibilityLabel="ここに書く">
            {spine && <Rail spine={spine} end />}
            {items.length === 0 && <Text style={[styles.placeholder, spine && styles.spineText]}>タップして書く</Text>}
          </Pressable>
        ))}
    </View>
  );
}

function Dot() {
  return (
    <View style={styles.dotBox}>
      <View style={styles.dot} />
    </View>
  );
}

type Spine = { color: string; times: boolean };

/** 行の左：時間の列と、トピックの色の縦線。時間のある行だけ、線の上に白い丸（縁は線と同じ色）。
 * 押せる時間には小さな ▶ を付ける（押すとそこから流れる）。流れている行は ❚❚ にして、丸を線の色で塗る */
function Rail({ spine, at, live, playing, onAtPress, end }: { spine: Spine; at?: number; live?: boolean; playing?: boolean; onAtPress?: () => void; end?: boolean }) {
  const time = at != null && (
    <View style={styles.railAtRow}>
      {onAtPress && (playing ? <PauseGlyph size={9} color={spine.color} /> : <PlayGlyph size={8} color={spine.color} />)}
      <Text style={[styles.railAt, live && { color: C.rec }]}>{fmtDur(at)}</Text>
    </View>
  );
  return (
    <>
      {spine.times && (
        <View style={styles.railTime}>
          {onAtPress ? (
            <Pressable onPress={onAtPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={playing ? '一時停止' : `${fmtDur(at as number)}から再生`}>
              {time}
            </Pressable>
          ) : (
            time
          )}
        </View>
      )}
      <View style={styles.rail}>
        <View style={[styles.railLine, { backgroundColor: spine.color }, end && { bottom: '50%' }]} />
        {at != null && <View style={[styles.railDot, { borderColor: spine.color }, playing && { backgroundColor: spine.color }]} />}
      </View>
    </>
  );
}

function EditRow({
  hw,
  spine,
  at,
  initial,
  onDone,
  onDelete,
}: {
  hw: boolean;
  spine?: Spine;
  at?: number;
  initial: string;
  onDone: (v: string) => void;
  onDelete: () => void;
}) {
  const [v, setV] = useState(initial);
  // Enter と、そのあとのフォーカスが外れたときの2回呼ばれるので、1回だけにする。
  // ごみ箱を押したときは、指が触れた時点で（フォーカスが外れるより先に）「消す」に決める
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    onDone(v.trim());
  };
  const remove = () => {
    done.current = true;
    onDelete();
  };
  return (
    <View style={[styles.row, styles.inl, spine && styles.spineRow]}>
      {spine ? <Rail spine={spine} at={at} /> : !hw && <Dot />}
      <TextInput
        value={v}
        onChangeText={setV}
        autoFocus
        multiline={false}
        returnKeyType="done"
        submitBehavior="blurAndSubmit"
        onSubmitEditing={finish}
        // Web では、ごみ箱を押した瞬間にフォーカスが先に外れて行が閉じ、押したことが届かない。外れたときの確定は少し待ってから
        onBlur={() => setTimeout(finish, 200)}
        style={[styles.text, styles.input, hw && styles.hwText, spine && styles.spineText]}
      />
      <Pressable
        onPressIn={() => {
          done.current = true;
        }}
        onPress={remove}
        hitSlop={8}
        style={({ pressed }) => [styles.del, pressed && { opacity: 0.5 }]}
        accessibilityRole="button"
        accessibilityLabel="この行を消す">
        <Icon name="trash" size={18} color={C.rec} />
      </Pressable>
    </View>
  );
}

// 新しい行を書く欄。Enter で確定し、空の欄のまま続けて書ける。外を押すと（空でなければ確定して）閉じる
function AddRow({ hw, spine, onSubmit, onClose }: { hw: boolean; spine?: Spine; onSubmit: (v: string) => void; onClose: () => void }) {
  const [v, setV] = useState('');
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  // Web では Enter のあとに必ずフォーカスが外れるので、その直後の外れは「閉じる」にしないで、欄に戻す
  const keepOpen = useRef(false);
  return (
    <View style={[styles.row, styles.inl, spine && styles.spineRow]}>
      {spine ? <Rail spine={spine} /> : !hw && <Dot />}
      <TextInput
        ref={input}
        value={v}
        onChangeText={setV}
        autoFocus
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => {
          const t = v.trim();
          if (!t) {
            onClose();
            return;
          }
          onSubmit(t);
          setV('');
          keepOpen.current = true;
          setTimeout(() => {
            input.current?.focus();
            keepOpen.current = false;
          }, 30);
        }}
        onBlur={() => {
          if (keepOpen.current) return;
          const t = v.trim();
          if (t) onSubmit(t);
          onClose();
        }}
        style={[styles.text, styles.input, hw && styles.hwText, spine && styles.spineText]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 5, paddingHorizontal: 20 },
  inl: { backgroundColor: C.edit },
  current: { backgroundColor: C.edit },
  text: { flex: 1, fontSize: 17, lineHeight: 26, color: C.fg },
  hwText: { fontSize: 17, fontWeight: '700' },
  input: { padding: 0, margin: 0, minHeight: 26 },
  dotBox: { width: 20, height: 26, marginLeft: -7, marginRight: 4, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#aeaeb2' },
  gap: { minHeight: 30, paddingVertical: 4, paddingHorizontal: 20, justifyContent: 'center' },
  placeholder: { color: C.chevron, fontSize: 15 },
  // 縦線の行は上下の余白を文字の側に持たせて、線を行の端から端まで通す
  spineRow: { flexDirection: 'row', paddingVertical: 0, paddingLeft: 8, alignItems: 'stretch', justifyContent: 'flex-start' },
  spineText: { paddingVertical: 5 },
  railTime: { width: 54, paddingTop: 5, alignItems: 'flex-end' },
  railAtRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  del: { alignSelf: 'center', paddingLeft: 10 },
  railAt: { fontSize: 13, lineHeight: 26, fontWeight: '700', color: C.time, fontVariant: ['tabular-nums'] },
  rail: { width: 24, alignItems: 'center' },
  railLine: { position: 'absolute', top: 0, bottom: 0, width: 3, borderRadius: 1.5 },
  railDot: { marginTop: 11, width: 13, height: 13, borderRadius: 6.5, backgroundColor: '#fff', borderWidth: 3 },
  atRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: 6 },
  at: { marginLeft: 6, fontSize: 13, lineHeight: 26, fontWeight: '600', color: C.time, fontVariant: ['tabular-nums'] },
});

/** 行の右の「▶12:40」。▶ は角を丸めた形（glyphs.tsx）。▶ はトピックの色、数字は濃い灰色（色同士をぶつけない）。
 * playing＝この行が流れている（▶ の代わりに ❚❚。押すと止まる） */
export function AtPlay({ at, color = C.time, playing }: { at: number; color?: string; playing?: boolean }) {
  return (
    <View style={styles.atRow}>
      {playing ? <PauseGlyph size={10} color={color} /> : <PlayGlyph size={9} color={color} />}
      <Text style={[styles.at, { marginLeft: 0, color: C.time }]}>{fmtDur(at)}</Text>
    </View>
  );
}

/**
 * 学んだことの行の右の「▶12:40」を、押せるボタンにしたもの（ホーム・曲ページで使う）。
 * レッスン録音のその時間から流す。いま流れている行（currentLineId）なら ❚❚ になり、押すと止まる・また押すと続きから
 */
export function LinePlay({ rec, lesson, lineId, at, color }: { rec: Recording; lesson: Lesson; lineId: string; at: number; color?: string }) {
  const p = usePlayer();
  const isNow = p.recId === rec.id && currentLineId(lesson, p.position) === lineId;
  const playing = isNow && p.playing;
  return (
    <Pressable
      onPress={() => (isNow ? p.toggle() : p.play(rec, at))}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={playing ? '一時停止' : `${fmtDur(at)}から再生`}>
      <AtPlay at={at} color={color} playing={playing} />
    </Pressable>
  );
}
