<script setup lang="ts">
/**
 * 久坐提醒卡片
 * 计时在主进程跑（窗口最小化也能提醒），这里只负责展示 + 发起动作 + 改间隔。
 *
 * 计时不再「到点归零」：累计时长一路往上走，卡片和水位球按风险等级换色，
 * 只有点「我起来活动了」才会清零。
 */
import { computed, toRef } from 'vue'
import { LIMITS, SIT_INTERVAL_OPTIONS, SIT_SCOPE_OPTIONS } from '@shared/constants'
import { useSettings } from '@/composables/useSettings'
import { useSit } from '@/composables/useSit'
import { useSitView } from '@/composables/useSitView'
import SitOrb from './SitOrb.vue'

const props = defineProps<{ now: Date }>()

const { settings, save } = useSettings()
const { state, syncedAt, standUp, snooze } = useSit()
const view = useSitView(toRef(props, 'now'), state, syncedAt)

const snoozeMinutes = LIMITS.snooze.defaultValue

/** 用户可能在设置文件里存了非预设值，也要能在下拉里选中 */
const intervalOptions = computed(() => {
  const list: number[] = [...SIT_INTERVAL_OPTIONS]
  if (!list.includes(settings.sitIntervalMin)) list.push(settings.sitIntervalMin)
  return list.sort((a, b) => a - b)
})

const interval = computed<number>({
  get: () => settings.sitIntervalMin,
  set: (value) => save({ sitIntervalMin: value }, true)
})

const scope = computed<string>({
  get: () => (settings.sitWorkHoursOnly ? 'work' : 'all'),
  set: (value) => save({ sitWorkHoursOnly: value === 'work' }, true)
})
</script>

<template>
  <article class="card card-sit" :class="`lv-${view.levelKey}`">
    <div class="card-head">
      <div class="label-wrap">
        <span class="dot"></span>
        <span class="card-label">久坐提醒</span>
      </div>
      <span :class="view.pillClass">{{ view.pillText }}</span>
    </div>

    <div class="sit-body">
      <SitOrb
        :minutes-text="view.minutesText"
        :liquid-height="view.liquidHeight"
        :caption="view.caption"
        :level="view.levelKey"
        :is-paused="view.isPaused"
        :is-off="view.isOff"
      />

      <div class="sit-info">
        <div class="sit-head">
          <b class="sit-dur" :title="`累计 ${view.clock}`">{{ view.duration }}</b>
          <span class="sit-seg">{{ view.segmentLabel }}</span>
          <span class="sit-level">{{ view.levelName }}</span>
        </div>

        <p class="sit-hazard">{{ view.hazard }}</p>
        <p class="sit-meta">{{ view.meta }}</p>

        <div class="sit-actions">
          <el-button type="primary" size="small" @click="standUp()">我起来活动了</el-button>
          <el-button size="small" @click="snooze(snoozeMinutes)">稍后 {{ snoozeMinutes }} 分钟</el-button>
        </div>

        <div class="sit-config">
          <label class="mini-field">
            间隔
            <el-select v-model="interval" size="small" class="mini-select">
              <el-option
                v-for="minutes in intervalOptions"
                :key="minutes"
                :value="minutes"
                :label="`${minutes} 分钟`"
              />
            </el-select>
          </label>

          <label class="mini-field">
            只在
            <el-select v-model="scope" size="small" class="mini-select mini-select-wide">
              <el-option
                v-for="option in SIT_SCOPE_OPTIONS"
                :key="option.value"
                :value="option.value"
                :label="option.label"
              />
            </el-select>
          </label>
        </div>

        <p class="sit-lunch">
          <template v-if="settings.lunchEnabled">
            午休 {{ settings.lunchStart }} — {{ settings.lunchEnd }} 不累计，下午从 0 开始
          </template>
          <template v-else>未启用午休分段，上午与下午连在一起算</template>
        </p>
      </div>
    </div>
  </article>
</template>

<style scoped>
/* 等级 → 一组颜色变量：点、胶囊、大号数字、危害文案、卡片辉光都从这里取 */
.card-sit {
  --sit-tone: #e4b96f;
  --sit-soft: rgba(245, 194, 107, 0.12);
  --sit-line: rgba(245, 194, 107, 0.32);
  transition: border-color 0.4s ease;
}

