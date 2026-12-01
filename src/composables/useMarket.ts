/**
 * src/composables/useMarket.ts —— 行情看板的响应式状态
 * ------------------------------------------------------------------
 * 抓取全在主进程（见 electron/services/market-service.ts），
 * 这里只做两件事：进页面先取一次缓存的快照，之后靠主进程推送更新。
 * 不在这里做定时器 —— 窗口藏起来之后渲染进程的定时器会被降频，
 * 而主进程那一路该跑还是跑，回来时拿到的就是最新的。
 */

import { ref } from 'vue'
import type { MarketSnapshot } from '@shared/types'
import { bridge } from '@/api/bridge'

const snapshot = ref<MarketSnapshot | null>(null)
const loading = ref(false)
const refreshing = ref(false)
const error = ref('')

/** 已建立的订阅，避免重复注册监听器 */
let off: (() => void) | null = null

async function load(): Promise<void> {
  if (!bridge) {
    error.value = 'preload 没有加载'
    return
  }
  loading.value = true
  try {
    snapshot.value = await bridge.marketSnapshot()
    error.value = ''
  } catch (err) {
    error.value = (err as Error).message || '读取行情失败'
  } finally {
    loading.value = false
  }
}

/** 手动刷新：让主进程立刻抓一次，返回的快照顺手接住 */
async function refresh(): Promise<void> {
  if (!bridge || refreshing.value) return
  refreshing.value = true
  try {
    snapshot.value = await bridge.marketRefresh()
    error.value = ''
  } catch (err) {
    error.value = (err as Error).message || '刷新失败'
  } finally {
    refreshing.value = false
  }
}

function connect(): void {
  if (!bridge || off) return
  off = bridge.onMarketChanged((snap) => {
    snapshot.value = snap
  })
}

function disconnect(): void {
  off?.()
  off = null
}

export function useMarket() {
  return { snapshot, loading, refreshing, error, load, refresh, connect, disconnect }
}
