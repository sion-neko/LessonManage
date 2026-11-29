import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, useWindowDimensions } from 'react-native';

import { C } from '@/constants/colors';
import { Icon } from './icon';
import { PopupMenu, type Anchor, type MenuItem } from './popup-menu';

// ページの右上（ナビゲーションの帯）に置く•••。押すと真下にメニュー
export function HeaderMore({ items }: { items: MenuItem[] }) {
  const ref = useRef<ComponentRef<typeof Pressable>>(null);
  const { width } = useWindowDimensions();
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  return (
    <>
      <Pressable
        ref={ref}
        onPress={() => ref.current?.measureInWindow((x, y, w, h) => setAnchor({ top: y + h + 6, right: Math.max(12, width - (x + w)) }))}
        style={styles.more}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="そのほか">
        <Icon name="more" size={22} color={C.accent} />
      </Pressable>
      <PopupMenu visible={!!anchor} anchor={anchor} items={items} onClose={() => setAnchor(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  more: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
