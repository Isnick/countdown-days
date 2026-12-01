/**
 * shared/sit.ts —— 久坐分级的解析与时长格式化
 * ------------------------------------------------------------------
 * 计时只累加不重置，所以没有「进度百分比」这回事了：把已坐时长换算成
 * 「相对提醒间隔的倍数」，落在哪一档就取哪一档的颜色与危害提示。
 * 主进程（通知正文）与渲染进程（卡片、气泡）共用这一份，避免两边文案打架。
 */

import { SIT_LEVELS } from './constants'
import { hmToMinutes, minutesOfDay } from './date'

export type SitLevel = (typeof SIT_LEVELS)[number]
export type SitLevelKey = SitLevel['key']

/**
 * 久坐计时的一天怎么切段：
 *   morning   上午（上班 → 午休开始）
 *   lunch     午休（不累计、不提醒，回来重新计时）
 *   afternoon 下午（午休结束 → 下班）
 *   work      没配午休时，整个工作时段是一整段
 *   off       计时段外（下班后 / 周末 / 节假日）
 * 主进程用它决定「加不加」，渲染进程用它决定「显示成上午还是下午」。
 */
export type SitSegment = 'morning' | 'lunch' | 'afternoon' | 'work' | 'off'

export const SIT_SEGMENT_LABEL: Record<SitSegment, string> = {
  morning: '上午',
  lunch: '午休',
  afternoon: '下午',
  work: '工作时段',
  off: '时段外'
}

/** 定段需要的设置字段（避免 shared 里反向依赖 types 的整个 Settings） */
export interface SitDayPlan {
  workStart: string
  workEnd: string
  lunchStart: string
  lunchEnd: string
  /** 关掉午休后，工作时段就是一整段（上午/下午不分） */
  lunchEnabled: boolean
  /** 只在工作时段计时：周末 / 下班后整段 off */
  sitWorkHoursOnly: boolean
}

/** 是不是「该累计」的段 */
export function isTrackingSegment(segment: SitSegment): boolean {
  return segment === 'morning' || segment === 'afternoon' || segment === 'work'
}

/**
 * 午休窗口（当天分钟数）。
 * 关掉午休、起止反了、或者不落在上下班之间，都当作「没有午休」返回 null ——
 * 否则会出现「午休开始早于上班」这种把上午整段吃掉的配置。
 */
export function lunchWindowOf(plan: SitDayPlan): { start: number; end: number } | null {
  if (!plan.lunchEnabled) return null
  const start = hmToMinutes(plan.lunchStart)
  const end = hmToMinutes(plan.lunchEnd)
  const workStart = hmToMinutes(plan.workStart)
  const workEnd = hmToMinutes(plan.workEnd)
  if (start >= end) return null
  if (start < workStart || end > workEnd) return null
  return { start, end }
}

/** 某个时刻落在哪一段；workday 由调用方按「勾选的星期 + 调休」算好传进来 */
export function sitSegmentOf(d: Date, plan: SitDayPlan, workday: boolean): SitSegment {
  const minutes = minutesOfDay(d)

  if (plan.sitWorkHoursOnly) {
    if (!workday) return 'off'
    if (minutes < hmToMinutes(plan.workStart) || minutes >= hmToMinutes(plan.workEnd)) return 'off'
  }

  const lunch = lunchWindowOf(plan)
  if (!lunch) return 'work'
  if (minutes >= lunch.start && minutes < lunch.end) return 'lunch'
  return minutes < lunch.start ? 'morning' : 'afternoon'
}

/** 按「已坐时长 ÷ 提醒间隔」的倍数取当前等级 */
export function sitLevelOf(elapsedMs: number, intervalMin: number): SitLevel {
  const ratio = intervalMin > 0 ? Math.max(0, elapsedMs) / (intervalMin * 60_000) : 0
  let level: SitLevel = SIT_LEVELS[0]
  for (const item of SIT_LEVELS) {
    if (ratio >= item.minRatio) level = item
  }
  return level
}

/** 从 key 反查（提醒载荷里传的是 key，跨进程不传对象） */
export function sitLevelByKey(key: string | undefined): SitLevel {
  return SIT_LEVELS.find((item) => item.key === key) ?? SIT_LEVELS[0]
}

/** 1 小时 23 分 / 45 分钟 —— 用在卡片标题与通知里 */
export function formatSitDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 60_000))
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  if (hours <= 0) return `${minutes} 分钟`
  return minutes > 0 ? `${hours} 小时 ${minutes} 分` : `${hours} 小时`
}

/** 00:45 / 1:23:45 —— 大号数字用的紧凑计时（带秒，看得出在走） */
export function sitClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const pad = (value: number): string => String(value).padStart(2, '0')
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`
}
