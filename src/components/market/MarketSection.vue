<script setup lang="ts">
/**
 * 行情看板：上证指数（含涨跌停家数）+ 伦敦金 XAU/USD
 * ------------------------------------------------------------------
 * 数据由主进程定时抓、主动推（electron/services/market-service.ts），
 * 这里只负责排版和红绿：涨红跌绿，跟 A 股的看盘习惯一致。
 */
import { computed, onMounted, onUnmounted, watch } from 'vue'
import { pad2 } from '@shared/date'
import type { MarketQuote } from '@shared/types'
import { useMarket } from '@/composables/useMarket'
import { useSettings } from '@/composables/useSettings'

const { settings } = useSettings()
const { snapshot, refreshing, load, refresh, connect, disconnect } = useMarket()

const idx = computed<MarketQuote | null>(() => snapshot.value?.index ?? null)
const gold = computed<MarketQuote | null>(() => snapshot.value?.gold ?? null)
const limit = computed(() => snapshot.value?.limit ?? null)

type Tone = 'up' | 'down' | 'flat'

function toneOf(quote: MarketQuote | null): Tone {
  if (!quote || !quote.change) return 'flat'
  return quote.change > 0 ? 'up' : 'down'
}

const idxTone = computed(() => toneOf(idx.value))
const goldTone = computed(() => toneOf(gold.value))

const priceText = (quote: MarketQuote | null): string =>
  quote && Number.isFinite(quote.price) ? quote.price.toFixed(2) : '—'

const deltaText = (quote: MarketQuote | null): string =>
  quote && Number.isFinite(quote.change)
    ? `${quote.change > 0 ? '+' : ''}${quote.change.toFixed(2)}`
    : '—'

const pctText = (quote: MarketQuote | null): string =>
  quote && Number.isFinite(quote.pct) ? `${quote.pct > 0 ? '+' : ''}${quote.pct.toFixed(2)}%` : '—'

/** 成交额按「亿」显示，指数动辄几千亿，再精确没意义 */
const turnoverText = computed(() => {
  const value = idx.value?.turnover
  if (!value) return ''
  return `${Math.round(value / 1e8).toLocaleString('en-US')} 亿`
})

/** 涨跌停数据对应的交易日，只显示月-日 */
const limitDate = computed(() => limit.value?.date.slice(5) ?? '')

const updateText = computed(() => {
  const snap = snapshot.value
  if (!snap?.at) return '正在连接行情源…'
  const at = new Date(snap.at)
  const hm = `${pad2(at.getHours())}:${pad2(at.getMinutes())}`
  return snap.error ? `${hm} 抓取失败，当前显示上一笔行情` : `${hm} 更新 · 盘中每分钟自动刷新`
})

/** 刚刚启动时主进程可能还在抓，这里补一枪，别让卡片空着 */
function kick(): void {
  void load()
  if (!snapshot.value?.at) void refresh()
}

function start(): void {
  connect()
  kick()
}

watch(
  () => settings.marketEnabled,
  (on) => {
    if (on) start()
    else disconnect()
  }
)

onMounted(() => {
  if (settings.marketEnabled) start()
})

onUnmounted(disconnect)
</script>

