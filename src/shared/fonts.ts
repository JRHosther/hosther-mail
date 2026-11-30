/**
 * Fonts offered for writing. Only fonts that exist (or have a close fallback) on
 * Windows, macOS, phones and webmail, so recipients see what the sender chose.
 */
export const FONT_CHOICES = [
  'Arial',
  'Verdana',
  'Tahoma',
  'Georgia',
  'Times New Roman',
  'Courier New'
] as const

export type FontChoice = (typeof FONT_CHOICES)[number]

export const FONT_SIZES = [12, 13, 14, 15, 16, 18] as const

export const DEFAULT_FONT: FontChoice = 'Arial'
export const DEFAULT_FONT_SIZE = 14

const STACKS: Record<FontChoice, string> = {
  Arial: 'Arial, Helvetica, sans-serif',
  Verdana: 'Verdana, Geneva, sans-serif',
  Tahoma: 'Tahoma, Verdana, sans-serif',
  Georgia: 'Georgia, serif',
  'Times New Roman': "'Times New Roman', Times, serif",
  'Courier New': "'Courier New', Courier, monospace"
}

/** CSS font-family value with sensible fallbacks. */
export function fontStack(font: FontChoice): string {
  return STACKS[font]
}

export type TextSize = 'normal' | 'large' | 'xlarge'

/** Light, dark, or following Windows. */
export type Theme = 'system' | 'light' | 'dark'
export const THEMES: Theme[] = ['system', 'light', 'dark']

/** Window zoom for the "wielkość tekstu" setting: everything scales together. */
export const TEXT_ZOOM: Record<TextSize, number> = { normal: 1, large: 1.15, xlarge: 1.3 }
