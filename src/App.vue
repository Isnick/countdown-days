<script setup lang="ts">
/**
 * App.vue —— 页面骨架 + 全局数据装配
 * 这里只做三件事：拉起初始数据、把主进程的推送接到对应 store、拼布局。
 * 具体的计算在 composables/，视觉在 components/。
 */
import { computed, nextTick, onMounted, onUnmounted, ref, watch, type Component } from 'vue'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { COPY } from '@shared/constants'
import type { AppMeta, BoardModuleId } from '@shared/types'
import { bridge, hasBridge } from '@/api/bridge'
import { useClock } from '@/composables/useClock'
import { useDashboard } from '@/composables/useDashboard'
import { useSettings } from '@/composables/useSettings'
import { useSit } from '@/composables/useSit'
import { useTodayLine } from '@/composables/useTodayLine'
import { useStageFit } from '@/composables/useStageFit'
import { playChime } from '@/utils/chime'
import AppTitleBar from '@/components/layout/AppTitleBar.vue'
import AppFooter from '@/components/layout/AppFooter.vue'
import WorkCountdownCard from '@/components/work/WorkCountdownCard.vue'
import LifeCard from '@/components/life/LifeCard.vue'
import HolidaySection from '@/components/holiday/HolidaySection.vue'
import MarketSection from '@/components/market/MarketSection.vue'
import SitCard from '@/components/sit/SitCard.vue'
import ProgressCard from '@/components/progress/ProgressCard.vue'
import SitAlertToasts from '@/components/sit/SitAlertToasts.vue'
import SettingsDialog from '@/components/settings/SettingsDialog.vue'
import BoardModulesDialog from '@/components/settings/BoardModulesDialog.vue'
import CalendarDialog from '@/components/calendar/CalendarDialog.vue'
import TrendingDialog from '@/components/trending/TrendingDialog.vue'

const now = useClock()
const { settings, load: loadSettings, applyRemote } = useSettings()
const { load: loadSit, apply: applySit } = useSit()
const { visibleModules } = useDashboard()

const meta = ref<AppMeta | null>(null)
const settingsOpen = ref(false)
const boardOpen = ref(false)
const calendarOpen = ref(false)
const trendingOpen = ref(false)
const toastRef = ref<InstanceType<typeof SitAlertToasts> | null>(null)

const stageRef = ref<HTMLElement | null>(null)
const appRef = ref<HTMLElement | null>(null)
const { fit } = useStageFit(stageRef, appRef)

const todayLine = useTodayLine(now)

/* ---------------- 看板模块 ---------------- */
/** 模块 id → 组件。新增模块时这里、shared/types.ts 的 BoardModuleId、BOARD_MODULES 一起加 */
const BOARD_COMPONENTS: Record<BoardModuleId, Component> = {
  work: WorkCountdownCard,
  life: LifeCard,
  holiday: HolidaySection,
  market: MarketSection,
  sit: SitCard,
  progress: ProgressCard
}

/**
 * 各模块要的参数不一样：卡片要 now（下班 / 活了多少天还要 settings），
 * 行情自己从主进程拿数据，什么都不用传。
 */
function propsOf(id: BoardModuleId): Record<string, unknown> {
  if (id === 'market') return {}
  if (id === 'work' || id === 'life') return { now: now.value, settings }
  return { now: now.value }
}

const boardModules = computed(() =>
  visibleModules.value
    // 行情总开关关掉时整块不渲染：没人看，主进程那边也会停掉抓取
    .filter((module) => module.id !== 'market' || settings.marketEnabled)
    .map((module) => ({
      id: module.id,
      full: module.span === 'full',
      comp: BOARD_COMPONENTS[module.id],
      props: propsOf(module.id)
    }))
)

// 模块增减、换序都会改变内容高度，缩放要重新量一次；不然会留着上一次的缩放比
watch(
  () => settings.dashboard,
  () => void nextTick(fit),
  { deep: true }
)

const unsubscribers: Array<() => void> = []

/**
 * 窗口不可见（最小化 / 收进托盘 / 被完全遮挡）时给根节点挂一个标记，
 * CSS 里据此暂停水位球、光晕这类无限动画 —— 它们每秒都要重新合成一层，
 * 长时间开着不动也会一点点吃掉内存和显存。
 */
function syncIdle(): void {
  document.documentElement.classList.toggle('app-idle', document.hidden)
}

onMounted(async () => {
  const api = bridge
  if (!api) return

  document.addEventListener('visibilitychange', syncIdle)
  unsubscribers.push(() => document.removeEventListener('visibilitychange', syncIdle))

  await loadSettings()
  await loadSit()
  meta.value = await api.appMeta()

  // 内容高度依赖设置（工作日 / 假期表），数据到位后重新量一次
  await nextTick()
  fit()

  unsubscribers.push(
    // 主进程推来的久坐状态（跨天清零 / 间隔调整 / 暂停恢复）
    api.onSitState(applySit),
    api.onSitAlert(({ minutes, level }) => {
      playChime()
      toastRef.value?.push(minutes, level)
    }),
    // 「恢复默认设置」后主进程也会广播一次
    api.onSettingsChanged(({ settings: next, sit }) => {
      applyRemote(next)
      applySit(sit)
    })
  )
})

onUnmounted(() => {
  unsubscribers.forEach((off) => off())
})

function openSettings(): void {
  settingsOpen.value = true
}

function openCalendar(): void {
  calendarOpen.value = true
}

/** 收起成迷你胶囊：主进程负责缩小窗口并开胶囊窗 */
async function openMini(): Promise<void> {
  await bridge?.toggleMini()
}

/** 从趋势面板跳去设置：先收起面板，别让两个弹层叠在一起 */
function openSettingsFromTrending(): void {
  trendingOpen.value = false
  settingsOpen.value = true
}

/** 设置里点「配置」：先收起设置，别让两个弹层叠在一起 */
function openBoardFromSettings(): void {
  settingsOpen.value = false
  boardOpen.value = true
}

/** 设置里点「打开技术雷达」：反过来走一遍 */
function openTrendingFromSettings(): void {
  settingsOpen.value = false
  trendingOpen.value = true
}
</script>

<template>
  <div v-if="!hasBridge()" class="bridge-error">
    <h2>{{ COPY.preloadError.title }}</h2>
    <p>{{ COPY.preloadError.body }}</p>
  </div>

  <el-config-provider v-else :locale="zhCn" size="small">
    <AppTitleBar
      :today="todayLine"
      @open-settings="openSettings"
      @open-calendar="openCalendar"
      @open-mini="openMini"
      @open-trending="trendingOpen = true"
    />

    <div ref="stageRef" class="stage">
      <main ref="appRef" class="app">
        <div class="board">
          <component
            v-for="module in boardModules"
            :key="module.id"
            :is="module.comp"
            v-bind="module.props"
            :class="{ 'is-full': module.full }"
          />
        </div>

        <AppFooter :settings-file="meta?.settingsFile" />
      </main>
    </div>

    <SitAlertToasts ref="toastRef" />
    <CalendarDialog v-model="calendarOpen" :now="now" />
    <TrendingDialog v-model="trendingOpen" @open-settings="openSettingsFromTrending" />
    <SettingsDialog
      v-model="settingsOpen"
      :meta="meta"
      @open-trending="openTrendingFromSettings"
      @open-board="openBoardFromSettings"
    />
    <BoardModulesDialog v-model="boardOpen" />
  </el-config-provider>
</template>
