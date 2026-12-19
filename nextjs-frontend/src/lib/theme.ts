export const THEME_NAMES = ['light', 'dark', 'chrome'] as const;

export type ThemeName = (typeof THEME_NAMES)[number];
export type ThemePreference = ThemeName | 'system';

/** Themes that render on the dark token set. */
export function isDarkTheme(theme: string | null | undefined): boolean {
  return theme === 'dark' || theme === 'chrome';
}

/** Same check for the class written to <html> by next-themes. */
export function isDarkThemeClass(element?: Element | null): boolean {
  if (!element) return false;
  return element.classList.contains('dark') || element.classList.contains('chrome');
}
