<script setup lang="ts">
/**
 * 假期详情弹窗 —— 点卡片进来，能顺着列表往前 / 往后翻
 * 卡片上只放得下倒计时和日期，这里补全：具体是哪几天、放几天、调休怎么算。
 */
import { computed } from 'vue'
import { MS_PER_DAY, parseDate } from '@shared/date'
import { weekName } from '@/utils/format'
import type { HolidayCardModel } from '@/composables/useHolidays'

const props = defineProps<{
  modelValue: boolean
  card: HolidayCardModel | null
  /** 当前是列表里第几个（0 起） */
  position: number
  total: number
  /** 今天（日级），用来算倒计时 */
  today: Date
}>()

const emit = defineEmits<{
  'update:modelValue': [boolean]
  /** +1 下一个，-1 上一个 */
  step: [number]
}>()

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value)
})

const rule = computed(() => props.card?.rule ?? null)

const start = computed(() => (rule.value ? parseDate(rule.value.start) : null))
const end = computed(() => (rule.value ? parseDate(rule.value.end) : null))

/** 「2027 年 2 月 5 日 周五」 */
function fullDate(day: Date | null): string {
  if (!day) return '—'
  return `${day.getFullYear()} 年 ${day.getMonth() + 1} 月 ${day.getDate()} 日 周${weekName(day)}`
}

const startText = computed(() => fullDate(start.value))
const endText = computed(() => fullDate(end.value))

/** 官方没公布调休时 days 是 null，按日期区间自己数 */
const dayCount = computed(() => {
  if (rule.value?.days) return rule.value.days
  if (!start.value || !end.value) return 0
  return Math.round((end.value.getTime() - start.value.getTime()) / MS_PER_DAY) + 1
})

const countdown = computed(() => {
  const from = start.value
  const to = end.value
  if (!from || !to) return { main: '—', unit: '', hint: '', isText: true }

  const ahead = Math.round((from.getTime() - props.today.getTime()) / MS_PER_DAY)
  if (ahead > 0) return { main: String(ahead), unit: '天', hint: '距离放假', isText: false }

  const left = Math.round((to.getTime() - props.today.getTime()) / MS_PER_DAY) + 1
  if (left > 0) return { main: '放假中', unit: '', hint: `还剩 ${left} 天`, isText: true }

  return { main: '已过', unit: '', hint: '这个假期已经结束', isText: true }
})

const canPrev = computed(() => props.position > 0)
const canNext = computed(() => props.position >= 0 && props.position < props.total - 1)
</script>

<template>
  <el-dialog
    v-model="open"
    width="430px"
    align-center
    append-to-body
    class="settings-dialog holiday-detail"
  >
    <template #header>
      <div class="hd-head">
        <span class="hd-emoji">{{ rule?.emoji ?? '📅' }}</span>
        <b class="hd-name">{{ rule?.name ?? '假期' }}</b>
        <span v-if="card?.isNext" class="hd-tag">下一个</span>
        <span v-if="card?.isToday" class="hd-tag is-today">今天开始</span>
      </div>
    </template>

    <div v-if="card" class="hd-body">
      <div class="hd-hero">
        <div class="hd-days">
          <b :class="{ 'is-text': countdown.isText }">{{ countdown.main }}</b>
          <span v-if="countdown.unit">{{ countdown.unit }}</span>
        </div>
        <span class="hd-hint">{{ countdown.hint }}</span>
      </div>

      <dl class="hd-rows">
        <div class="hd-row">
          <dt>放假时间</dt>
          <dd>{{ startText }}<template v-if="endText !== startText"> — {{ endText }}</template></dd>
        </div>
        <div class="hd-row">
          <dt>放假天数</dt>
          <dd>
            {{ dayCount }} 天
            <span v-if="!rule?.days" class="hd-flag">调休安排待公布</span>
          </dd>
        </div>
        <div class="hd-row">
          <dt>调休说明</dt>
          <dd>{{ rule?.note || '—' }}</dd>
        </div>
      </dl>
    </div>

    <template #footer>
      <div class="hd-foot">
        <el-button size="small" :disabled="!canPrev" @click="emit('step', -1)">上一个</el-button>
        <span class="hd-pos">{{ position + 1 }} / {{ total }}</span>
        <el-button size="small" :disabled="!canNext" @click="emit('step', 1)">下一个</el-button>
      </div>
    </template>
  </el-dialog>
</template>

<style scoped>
.hd-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.hd-emoji {
  font-size: 18px;
  line-height: 1;
}

.hd-name {
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.4px;
  color: #e9edf6;
}

.hd-tag {
  font-size: 9.5px;
  letter-spacing: 0.6px;
  padding: 2px 7px;
  border-radius: 999px;
  color: var(--teal);
  background: rgba(94, 234, 212, 0.12);
  border: 1px solid rgba(94, 234, 212, 0.28);
}

.hd-tag.is-today {
  color: var(--gold);
  background: rgba(245, 194, 107, 0.12);
  border-color: rgba(245, 194, 107, 0.3);
}

.hd-body {
  padding-top: 4px;
}

.hd-hero {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--line-soft);
}

.hd-days {
  display: flex;
  align-items: baseline;
  gap: 4px;
  font-family: var(--mono);
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.hd-days b {
  font-size: 40px;
  font-weight: 600;
  letter-spacing: 0.5px;
  color: var(--teal);
  text-shadow: 0 0 26px rgba(94, 234, 212, 0.22);
}

.hd-days b.is-text {
  font-size: 24px;
  letter-spacing: 1px;
}

.hd-days span {
  font-size: 12px;
  letter-spacing: 1px;
  color: var(--dim);
}

.hd-hint {
  font-size: 11.5px;
  color: var(--muted);
  padding-bottom: 4px;
}

.hd-rows {
  margin: 12px 0 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.hd-row {
  display: grid;
  grid-template-columns: 62px minmax(0, 1fr);
  gap: 10px;
  align-items: baseline;
}

.hd-row dt {
  font-size: 11px;
  letter-spacing: 0.6px;
  color: var(--dim);
}

.hd-row dd {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: #cfd8e6;
  font-variant-numeric: tabular-nums;
}

.hd-flag {
  margin-left: 8px;
  font-size: 10.5px;
  color: var(--gold);
}

.hd-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.hd-pos {
  font-size: 11px;
  color: var(--dim);
  font-variant-numeric: tabular-nums;
}
</style>
