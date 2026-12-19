<template>
  <view class="mask">
    <view class="panel">
      <!--
        内容区单独滚动，按钮固定在外层。
        原来按钮在滚动区里，内容一多（一学年 6~8 个事件 + 6 项属性变化）就会
        被挤出视口，玩家找不到「进入大二」而卡住 —— 实测面板 506px 可见、内容 695px。
      -->
      <scroll-view scroll-y class="panel-body">
        <view class="eyebrow">学年小结</view>
        <view class="title">{{ gradeLabel }}结束了</view>

        <view class="section">
          <view class="section-name">这一年发生的事</view>
          <view v-if="moments.length === 0" class="empty">这一年过得很平静。</view>
          <view v-for="(m, i) in moments" :key="i" class="moment">
            <text class="moment-turn">T{{ m.turn }}</text>
            <text class="moment-title">{{ m.title }}</text>
          </view>
        </view>

        <view class="section">
          <view class="section-name">身上的变化</view>
          <view class="deltas">
            <view v-for="d in deltas" :key="d.key" class="delta-cell">
              <text class="delta-name">{{ d.label }}</text>
              <text class="delta-num" :class="d.dir">{{ d.text }}</text>
            </view>
          </view>
        </view>
      </scroll-view>

      <button class="primary" @click="emit('close')">进入{{ nextLabel }}</button>
    </view>
  </view>
</template>

<script setup lang="ts">
/**
 * 学年小结：在跨年那一刻插一屏回顾，把连续 15 回合切成 4 段。
 *
 * 数据全部从 GameState.log 反查，不新增任何快照字段：
 * log 每回合记了 { turn, eventId, optionIndex }，按回合区间筛一遍就是「这一年遇到了什么」。
 * 好处是刷新续玩后依然正确，也不用动 GameState 的结构（改结构要 migration）。
 *
 * 属性变化用「当前值 vs stats.json 的 init」而不是「年初值 vs 年末值」：
 * 那需要年初快照。学年小结的语义是「走到这里你变成了什么样」，用累计变化更贴题，
 * 也避免为了一次展示去扩展存档。
 */
import { computed } from 'vue'
import type { GameState, RuntimePack } from '../engine/types'
import { localize } from './display'

const props = defineProps<{
  /** 刚结束的学年：1=大一 / 2=大二 / 3=大三 */
  grade: number
  state: GameState | null
  pack: RuntimePack | null
}>()

const emit = defineEmits<{ (e: 'close'): void }>()

const GRADE_LABEL: Record<number, string> = { 1: '大一', 2: '大二', 3: '大三', 4: '大四' }

const gradeLabel = computed(() => GRADE_LABEL[props.grade] ?? '这一学年')
const nextLabel = computed(() => GRADE_LABEL[props.grade + 1] ?? '下一段')

/** 这一学年覆盖的回合区间，从 milestones 反查，不假设「每年固定 4 回合」 */
const range = computed<[number, number]>(() => {
  const turns = (props.pack?.milestones ?? [])
    .filter((m) => m.grade === props.grade)
    .map((m) => m.turn)
  if (turns.length === 0) return [1, 4]
  return [Math.min(...turns), Math.max(...turns)]
})

interface Moment {
  turn: number
  title: string
}

/**
 * 本学年的事件标题，按回合排序、同一标题只留第一次。
 * 节点回合一回合有两个事件，全列出来会把小结撑成流水账，所以按标题去重。
 */
const moments = computed<Moment[]>(() => {
  const state = props.state
  const pack = props.pack
  if (!state || !pack) return []

  const byId = new Map(pack.events.map((e) => [e.id, e]))
  const seen = new Set<string>()
  const out: Moment[] = []
  const [from, to] = range.value

  for (const entry of state.log) {
    if (entry.turn < from || entry.turn > to) continue
    const id = entry.eventId
    if (!id) continue
    const event = byId.get(id)
    if (!event) continue
    if (seen.has(event.title)) continue
    seen.add(event.title)
    // 术语替换（ADR 0018）：新专业的「社团」可能叫「实验室」之类
    out.push({ turn: entry.turn, title: localize(event.title, pack.glossary ?? {}) })
  }
  return out
})

