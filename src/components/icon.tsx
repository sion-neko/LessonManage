import { SymbolView } from 'expo-symbols';
import { View, type ColorValue, type StyleProp, type ViewStyle } from 'react-native';

import { PauseGlyph, PlayGlyph, StopGlyph } from './glyphs';

// iOS は SF Symbols、Android と Web は Material Symbols
const NAMES = {
  home: { ios: 'house', android: 'home', web: 'home' },
  list: { ios: 'list.bullet', android: 'list', web: 'list' },
  note: { ios: 'music.note', android: 'music_note', web: 'music_note' },
  timeline: { ios: 'text.bubble', android: 'forum', web: 'forum' },
  more: { ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' },
  down: { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' },
  chevron: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  plus: { ios: 'plus', android: 'add', web: 'add' },
  pen: { ios: 'pencil', android: 'edit', web: 'edit' },
  gear: { ios: 'gearshape', android: 'settings', web: 'settings' },
  mic: { ios: 'mic.fill', android: 'mic', web: 'mic' },
  play: { ios: 'play.fill', android: 'play_arrow', web: 'play_arrow' },
  stop: { ios: 'stop.fill', android: 'stop', web: 'stop' },
  pause: { ios: 'pause.fill', android: 'pause', web: 'pause' },
  prevChapter: { ios: 'backward.end.fill', android: 'skip_previous', web: 'skip_previous' },
  nextChapter: { ios: 'forward.end.fill', android: 'skip_next', web: 'skip_next' },
  send: { ios: 'arrow.up', android: 'arrow_upward', web: 'arrow_upward' },
  cut: { ios: 'scissors', android: 'content_cut', web: 'content_cut' },
  swap: { ios: 'arrow.triangle.2.circlepath', android: 'sync', web: 'sync' },
  fwd15: { ios: 'goforward.15', android: 'forward_10', web: 'forward_10' },
  back15: { ios: 'gobackward.15', android: 'replay_10', web: 'replay_10' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  trash: { ios: 'trash', android: 'delete', web: 'delete' },
  eq: { ios: 'waveform', android: 'graphic_eq', web: 'graphic_eq' },
  flag: { ios: 'flag.fill', android: 'flag', web: 'flag' },
  bookmark: { ios: 'bookmark', android: 'bookmark', web: 'bookmark' },
  closeDown: { ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' },
  calendar: { ios: 'calendar', android: 'calendar_today', web: 'calendar_today' },
  folder: { ios: 'folder', android: 'drive_file_move', web: 'drive_file_move' },
} as const;

export type IconName = keyof typeof NAMES;

export function Icon({
  name,
  size = 22,
  color,
  style,
}: {
  name: IconName;
  size?: number;
  color: ColorValue;
  style?: StyleProp<ViewStyle>;
}) {
  // 再生・一時停止・停止は、角を丸めた形で描く（glyphs.tsx）
  const Glyph = name === 'play' ? PlayGlyph : name === 'pause' ? PauseGlyph : name === 'stop' ? StopGlyph : null;
  if (Glyph)
    return (
      <View style={style}>
        <Glyph size={size} color={color} />
      </View>
    );
  return <SymbolView name={NAMES[name]} size={size} tintColor={color} style={style} />;
}
