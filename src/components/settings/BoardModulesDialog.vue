<script setup lang="ts">
/**
 * 看板模块配置 —— 可视化拖拽
 * ------------------------------------------------------------------
 * 左边是真实看板的缩略版：方块的位置、整行 / 半行的跨列都和页面上一致，
 * 拖动能看见别人给自己让位（不是画一条线猜落点）。
 *
 * 拖动过程中只改本地草稿（draft），松手才写一次盘 —— 否则每挪一寸都会
 * 触发一次 saveSettings，IPC 和磁盘都受不了。
 * 键盘：聚焦方块后用 ← → ↑ ↓ 挪位，回车 / 空格 切显示。
 */
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus/es/components/message/index.mjs'
import type { BoardModuleId } from '@shared/types'
import { useDashboard } from '@/composables/useDashboard'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [boolean] }>()

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value)
})

const { modules, visibleCount, setVisible, setOrder, reset } = useDashboard()

/** 每个模块缩略图里的骨架条宽度，纯装饰，让人一眼看出「这块大概长什么样」 */
const SKETCH: Record<BoardModuleId, string[]> = {
  work: ['56%', '34%'],
  life: ['48%', '30%'],
  holiday: ['16%', '16%', '16%', '16%'],
  market: ['42%', '42%'],
  sit: ['34%', '52%'],
  progress: ['100%', '66%']
}

const ROW_STYLE: Record<BoardModuleId, 'row' | 'col'> = {
  work: 'col',
  life: 'col',
  holiday: 'row',
  market: 'row',
  sit: 'col',
  progress: 'col'
}

/* ---------------- 草稿顺序 ---------------- */
const draft = ref<BoardModuleId[]>([])
/** 正在拖的模块（也是「不要在拖动中同步草稿」的开关） */
const dragId = ref<BoardModuleId | null>(null)
const overId = ref<BoardModuleId | null>(null)
/** 草稿有没有被挪过，决定松手时要不要真的落盘 */
let dirty = false

// 外部变化（恢复默认、主进程推回设置）时同步草稿；拖动中不要打断用户
watch(
  () => modules.value.map((module) => module.id).join('|'),
  () => {
    if (!dragId.value) draft.value = modules.value.map((module) => module.id)
  },
  { immediate: true }
)

const byId = computed(() => new Map(modules.value.map((module) => [module.id, module])))

const tiles = computed(() =>
  draft.value.flatMap((id) => {
    const module = byId.value.get(id)
    return module ? [module] : []
  })
)

/* ---------------- 拖拽 ---------------- */

function onDragStart(event: DragEvent, id: BoardModuleId): void {
  dragId.value = id
  overId.value = null
  dirty = false
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    // Firefox 不 setData 就不会真正开始拖
    event.dataTransfer.setData('text/plain', id)
  }
}

/**
 * 悬停即让位：算出「插入到第几位」，如果和当前位置不同就把草稿挪一下。
 * 半行方块按左右半区判断插前 / 插后（两列布局里纵向判断会差一格），
 * 整行方块按上下半区。
 */
function onDragOver(event: DragEvent, index: number): void {
  const id = dragId.value
  if (!id) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'

  overId.value = tiles.value[index]?.id ?? null

  const tile = event.currentTarget as HTMLElement
  const rect = tile.getBoundingClientRect()
  const horizontal = tiles.value[index]?.span !== 'full'
  const after = horizontal
    ? event.clientX > rect.left + rect.width / 2
    : event.clientY > rect.top + rect.height / 2

  const from = draft.value.indexOf(id)
  if (from < 0) return
  // 先摘掉自己再插入，所以「往后挪」时插入下标要减 1
  let insert = index + (after ? 1 : 0)
  if (from < insert) insert -= 1
  insert = Math.max(0, Math.min(draft.value.length - 1, insert))
  if (insert === from) return

  draft.value.splice(from, 1)
  draft.value.splice(insert, 0, id)
  dirty = true
}

/** 松手 / 拖拽结束：真正落盘一次 */
function commit(): void {
  if (dirty) {
    setOrder([...draft.value])
    dirty = false
  }
  dragId.value = null
  overId.value = null
}

