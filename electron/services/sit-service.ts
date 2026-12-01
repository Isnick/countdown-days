/**
 * electron/services/sit-service.ts —— 久坐计时（主进程持有唯一状态）
 * ------------------------------------------------------------------
 * 为什么放在主进程：窗口最小化、被遮挡时渲染进程的定时器会被 Chromium 降频，
 * 而「该起来活动了」恰恰是你不看窗口的时候最需要。主进程的 setInterval 不受影响。
 *
 * 计时规则（与「倒计时归零」的老逻辑不同）：
 *   1. 一天按时段切开：上午（上班 → 午休）、午休、下午（午休 → 下班）。午休和
 *      下班之后都不累计；进入新的一段（上午开始 / 午休结束）从 0 重新计数；
 *   2. 出段是「暂停」而不是「重置」：不往里加，也不清空，卡片上还看得到
 *      刚才那一段坐了多少；
 *   3. 提醒仍然按「每隔 intervalMin 一次」发，但发完不再重置计时，
 *      所以你会看到 45 → 90 → 135 分钟的连续提醒，风险等级也一路往上。
 *
 * 累加是按「两次 tick 之间的增量」做的，而不是「现在 - 坐下时刻」：
 * 合盖休眠 / 系统时钟跳变时两次 tick 可能隔上几个小时，那段时间人不在座位上，
 * 用增量 + 单步上限（TIMING.sitMaxStepMs）就不会把睡过去的一夜算成久坐。
 *
 * 关于跨天：不清零是用户明确要的行为，卡片上会写「从 MM-DD HH:MM 开始坐」，
 * 让这个数字有出处；想重新开始，点「我起来活动了」。
 */

import { LIMITS, TIMING } from '../../shared/constants'
import { keyOf, weekdayOf } from '../../shared/date'
import { isTrackingSegment, sitLevelOf, sitSegmentOf, type SitSegment } from '../../shared/sit'
import { getSettings } from './settings-store'
import type { SitAlertPayload, SitState } from '../../shared/types'

interface SitListeners {
  /** 状态变化时广播给页面 */
  onState: (state: SitState) => void
  /** 到点提醒（系统通知 / 气泡 / 任务栏闪烁由调用方决定） */
  onAlert: (payload: SitAlertPayload) => void
}

export class SitService {
  /** 本轮第一次坐下的时间（手动重置 / 进入新时段才会变） */
  private startedAt = Date.now()
  /** 累计久坐毫秒（只在计时中的 tick 里增长；进入新时段时归零） */
  private accumulatedMs = 0
  /** 上一次 tick 的时间；两次之间的增量才是「真正坐着」的时间 */
  private lastTickAt = 0
  /** 上一次 tick 落在哪一段，用来发现「上午 → 午休 → 下午」的切换 */
  private segment: SitSegment = 'off'

  private lastAlertAt = 0
  /** 「稍后提醒」的静音截止时间 */
  private muteUntil = 0
  /** 静音到点后要专门补一次提醒（累计计时不会因为静音而「跳过」这一档） */
  private snoozePending = false
  private alertsToday = 0
  private alertsThisRound = 0
  private dayKey = ''
  private timer: ReturnType<typeof setInterval> | null = null
  /** 上一次推送给页面的状态指纹，用来去重 */
  private lastPushKey = ''
  private lastPushAt = 0

  constructor(private readonly listeners: SitListeners) {}