interface Delta {
  key: string
  label: string
  text: string
  dir: string
}

/** 只展示真正变过的维度，避免六格里有三格写着 +0 */
const deltas = computed<Delta[]>(() => {
  const state = props.state
  const pack = props.pack
  if (!state || !pack) return []

  const out: Delta[] = []
  for (const def of pack.stats) {
    const now = state.stats[def.key]
    const diff = Math.round((now - def.init) * 100) / 100
    if (diff === 0) continue
    const text = def.key === 'money' ? `${diff > 0 ? '+' : ''}${Math.round(diff)}` : `${diff > 0 ? '+' : ''}${diff}`
    out.push({ key: def.key, label: def.label, text, dir: diff > 0 ? 'up' : 'down' })
  }
  return out
})
</script>

<style scoped>
.mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background: rgba(42, 36, 28, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48rpx 40rpx;
  box-sizing: border-box;
  z-index: 10;
}
/* Android 壳（Capacitor）边缘到边缘时的安全区，仅 H5 产物生效（ADR 0021） */
/* #ifdef H5 */
.mask {
  padding: calc(48rpx + var(--safe-area-inset-top, env(safe-area-inset-top))) 40rpx
    calc(48rpx + var(--safe-area-inset-bottom, env(safe-area-inset-bottom)));
}
/* #endif */
.panel {
  width: 100%;
  max-height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--paper);
  border: var(--line);
  border-radius: 8rpx;
  box-shadow: 8rpx 8rpx 0 var(--ink);
  padding: 40rpx 32rpx 32rpx;
  box-sizing: border-box;
  animation: panel-in 300ms cubic-bezier(0.22, 1.2, 0.36, 1) both;
}
/* 内容区滚动，按钮固定在底部 —— 否则内容一多按钮就被挤出视口 */
.panel-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
.eyebrow {
  display: inline-block;
  font-size: 22rpx;
  font-weight: 700;
  letter-spacing: 4rpx;
  color: var(--stamp);
  border: 3rpx solid var(--stamp);
  border-radius: 4rpx;
  padding: 4rpx 12rpx;
  transform: rotate(-6deg);
}
.title {
  margin-top: 16rpx;
  font-size: 44rpx;
  font-weight: 700;
  color: var(--ink);
}
.section {
  margin-top: 32rpx;
}
.section-name {
  display: inline-block;
  font-size: 24rpx;
  font-weight: 700;
  color: var(--ink);
  letter-spacing: 2rpx;
  margin-bottom: 12rpx;
  padding: 0 4rpx;
  background-image: linear-gradient(var(--ginkgo), var(--ginkgo));
  background-size: 100% 10rpx;
  background-position: 0 88%;
  background-repeat: no-repeat;
}
.empty {
  font-size: 26rpx;
  color: var(--faint);
}
.moment {
  display: flex;
  align-items: baseline;
  padding: 10rpx 0;
  border-bottom: 2rpx solid rgba(42, 36, 28, 0.18);
}
.moment-turn {
  width: 72rpx;
  flex-shrink: 0;
  font-size: 22rpx;
  font-weight: 700;
  color: var(--stamp);
}
.moment-title {
  font-size: 26rpx;
  line-height: 1.6;
  color: var(--ink);
}
.deltas {
  display: flex;
  flex-wrap: wrap;
}
.delta-cell {
  width: 33.33%;
  padding: 12rpx 8rpx 12rpx 0;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
}
.delta-name {
  font-size: 22rpx;
  color: var(--muted);
}
.delta-num {
  margin-top: 4rpx;
  font-size: 30rpx;
  font-weight: 700;
}
.delta-num.up {
  color: var(--board);
}
.delta-num.down {
  color: var(--stamp);
}
.primary {
  width: 100%;
  height: 92rpx;
  line-height: 84rpx;
  box-sizing: border-box;
  padding: 0;
  margin-top: 40rpx;
  border-radius: 8rpx;
  border: 4rpx solid var(--stamp);
  background: var(--ink);
  color: var(--card);
  font-size: 30rpx;
  font-weight: 700;
  box-shadow: 6rpx 6rpx 0 var(--stamp);
}
.primary::after {
  border: none;
}
</style>
