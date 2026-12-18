<template>
  <view class="gauge">
    <view class="top">
      <text class="label">生活费</text>
      <text class="tier" :class="tier.cls">{{ tier.name }}</text>
      <text class="balance">{{ balanceText }}</text>
    </view>

    <view class="bar">
      <!--
        进度条只画 [0, BAR_MAX]。余额没有自然上限（理论上能攒到几万），
        按 min/max 归一化会让 2000 和 -500 看起来一样短，失去意义。
        超过 BAR_MAX 按满格显示。
      -->
      <view class="fill" :class="tier.cls" :style="{ width: pct + '%' }" />
    </view>

    <view class="bottom">
      <text class="num">{{ allowanceText }}</text>
      <text class="hint" :class="tier.hintCls">{{ hint }}</text>
    </view>
  </view>
</template>

<script setup lang="ts">
/**
 * 金钱仪表（与 EnergyGauge 对称）。
 *
 * 为什么要单独一张卡：余额原本只是六维属性里的一格，连进度条都没有，
 * 玩家在花钱时几乎感觉不到它在掉。而「钱够不够」其实是这四年最真实的一条约束——
 * 它决定了你能不能参加竞赛、要不要去兼职、敢不敢出去玩。
 *
 * 只展示**状态**（宽裕/正常/紧巴/欠债）与本月入账，不展示任何「收益」类信息（ADR 0010）。
 */
import { computed } from 'vue'

const props = defineProps<{
  /** 当前余额 */
  value: number
  /** 本月生活费（milestones.allowance），0 表示这一回合没有 */
  allowance: number
}>()

/** 进度条分母：到这个数就是满格。数值本身待标定，只影响视觉。 */
const BAR_MAX = 4000

interface Tier {
  name: string
  cls: string
  hintCls: string
}

const tier = computed<Tier>(() => {
  const v = props.value
  if (v < 0) return { name: '欠债', cls: 'danger', hintCls: 'warn' }
  if (v < 1000) return { name: '紧巴', cls: 'tight', hintCls: 'warn' }
  if (v < 3000) return { name: '正常', cls: 'normal', hintCls: '' }
  return { name: '宽裕', cls: 'good', hintCls: '' }
})

const balanceText = computed(() => {
  const v = Math.round(props.value)
  return v < 0 ? `-¥${Math.abs(v)}` : `¥${v}`
})

const allowanceText = computed(() =>
  props.allowance > 0 ? `本月生活费 +${Math.round(props.allowance)}` : '本月没有入账'
)

const pct = computed(() => {
  if (props.value <= 0) return 0
  const r = (props.value / BAR_MAX) * 100
  return Math.max(0, Math.min(100, Math.round(r)))
})

/**
 * 欠债时点明「付费活动已关闭」——这是 ADR 0009 给 club/contest 加的余额门槛，
 * 玩家在别处看不到原因，只能在这里被告知。
 */
const hint = computed(() => {
  if (props.value < 0) return '欠款中，付费活动已关闭'
  if (props.allowance <= 0 && props.value < 1000) return '本月没有入账，先撑过去'
  return ''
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
.balance {
  margin-left: auto;
  font-size: 26rpx;
  font-weight: 700;
  color: var(--ink);
  background: var(--ginkgo);
  border: 3rpx solid var(--ink);
  padding: 0 10rpx;
  box-shadow: 3rpx 3rpx 0 var(--ink);
}
.tier.good {
  color: var(--board);
}
.tier.normal {
  color: var(--ink);
}
.tier.tight {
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
  background-color: var(--ginkgo);
  background-image: repeating-linear-gradient(
    -45deg,
    rgba(42, 36, 28, 0.28),
    rgba(42, 36, 28, 0.28) 3rpx,
    transparent 3rpx,
    transparent 7rpx
  );
}
.fill.normal {
  background-color: var(--ink);
  background-image: repeating-linear-gradient(
    -45deg,
    rgba(231, 178, 60, 0.7),
    rgba(231, 178, 60, 0.7) 3rpx,
    transparent 3rpx,
    transparent 7rpx
  );
}
.fill.tight {
  background: #b25a00;
}
.fill.danger {
  background: var(--stamp);
}
.bottom {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}
.num {
  font-size: 22rpx;
  color: var(--muted);
}
.hint {
  font-size: 22rpx;
  color: var(--muted);
}
.hint.warn {
  color: #b25a00;
}
</style>
