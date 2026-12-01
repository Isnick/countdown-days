/**
 * electron/services/market-service.ts —— 行情看板的抓取与调度
 * ------------------------------------------------------------------
 * 三份数据各走各的源，任意一份失败都不影响另外两份：
 *   上证指数   东方财富 push2 快照（JSON，价格字段是「乘过 100 的整数」）
 *   涨跌停家数 东方财富涨停 / 跌停池（data.tc 就是家数）
 *   伦敦金     腾讯外盘 hf_XAU（GBK，按 ~ 切字段）
 *
 * 为什么调度放主进程：和久坐、技术雷达一样，窗口收起 / 收进托盘后也该继续走；
 * 渲染进程的定时器在窗口隐藏时会被降频。
 *
 * 用 setTimeout 链而不是 setInterval：笔记本睡一觉醒来，setInterval 可能一次补发
 * 好几轮请求；跑完再算下一次天然不会堆积，醒来后由 main.ts 的 resume 补一次。
 *
 * 失败策略是「保留上一笔」：断网时把界面闪成空白比显示一个旧价格更糟，
 * 界面上会同时挂一个「抓取失败」的提示，用户知道这是旧数据。
 */

import { net } from 'electron'
import { MARKET } from '../../shared/constants'
import { addDays, keyOf, minutesOfDay, weekdayOf } from '../../shared/date'
import { getSettings } from './settings-store'
import type { MarketLimitStats, MarketQuote, MarketSnapshot } from '../../shared/types'

/** 东方财富的价格 / 涨跌额 / 涨跌幅都是乘过 100 的整数 */
const EM_SCALE = 100

/** 东方财富要求带上常规浏览器头，否则偶尔返回空 body */
const EM_HEADERS: Record<string, string> = {
  Accept: '*/*',
  Referer: 'https://quote.eastmoney.com/',
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'
}

/** 把 HH:MM:SS 裁成 HH:MM，界面上只显示到分钟 */
const hhmm = (time: string): string => (/^\d{2}:\d{2}/.test(time) ? time.slice(0, 5) : '')

/** 接口可能把缺字段写成 "-"，统一收敛成数字（无效时给 0） */
const num = (value: unknown): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

interface EmStockResponse {
  data?: {
    f43?: unknown
    f44?: unknown
    f45?: unknown
    f48?: unknown
    f57?: unknown
    f58?: unknown
    f60?: unknown
    f86?: unknown
    f169?: unknown
    f170?: unknown
  } | null
}

interface EmPoolResponse {
  data?: { tc?: unknown; qdate?: unknown } | null
}

export class MarketService {
  private snapshot: MarketSnapshot = { at: 0, ok: false, error: '', index: null, limit: null, gold: null }
  private timer: ReturnType<typeof setTimeout> | null = null
  /** 防止手动刷新和定时刷新撞在一起，同一时间只跑一轮 */
  private running = false

  constructor(private readonly onChange: (snap: MarketSnapshot) => void) {}

  start(): void {
    if (!this.wanted()) return
    void this.refresh()
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  getSnapshot(): MarketSnapshot {
    return this.snapshot
  }

  /** 设置里改了开关 / 看板里藏了行情模块后重排 */
  reschedule(): void {
    if (!this.wanted()) {
      this.stop()
      return
    }
    // 重新打开时手上这份可能已经放了几个小时，先抓一次，别在界面上挂个旧价
    const stale = Date.now() - this.snapshot.at > MARKET.idlePollMs
    if (!this.snapshot.at || stale) void this.refresh()
    else this.plan()
  }

  /** 睡眠唤醒：收盘时段也补一次，界面上不会挂着几个小时前的读数 */
  onResume(): void {
    if (!this.wanted()) return
    this.plan(3_000)
  }

  /**
   * 要不要抓：总开关开着，且行情模块没在看板上被藏起来。
   * 藏起来了就一点流量都不该发 —— 这是「不显示」和「不想联网」的折中：
   * 前者顺手就把抓取停了，后者要显式关掉开关。
   */
  private wanted(): boolean {
    const s = getSettings()
    return s.marketEnabled && !s.dashboard.hidden.includes('market')
  }

  async refresh(): Promise<MarketSnapshot> {
    if (this.running) return this.snapshot
    this.running = true

    const errors: string[] = []
    const grab = <T>(name: string, task: () => Promise<T>): Promise<T | null> =>
      task().catch((err: unknown) => {
        errors.push(`${name} ${(err as Error).message}`)
        return null
      })

    const [index, gold, limit] = await Promise.all([
      grab('上证指数：', () => this.fetchIndex()),
      grab('伦敦金：', () => this.fetchGold()),
      grab('涨跌停：', () => this.fetchLimit())
    ])

    const prev = this.snapshot
    this.snapshot = {
      at: Date.now(),
      ok: Boolean(index || gold || limit),
      error: errors.join(' · '),
      // 抓不到的项留住上一笔，界面上至少还有个数可看
      index: index ?? prev.index,
      limit: limit ?? prev.limit,
      gold: gold ?? prev.gold
    }

    this.running = false
    this.plan()
    this.onChange(this.snapshot)
    if (errors.length) console.warn('[market] 部分行情抓取失败：', errors.join(' · '))
    return this.snapshot
  }

  /**
   * 下一次抓取：交易时段内一分钟一次，其余时间十分钟一次。
   * 周末虽然一直算「非交易时段」，但价格也不再变了，降频没有副作用。
   */
  private plan(delay?: number): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (!this.wanted()) return

    const wait = delay ?? (this.inTradingHours() ? MARKET.pollMs : MARKET.idlePollMs)
    this.timer = setTimeout(() => {
      this.timer = null
      void this.refresh()
    }, wait)
  }

