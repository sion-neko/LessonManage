import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Keyboard, Platform } from 'react-native';

// 真ん中に出す枠を、キーボードのぶんだけ持ち上げる下の余白（iOS のみ。Android は画面ごと縮むので要らない）。
// 閉じるときは、枠が消えていく間にキーボードが下りても、枠は下へずらさずその場で消す
// （KeyboardAvoidingView だと、消えながら下へしゅっと滑って見えるため）
export function useKeyboardLift(visible: boolean) {
  const [lift] = useState(() => new Animated.Value(0));
  const open = useRef(visible);
  useEffect(() => {
    open.current = visible;
    if (visible) lift.setValue(0);
  }, [visible, lift]);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    // iOS のキーボードの動きに近い曲線
    const move = (to: number, duration: number) =>
      Animated.timing(lift, { toValue: to, duration: duration || 250, easing: Easing.bezier(0.17, 0.59, 0.4, 0.77), useNativeDriver: false }).start();
    const show = Keyboard.addListener('keyboardWillShow', (e) => {
      if (open.current) move(e.endCoordinates.height, e.duration);
    });
    const hide = Keyboard.addListener('keyboardWillHide', (e) => {
      if (open.current) move(0, e.duration);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [lift]);
  return lift;
}
