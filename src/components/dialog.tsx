import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { C } from '@/constants/colors';
import { useKeyboardLift } from './keyboard-lift';

// 画面の真ん中に出す小さな枠（iPhone の確認と同じ形）。外の暗いところを押すと閉じる（closeOnBackdrop={false} で閉じない。入力のある枠は誤って閉じないようにこちら）。
// 下から出るシートだと、確認のボタンが指から遠く、ページとの境目も分かりにくいため、削除の確認や短い入力はこちらにする。
// onClosed は消えきってから呼ぶ（閉じてすぐ画面を移ったり、画面ごと消したりすると、iOS が枠を下へずらして片付けるため）
export function Dialog({
  visible,
  onClose,
  onClosed,
  closeOnBackdrop = true,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  onClosed?: () => void;
  closeOnBackdrop?: boolean;
  children: ReactNode;
}) {
  const closedRef = useRef(onClosed);
  useEffect(() => {
    closedRef.current = onClosed;
  });
  // iOS は Modal の onDismiss で。ほかは閉じたときにすぐ
  const was = useRef(visible);
  useEffect(() => {
    if (was.current && !visible && Platform.OS !== 'ios') closedRef.current?.();
    was.current = visible;
  }, [visible]);
  const lift = useKeyboardLift(visible);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} onDismiss={() => closedRef.current?.()}>
      <Animated.View style={[styles.wrap, { paddingBottom: lift }]}>
        {closeOnBackdrop ? <Pressable style={styles.dim} onPress={onClose} accessibilityLabel="閉じる" /> : <View style={styles.dim} />}
        <View style={styles.box}>{children}</View>
      </Animated.View>
    </Modal>
  );
}

/** 題と説明の下に、左「やめる」・右に赤い確認ボタンを並べる。onConfirm は枠が消えきってから呼ぶ */
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = '削除',
  onConfirm,
  onClose,
}: {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const confirmed = useRef(false);
  return (
    <Dialog
      visible={visible}
      onClose={onClose}
      onClosed={() => {
        if (!confirmed.current) return;
        confirmed.current = false;
        onConfirm();
      }}>
      <View style={styles.body}>
        <Text style={styles.title}>{title}</Text>
        {!!message && <Text style={styles.message}>{message}</Text>}
      </View>
      <DialogButtons
        buttons={[
          { label: 'やめる', onPress: onClose },
          {
            label: confirmLabel,
            danger: true,
            onPress: () => {
              confirmed.current = true;
              onClose();
            },
          },
        ]}
      />
    </Dialog>
  );
}

/** 枠のいちばん下に、線で区切って横に並べるボタン */
export function DialogButtons({ buttons }: { buttons: { label: string; onPress: () => void; danger?: boolean; strong?: boolean; disabled?: boolean }[] }) {
  return (
    <View style={styles.btns}>
      {buttons.map((b, i) => (
        <Pressable
          key={b.label}
          onPress={b.onPress}
          disabled={b.disabled}
          style={({ pressed }) => [styles.btn, i > 0 && styles.btnBorder, pressed && { backgroundColor: C.hl }]}
          accessibilityRole="button">
          <Text style={[styles.btnText, (b.danger || b.strong) && { fontWeight: '700' }, b.danger && { color: C.rec }, b.disabled && { opacity: 0.35 }]}>
            {b.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export const dialogStyles = StyleSheet.create({
  body: { paddingTop: 20, paddingBottom: 16, paddingHorizontal: 18, gap: 6 },
  title: { fontSize: 17, fontWeight: '700', color: C.fg, textAlign: 'center' },
});

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center', paddingHorizontal: 44 },
  dim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.35)' },
  // 幅の広い画面でも iPhone の確認くらいの幅にとどめる
  box: { alignSelf: 'center', width: '100%', maxWidth: 320, backgroundColor: C.card, borderRadius: 14, overflow: 'hidden' },
  body: dialogStyles.body,
  title: dialogStyles.title,
  message: { fontSize: 14, lineHeight: 20, color: C.fg, textAlign: 'center' },
  btns: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  btn: { flex: 1, height: 46, alignItems: 'center', justifyContent: 'center' },
  btnBorder: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: C.line },
  btnText: { fontSize: 17, color: C.accentDark },
});
