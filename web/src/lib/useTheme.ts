/**
 * Light/dark theme state. Persists the user's explicit choice and toggles the `dark`
 * class on the document element (the initial class is set in index.html to avoid a flash).
 */
import { useCallback, useState } from 'react';

type Theme = 'light' | 'dark';
const STORAGE_KEY = 'keyrelay-theme';

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light',
  );

  const toggleTheme = useCallback(() => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.classList.toggle('dark', next === 'dark');
    localStorage.setItem(STORAGE_KEY, next);
    setTheme(next);
  }, [theme]);

  return { theme, toggleTheme };
}
