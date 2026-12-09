import { router } from 'expo-router';
import { useEffect } from 'react';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { C } from '@/constants/colors';
import { Icon, type IconName } from './icon';
import { PlayBar } from './play-bar';

type TabName = 'index' | 'lessons' | 'songs' | 'timeline';

const TABS: { name: TabName; label: string; icon: IconName; href: '/' | '/lessons' | '/songs' | '/timeline' }[] = [
  { name: 'index', label: 'ホーム', icon: 'home', href: '/' },
  { name: 'lessons', label: 'レッスンの記録', icon: 'list', href: '/lessons' },
  { name: 'songs', label: '曲の記録', icon: 'note', href: '/songs' },
  { name: 'timeline', label: 'タイムライン', icon: 'timeline', href: '/timeline' },
];

/** いま選んでいるタブ。レッスンページなどタブの上に重ねて開く画面で、下のタブの選択を合わせるために覚えておく */
let lastTab: string | undefined = 'index';

// 下のタブ。再生バーをこの上に載せるため、自前で描く
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  // 再生バーは下のタブの上に出す。ホームは録音ボタンと並べるので、ホームの画面の中で出す
  const current = state.routes[state.index]?.name;
  useEffect(() => {
    lastTab = current;
  }, [current]);
  const onHome = current === 'index';
  return (
    <View>
      {!onHome && (
        <View style={styles.playWrap} pointerEvents="box-none">
          <PlayBar />
        </View>
      )}
      <TabButtons
        current={current}
        onPress={(name) => {
          const route = state.routes.find((r) => r.name === name);
          if (!route) return;
          const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (name !== current && !e.defaultPrevented) navigateToTab(route.key);
        }}
      />
    </View>
  );
}

/**
 * タブの上に重ねて開く画面（レッスンページ・曲ページ）の下にも、同じタブを出す。
 * 開く前にいたタブを選んだ形で出し、押すとこの画面を閉じてそのタブへ戻る（今のタブを押したときも、閉じて戻る）
 */
export function StackTabBar() {
  // 開く前にいたタブ（下のタブが描かれるたびに覚えている）
  const current = lastTab;
  return (
    <TabButtons
      current={current}
      onPress={(name) => {
        const t = TABS.find((x) => x.name === name);
        if (!t) return;
        // 下に戻れる画面がないとき（web でレッスンページを開いたまま再読み込みした、など）は閉じずに、そのタブへ移る。
        // 戻れないのに閉じると「POP_TO_TOP が処理されなかった」と警告が出て、何も起きない
        const canClose = router.canDismiss();
        if (canClose) router.dismissAll();
        if (name !== current || !canClose) router.navigate(t.href);
      }}
    />
  );
}

function TabButtons({ current, onPress }: { current?: string; onPress: (name: TabName) => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {TABS.map((t) => {
        const on = current === t.name;
        return (
          <Pressable
            key={t.name}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityLabel={t.label}
            accessibilityState={{ selected: on }}
            onPress={() => onPress(t.name)}>
            {/* 選んでいるタブは、絵の後ろに薄い紺の札を敷き、字を太くする（色の違いだけだと、どれを選んでいるか分かりにくかった） */}
            <View style={[styles.pill, on && styles.pillOn]}>
              <Icon name={t.icon} size={22} color={on ? C.accent : OFF} />
            </View>
            <Text style={[styles.label, on ? styles.labelOn : { color: OFF }]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const OFF = '#9aa1ad';

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: C.line,
    backgroundColor: C.tabBar,
    paddingTop: 6,
  },
  tab: { flex: 1, alignItems: 'center', gap: 2 },
  pill: { width: 56, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  pillOn: { backgroundColor: '#dfe6f1' },
  playWrap: { paddingHorizontal: 12, paddingBottom: 8 },
  label: { fontSize: 10, fontWeight: '500' },
  labelOn: { color: C.accent, fontWeight: '800' },
});