  /** 启动 10 秒粒度的检查循环 */
  start(): void {
    this.stop()
    const now = Date.now()
    this.dayKey = keyOf(new Date(now))
    this.startedAt = now
    this.accumulatedMs = 0
    this.lastTickAt = now
    this.segment = 'off'
    this.lastAlertAt = 0
    this.muteUntil = 0
    this.snoozePending = false
    this.alertsThisRound = 0
    this.timer = setInterval(() => this.tick(), TIMING.sitTickMs)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  /** 只认用户勾选的星期；法定节假日 / 调休在渲染进程里叠加判断 */
  private isScheduledWorkday(d: Date): boolean {
    return getSettings().workDays.includes(weekdayOf(d))
  }

  /**
   * 当前落在哪一段：上午 / 午休 / 下午 / 工作时段（没配午休）/ 时段外。
   * 关掉久坐提醒时整段视为 off，界面据此显示「已关闭」。
   */
  private segmentOf(d: Date): SitSegment {
    const settings = getSettings()
    if (!settings.sitEnabled) return 'off'
    return sitSegmentOf(d, settings, this.isScheduledWorkday(d))
  }

  /**
   * 发现时段切换就重置本段计数。
   * 进入计时段（上午开始 / 午休结束回下午 / 新的一天）从 0 算；
   * 出段（午休、下班）不动累计值，只是暂停，界面上还能看到刚才坐了多少。
   */
  private syncSegment(now: number): SitSegment {
    const segment = this.segmentOf(new Date(now))
    if (segment === this.segment) return segment

    this.segment = segment
    if (isTrackingSegment(segment)) {
      this.startedAt = now
      this.accumulatedMs = 0
      this.lastTickAt = now
      this.lastAlertAt = 0
      this.muteUntil = 0
      this.snoozePending = false
      this.alertsThisRound = 0
    }
    return segment
  }

  /**
   * 本轮累计久坐毫秒。
   * 上次 tick 到现在这一小段（最多 TIMING.sitMaxStepMs）也算进去，界面才不会
   * 每隔一分钟才跳一次；暂停时冻结，不会因为「现在」往后走而变大。
   */
  private elapsed(now: number, tracking: boolean): number {
    if (!tracking || this.lastTickAt <= 0) return this.accumulatedMs
    const live = Math.min(Math.max(0, now - this.lastTickAt), TIMING.sitMaxStepMs)
    return this.accumulatedMs + live
  }

  getState(): SitState {
    const settings = getSettings()
    const now = Date.now()
    // 时段边界可能刚好落在两次 tick 之间，取状态时也先对齐一次，
    // 免得界面在 13:30 之后还显示「午休中」直到下一个 tick。
    const segment = this.syncSegment(now)
    const tracking = isTrackingSegment(segment)
    return {
      since: this.startedAt,
      elapsedMs: this.elapsed(now, tracking),
      lastAlertAt: this.lastAlertAt,
      muteUntil: this.muteUntil,
      alertsToday: this.alertsToday,
      alertsThisRound: this.alertsThisRound,
      tracking,
      segment,
      lunchStart: settings.lunchStart,
      lunchEnd: settings.lunchEnd,
      lunchEnabled: settings.lunchEnabled,
      intervalMin: settings.sitIntervalMin,
      enabled: settings.sitEnabled,
      workHoursOnly: settings.sitWorkHoursOnly
    }
  }

  /** 用户点「我起来活动了」：段内唯一的清零入口（换段时的归零见 syncSegment） */
  reset(): SitState {
    this.startedAt = Date.now()
    this.accumulatedMs = 0
    this.lastTickAt = this.startedAt
    this.lastAlertAt = 0
    this.muteUntil = 0
    this.snoozePending = false
    this.alertsThisRound = 0
    this.broadcast(true)
    return this.getState()
  }

  /**
   * 「稍后提醒」：只静音，不动计时。
   * 之前是把起点往前挪让剩余时间正好等于 delay，那等于偷偷清零了进度；
   * 现在改成「muteUntil 之前不再提醒」，累计时长照走。
   */
  snooze(minutes: number = LIMITS.snooze.defaultValue): SitState {
    const delay = Math.min(LIMITS.snooze.max, Math.max(LIMITS.snooze.min, Number(minutes) || LIMITS.snooze.defaultValue))
    this.muteUntil = Date.now() + delay * 60_000
    this.snoozePending = true
    this.broadcast(true)
    return this.getState()
  }

  /** 设置变更后重新对齐（间隔 / 上下班 / 午休变了，界面上的水位球要立刻反映） */
  notifySettingsChanged(): void {
    this.syncSegment(Date.now())
    this.broadcast(true)
  }

  private tick(): void {
    const now = Date.now()
    const key = keyOf(new Date(now))

    // 跨天只清「今天提醒了几次」这个统计，不影响久坐累计
    if (key !== this.dayKey) {
      this.dayKey = key
      this.alertsToday = 0
    }

    // 时段切换（上午 / 午休 / 下午）在这里生效：进段归零，出段只暂停
    const segment = this.syncSegment(now)
    const tracking = isTrackingSegment(segment)
    // 单步上限：休眠 / 时钟跳变后间隔会非常大，那段时间不算久坐
    const step = this.lastTickAt > 0 ? Math.min(Math.max(0, now - this.lastTickAt), TIMING.sitMaxStepMs) : 0
    this.lastTickAt = now
    if (tracking) this.accumulatedMs += step

    if (tracking) {
      const intervalMs = getSettings().sitIntervalMin * 60_000
      const elapsed = this.accumulatedMs
      const dueCount = intervalMs > 0 ? Math.floor(elapsed / intervalMs) : 0
      const cooled = now - this.lastAlertAt > TIMING.alertCooldownMs
      const muted = now < this.muteUntil
      // 静音到点要补一次：否则「稍后 10 分钟」在 45 分刚提醒过时会被
      // 当成「这一档已经提醒过了」，静音结束也不会响
      const snoozeReady = this.snoozePending && !muted

      // 到点就提醒，但不再清零：提醒后计时继续往上走
      if ((dueCount > this.alertsThisRound || snoozeReady) && !muted && cooled) {
        // 睡了一觉 / 改了间隔可能一下落后好几档，只补一次提醒，不连发
        this.alertsThisRound = Math.max(this.alertsThisRound, dueCount)
        this.snoozePending = false
        this.fireAlert(elapsed)
        return
      }
    }

    this.broadcast()
  }

  private fireAlert(elapsedMs: number): void {
    this.lastAlertAt = Date.now()
    this.alertsToday += 1
    const level = sitLevelOf(elapsedMs, getSettings().sitIntervalMin)

    this.listeners.onAlert({
      minutes: Math.floor(elapsedMs / 60_000),
      alertsToday: this.alertsToday,
      level: level.key
    })
    this.broadcast(true)
  }

  private broadcast(force = false): void {
    const state = this.getState()
    // 页面上的计时是拿 elapsedMs + 推送时刻自己往前走的，状态没变化时
    // 没必要每 10 秒推一次，只在「有意义的变化」或一分钟一次心跳时推送。
    const key = [
      state.tracking,
      state.segment,
      state.enabled,
      state.intervalMin,
      state.workHoursOnly,
      state.alertsToday,
      state.alertsThisRound,
      state.muteUntil
    ].join('|')
    const now = Date.now()
    if (!force && key === this.lastPushKey && now - this.lastPushAt < TIMING.sitHeartbeatMs) return
    this.lastPushKey = key
    this.lastPushAt = now
    this.listeners.onState(state)
  }
}