/* ---------------- 键盘 ---------------- */
function moveLocal(id: BoardModuleId, delta: -1 | 1): void {
  const from = draft.value.indexOf(id)
  const to = from + delta
  if (from < 0 || to < 0 || to >= draft.value.length) return
  draft.value.splice(from, 1)
  draft.value.splice(to, 0, id)
  setOrder([...draft.value])
}

function onKey(event: KeyboardEvent, id: BoardModuleId, visible: boolean): void {
  const back = ['ArrowUp', 'ArrowLeft']
  const forward = ['ArrowDown', 'ArrowRight']
  if (back.includes(event.key)) {
    event.preventDefault()
    moveLocal(id, -1)
  } else if (forward.includes(event.key)) {
    event.preventDefault()
    moveLocal(id, 1)
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    toggle(id, visible)
  }
}

/* ---------------- 显隐 ---------------- */
function toggle(id: BoardModuleId, visible: boolean): void {
  const ok = setVisible(id, !visible)
  if (!ok) ElMessage.warning('至少要留一个模块显示')
}

const hint = computed(() => `${visibleCount.value} / ${modules.value.length} 个模块显示中`)
</script>

<template>
  <el-dialog
    v-model="open"
    width="560px"
    align-center
    append-to-body
    class="settings-dialog board-dialog"
  >
    <template #header>
      <div class="bd-head">
        <b class="bd-title">看板模块</b>
        <span class="bd-sub">{{ hint }}</span>
      </div>
    </template>

    <p class="bd-tip">
      按住方块拖到想去的格子，方块会实时让位；也可以聚焦后按 ← → ↑ ↓ 微调。
      点右上角眼睛隐藏，隐藏的模块会留在原位，再点一下就回来。
    </p>

    <!-- 缩略看板：与页面同一套两列网格，整行模块跨两列 -->
    <div class="bd-frame">
      <div class="bd-frame-bar" aria-hidden="true">
        <i></i><i></i><i></i>
        <span>看板预览</span>
      </div>

      <div class="bd-grid">
        <div
          v-for="(tile, index) in tiles"
          :key="tile.id"
          class="bd-tile"
          :class="[
            `span-${tile.span}`,
            {
              'is-hidden': !tile.visible,
              'is-dragging': dragId === tile.id,
              'is-over': overId === tile.id && dragId !== tile.id
            }
          ]"
          draggable="true"
          tabindex="0"
          role="button"
          :aria-pressed="tile.visible"
          :aria-label="`${tile.name}，${tile.span === 'full' ? '整行' : '半行'}，${tile.visible ? '显示中' : '已隐藏'}`"
          :title="`${tile.name} · 拖动排序，回车切换显示`"
          @dragstart="onDragStart($event, tile.id)"
          @dragover="onDragOver($event, index)"
          @drop.prevent="commit"
          @dragend="commit"
          @keydown="onKey($event, tile.id, tile.visible)"
        >
          <div class="bd-tile-top">
            <span class="bd-grip" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>
            <b class="bd-name">{{ tile.name }}</b>

            <button
              class="bd-eye"
              type="button"
              draggable="false"
              :class="{ 'is-on': tile.visible }"
              :title="tile.visible ? '隐藏这个模块' : '显示这个模块'"
              @click.stop="toggle(tile.id, tile.visible)"
            >
              <svg v-if="tile.visible" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" />
                <circle cx="12" cy="12" r="2.6" />
              </svg>
              <svg v-else viewBox="0 0 24 24" aria-hidden="true">
                <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" />
                <path d="M4 4l16 16" />
              </svg>
            </button>
          </div>

          <div class="bd-sketch" :class="`is-${ROW_STYLE[tile.id]}`" aria-hidden="true">
            <i v-for="(width, bar) in SKETCH[tile.id]" :key="bar" :style="{ width }"></i>
          </div>

          <div class="bd-tile-foot">
            <span>{{ tile.span === 'full' ? '整行' : '半行' }}</span>
            <span v-if="!tile.visible" class="bd-off">已隐藏</span>
          </div>
        </div>
      </div>
    </div>

    <template #footer>
      <div class="bd-foot">
        <el-button size="small" text @click="reset">恢复默认</el-button>
        <el-button size="small" type="primary" @click="open = false">完成</el-button>
      </div>
    </template>
  </el-dialog>
