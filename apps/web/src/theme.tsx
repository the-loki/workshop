import type { ITheme } from '@xterm/xterm'
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react'

export type ThemeId = 'graphite' | 'midnight' | 'phosphor' | 'paper' | 'porcelain'

export interface ThemeMeta {
  id: ThemeId
  label: { en: string; zh: string }
  mode: 'dark' | 'light'
  /** bg, panel, accent: for the picker swatch. */
  swatch: [string, string, string]
}

export const THEMES: ThemeMeta[] = [
  {
    id: 'graphite',
    label: { en: 'Graphite', zh: '石墨' },
    mode: 'dark',
    swatch: ['#0c0d0f', '#1a1c20', '#f2b544'],
  },
  {
    id: 'midnight',
    label: { en: 'Midnight', zh: '午夜' },
    mode: 'dark',
    swatch: ['#080d18', '#121c31', '#5ad7ea'],
  },
  {
    id: 'phosphor',
    label: { en: 'Phosphor', zh: '荧光' },
    mode: 'dark',
    swatch: ['#070a08', '#111812', '#6ef09a'],
  },
  {
    id: 'paper',
    label: { en: 'Paper', zh: '纸张' },
    mode: 'light',
    swatch: ['#f4f0e8', '#fbf9f4', '#d24a22'],
  },
  {
    id: 'porcelain',
    label: { en: 'Porcelain', zh: '白瓷' },
    mode: 'light',
    swatch: ['#f2f4f8', '#ffffff', '#3d55f5'],
  },
]

const DARK_ANSI = {
  black: '#1d2026',
  red: '#f0716b',
  green: '#5ad48a',
  yellow: '#f2c55c',
  blue: '#6cb6ff',
  magenta: '#c49cff',
  cyan: '#56d4dd',
  white: '#d8dce2',
  brightBlack: '#5b616c',
  brightRed: '#ff8f88',
  brightGreen: '#7ee6a4',
  brightYellow: '#ffd780',
  brightBlue: '#92caff',
  brightMagenta: '#d6b8ff',
  brightCyan: '#7fe6ec',
  brightWhite: '#f4f6f8',
}

const LIGHT_ANSI = {
  black: '#2a251f',
  red: '#b8322a',
  green: '#2f7d44',
  yellow: '#946200',
  blue: '#2a5fb0',
  magenta: '#8240b8',
  cyan: '#137080',
  white: '#8a8275',
  brightBlack: '#6e665a',
  brightRed: '#d0453b',
  brightGreen: '#3c9655',
  brightYellow: '#ad7a0c',
  brightBlue: '#3a72c8',
  brightMagenta: '#9a55cf',
  brightCyan: '#1b8796',
  brightWhite: '#3d372f',
}

/** The terminal palette for the active theme, read from its CSS tokens. */
export function terminalTheme(meta: ThemeMeta): ITheme {
  const css = getComputedStyle(document.documentElement)
  const v = (name: string) => css.getPropertyValue(name).trim()
  return {
    background: v('--term-bg'),
    foreground: v('--term-fg'),
    cursor: v('--accent'),
    cursorAccent: v('--term-bg'),
    selectionBackground: `color-mix(in oklab, ${v('--accent')} 30%, transparent)`,
    ...(meta.mode === 'dark' ? DARK_ANSI : LIGHT_ANSI),
  }
}

interface ThemeCtx {
  theme: ThemeMeta
  setTheme(id: ThemeId): void
}

const Ctx = createContext<ThemeCtx | null>(null)
const KEY = 'factory.theme'

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [id, setId] = useState<ThemeId>(() => {
    const saved = localStorage.getItem(KEY)
    return THEMES.some((t) => t.id === saved) ? (saved as ThemeId) : 'graphite'
  })
  useEffect(() => {
    document.documentElement.dataset.theme = id
    localStorage.setItem(KEY, id)
  }, [id])
  const value = useMemo<ThemeCtx>(
    () => ({ theme: THEMES.find((t) => t.id === id) ?? THEMES[0], setTheme: setId }),
    [id],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useTheme(): ThemeCtx {
  const v = useContext(Ctx)
  if (!v) throw new Error('useTheme outside ThemeProvider')
  return v
}
