<template>
  <view class="status">
    <!-- 精力：状态名 + 进度条 + 数值。档位边界与 resolve.ts 的 energyMultiplier 一致 -->
    <view class="row">
      <text class="label">精力</text>
      <text class="tier" :class="energyTier.cls">{{ energyTier.name }}</text>
      <view class="bar">
        <view class="fill" :class="energyTier.cls" :style="{ width: energyPct + '%' }" />
      </view>
      <text class="num">{{ value }} / {{ max }}</text>
    </view>

    <!-- 生活费：余额 + 本月入账。余额没有自然上限，进度条按 [0, BAR_MAX] 归一 -->
    <view class="row">
      <text class="label">生活费</text>
      <text class="tier" :class="moneyTier.cls">{{ moneyTier.name }}</text>
      <view class="bar">
        <view class="fill" :class="moneyTier.cls" :style="{ width: moneyPct + '%' }" />
      </view>
      <text class="num">{{ balanceText }}</text>
    </view>

    <!-- 只有出现「需要解释的状态」时才占这一行，正常时整行不渲染 -->
    <view v-if="hint" class="hint">{{ hint }}</view>
  </view>
</template>

<script setup lang="ts">
/**
 * 回合页的合并状态卡（ADR 0015）。
 *
 * 为什么把 EnergyGauge 与 MoneyGauge 合成一张：它们是同一屏里的两块状态，
 * 各占一整行会让状态区吃掉半屏，把真正需要滚动的活动列表挤到下面。
 * 合成后每行只有「标签 + 状态名 + 进度条 + 数值」，高度从约 180rpx 降到约 96rpx。
 *
 * 仍然遵守 ADR 0010：**只展示状态，不展示倍率与收益**。
 * 「收益 ×0.85」会让玩家把每次行动算成一道题；「你已经疲惫了」是纯粹的处境描述。
 *
 * 档位边界必须与 engine/resolve.ts 的 energyMultiplier 一致：≥70 充沛 / ≥40 正常 / ≥20 疲惫 / <20 透支
 */
import { computed } from 'vue'

const props = defineProps<{
  /** 当前精力 */
  value: number
  /** 精力上限，取 stats.json 的 max */
  max: number
  /** 当前余额 */
  money: number
  /** 本月生活费（milestones.allowance），0 表示这一回合没有 */
  allowance: number
}>()

/** 进度条分母：到这个数就是满格。数值本身待标定，只影响视觉 */
const MONEY_BAR_MAX = 4000

interface Tier {
  name: string
  cls: string
}

const energyTier = computed<Tier>(() => {
  const v = props.value
  if (v >= 70) return { name: '充沛', cls: 'good' }
  if (v >= 40) return { name: '正常', cls: 'normal' }
  if (v >= 20) return { name: '疲惫', cls: 'tired' }
  return { name: '透支', cls: 'danger' }
})

const moneyTier = computed<Tier>(() => {
  const v = props.money
  if (v < 0) return { name: '欠债', cls: 'danger' }
  if (v < 1000) return { name: '紧巴', cls: 'tired' }
  if (v < 3000) return { name: '正常', cls: 'normal' }
  return { name: '宽裕', cls: 'good' }
})

const energyPct = computed(() => {
  const span = props.max || 100
  return Math.max(0, Math.min(100, Math.round((props.value / span) * 100)))
})

const moneyPct = computed(() => {
  if (props.money <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((props.money / MONEY_BAR_MAX) * 100)))
})

const balanceText = computed(() => {
  const v = Math.round(props.money)
  return v < 0 ? `-¥${Math.abs(v)}` : `¥${v}`
})

/**
 * 只提示「需要解释」的状态，不写常规说明。
 * 欠债时必须说一句：付费活动的门槛（ADR 0009）在别处看不到原因。
 */
const hint = computed(() => {
  if (props.money < 0) return '欠款中，付费活动已关闭'
  if (props.value < 20) return '精力已透支，再做消耗型活动收益会打折'
  return ''
})
</script>

<style scoped>
.status {
  background: var(--card);
  border: var(--line);
  border-radius: 8rpx;
  box-shadow: var(--shadow);
  padding: 16rpx 20rpx;
  margin-bottom: 20rpx;
}
.row {
  display: flex;
  align-items: center;
  min-height: 48rpx;
}
.row + .row {
  margin-top: 8rpx;
}
.label {
  width: 76rpx;
  flex: none;
  font-size: 22rpx;
  font-weight: 700;
  color: var(--muted);
}
.tier {
  width: 52rpx;
  flex: none;
  font-size: 22rpx;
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
  flex: 1;
  height: 14rpx;
  border-radius: 0;
  border: 2rpx solid var(--ink);
  background: var(--paper);
  margin: 0 16rpx;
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
.num {
  flex: none;
  min-width: 110rpx;
  text-align: right;
  font-size: 22rpx;
  font-weight: 700;
  color: var(--ink);
}
.row + .row .num {
  display: inline-block;
  min-width: 0;
  padding: 0 8rpx;
  background: var(--ginkgo);
  border: 2rpx solid var(--ink);
  color: var(--ink);
}
.hint {
  margin-top: 10rpx;
  font-size: 22rpx;
  line-height: 1.6;
  color: #b25a00;
}
</style>
