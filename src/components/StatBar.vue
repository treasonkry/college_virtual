<template>
  <view class="stats">
    <view v-for="s in stats" :key="s.key" class="stat">
      <text class="stat-name">{{ s.label }}</text>
      <view class="num-row">
        <text class="stat-num" :class="flashClass(s.key)">{{ display(s.key) }}</text>
        <!--
          变化浮字：数值刚变过就飘一下 +0.1 / -5。
          900ms 后自动消失（见 FLASH_MS 与 setFlash 的定时器），不常驻以免遮挡。
          走辅助函数而不是在模板里写 flash[s.key]!.text ——
          模板里的 `!` 是 TypeScript 非空断言，mp-weixin 生成 WXML 时会编译失败。
        -->
        <text v-if="flashText(s.key)" class="delta" :class="flashClass(s.key)">{{ flashText(s.key) }}</text>
      </view>
      <!-- 只有量纲正常的维度才画进度条：金钱的 [min,max] 跨度极大，画条没有意义 -->
      <view v-if="hasBar(s)" class="bar">
        <view class="bar-fill" :style="{ width: ratio(s) + '%' }" />
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
/**
 * 六维属性展示。纯展示组件：不读 store，不写规则。
 * 进度条只在数值区间可控的维度上出现（energy / gpa / 三个成长属性），
 * money 的区间是 -99999~999999，画条没有意义，直接显示数字。
 *
 * 变化高亮：自己 watch `values` 并保存上一帧快照。
 * 为什么不靠父组件传「上一次的值」：父组件有三个（turn / ending / 将来更多），
 * 每个都维护一份快照会重复且容易漏。组件内部自洽更省事。
 */
import { onBeforeUnmount, reactive, watch } from 'vue'
import type { StatDef, StatKey } from '../engine/types'

const props = defineProps<{
  stats: StatDef[]
  values: Partial<Record<StatKey, number>> | undefined
}>()

/** 区间跨度超过这个值就不画条（当前只有 money 命中） */
const BAR_SPAN_LIMIT = 200

/** 浮字保留时长，与 CSS transition 大致对齐 */
const FLASH_MS = 900

interface Flash {
  text: string
  dir: 'up' | 'down'
}

const flash = reactive<Partial<Record<StatKey, Flash>>>({})

/** 上一帧快照；首帧为 null，避免进场时满屏乱闪 */
let prev: Partial<Record<StatKey, number>> | null = null

const timers: Partial<Record<StatKey, ReturnType<typeof setTimeout>>> = {}

function setFlash(key: StatKey, delta: number) {
  const rounded = Math.round(delta * 100) / 100
  if (rounded === 0) return
  flash[key] = { text: rounded > 0 ? `+${rounded}` : `${rounded}`, dir: rounded > 0 ? 'up' : 'down' }
  if (timers[key]) clearTimeout(timers[key])
  timers[key] = setTimeout(() => {
    delete flash[key]
    delete timers[key]
  }, FLASH_MS)
}

watch(
  () => props.values,
  (now) => {
    if (!now) {
      prev = null
      return
    }
    // 首帧只记录，不闪
    if (prev) {
      for (const s of props.stats) {
        const a = prev[s.key]
        const b = now[s.key]
        if (typeof a === 'number' && typeof b === 'number' && a !== b) setFlash(s.key, b - a)
      }
    }
    prev = { ...now }
  },
  { deep: true, immediate: true }
)

onBeforeUnmount(() => {
  for (const key of Object.keys(timers) as StatKey[]) {
    if (timers[key]) clearTimeout(timers[key])
  }
})

function flashClass(key: StatKey): string {
  const f = flash[key]
  if (!f) return ''
  return f.dir === 'up' ? 'flash-up' : 'flash-down'
}

/**
 * 浮字文案。空串表示不显示（模板 v-if 判空）。
 * 不在模板里写 `flash[s.key]!.text`：非空断言是 TypeScript 语法，
 * mp-weixin 生成 WXML 时编译不过这关（H5 恰好能容忍，所以只在真机上暴露）。
 */
function flashText(key: StatKey): string {
  return flash[key]?.text ?? ''
}

function hasBar(s: StatDef): boolean {
  return s.max - s.min <= BAR_SPAN_LIMIT
}

function ratio(s: StatDef): number {
  const v = props.values?.[s.key]
  if (typeof v !== 'number') return 0
  const span = s.max - s.min
  if (span <= 0) return 0
  const r = ((v - s.min) / span) * 100
  return Math.max(0, Math.min(100, Math.round(r)))
}

/** 金钱显示成整数带货币符号，其余保留一位小数 */
function display(key: StatKey): string {
  const v = props.values?.[key]
  if (typeof v !== 'number') return '-'
  return key === 'money' ? `¥${Math.round(v)}` : `${Math.round(v * 10) / 10}`
}
</script>

<style scoped>
.stats {
  display: flex;
  flex-wrap: wrap;
  background: var(--card);
  border: var(--line);
  border-radius: 8rpx;
  box-shadow: var(--shadow);
  padding: 8rpx 0;
  margin-bottom: 32rpx;
}
.stat {
  width: 33.33%;
  padding: 16rpx 20rpx;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
}
.stat-name {
  font-size: 22rpx;
  font-weight: 700;
  color: var(--muted);
}
.num-row {
  display: flex;
  align-items: baseline;
  margin-top: 6rpx;
}
.stat-num {
  /* 行内元素不响应 transform，胀一下的动画要行内块才生效 */
  display: inline-block;
  font-size: 32rpx;
  font-weight: 700;
  color: var(--ink);
  transition: color 0.3s ease;
}
/* 数字变化时胀一下再回原位，和旁边上飘的差值一起构成一次反馈 */
.stat-num.flash-up,
.stat-num.flash-down {
  animation: num-pop 320ms ease;
}
.stat-num.flash-up {
  color: var(--board);
}
.stat-num.flash-down {
  color: var(--stamp);
}
.delta {
  /* 同上：行内元素上飘动画不生效 */
  display: inline-block;
  margin-left: 8rpx;
  font-size: 22rpx;
  font-weight: 700;
  animation: float-up 0.9s ease-out;
}
.delta.up,
.delta.flash-up {
  color: var(--board);
}
.delta.down,
.delta.flash-down {
  color: var(--stamp);
}
@keyframes float-up {
  0% {
    opacity: 0;
    transform: translateY(6rpx);
  }
  20% {
    opacity: 1;
    transform: translateY(0);
  }
  100% {
    opacity: 0;
    transform: translateY(-10rpx);
  }
}
.bar {
  margin-top: 10rpx;
  height: 12rpx;
  border: 2rpx solid var(--ink);
  border-radius: 0;
  background: var(--paper);
  overflow: hidden;
  box-sizing: border-box;
}
.bar-fill {
  height: 100%;
  border-radius: 0;
  background-color: var(--board);
  background-image: repeating-linear-gradient(
    -45deg,
    rgba(255, 253, 248, 0.55),
    rgba(255, 253, 248, 0.55) 3rpx,
    transparent 3rpx,
    transparent 8rpx
  );
  transition: width 0.3s ease;
}
</style>