.card-sit.lv-warm {
  --sit-tone: #fbbf24;
  --sit-soft: rgba(251, 191, 36, 0.13);
  --sit-line: rgba(251, 191, 36, 0.34);
  --glow: rgba(251, 191, 36, 0.16);
}

.card-sit.lv-alert {
  --sit-tone: #fb923c;
  --sit-soft: rgba(251, 146, 60, 0.14);
  --sit-line: rgba(251, 146, 60, 0.36);
  --glow: rgba(251, 146, 60, 0.17);
}

.card-sit.lv-danger {
  --sit-tone: #f87171;
  --sit-soft: rgba(248, 113, 113, 0.14);
  --sit-line: rgba(248, 113, 113, 0.38);
  --glow: rgba(248, 113, 113, 0.18);
  border-color: rgba(248, 113, 113, 0.26);
}

.card-sit.lv-critical {
  --sit-tone: #f43f5e;
  --sit-soft: rgba(244, 63, 94, 0.16);
  --sit-line: rgba(244, 63, 94, 0.42);
  --glow: rgba(244, 63, 94, 0.22);
  border-color: rgba(244, 63, 94, 0.34);
}

/* 卡片头部的状态点跟着等级换色 */
.card-sit .dot {
  background: var(--sit-tone);
  color: var(--sit-tone);
}

/* 胶囊：等级色；关闭 / 暂停 / 延后用各自的灰色系（类名由 view 给） */
.card-sit :deep(.pill) {
  border-color: var(--sit-line);
  background: var(--sit-soft);
  color: var(--sit-tone);
}

.card-sit :deep(.pill-off),
.card-sit :deep(.pill-muted) {
  border-color: #2c3546;
  background: rgba(255, 255, 255, 0.03);
  color: var(--muted);
}

.sit-body {
  display: flex;
  align-items: center;
  gap: clamp(12px, 1.6vw, 20px);
  margin-top: clamp(8px, 1.2vh, 12px);
}

.sit-info {
  flex: 1;
  min-width: 0;
}

.sit-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}

/* 累计时长：卡片里最显眼的一行，颜色就是风险等级 */
.sit-dur {
  font-family: var(--mono);
  font-size: clamp(19px, 2.5vh, 24px);
  line-height: 1.1;
  font-weight: 700;
  letter-spacing: 0.2px;
  color: var(--sit-tone);
  text-shadow: 0 0 18px color-mix(in srgb, var(--sit-tone) 35%, transparent);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.sit-level {
  flex: none;
  font-size: 10px;
  letter-spacing: 0.6px;
  padding: 1px 6px;
  border-radius: 5px;
  color: var(--sit-tone);
  background: var(--sit-soft);
  border: 1px solid var(--sit-line);
}

/* 时段标签（上午 / 午休 / 下午）：中性色，别和风险等级的配色抢注意力 */
.sit-seg {
  flex: none;
  font-size: 10px;
  letter-spacing: 0.4px;
  padding: 1px 6px;
  border-radius: 5px;
  color: var(--dim);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.sit-hazard {
  margin: 5px 0 0;
  font-size: 11px;
  line-height: 1.55;
  color: color-mix(in srgb, var(--sit-tone) 62%, #cbd5e1);
  /* 两行封顶：危害提示再长也不该把卡片撑开 */
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.sit-meta {
  margin: 4px 0 0;
  font-size: 10.5px;
  line-height: 1.5;
  color: var(--dim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sit-actions {
  display: flex;
  gap: 8px;
  margin-top: clamp(8px, 1.1vh, 11px);
  flex-wrap: wrap;
}

.sit-config {
  display: flex;
  gap: 10px;
  margin-top: clamp(8px, 1.2vh, 12px);
  flex-wrap: wrap;
}

.mini-field {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--dim);
}

/* 午休说明：一行小字，卡片高度紧张时会先被压掉 */
.sit-lunch {
  margin: 6px 0 0;
  font-size: 10px;
  line-height: 1.45;
  color: var(--dim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mini-select {
  width: 100px;
}

.mini-select-wide {
  width: 132px;
}

@media (max-width: 1080px) {
  .sit-actions :deep(.el-button) {
    padding: 6px 10px;
    font-size: 12px;
  }
}
</style>
