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
  background: #ffffff;
  border-radius: 16rpx;
  padding: 16rpx 20rpx;
  margin-bottom: 20rpx;
}
.row {
  display: flex;
  align-items: center;
  height: 40rpx;
}
.row + .row {
  margin-top: 8rpx;
}
.label {
  width: 76rpx;
  flex: none;
  font-size: 22rpx;
  color: #8a8f99;
}
.tier {
  width: 52rpx;
  flex: none;
  font-size: 22rpx;
  font-weight: 600;
}
.tier.good {
  color: #1a7f37;
}
.tier.normal {
  color: #1f2329;
}
.tier.tired {
  color: #b25a00;
}
.tier.danger {
  color: #d93025;
}
.bar {
  flex: 1;
  height: 10rpx;
  border-radius: 5rpx;
  background: #eef0f4;
  margin: 0 16rpx;
  overflow: hidden;
}
.fill {
  height: 100%;
  border-radius: 5rpx;
  transition: width 0.3s ease;
}
.fill.good {
  background: #1a7f37;
}
.fill.normal {
  background: #1f2329;
}
.fill.tired {
  background: #b25a00;
}
.fill.danger {
  background: #d93025;
}
.num {
  flex: none;
  min-width: 110rpx;
  text-align: right;
  font-size: 22rpx;
  color: #5f6673;
}
.hint {
  margin-top: 10rpx;
  font-size: 22rpx;
  line-height: 1.6;
  color: #b25a00;
}
</style>
