<template>
  <view>
    <!--
      ADR 0015：双列网格。单列时 11~15 张卡要滚很久，而每张卡只有
      「名称 + 代价」两行信息，一列根本填不满。
      分组仍是单一组（ADR 0014 删了主线层），标题只用来给出上下文与已参加计数。
    -->
    <view class="section-title">
      <text class="title">这学期做什么</text>
      <text class="note">已参加 {{ picked.length }} 项</text>
    </view>

    <view class="grid">
      <view
        v-for="a in actions"
        :key="a.id"
        class="card"
        :class="{ dim: isDim(a), taken: isTaken(a) }"
        @click="onToggle(a.id)"
      >
        <view class="name">{{ localize(a.name, glossary) }}</view>
        <view class="meta">
          <text v-if="tagOf(a)" class="tag">{{ tagOf(a) }}</text>
          <text class="cost">{{ costText(a) }}</text>
        </view>
        <!-- 精力不够时说明原因，否则玩家只看到「点不动」 -->
        <view v-if="lacksEnergy(a)" class="warn">精力不够</view>
        <view v-else-if="isTaken(a)" class="warn taken-warn">已参加</view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
/**
 * 行动面板：双列网格 + 代价 + 已参加态（ADR 0015 改版）。
 *
 * 刻意**不显示收益**（ADR 0010）：一旦把「工程 +8.8」「成功率 31%」印在卡片上，
 * 玩家就会开始算账而不是凭心选择。
 *
 * 但显示**代价**（精力 −15 / 金钱 −100）与**精力是否够付**（ADR 0012）：
 * 活动不限个数，玩家需要一眼看出「还能不能再点一个」。
 *
 * 分类标签取 `tags[0]`（学习 / 项目 / 社交 / 科研 / 竞赛 …）：它回答的是
 * 「这件事属于哪一类」，不是「选它有什么好处」，所以不违反 ADR 0010。
 */
import { computed } from 'vue'
import type { ActionConfig } from '../engine/types'
import { localize } from './display'

const props = defineProps<{
  actions: ActionConfig[]
  /** 已参加的活动 id（按顺序） */
  picked: string[]
  /** 当前精力：用于判断还能不能参加某个活动 */
  energy: number
  /** 专业术语替换表（ADR 0018）；不传即不替换 */
  glossary?: Record<string, string>
}>()

const emit = defineEmits<{ (e: 'toggle', id: string): void }>()

/** 术语表。用 computed 而不是直接读 props：专业切换后要跟着重算 */
const glossary = computed(() => props.glossary ?? {})

/** 精力不够付这个行动（只对消耗型判断；恢复型 energy > 0 永远够） */
function lacksEnergy(a: ActionConfig): boolean {
  return a.energy < 0 && props.energy + a.energy < 0
}

/** 这学期已经参加过 */
function isTaken(a: ActionConfig): boolean {
  return props.picked.includes(a.id)
}

/**
 * 置灰：精力不够，或这一项本学期已经参加过。
 *
 * 同一项一学期只能参加一次：重复点同一件事既不符合语义（同一场竞赛不会在一个学期里
 * 办两次），也会让「按精力连点」退化成「一直点收益最高的那一个」。
 */
function isDim(a: ActionConfig): boolean {
  return lacksEnergy(a) || props.picked.includes(a.id)
}

/** 分类标签。没有 tags 的行动不显示标签，避免留一个空占位 */
function tagOf(a: ActionConfig): string {
  return a.tags?.[0] ?? ''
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
.section-title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 16rpx;
}
.title {
  font-size: 30rpx;
  font-weight: 700;
  color: var(--ink);
  padding: 0 4rpx 2rpx;
  background-image: linear-gradient(var(--ginkgo), var(--ginkgo));
  background-size: 100% 10rpx;
  background-position: 0 90%;
  background-repeat: no-repeat;
}
.note {
  font-size: 22rpx;
  color: var(--muted);
}
.grid {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
}
.card {
  position: relative;
  width: calc(50% - 8rpx);
  box-sizing: border-box;
  background: var(--card);
  border-radius: 8rpx;
  padding: 20rpx;
  margin-bottom: 16rpx;
  border: var(--line);
  box-shadow: 4rpx 4rpx 0 var(--ink);
}
.card.dim {
  background-color: var(--card);
  background-image: radial-gradient(var(--ink) 1.2rpx, transparent 1.5rpx);
  background-size: 8rpx 8rpx;
  box-shadow: none;
  opacity: 0.72;
}
.card.taken {
  background-image: none;
  background-color: var(--paper);
  opacity: 1;
}
.card.taken::after {
  content: '已参加';
  position: absolute;
  right: 8rpx;
  top: 36rpx;
  z-index: 1;
  padding: 2rpx 8rpx;
  font-size: 20rpx;
  font-weight: 700;
  letter-spacing: 2rpx;
  color: var(--stamp);
  background: rgba(255, 253, 248, 0.88);
  border: 3rpx solid var(--stamp);
  border-radius: 4rpx;
  transform: rotate(-16deg);
  /* 章砸下来：终态角度与静态 transform 一致，播完不跳 */
  animation: stamp-down-tilt 240ms cubic-bezier(0.3, 1.4, 0.5, 1) both;
}
.name {
  font-size: 28rpx;
  font-weight: 700;
  line-height: 1.4;
  color: var(--ink);
  /* 名称最多两行，超出省略：名称长短不一时卡片高度仍对齐 */
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
.meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  margin-top: 10rpx;
}
.tag {
  font-size: 20rpx;
  line-height: 1.5;
  font-weight: 700;
  color: var(--ink);
  background: var(--ginkgo);
  border: 2rpx solid var(--ink);
  border-radius: 0;
  padding: 0 8rpx;
  margin-right: 8rpx;
}
.cost {
  font-size: 22rpx;
  color: var(--muted);
}
.warn {
  margin-top: 8rpx;
  font-size: 20rpx;
  font-weight: 700;
  color: var(--stamp);
}
.taken-warn {
  color: var(--muted);
}
</style>
