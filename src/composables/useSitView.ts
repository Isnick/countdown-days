/**
 * src/composables/useSitView.ts —— 久坐卡片的展示状态
 * ------------------------------------------------------------------
 * 计时只增不减：这里把「累计坐了多久」翻译成计时文本、风险等级、危害提示，
 * 以及水位球的高度（相对提醒间隔，超过就一直是满的）。
 * 一天分上午 / 午休 / 下午三段：午休暂停，下午从 0 重新算，卡片上要写清楚
 * 现在是哪一段、这一段是从几点开始坐的。
 * 所有文案都来自 shared/constants 的 SIT_LEVELS，主进程发通知用的是同一份。
 */

import { computed, type Ref } from 'vue'
import { TIMING } from '@shared/constants'
import {
  SIT_SEGMENT_LABEL,
  formatSitDuration,
  sitClock,
  sitLevelOf,
  type SitLevelKey,
  type SitSegment
} from '@shared/sit'
import type { SitState } from '@shared/types'

export interface SitView {
  ready: boolean
  /** 当前风险等级（决定卡片与水位球的配色） */
  levelKey: SitLevelKey
  levelName: string
  /** 当前时段：上午 / 午休 / 下午 / 工作时段 / 时段外 */
  segment: SitSegment
  segmentLabel: string
  /** 12:34 / 1:02:34 */
  clock: string
  /** 1 小时 23 分 */
  duration: string
  /** 水位球中心的大号数字（分钟数） */
  minutesText: string
  caption: string
  hazard: string
  meta: string
  pillText: string
  pillClass: string
  /** 相对提醒间隔的倍数，用来给水位球定高 */
  ratio: number
  liquidHeight: number
  isPaused: boolean
  isOff: boolean
  isLunch: boolean
  isOver: boolean
}

const placeholder: SitView = {
  ready: false,
  levelKey: 'calm',
  levelName: '—',
  segment: 'off',
  segmentLabel: '时段外',
  clock: '--:--',
  duration: '正在读取',
  minutesText: '--',
  caption: '未计时',
  hazard: '正在读取计时状态…',
  meta: ' ',
  pillText: '—',
  pillClass: 'pill pill-muted',
  ratio: 0,
  liquidHeight: 0,
  isPaused: false,
  isOff: false,
  isLunch: false,
  isOver: false
}

/** 把时间戳格式化成 HH:MM，用于「从几点开始坐」和「几点再提醒」 */
function hm(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

/** 跨天时把「从几点开始」补上日期，否则 300 分钟会让人以为是今天坐的 */
function sinceText(since: number, now: Date): string {
  const start = new Date(since)
  const sameDay = start.toDateString() === now.toDateString()
  const md = `${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`
  return sameDay ? `从 ${hm(start)} 开始坐` : `从 ${md} ${hm(start)} 开始坐`
}

export function useSitView(now: Ref<Date>, state: Ref<SitState | null>, syncedAt: Ref<number>) {
  return computed<SitView>(() => {
    const sit = state.value
    if (!sit) return placeholder

    // 主进程只在变化 / 心跳时推送，这里把两次推送之间流逝的时间补上（最多补一个
    // 心跳周期：休眠唤醒后系统时钟会一下跳很远，不能让卡片先闪出一个巨大的数字）；
    // 暂停时主进程给的就是冻结值，不再累加。
    const live = sit.tracking
      ? Math.min(Math.max(0, now.value.getTime() - syncedAt.value), TIMING.sitMaxStepMs)
      : 0
    const elapsedMs = Math.max(0, sit.elapsedMs + live)
    const minutes = Math.floor(elapsedMs / 60_000)
    const ratio = sit.intervalMin > 0 ? elapsedMs / (sit.intervalMin * 60_000) : 0
    const level = sitLevelOf(elapsedMs, sit.intervalMin)

    const muted = sit.muteUntil > now.value.getTime()
    // 距下一次提醒还有多久（负数表示「这一档已经过了，等主进程来提醒」）
    const leftMin = Math.ceil(
      ((sit.alertsThisRound + 1) * sit.intervalMin * 60_000 - elapsedMs) / 60_000
    )

    const segment = sit.segment
    const segmentLabel = SIT_SEGMENT_LABEL[segment]
    const isLunch = segment === 'lunch'

    let pillText: string = level.name
    let pillClass = `pill pill-lv-${level.key}`

    if (!sit.enabled) {
      pillText = '已关闭'
      pillClass = 'pill pill-off'
    } else if (isLunch) {
      pillText = '午休中'
      pillClass = 'pill pill-muted'
    } else if (!sit.tracking) {
      pillText = '已暂停'
      pillClass = 'pill pill-muted'
    } else if (muted) {
      pillText = '延后中'
      pillClass = 'pill pill-muted'
    }

    // 水位球下面那行小字：上午 / 下午分开算，午休与下班后沿用上一段的读数
    const caption =
      segment === 'morning' || isLunch
        ? '上午已坐'
        : segment === 'afternoon'
          ? '下午已坐'
          : segment === 'work'
            ? '已连续坐'
            : elapsedMs > 0
              ? '本段已坐'
              : '未开始'

    const parts: string[] = [`${segmentLabel} · ${sinceText(sit.since, now.value)}`]
    parts.push(`今天已提醒 ${sit.alertsToday} 次`)
    if (sit.enabled && sit.tracking) {
      if (muted) parts.push(`${hm(new Date(sit.muteUntil))} 再提醒你`)
      else if (leftMin > 0) parts.push(`下次提醒还有 ${leftMin} 分钟`)
      else parts.push(`已超过提醒点 ${Math.max(1, -leftMin + 1)} 分钟`)
    }

    let hazard: string = level.hazard
    if (!sit.enabled) hazard = '久坐提醒已关闭，去「设置 → 提醒」里可以重新打开。'
    else if (isLunch) {
      hazard = `午休 ${sit.lunchStart} — ${sit.lunchEnd} 不计久坐，${sit.lunchEnd} 之后从 0 重新开始。`
    } else if (!sit.tracking) {
      hazard = sit.workHoursOnly
        ? '当前不在工作时段，计时已暂停 —— 本段累计不会清零，回来接着算。'
        : '当前在计时时段外，累计已冻结 —— 回到时段里接着算。'
    } else if (muted) hazard = `已经延后提醒，到 ${hm(new Date(sit.muteUntil))} 再说；不过计时还在走。`

    return {
      ready: true,
      levelKey: level.key,
      levelName: level.name,
      segment,
      segmentLabel,
      clock: sitClock(elapsedMs),
      duration: formatSitDuration(elapsedMs),
      minutesText: String(minutes),
      caption,
      hazard,
      meta: parts.join(' · '),
      pillText,
      pillClass,
      ratio,
      liquidHeight: Math.min(100, ratio * 100),
      isPaused: !sit.tracking,
      isOff: !sit.enabled,
      isLunch,
      isOver: sit.tracking && ratio >= 1
    }
  })
}
