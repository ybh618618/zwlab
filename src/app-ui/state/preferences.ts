import { z } from 'zod'
import { blastDuration, maxBlastDuration, minBlastDuration } from '../../model/incidents'
import type { Preferences } from './types'

export const preferencesKey = 'zhiwei.preferences.1'

export const preferencesSchema = z.object({
  background: z.enum(['默认', '白色', '浅灰']).catch('默认'),
  theme: z.enum(['默认', '白色', '灰色', '深色']).catch('默认'),
  motion: z.enum(['auto', 'reduced']).catch('auto'),
  explosionDuration: z.number().int().min(minBlastDuration).max(maxBlastDuration).catch(blastDuration),
  equationSymbol: z.enum(['=', '→', '⇌']).catch('='),
  scientificNotation: z.boolean().catch(false),
  cobaltGlass: z.boolean().catch(false),
  easterEgg: z.boolean().catch(false),
  onboardingDone: z.boolean().catch(false),
})

export const defaultPreferences: Preferences = preferencesSchema.parse({})

export function readPreferences(): Preferences {
  try {
    if (typeof localStorage === 'undefined') return { ...defaultPreferences }
    return preferencesSchema.parse(JSON.parse(localStorage.getItem(preferencesKey) || '{}'))
  } catch {
    return { ...defaultPreferences }
  }
}

export function writePreferences(prefs: Partial<Preferences>) {
  try {
    if (typeof localStorage === 'undefined') return
    const current = readPreferences()
    const merged = preferencesSchema.parse({ ...current, ...prefs })
    localStorage.setItem(preferencesKey, JSON.stringify(merged))
  } catch {
    /* keep session preference */
  }
}
