import { useRef } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { C } from '@/constants/colors';
import { Icon, type IconName } from './icon';

export type MenuItem = {
  key: string;
  label: string;
  icon?: IconName;
  /** チェックを付ける（今のフォルダ） */
  checked?: boolean;
  /** 金色の文字（「＋ フォルダを追加」） */
  accent?: boolean;
  /** 赤い文字（削除・破棄。iPhone と同じ） */
  danger?: boolean;
  onPress: () => void;
};

/** top で真下に、bottom で真上に開く（画面の下の方のボタンから開くとき） */
export type Anchor = { top?: number; bottom?: number; left?: number; right?: number };

// 見出しや•••の真下に開く小さなメニュー。外を押すと閉じる。
// 白いページの上に白いメニューが出ると境目が分からないので、後ろをうっすら暗くし、細い線と濃いめの影で縁取る
// 押した項目は、メニューが消えきってから動かす（消える前に次の画面やシートを出すと、iOS がメニューを下へずらして片付けてしまう）
export function PopupMenu({
  visible,
  anchor,
  items,
  onClose,
}: {
  visible: boolean;
  anchor: Anchor | null;
  items: MenuItem[];
  onClose: () => void;
}) {
  const pending = useRef<(() => void) | null>(null);
  const runPending = () => {
    const f = pending.current;
    pending.current = null;
    f?.();
  };
  return (
    <Modal visible={visible && !!anchor} transparent animationType="fade" onRequestClose={onClose} onDismiss={runPending}>
      <Pressable style={[StyleSheet.absoluteFill, styles.dim]} onPress={onClose} accessibilityLabel="メニューを閉じる" />
      {anchor && (
        <View style={[styles.menu, { top: anchor.top, bottom: anchor.bottom, left: anchor.left, right: anchor.right }]}>
          <View style={styles.clip}>
            {items.map((it, i) => (
              <Pressable
                key={it.key}
                onPress={() => {
                  pending.current = it.onPress;
                  onClose();
                  // onDismiss は iOS だけ
                  if (Platform.OS !== 'ios') runPending();
                }}
                style={({ pressed }) => [styles.row, i > 0 && styles.border, pressed && { backgroundColor: C.hl }]}>
                <View style={styles.ck}>
                  {it.checked ? (
                    <Icon name="check" size={16} color={C.accent} />
                  ) : it.icon ? (
                    <Icon name={it.icon} size={16} color={it.danger ? C.rec : it.accent ? C.accentDark : C.accent} />
                  ) : null}
                </View>
                <Text style={[styles.label, it.accent && { color: C.accentDark }, it.danger && { color: C.rec }]}>{it.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  menu: {
    position: 'absolute',
    minWidth: 230,
    backgroundColor: C.card,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.line,
    // iOS は overflow: hidden と影を同じ枠に付けると影が出ないので、角を丸く切るのは内側の clip でやる
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  clip: { borderRadius: 14, overflow: 'hidden' },
  dim: { backgroundColor: 'rgba(0,0,0,0.15)' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingLeft: 12, paddingRight: 16 },
  border: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  ck: { width: 20, alignItems: 'center' },
  label: { fontSize: 16, color: C.fg },
});
