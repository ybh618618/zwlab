import { z } from 'zod'
import { devices } from '../../model/apparatus'
import { rules } from '../../model/chemistry'
import { isGasTube, vesselSchema } from '../../model/engine'
import { textbookStepCount } from '../../model/textbook'

export const STOPCOCK_STATES = ['closed', 'half-drop', 'slow', 'fast', 'stream'] as const
export type Stopcock = (typeof STOPCOCK_STATES)[number]

/** Legacy Vessel extended with app-ui fields that the old engine schema would strip. */
export const labVesselSchema = vesselSchema.extend({
  stopcock: z.enum(STOPCOCK_STATES).optional(),
  stopcockTarget: z.number().int().positive().optional(),
  /** Multiple coexisting indicators (legacy v.indicator keeps colour compatibility). */
  indicators: z.array(z.string()).optional(),
})

export type LabVessel = z.infer<typeof labVesselSchema>

const logSchema = z.object({
  time: z.string(),
  text: z.string(),
  rule: z.number().optional(),
  vessel: z.number().optional(),
  type: z.string(),
})

export const schema = z
  .object({
    version: z.literal(1),
    name: z.string().max(80),
    serial: z.number(),
    items: z.array(labVesselSchema).max(150),
    selected: z.number(),
    logs: z.array(logSchema).max(500),
    lesson: z.number().optional(),
    passed: z.boolean().optional(),
    task: z.number().int().nonnegative().optional(),
    textbook: z
      .object({ id: z.string(), step: z.number().int().min(0) })
      .refine(({ id, step }) => {
        const count = textbookStepCount(id)
        return (
          count != null &&
          (step <= count || (id === 'oxygen' && step <= 6) || (id === 'carbon-dioxide' && step <= 6))
        )
      })
      .transform((progress) => ({
        ...progress,
        step: Math.min(progress.step, textbookStepCount(progress.id)!),
      }))
      .optional(),
    curve: z
      .object({
        from: z.number(),
        to: z.number(),
        points: z
          .array(z.tuple([z.number(), z.number()]))
          .min(1)
          .max(10000),
      })
      .optional(),
    notes: z.string().max(10000).optional(),
    /** Simulated elapsed time in ms. Never wall-clock timestamps. */
    timeMs: z.number().nonnegative().default(0),
    /** Fume hood status; turning it on can resolve a gas exposure alert. */
    fumeHood: z.boolean().optional(),
  })
  .superRefine((l, ctx) => {
    const ids = new Set(l.items.map((v) => v.id))
    if (
      ids.size !== l.items.length ||
      l.items.some(
        (v) =>
          v.id > l.serial ||
          v.vol > v.cap ||
          (v.cap > 0 && !devices[v.key]?.cap) ||
          (v.to && !ids.has(v.to)) ||
          (v.hoseEnds && (!isGasTube(v) || v.hoseEnds.some((e) => e.target && !ids.has(e.target)))) ||
          (v.linkedBy &&
            !l.items.some(
              (t) =>
                t.id === v.linkedBy &&
                isGasTube(t) &&
                t.hoseEnds?.[0].target === v.id &&
                t.hoseEnds[1].target === v.to,
            )) ||
          (v.dropperTarget && (v.dropperTarget === v.id || !ids.has(v.dropperTarget))) ||
          (v.scoopSource && (v.key !== 'spoon' || v.scoopSource === v.id || !ids.has(v.scoopSource))) ||
          (v.holder && (v.holder === v.id || !ids.has(v.holder))) ||
          (v.heatSource && (v.heatSource === v.id || !ids.has(v.heatSource))) ||
          (v.stopcockTarget && (v.stopcockTarget === v.id || !ids.has(v.stopcockTarget))),
      ) ||
      (l.lesson != null && !rules[l.lesson])
    )
      ctx.addIssue({ code: 'custom', message: '实验数据无效' })
  })

export type Lab = z.infer<typeof schema>
export type LogEntry = Lab['logs'][number]