</template>

<style scoped>
.bd-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.bd-title {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.6px;
  color: #e9edf6;
}

.bd-sub {
  font-size: 11px;
  color: var(--dim);
  font-variant-numeric: tabular-nums;
}

.bd-tip {
  margin: 0 0 10px;
  font-size: 11px;
  line-height: 1.6;
  color: var(--dim);
}

/* ---------- 缩略看板 ---------- */
.bd-frame {
  border: 1px solid #2a3345;
  border-radius: 14px;
  background:
    radial-gradient(420px 200px at 12% -30%, rgba(94, 234, 212, 0.06), transparent 72%),
    #0d1118;
  padding: 0 12px 12px;
  overflow: hidden;
}

.bd-frame-bar {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 9px 2px 8px;
  margin-bottom: 9px;
  border-bottom: 1px solid #1f2733;
  font-size: 10px;
  letter-spacing: 0.8px;
  color: #5f6b7d;
}

.bd-frame-bar i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #2c3648;
}

.bd-frame-bar span {
  margin-left: auto;
  text-transform: uppercase;
}

.bd-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

/* ---------- 方块 ---------- */
.bd-tile {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 8px 10px 7px;
  border-radius: 11px;
  border: 1px solid #29323f;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.04), rgba(255, 255, 255, 0.015));
  cursor: grab;
  user-select: none;
  min-height: 74px;
  transition:
    border-color 0.16s ease,
    background 0.16s ease,
    opacity 0.16s ease,
    transform 0.16s ease;
}

.bd-tile.span-full {
  grid-column: 1 / -1;
  min-height: 58px;
}

.bd-tile:hover {
  border-color: #3a475d;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.06), rgba(255, 255, 255, 0.02));
}

.bd-tile:focus-visible {
  outline: 2px solid rgba(94, 234, 212, 0.55);
  outline-offset: 1px;
}

/* 拖动中的那块淡出，让「让位」看得清 */
.bd-tile.is-dragging {
  opacity: 0.4;
  border-style: dashed;
  transform: scale(0.98);
}

/* 指针所在的落点：青色描边，和页面的强调色一致 */
.bd-tile.is-over {
  border-color: rgba(94, 234, 212, 0.6);
  box-shadow: 0 0 0 1px rgba(94, 234, 212, 0.35) inset;
}

.bd-tile.is-hidden {
  border-style: dashed;
  opacity: 0.6;
  background: rgba(255, 255, 255, 0.012);
}

.bd-tile-top {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.bd-grip {
  flex: none;
  display: grid;
  grid-template-columns: repeat(2, 3px);
  grid-auto-rows: 3px;
  gap: 2px;
  opacity: 0.4;
}

.bd-grip i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: #8b95a9;
}

.bd-tile:hover .bd-grip {
  opacity: 0.8;
}

.bd-name {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  font-weight: 600;
  color: #dfe7f4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 眼睛按钮：悬停才明显，避免满屏小图标 */
.bd-eye {
  flex: none;
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: #7d8798;
  cursor: pointer;
  transition:
    color 0.15s ease,
    background 0.15s ease,
    border-color 0.15s ease;
}

.bd-eye:hover {
  color: #cdd7e6;
  background: rgba(255, 255, 255, 0.06);
}

.bd-eye.is-on {
  color: var(--teal);
}

.bd-eye svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* ---------- 缩略骨架 ---------- */
.bd-sketch {
  display: flex;
  gap: 4px;
  flex: 1;
  align-content: flex-start;
  flex-wrap: wrap;
  padding: 2px 0;
}

.bd-sketch.is-row {
  flex-wrap: nowrap;
  align-items: center;
}

.bd-sketch.is-col {
  flex-direction: column;
}

.bd-sketch i {
  display: block;
  height: 5px;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.11);
}

.bd-sketch.is-col i:first-child {
  height: 11px;
  background: rgba(255, 255, 255, 0.18);
}

.bd-sketch.is-row i {
  height: 10px;
  background: rgba(255, 255, 255, 0.13);
}

.bd-tile-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 9.5px;
  color: #6c7788;
}

.bd-off {
  color: #d79a63;
}

.bd-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
</style>