  /** 只看「工作日 + 上午到下午三点半」，节假日里多刷几次也无所谓 */
  private inTradingHours(): boolean {
    const now = new Date()
    if (weekdayOf(now) > 5) return false
    const minutes = minutesOfDay(now)
    return minutes >= MARKET.activeFrom && minutes <= MARKET.activeTo
  }

  /**
   * 涨跌停池要传 YYYYMMDD；周末回退到上一个工作日，
   * 否则会拿到一个空池子，界面上就成了「0 家涨停」。
   */
  private tradingDate(): string {
    let day = new Date()
    for (let i = 0; i < 7 && weekdayOf(day) > 5; i += 1) day = addDays(day, -1)
    return keyOf(day).replace(/-/g, '')
  }

  private async fetchIndex(): Promise<MarketQuote> {
    const url = new URL(MARKET.indexUrl)
    url.searchParams.set('secid', MARKET.indexSecid)
    url.searchParams.set('fields', 'f43,f44,f45,f48,f57,f58,f60,f86,f169,f170')

    const body = await this.json<EmStockResponse>(url.toString(), EM_HEADERS)
    const d = body.data
    // 休市时接口可能返回 '-'，这里判类型而不是判真假
    if (!d || typeof d.f43 !== 'number' || typeof d.f60 !== 'number' || d.f43 <= 0) {
      throw new Error('返回为空')
    }

    const price = d.f43 / EM_SCALE
    const prevClose = d.f60 / EM_SCALE
    const change = typeof d.f169 === 'number' ? d.f169 / EM_SCALE : price - prevClose
    const pct = typeof d.f170 === 'number' ? d.f170 / EM_SCALE : prevClose ? (change / prevClose) * 100 : 0
    const stamp = num(d.f86)

    return {
      code: String(d.f57 ?? '000001'),
      name: String(d.f58 ?? '上证指数'),
      price,
      change,
      pct,
      prevClose,
      high: num(d.f44) / EM_SCALE,
      low: num(d.f45) / EM_SCALE,
      turnover: d.f48 === undefined ? null : num(d.f48),
      time: stamp ? hhmm(new Date(stamp * 1000).toTimeString().slice(0, 8)) : ''
    }
  }

  private async fetchGold(): Promise<MarketQuote> {
    const text = await this.gbk(MARKET.goldUrl)
    const matched = /v_hf_XAU="([^"]*)"/.exec(text)
    if (!matched) throw new Error('报价格式变了')

    // 腾讯外盘用逗号分隔（A 股那套接口才是 ~），字段：0 现价 2 买价 3 卖价 4 最高 5 最低 6 时间 7 昨收 8 开盘
    const fields = matched[1].split(/[~,]/)
    const price = num(fields[0])
    const prevClose = num(fields[7])
    if (price <= 0 || prevClose <= 0) throw new Error('报价为空')

    const change = price - prevClose
    return {
      code: 'XAU',
      name: '伦敦金',
      price,
      change,
      pct: (change / prevClose) * 100,
      prevClose,
      high: num(fields[4]),
      low: num(fields[5]),
      turnover: null,
      time: hhmm(String(fields[6] ?? ''))
    }
  }

  private async fetchLimit(): Promise<MarketLimitStats> {
    const date = this.tradingDate()
    const build = (base: string, sort: string): string => {
      const url = new URL(base)
      url.searchParams.set('ut', MARKET.limitToken)
      url.searchParams.set('dpt', 'wz.ztzt')
      url.searchParams.set('Pageindex', '0')
      // 只要总数，一条都不取，省流量
      url.searchParams.set('pagesize', '1')
      url.searchParams.set('sort', sort)
      url.searchParams.set('date', date)
      return url.toString()
    }

    const [up, down] = await Promise.all([
      this.json<EmPoolResponse>(build(MARKET.limitUpUrl, 'fbt:asc'), EM_HEADERS),
      this.json<EmPoolResponse>(build(MARKET.limitDownUrl, 'fund:asc'), EM_HEADERS)
    ])

    const upCount = num(up.data?.tc)
    const downCount = num(down.data?.tc)
    const qdate = String(down.data?.qdate ?? up.data?.qdate ?? '')
    if (!/^\d{8}$/.test(qdate)) throw new Error('返回为空')

    return {
      up: upCount,
      down: downCount,
      date: `${qdate.slice(0, 4)}-${qdate.slice(4, 6)}-${qdate.slice(6, 8)}`
    }
  }

  private async request(url: string, headers?: Record<string, string>): Promise<Response> {
    try {
      // net.fetch 走 Chromium 网络栈，系统代理 / PAC 生效
      return await net.fetch(url, { headers, signal: AbortSignal.timeout(MARKET.requestTimeoutMs) })
    } catch (err) {
      const name = (err as Error).name
      if (name === 'TimeoutError' || name === 'AbortError') throw new Error('请求超时')
      throw new Error(`连不上（${(err as Error).message}）`)
    }
  }

  private async json<T>(url: string, headers?: Record<string, string>): Promise<T> {
    const res = await this.request(url, headers)
    if (!res.ok) throw new Error(`接口返回 ${res.status}`)
    return (await res.json()) as T
  }

  /** 腾讯 / 新浪的行情都是 GBK，直接 response.text() 会解出乱码 */
  private async gbk(url: string): Promise<string> {
    const res = await this.request(url)
    if (!res.ok) throw new Error(`接口返回 ${res.status}`)
    return new TextDecoder('gbk').decode(await res.arrayBuffer())
  }
}
