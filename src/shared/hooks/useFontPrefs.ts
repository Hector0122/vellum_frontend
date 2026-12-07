import { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY_SIZE = 'reader_font_size';
const KEY_FAMILY = 'reader_font_family';
const KEY_THEME = 'reader_theme';

const FONT_OPTIONS = [
  { key: 'sans-serif', label: 'Sans' },
  { key: 'serif', label: 'Serif' },
  { key: 'monospace', label: 'Mono' },
  { key: 'OpenDyslexic', label: 'OpenDyslexic' },
  { key: 'IA Writer Duospace', label: 'Duospace' },
];

const SIZE_STEPS = [0.7, 0.85, 1, 1.2, 1.5, 2, 2.5, 3];

export function useFontPrefs() {
  const [fontSize, setFontSize] = useState(1);
  const [fontFamily, setFontFamily] = useState('sans-serif');
  const [theme, setThemeState] = useState('sepia');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      const size = await AsyncStorage.getItem(KEY_SIZE);
      const family = await AsyncStorage.getItem(KEY_FAMILY);
      const savedTheme = await AsyncStorage.getItem(KEY_THEME);
      if (size) setFontSize(parseFloat(size));
      if (family) setFontFamily(family);
      if (savedTheme) setThemeState(savedTheme);
      setLoaded(true);
    })();
  }, []);

  const increaseSize = useCallback(async () => {
    const idx = SIZE_STEPS.indexOf(fontSize);
    if (idx < SIZE_STEPS.length - 1) {
      const next = SIZE_STEPS[idx + 1];
      setFontSize(next);
      await AsyncStorage.setItem(KEY_SIZE, String(next));
    }
  }, [fontSize]);

  const decreaseSize = useCallback(async () => {
    const idx = SIZE_STEPS.indexOf(fontSize);
    if (idx > 0) {
      const prev = SIZE_STEPS[idx - 1];
      setFontSize(prev);
      await AsyncStorage.setItem(KEY_SIZE, String(prev));
    }
  }, [fontSize]);

  const cycleFont = useCallback(async () => {
    const currentIdx = FONT_OPTIONS.findIndex((f) => f.key === fontFamily);
    const nextIdx = (currentIdx + 1) % FONT_OPTIONS.length;
    const next = FONT_OPTIONS[nextIdx].key;
    setFontFamily(next);
    await AsyncStorage.setItem(KEY_FAMILY, next);
  }, [fontFamily]);

  const setTheme = useCallback(async (next: string) => {
    setThemeState(next);
    await AsyncStorage.setItem(KEY_THEME, next);
  }, []);

  return {
    theme,
    setTheme,
    fontSize,
    fontFamily,
    loaded,
    increaseSize,
    decreaseSize,
    cycleFont,
    fontLabel: FONT_OPTIONS.find((f) => f.key === fontFamily)?.label || 'Sans',
  };
}
