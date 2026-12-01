/**
 * src/composables/useSit.ts —— 久坐状态的响应式镜像
 * 计时本身在主进程（窗口最小化也不受影响），这里只负责展示和发起动作。
 *
 * syncedAt 记的是「这份状态是什么时候收到的」：主进程只在有意义的变化或
 * 一分钟心跳时才推送，而界面要每秒往前走，所以展示时长 = 已推来的 elapsedMs
 * + (现在 - syncedAt)。暂停时主进程给的是冻结值，这里也不再往上加。
 */

import { ref } from 'vue'
import { LIMITS } from '@shared/constants'
import type { SitState } from '@shared/types'
import { bridge } from '@/api/bridge'

const state = ref<SitState | null>(null)
const syncedAt = ref(Date.now())

function apply(next: SitState): void {
  state.value = next
  syncedAt.value = Date.now()
}

async function load(): Promise<void> {
  if (!bridge) return
  apply(await bridge.getSitState())
}

/** 我起来活动了（唯一会清零累计时长的动作） */
async function standUp(): Promise<void> {
  if (!bridge) return
  apply(await bridge.resetSit())
}

/** 稍后提醒（默认 10 分钟）：只静音，累计时长照走 */
async function snooze(minutes: number = LIMITS.snooze.defaultValue): Promise<void> {
  if (!bridge) return
  apply(await bridge.snoozeSit(minutes))
}

export function useSit() {
  return { state, syncedAt, load, apply, standUp, snooze }
}
