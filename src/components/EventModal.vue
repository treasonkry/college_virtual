<template>
  <view class="mask">
    <view class="panel">
      <!--
        内容区滚动、按钮固定：事件描述与选项数量不定（3~4 个选项 + 长描述），
        内容一多按钮就会被挤出视口。YearSummary 踩过同一个坑。
      -->
      <scroll-view scroll-y class="panel-body">
        <!--
          只显示「现在在哪」，不显示「还剩几件」（ADR 0016）。
          遮罩不透明，页面头部的「第 N / 15 回合」被完全遮住，
          这行标签是玩家在事件期间的唯一位置感。
        -->
        <view class="tag-row">
          <view class="tag">第 {{ turn }} 回合 · {{ turnLabel }}</view>
          <!-- 主角放在标签右侧的空白里，不占选项的宽度 -->
          <Protagonist class="tag-hero" :mood="mood" size="sm" />
        </view>
        <view class="title">{{ localize(title, glossary) }}</view>
        <view class="desc">{{ localize(description, glossary) }}</view>

        <view class="options">
          <view
            v-for="(o, i) in options"
            :key="o.index"
            class="option"
            :class="{ picked: chosen === o.index, dim: chosen !== null && chosen !== o.index }"
            :style="{ animationDelay: i * 50 + 'ms' }"
            @click="onChoose(o.index)"
          >
            <view class="option-text">{{ localize(o.text, glossary) }}</view>
            <!-- 「需要：xx」解释这个选项为什么出现，属于可见性提示，不是收益暗示 -->
            <view v-if="o.needItem" class="option-tag">需要：{{ o.needItem }}</view>
          </view>
        </view>

        <!--
          结果做成独立节拍（ADR 0016）：它回答的是「我做的事造成了什么」，
          不是「又一个选项」。所以用左侧粗墨线，与上面的气泡选项区分开。
        -->
        <view v-if="feedback" class="result">
          <view class="result-label">结果</view>
          <view class="result-text">{{ localize(feedback, glossary) }}</view>
        </view>
      </scroll-view>

      <button class="primary" :disabled="chosen === null" @click="emit('next')">
        继续
      </button>
    </view>
  </view>
</template>

<script setup lang="ts">
/**
 * 事件弹层（ADR 0013，ADR 0016 改为不预告数量）。
 *
 * 为什么不用 uni.showModal：它只能放 2 个按钮，而事件普遍有 3~4 个选项。
 *
 * 为什么遮罩用不透明米纸：弹层出现时背后是活动阶段的内容（精力条、行动列表），
 * 若遮罩半透明会提前剧透「这学期有哪些活动可选」，破坏「先看事、再安排」的顺序。
 *
 * 为什么不显示「1/N」与「还有一件事」：ADR 0016 把事件改成惰性抽取，
 * 连代码都不知道本回合还有没有下一件。文案若还提示数量，就把随机过程又变回清单。
 *
 * 组件保持无状态：选项可见性（requireItem / condition）与主角表情都由页面算好传进来，
 * 这里只负责渲染与派发事件 —— 与 EventCard 的分工一致。
 */
import Protagonist from './Protagonist.vue'
import { computed } from 'vue'
import { localize } from './display'
import type { Mood } from './display'

interface ModalOption {
  index: number
  text: string
  /** 已持有该行李时显示「需要：xx」；空字符串表示不需要行李 */
  needItem: string
}

const props = defineProps<{
  turn: number
  turnLabel: string
  title: string
  description: string
  options: ModalOption[]
  /** 已选的选项下标；null 表示还没选 */
  chosen: number | null
  /** 选完后的反馈文案 */
  feedback: string
  /** 主角表情：选之前是待机，选完按结算方向换 */
  mood: Mood
  /** 专业术语替换表（ADR 0018）；不传即不替换 */
  glossary?: Record<string, string>
}>()

/**
 * 术语表（ADR 0018）。用 computed 而不是直接读 props：
 * 专业切换后 glossary 会变，模板里的替换要跟着重算。
 */
