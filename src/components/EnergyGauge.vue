<template>
  <view class="gauge">
    <view class="top">
      <text class="label">精力状态</text>
      <text class="tier" :class="tier.cls">{{ tier.name }}</text>
    </view>

    <view class="bar">
      <view class="fill" :class="tier.cls" :style="{ width: pct + '%' }" />
      <!--
        三档分界刻度对应的精力值：20 / 40 / 70，与 resolve.ts 的 energyMultiplier 一致。
        位置必须按 (值 / 上限) 换算成百分比——直接拿值当百分比用，
        只在 max=100 时碰巧正确，上限一改就全错位。
      -->
      <view v-for="t in tickOffsets" :key="t.value" class="tick" :style="{ left: t.left + '%' }" />
    </view>

    <view class="bottom">
      <text class="num">{{ value }} / {{ MAX }}</text>
      <text class="hint">{{ hint }}</text>
    </view>
  </view>
</template>

<script setup lang="ts">
/**
 * 精力四档仪表。
 *
 * 只展示**状态**（在哪一档、离下一档多远），不展示**倍率数字**（ADR 0010）：
 * 「收益 ×0.85」会让玩家把每一次行动都算成一道题；而「你已经疲惫了」是纯粹的处境描述，
 * 玩家自己会判断要不要继续熬。
 *
 * 档位边界必须与 engine/resolve.ts 的 energyMultiplier 一致：
 * ≥70 充沛 / ≥40 正常 / ≥20 疲惫 / <20 透支
 */
import { computed } from 'vue'

const props = defineProps<{
  /** 当前精力值 */
  value: number
  /** 精力上限，取 stats.json 的 max */
  max: number
}>()

const MAX = computed(() => props.max || 100)

/** 透支阈值：低于它就开始扣检定、掉收益 */
const DROUGHT_LINE = 20

/**
 * 档位分界点（精力值，不是百分比），必须与 resolve.ts 的 energyMultiplier 一致：
 * 70 / 40 / 20
 */
const TIER_EDGES = [20, 40, 70]

/** 把分界点换算成进度条上的百分比位置 */
const tickOffsets = computed(() => {
  const span = MAX.value
  if (span <= 0) return TIER_EDGES.map((value) => ({ value, left: 0 }))
  return TIER_EDGES.map((value) => ({
    value,
    left: Math.max(0, Math.min(100, Math.round((value / span) * 100))),
  }))
})

interface Tier {
  name: string
  cls: string
}

const tier = computed<Tier>(() => {
  const v = props.value
  if (v >= 70) return { name: '充沛', cls: 'good' }
  if (v >= 40) return { name: '正常', cls: 'normal' }
  if (v >= 20) return { name: '疲惫', cls: 'tired' }
  return { name: '透支', cls: 'danger' }
})

const pct = computed(() => {
  const span = MAX.value
  if (span <= 0) return 0
  const r = (props.value / span) * 100
  return Math.max(0, Math.min(100, Math.round(r)))
})

/** 把「还剩多少」说成人话：透支是最要紧的线，其余档位提示下一档 */
const hint = computed(() => {
  const v = props.value
  if (v < DROUGHT_LINE) return '已经透支，该停下来了'
  // 区间是左闭右开（v >= 20 才算疲惫），所以要掉到 19 才是下一档，
  // 差额要 +1。写 v - 20 会在 v=20 时显示「再掉 0」，而 20 本身还在疲惫档。
  if (v < 40) return `再掉 ${v - DROUGHT_LINE + 1} 就透支`
  if (v < 70) return `再掉 ${v - 40 + 1} 到疲惫`
  return `再掉 ${v - 70 + 1} 离开充沛`
})
</script>

<style scoped>
.gauge {
  background: var(--card);
  border: var(--line);
  border-radius: 8rpx;
  box-shadow: var(--shadow);
  padding: 20rpx 24rpx;
  margin-bottom: 24rpx;
}
.top {
  display: flex;
  align-items: baseline;
}
.label {
  font-size: 24rpx;
  font-weight: 700;
  color: var(--muted);
  margin-right: 12rpx;
}
.tier {
  font-size: 26rpx;
  font-weight: 700;
}
.tier.good {
  color: var(--board);
}
.tier.normal {
  color: var(--ink);
}
.tier.tired {
  color: #b25a00;
}
.tier.danger {
  color: var(--stamp);
}
.bar {
  position: relative;
  height: 16rpx;
  border-radius: 0;
  border: 2rpx solid var(--ink);
  background: var(--paper);
  margin: 14rpx 0 10rpx;
  overflow: hidden;
  box-sizing: border-box;
}
.fill {
  height: 100%;
  border-radius: 0;
  transition: width 0.3s ease;
}
.fill.good {
  background-color: var(--board);
  background-image: repeating-linear-gradient(
    -45deg,
    rgba(255, 253, 248, 0.45),
    rgba(255, 253, 248, 0.45) 3rpx,
    transparent 3rpx,
    transparent 7rpx
  );
}
.fill.normal {
  background-color: var(--ink);
  background-image: repeating-linear-gradient(
    -45deg,
    rgba(255, 253, 248, 0.28),
    rgba(255, 253, 248, 0.28) 3rpx,
    transparent 3rpx,
    transparent 7rpx
  );
}
.fill.tired {
  background: #b25a00;
}
.fill.danger {
  background: var(--stamp);
}
/* 刻线压在填充层之上：用极细白线区分三档，颜色由填充层负责 */
.tick {
  position: absolute;
  top: 0;
  width: 2rpx;
  height: 100%;
  background: var(--card);
  opacity: 0.9;
}
.bottom {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}
.num {
  font-size: 22rpx;
  font-weight: 700;
  color: var(--ink);
}
.hint {
  font-size: 22rpx;
  color: var(--muted);
}
</style>