<template>
  <section class="section">
    <div class="section-head">
      <h2>行情</h2>
      <span class="sec-note" :title="snapshot?.error || ''">{{ updateText }}</span>
      <div class="sec-tools">
        <button class="mini-btn" :disabled="refreshing" @click="refresh">
          {{ refreshing ? '刷新中' : '刷新' }}
        </button>
      </div>
    </div>

    <div class="market-grid">
      <article class="card card-index">
        <div class="card-head">
          <div class="label-wrap">
            <span class="dot dot-rose"></span>
            <span class="card-label">上证指数</span>
            <span class="m-code">000001.SH</span>
          </div>
          <span v-if="idx?.time" class="pill pill-muted">{{ idx.time }}</span>
        </div>

        <div class="m-price">
          <b class="m-value" :class="idxTone">{{ priceText(idx) }}</b>
          <span class="m-delta" :class="idxTone">{{ deltaText(idx) }}</span>
          <span class="m-pct" :class="idxTone">{{ pctText(idx) }}</span>
        </div>

        <div class="m-foot">
          <span class="chip up">涨停 <b>{{ limit?.up ?? '—' }}</b></span>
          <span class="chip down">跌停 <b>{{ limit?.down ?? '—' }}</b></span>
          <span v-if="turnoverText" class="m-meta">成交 {{ turnoverText }}</span>
          <span v-if="limitDate" class="m-meta m-date">{{ limitDate }} 统计</span>
        </div>
      </article>

      <article class="card card-gold">
        <div class="card-head">
          <div class="label-wrap">
            <span class="dot dot-gold"></span>
            <span class="card-label">伦敦金</span>
            <span class="m-code">XAU/USD</span>
          </div>
          <span v-if="gold?.time" class="pill pill-muted">{{ gold.time }}</span>
        </div>

        <div class="m-price">
          <b class="m-value" :class="goldTone">{{ priceText(gold) }}</b>
          <span class="m-delta" :class="goldTone">{{ deltaText(gold) }}</span>
          <span class="m-pct" :class="goldTone">{{ pctText(gold) }}</span>
        </div>

        <div class="m-foot">
          <span class="m-meta">高 {{ gold?.high ? gold.high.toFixed(2) : '—' }}</span>
          <span class="m-meta">低 {{ gold?.low ? gold.low.toFixed(2) : '—' }}</span>
          <span class="m-meta">昨收 {{ gold?.prevClose ? gold.prevClose.toFixed(2) : '—' }}</span>
        </div>
      </article>
    </div>
  </section>
</template>

<style scoped>
.section {
  display: flex;
  flex-direction: column;
}

.mini-btn {
  font: inherit;
  font-size: 11px;
  color: var(--muted);
  padding: 2px 10px;
  border-radius: 999px;
  border: 1px solid #2c3546;
  background: rgba(255, 255, 255, 0.04);
  cursor: pointer;
  transition:
    color 0.15s ease,
    border-color 0.15s ease,
    background 0.15s ease;
}

.mini-btn:hover:not(:disabled) {
  color: #e9edf6;
  border-color: #3a455c;
  background: rgba(255, 255, 255, 0.07);
}

.mini-btn:disabled {
  opacity: 0.55;
  cursor: default;
}

.market-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.28fr) minmax(0, 1fr);
  gap: clamp(9px, 1.4vh, 14px);
}

.card {
  padding: clamp(9px, 1.4vh, 13px) clamp(13px, 1.5vw, 18px);
}

.card-index {
  --glow: rgba(255, 138, 138, 0.13);
}

.card-gold {
  --glow: rgba(245, 194, 107, 0.13);
}

.m-code {
  font-family: var(--mono);
  font-size: 10.5px;
  letter-spacing: 0.6px;
  color: var(--dim);
}

.card-head {
  margin-bottom: 2px;
}

.m-price {
  display: flex;
  align-items: baseline;
  gap: 9px;
  margin-top: 2px;
  font-variant-numeric: tabular-nums;
}

.m-value {
  font-family: var(--mono);
  font-size: clamp(24px, 3.2vh, 32px);
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: 0.5px;
}

.m-delta,
.m-pct {
  font-family: var(--mono);
  font-size: 12.5px;
  font-weight: 600;
}

.m-delta {
  font-size: 13px;
}

/* A 股习惯：涨红跌绿 */
.up {
  color: #ff7b7b;
}

.down {
  color: #4ade80;
}

.flat {
  color: #b6c0d2;
}

.m-foot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: clamp(7px, 1.1vh, 10px);
  font-size: 11px;
  color: var(--dim);
}

.chip {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  padding: 1px 8px;
  border-radius: 999px;
  border: 1px solid transparent;
  font-size: 10.5px;
}

.chip b {
  font-family: var(--mono);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.chip.up {
  color: #ffb2b2;
  border-color: rgba(255, 123, 123, 0.28);
  background: rgba(255, 123, 123, 0.1);
}

.chip.up b {
  color: #ff8f8f;
}

.chip.down {
  color: #a9e8bf;
  border-color: rgba(74, 222, 128, 0.24);
  background: rgba(74, 222, 128, 0.09);
}

.chip.down b {
  color: #6bdb95;
}

.m-meta {
  font-variant-numeric: tabular-nums;
}

.m-date {
  margin-left: auto;
  opacity: 0.75;
}
</style>
