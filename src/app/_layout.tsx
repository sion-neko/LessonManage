import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { NoticeProvider } from '@/components/notice';
import { PlayerSheetProvider } from '@/components/player-sheet';
import { WithRecBar } from '@/components/rec-bar';
import { C } from '@/constants/colors';
import { migrate } from '@/db/schema';
import { AppStateProvider, useAppState } from '@/state/app-state';
import { PlayerProvider } from '@/state/player';
import { RecorderProvider } from '@/state/recorder';

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SQLiteProvider databaseName="lessonmanage.db" onInit={migrate}>
        <AppStateProvider>
          <StatusBar style="dark" />
          <WhenLoaded>
            <NoticeProvider>
              <PlayerProvider>
                <RecorderProvider>
                  <PlayerSheetProvider>
                    <WithRecBar>
                      <Stack
                        screenOptions={{
                          contentStyle: { backgroundColor: C.bg },
                          headerTintColor: C.accent,
                          headerBackTitle: '戻る',
                          headerShadowVisible: false,
                          headerStyle: { backgroundColor: C.card },
                          headerTitleStyle: { color: C.fg },
                        }}>
                        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                        <Stack.Screen
                          name="welcome"
                          options={{
                            headerShown: false,
                            gestureEnabled: false,
                            animation: 'fade',
                          }}
                        />
                        <Stack.Screen name="lesson/[id]" options={{ title: '' }} />
                        <Stack.Screen name="song/[id]" options={{ title: '' }} />
                        <Stack.Screen
                          name="folder-edit"
                          options={{
                            // シートの中だと上の題の帯が中身に重なって隠すので、帯は出さず、題は画面の中に書く
                            headerShown: false,
                            sheetGrabberVisible: true,
                            presentation: 'formSheet',
                            sheetAllowedDetents: [0.6, 1],
                          }}
                        />
                        <Stack.Screen
                          name="settings"
                          options={{
                            title: '設定',
                            presentation: 'formSheet',
                            sheetAllowedDetents: [0.6, 1],
                          }}
                        />
                        {/* 録音の画面：下からカードで出て、後ろの画面が少し奥へ下がる（iPhone のボイスメモ・メモと同じ）。
                            下に引いて閉じられるかは、録音の画面の側で決める（一時停止中は閉じるボタンで保存するので引けない） */}
                        <Stack.Screen
                          name="recording"
                          options={{
                            headerShown: false,
                            presentation: 'modal',
                          }}
                        />
                      </Stack>
                    </WithRecBar>
                  </PlayerSheetProvider>
                </RecorderProvider>
              </PlayerProvider>
            </NoticeProvider>
          </WhenLoaded>
        </AppStateProvider>
      </SQLiteProvider>
    </GestureHandlerRootView>
  );
}

// データを読み終わるまで画面を出さない（一瞬「レッスンはまだありません」が見えないように）
function WhenLoaded({ children }: { children: ReactNode }) {
  const { data } = useAppState();
  if (!data) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return children;
}
