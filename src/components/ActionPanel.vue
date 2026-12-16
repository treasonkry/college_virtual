<template>
  <view>
    <!--
      分层展示（ADR 0011）：一回合 = 1 个主线 + 1 个活动。
      主线决定这学期的主攻方向，活动是学期内额外参加的事。
      两组的可选数量各自独立，避免玩家以为「选满了就都不能点了」。
    -->
    <view v-for="group in groups" :key="group.slot" class="group">
      <view class="section-title">
        <text>{{ group.title }}</text>
        <text class="section-note">{{ group.note }}</text>
      </view>

      <view class="list">
        <view
          v-for="a in group.actions"
          :key="a.id"
          class="card action"
          :class="{ picked: picked.includes(a.id), dim: isDim(a, group.slot) }"
          @click="onToggle(a.id)"
        >
          <view class="action-name">{{ a.name }}</view>
          <view class="action-cost">{{ costText(a) }}</view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
/**
 * 行动面板：按「主线 / 活动」分组 + 预计消耗 + 选中态。
 *
 * 刻意**不显示收益**（ADR 0010）：一旦把「工程 +8.8」「成功率 31%」印在按钮上，
 * 玩家就会开始算账而不是凭心选择，这个游戏想让人体会的「四年里你真正在意什么」
 * 就退化成一道优化题。
 *
 * 但仍然显示**代价**（精力 −15 / 金钱 −100）：代价是玩家必须承担的，
 * 不告知等于坑人；收益是选择的结果，应该由玩家在结算后自己发现。
 */
import { computed } from 'vue'
import type { ActionConfig } from '../engine/types'
import { slotOf, type ActionSlot } from '../engine/resolve'

const props = defineProps<{
  actions: ActionConfig[]
  /** 已选中的行动 id */
  picked: string[]
}>()

const emit = defineEmits<{ (e: 'toggle', id: string): void }>()

const TITLES: Record<ActionSlot, { title: string; note: string }> = {
  mainline: { title: '这学期的主线', note: '选 1 个' },
  activity: { title: '学期内参加的活动', note: '可选 1 个' },
}

/** 按槽位分组。空组不渲染，避免假期回合出现一个空标题。 */
const groups = computed(() => {
  const bySlot: Record<ActionSlot, ActionConfig[]> = { mainline: [], activity: [] }
  for (const a of props.actions) bySlot[slotOf(a)].push(a)
  return (['mainline', 'activity'] as ActionSlot[])
    .filter((slot) => bySlot[slot].length > 0)
    .map((slot) => ({ slot, ...TITLES[slot], actions: bySlot[slot] }))
})

/**
 * 该槽位已经选过东西时，同组的其它项置灰。
 * 注意不能按「总选中数 >= ap」判断 —— 那样选了主线就会把整个活动组灰掉，
 * 玩家会以为这一回合只能选一件事。
 */
function isDim(a: ActionConfig, slot: ActionSlot): boolean {
  if (props.picked.includes(a.id)) return false
  return props.picked.some((id) => {
    const other = props.actions.find((x) => x.id === id)
    return other ? slotOf(other) === slot : false
  })
}

function costText(a: ActionConfig): string {
  const parts = [`精力 ${a.energy > 0 ? '+' : ''}${a.energy}`]
  // 只显示**支出**。收入属于收益，按 ADR 0010 一律不在选前展示
  // （兼职这类行动，名字里的「赚钱」已经说明了一切）。
  if (typeof a.money === 'number' && a.money < 0) {
    parts.push(`金钱 ${a.money}`)
  }
  return parts.join(' · ')
}

function onToggle(id: string) {
  emit('toggle', id)
}
</script>

<style scoped>
.group {
  margin-bottom: 8rpx;
}
.section-title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 26rpx;
  color: #5f6673;
  margin-bottom: 16rpx;
}
.section-note {
  font-size: 22rpx;
  color: #a6abb5;
}
.list {
  margin-bottom: 24rpx;
}
.card {
  background: #ffffff;
  border-radius: 16rpx;
  padding: 24rpx;
  margin-bottom: 16rpx;
  border: 2rpx solid transparent;
}
.card.picked {
  border-color: #1f2329;
}
.card.dim {
  opacity: 0.4;
}
.action-name {
  font-size: 30rpx;
  color: #1f2329;
}
.action-cost {
  margin-top: 8rpx;
  font-size: 24rpx;
  color: #8a8f99;
}
</style>
