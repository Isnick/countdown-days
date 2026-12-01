<script setup lang="ts">
/**
 * 假期倒计时区块：一行横向滚动，点卡片看详情
 * ------------------------------------------------------------------
 * 九个假期平铺要占三行，把整个看板撑得很高。这里压成一行：
 * 放不下的用左右箭头 / 滚轮 / 触控板横向滑动去看，点卡片进详情弹窗。
 * 卡片宽度固定，滚动位置不会因为窗口变宽变窄而错位。
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { HOLIDAY_SOURCE } from '@shared/constants'
import { keyOf, parseDate } from '@shared/date'
import { useHolidays, type HolidayCardModel } from '@/composables/useHolidays'
import HolidayCard from './HolidayCard.vue'
import HolidayDetailDialog from './HolidayDetailDialog.vue'

const props = defineProps<{ now: Date }>()

/**
 * 假期列表只跟「哪一天」有关，跟「几点几分」无关。
 * 这里把秒级的 now 收窄成日级的 today：日历列表只在跨天时重算一次，
 * 不会再每秒重渲染九个卡片 —— 界面一直挂着的时候能省不少无谓开销。
 */
const today = computed(() => parseDate(keyOf(props.now)))
const cards = useHolidays(today)

/* ---------------- 横向滚动 ---------------- */
const trackRef = ref<HTMLElement | null>(null)
const canLeft = ref(false)
const canRight = ref(false)

function syncEdges(): void {
  const el = trackRef.value
  if (!el) return
  canLeft.value = el.scrollLeft > 2
  // 留 8px 容差：整体缩放后 scrollWidth / clientWidth 会有小数误差，否则箭头会一直亮着
  canRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 8
}

/** 箭头一次挪八成屏宽：停在卡片边界附近，不会只露半张卡 */
function nudge(dir: 1 | -1): void {
  const el = trackRef.value
  if (!el) return
  el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' })
}

/**
 * 列表是横向的，但鼠标只有竖向滚轮。
 * 滚轮在这里转成横向位移；已经顶到头就放行，不把整页的滚动吞掉。
 */
function onWheel(event: WheelEvent): void {
  const el = trackRef.value
  if (!el || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
  const max = el.scrollWidth - el.clientWidth
  if (max <= 0) return
  const next = el.scrollLeft + event.deltaY
  if ((next <= 0 && event.deltaY < 0) || (next >= max && event.deltaY > 0)) return
  event.preventDefault()
  el.scrollLeft = next
}

let frame = 0
let observer: ResizeObserver | null = null

function measure(): void {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(syncEdges)
}

watch(cards, measure)

onMounted(() => {
  measure()
  if ('ResizeObserver' in window && trackRef.value) {
    observer = new ResizeObserver(measure)
    observer.observe(trackRef.value)
  }
})

onUnmounted(() => {
  cancelAnimationFrame(frame)
  observer?.disconnect()
  observer = null
})

/* ---------------- 详情弹窗 ---------------- */
/** 当前打开的卡片下标，-1 表示关着（记下标而不是对象，卡片跨天重算后还能对得上） */
const detailIndex = ref(-1)

const detailOpen = computed({
  get: () => detailIndex.value >= 0,
  set: (open: boolean) => {
    if (!open) detailIndex.value = -1
  }
})

const detailCard = computed<HolidayCardModel | null>(() =>
  detailIndex.value >= 0 ? (cards.value[detailIndex.value] ?? null) : null
)

function openDetail(card: HolidayCardModel): void {
  detailIndex.value = cards.value.findIndex((item) => item.key === card.key)
}

/** 详情里翻上一个 / 下一个：到头就停，不循环 —— 免得用户以为列表没尽头 */
function step(delta: number): void {
  const next = detailIndex.value + delta
  if (next < 0 || next >= cards.value.length) return
  detailIndex.value = next
}
</script>

<template>
  <section class="section">
    <div class="section-head">
      <h2>假期倒计时</h2>
      <span class="sec-note">{{ HOLIDAY_SOURCE }}</span>
      <div class="sec-tools">
        <button class="nav" :disabled="!canLeft" title="往前看" aria-label="往前看" @click="nudge(-1)">
          ‹
        </button>
        <button class="nav" :disabled="!canRight" title="往后看" aria-label="往后看" @click="nudge(1)">
          ›
        </button>
      </div>
    </div>

    <div
      v-if="cards.length"
      class="h-wrap"
      :class="{ 'fade-left': canLeft, 'fade-right': canRight }"
    >
      <div ref="trackRef" class="h-track" @wheel="onWheel" @scroll.passive="syncEdges">
        <HolidayCard
          v-for="card in cards"
          :key="card.key"
          :card="card"
          class="h-item"
          role="button"
          tabindex="0"
          title="点击查看详情"
          @click="openDetail(card)"
          @keydown.enter="openDetail(card)"
        />
      </div>
    </div>
    <div v-else class="h-empty">假期表已经用完了，去 shared/constants.ts 里补上新一年的安排。</div>

    <HolidayDetailDialog
      v-model="detailOpen"
      :card="detailCard"
      :position="detailIndex"
      :total="cards.length"
      :today="today"
      @step="step"
    />
  </section>
</template>

<style scoped>
.section {
  display: flex;
  flex-direction: column;
}

.nav {
  width: 22px;
  height: 20px;
  display: grid;
  place-items: center;
  padding: 0;
  font-size: 14px;
  line-height: 1;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid #2c3546;
  border-radius: 7px;
  cursor: pointer;
  transition:
    color 0.15s ease,
    border-color 0.15s ease,
    background 0.15s ease;
}

.nav:hover:not(:disabled) {
  color: #e9edf6;
  border-color: #3a455c;
  background: rgba(255, 255, 255, 0.07);
}

.nav:disabled {
  opacity: 0.35;
  cursor: default;
}

.h-wrap {
  position: relative;
}

/* 两端渐隐，暗示「还有内容没露出来」；到头了就把那一侧的遮罩收掉 */
.h-wrap::before,
.h-wrap::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 8px;
  width: 34px;
  z-index: 2;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.2s ease;
}

.h-wrap::before {
  left: 0;
  background: linear-gradient(90deg, rgba(10, 12, 17, 0.92), rgba(10, 12, 17, 0));
}

.h-wrap::after {
  right: 0;
  background: linear-gradient(270deg, rgba(10, 12, 17, 0.92), rgba(10, 12, 17, 0));
}

.h-wrap.fade-left::before,
.h-wrap.fade-right::after {
  opacity: 1;
}

.h-track {
  display: flex;
  gap: clamp(7px, 1.1vh, 10px);
  overflow-x: auto;
  overflow-y: hidden;
  scroll-snap-type: x proximity;
  /* 上留 4px 给 hover 的位移，下留 6px 给滚动条 */
  padding: 4px 2px 6px;
  scrollbar-width: thin;
  scrollbar-color: #2a3243 transparent;
}

.h-track::-webkit-scrollbar {
  height: 6px;
}

.h-track::-webkit-scrollbar-track {
  background: transparent;
}

.h-track::-webkit-scrollbar-thumb {
  background: #262e3d;
  border-radius: 99px;
  border: none;
}

.h-track::-webkit-scrollbar-thumb:hover {
  background: #3a455c;
}

.h-item {
  flex: 0 0 clamp(168px, 15vw, 196px);
  scroll-snap-align: start;
  cursor: pointer;
}

.h-item:focus-visible {
  outline: 2px solid rgba(94, 234, 212, 0.55);
  outline-offset: 2px;
}

.h-empty {
  padding: 8px 2px;
  font-size: 11.5px;
  color: var(--dim);
}
</style>