const glossary = computed(() => props.glossary ?? {})

const emit = defineEmits<{
  (e: 'choose', index: number): void
  (e: 'next'): void
}>()

function onChoose(index: number) {
  // 已经选过就不再改：与页面 store.chooseOption 的「选完锁定」保持一致
  if (props.chosen !== null) return
  emit('choose', index)
}
</script>

<style scoped>
.mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  /* 不透明米纸：不剧透背后的活动列表 */
  background: var(--paper);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48rpx 40rpx;
  box-sizing: border-box;
  z-index: 20;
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
  background: var(--card);
  border: var(--line);
  border-radius: 8rpx;
  box-shadow: 8rpx 8rpx 0 var(--ink);
  padding: 40rpx 32rpx 32rpx;
  box-sizing: border-box;
  /* 每件新事件都重新进场：页面用 currentEvent.id 做 key，组件会被重建 */
  animation: panel-in 300ms cubic-bezier(0.22, 1.2, 0.36, 1) both;
}
.panel-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
.tag-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}
.tag {
  font-size: 22rpx;
  font-weight: 700;
  color: var(--stamp);
  letter-spacing: 2rpx;
}
/* 主角盒自带尺寸，这里只补右侧留白，避免贴住滚动条 */
.tag-hero {
  margin-top: -12rpx;
  margin-right: 4rpx;
}
.title {
  margin-top: 12rpx;
  font-size: 40rpx;
  font-weight: 700;
  line-height: 1.35;
  color: var(--ink);
}
.desc {
  margin-top: 16rpx;
  padding: 20rpx 24rpx;
  font-size: 28rpx;
  line-height: 1.75;
  color: var(--ink);
  background: var(--paper);
  border: var(--line);
}
.options {
  margin-top: 32rpx;
}
.option {
  background: var(--card);
  border-radius: 28rpx 28rpx 28rpx 8rpx;
  padding: 24rpx;
  margin-bottom: 16rpx;
  border: var(--line);
  box-shadow: 4rpx 4rpx 0 var(--ink);
  /* 逐个错开进场；延迟由模板按下标给。
     fill 用 backwards 而不是 both：动画结束后要交还给 .dim 的 opacity 0.45，
     用 both 会把已经选过的选项也留在全不透明的状态。 */
  animation: option-in 260ms ease backwards;
}
.option.picked {
  border-color: var(--stamp);
  box-shadow: 4rpx 4rpx 0 var(--stamp);
  background: var(--card);
}
.option.dim {
  opacity: 0.45;
}
.option-text {
  font-size: 28rpx;
  line-height: 1.6;
  color: var(--ink);
}
.option-tag {
  margin-top: 10rpx;
  font-size: 20rpx;
  line-height: 1.6;
  color: var(--ink);
  background: var(--ginkgo);
  border: 2rpx solid var(--ink);
  border-radius: 0;
  padding: 2rpx 10rpx;
  display: inline-block;
}
/*
  结果块：白底 + 左侧粗墨线，与气泡选项区分开。
  选完选项后它是唯一新出现的块，滑进来把视线引到「我做的事造成了什么」上。
*/
.result {
  margin-top: 8rpx;
  padding: 20rpx 24rpx;
  border: var(--line);
  border-left-width: 8rpx;
  background: var(--card);
  border-radius: 0 8rpx 8rpx 0;
  animation: slide-in 260ms ease both;
}
.result-label {
  font-size: 20rpx;
  font-weight: 700;
  letter-spacing: 2rpx;
  color: var(--muted);
  margin-bottom: 8rpx;
}
.result-text {
  font-size: 26rpx;
  line-height: 1.7;
  color: var(--ink);
}
.primary {
  width: 100%;
  height: 92rpx;
  line-height: 84rpx;
  box-sizing: border-box;
  padding: 0;
  margin-top: 32rpx;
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
.primary[disabled] {
  background: #e6dcc8;
  color: var(--faint);
  border-color: var(--faint);
  box-shadow: none;
}
</style>
