/**
 * src/composables/useDashboard.ts —— 看板模块的顺序与显隐
 * ------------------------------------------------------------------
 * 布局只存两份数据（Settings.dashboard）：order 决定顺序，hidden 决定显不显示。
 * 隐藏的模块仍然留在 order 里，重新勾上时回到原位，而不是被甩到末尾。
 * 所有改动立刻落盘（save 的 immediate 模式），不用等防抖 —— 拖完关窗就该记住。
 */

import { computed } from 'vue'
import { BOARD_MODULES } from '@shared/constants'
import type { BoardModuleId, DashboardLayout } from '@shared/types'
import { useSettings } from './useSettings'

export interface BoardModule {
  id: BoardModuleId
  name: string
  desc: string
  /** full 占满整行，half 两两并排 */
  span: 'half' | 'full'
  visible: boolean
}

const META = new Map(BOARD_MODULES.map((module) => [module.id, module]))

const DEFAULT_ORDER: BoardModuleId[] = BOARD_MODULES.map((module) => module.id)

export function useDashboard() {
  const { settings, save } = useSettings()

  /** 全部模块（含隐藏），按当前配置顺序 */
  const modules = computed<BoardModule[]>(() =>
    settings.dashboard.order.map((id) => {
      const meta = META.get(id)
      return {
        id,
        name: meta?.name ?? id,
        desc: meta?.desc ?? '',
        span: meta?.span ?? 'half',
        visible: !settings.dashboard.hidden.includes(id)
      }
    })
  )

  /** 页面上真正要渲染的那些 */
  const visibleModules = computed(() => modules.value.filter((module) => module.visible))

  const visibleCount = computed(() => visibleModules.value.length)

  function persist(patch: Partial<DashboardLayout>): void {
    const next = { ...settings.dashboard, ...patch }
    // 必须摊成普通数组：settings 是 reactive 的，里面的 order / hidden 是 Proxy，
    // 直接丢给 IPC 会报「An object could not be cloned」——看起来像保存成功、其实没落盘。
    save({ dashboard: { order: [...next.order], hidden: [...next.hidden] } }, true)
  }

  /** 显隐切换；至少留一个可见，否则看板会空成一片 */
  function setVisible(id: BoardModuleId, visible: boolean): boolean {
    const hidden = settings.dashboard.hidden.filter((item) => item !== id)
    if (!visible) {
      if (hidden.length + 1 >= modules.value.length) return false
      hidden.push(id)
    }
    persist({ hidden })
    return true
  }

  /**
   * 把 from 挪到 toIndex 这个插入位置（0…length）。
   * 先摘出来再插：往下拖时目标下标会少一位，所以 fromIndex < toIndex 要减 1。
   */
  function moveTo(from: BoardModuleId, toIndex: number): void {
    const order = [...settings.dashboard.order]
    const fromIndex = order.indexOf(from)
    if (fromIndex < 0) return

    const insert = Math.max(0, Math.min(order.length, toIndex))
    if (insert === fromIndex || insert === fromIndex + 1) return

    order.splice(fromIndex, 1)
    order.splice(fromIndex < insert ? insert - 1 : insert, 0, from)
    persist({ order })
  }

  /** 键盘微调：上移 / 下移一位 */
  function nudge(id: BoardModuleId, delta: 1 | -1): void {
    const index = settings.dashboard.order.indexOf(id)
    if (index < 0) return
    const target = index + delta
    if (target < 0 || target >= settings.dashboard.order.length) return
    moveTo(id, delta === 1 ? target + 1 : target)
  }

  /**
   * 一次性提交整份顺序。
   * 可视化拖拽是在本地草稿上实时挪动的（拖一次不该写十次盘），松手才走这里；
   * 收尾时补齐漏掉的 id，避免上游只传了半截导致模块「消失」。
   */
  function setOrder(next: BoardModuleId[]): void {
    const order = next.filter((id) => settings.dashboard.order.includes(id))
    for (const id of settings.dashboard.order) {
      if (!order.includes(id)) order.push(id)
    }
    persist({ order })
  }

  function reset(): void {
    persist({ order: [...DEFAULT_ORDER], hidden: [] })
  }

  return { modules, visibleModules, visibleCount, setVisible, moveTo, nudge, setOrder, reset }
}
