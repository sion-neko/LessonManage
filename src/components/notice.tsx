import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// 画面の上に少しだけ出す短い通知（例：すでにある「ユーモレスク」を使います）。数秒で消える。
// 見た目は再生画面の「区切りました」と同じ濃い灰色の帯。
// Modal（シートや真ん中の枠）の上には出ないので、枠を閉じてから出すか、枠の中に書く
type Notice = { show: (msg: string) => void };

const Ctx = createContext<Notice>({ show: () => {} });

export function NoticeProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [msg, setMsg] = useState<string | null>(null);
  const [anim] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(
    (m: string) => {
      setMsg(m);
      if (timer.current) clearTimeout(timer.current);
      Animated.timing(anim, { toValue: 1, duration: 220, useNativeDriver: true }).start();
      timer.current = setTimeout(() => {
        Animated.timing(anim, { toValue: 0, duration: 320, useNativeDriver: true }).start(({ finished }) => finished && setMsg(null));
      }, 2600);
    },
    [anim],
  );
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const value = useMemo(() => ({ show }), [show]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {msg != null && (
        <Animated.View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={[styles.toast, { top: insets.top + 8, opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) }] }]}>
          <Text style={styles.text}>{msg}</Text>
        </Animated.View>
      )}
    </Ctx.Provider>
  );
}

export function useNotice() {
  return useContext(Ctx);
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 12,
    right: 12,
    backgroundColor: '#2c2c2e',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  text: { color: '#fff', fontSize: 14, lineHeight: 20 },
});
