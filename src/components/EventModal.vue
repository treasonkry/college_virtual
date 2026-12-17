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
          遮罩 0.92 不透明，页面头部的「第 N / 16 回合」被完全遮住，
          这行标签是玩家在事件期间的唯一位置感。
        -->
        <view class="tag">第 {{ turn }} 回合 · {{ turnLabel }}</view>
        <view class="title">{{ title }}</view>
        <view class="desc">{{ description }}</view>

        <view class="options">
          <view
            v-for="o in options"
            :key="o.index"
            class="option"
            :class="{ picked: chosen === o.index, dim: chosen !== null && chosen !== o.index }"
            @click="onChoose(o.index)"
          >
            <view class="option-text">{{ o.text }}</view>
            <!-- 「需要：xx」解释这个选项为什么出现，属于可见性提示，不是收益暗示 -->
            <view v-if="o.needItem" class="option-tag">需要：{{ o.needItem }}</view>
          </view>
        </view>

        <!--
          结果做成独立节拍（ADR 0016）：它回答的是「我做的事造成了什么」，
          不是「又一个选项」。所以用左侧竖线 + 白底，与上面的灰底选项卡区分开。
        -->
        <view v-if="feedback" class="result">
          <view class="result-label">结果</view>
          <view class="result-text">{{ feedback }}</view>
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
 * 为什么遮罩用高不透明度：弹层出现时背后是活动阶段的内容（精力条、行动列表），
 * 若遮罩半透明会提前剧透「这学期有哪些活动可选」，破坏「先看事、再安排」的顺序。
 *
 * 为什么不显示「1/N」与「还有一件事」：ADR 0016 把事件改成惰性抽取，
 * 连代码都不知道本回合还有没有下一件。文案若还提示数量，就把随机过程又变回清单。
 *
 * 组件保持无状态：选项可见性（requireItem / condition）由页面算好传进来，
 * 这里只负责渲染与派发事件 —— 与 EventCard 的分工一致。
 */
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
}>()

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
  /* 高不透明度：不剧透背后的活动列表 */
  background: rgba(31, 35, 41, 0.92);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48rpx 40rpx;
  box-sizing: border-box;
  z-index: 20;
}
.panel {
  width: 100%;
  max-height: 100%;
  display: flex;
  flex-direction: column;
  background: #ffffff;
  border-radius: 24rpx;
  padding: 40rpx 32rpx 32rpx;
  box-sizing: border-box;
}
.panel-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
.tag {
  font-size: 22rpx;
  color: #8a8f99;
  letter-spacing: 2rpx;
}
.title {
  margin-top: 12rpx;
  font-size: 40rpx;
  font-weight: 700;
  line-height: 1.35;
  color: #1f2329;
}
.desc {
  margin-top: 16rpx;
  font-size: 28rpx;
  line-height: 1.75;
  color: #5f6673;
}
.options {
  margin-top: 32rpx;
}
.option {
  background: #f7f8fa;
  border-radius: 16rpx;
  padding: 24rpx;
  margin-bottom: 16rpx;
  border: 2rpx solid transparent;
}
.option.picked {
  border-color: #1f2329;
  background: #ffffff;
}
.option.dim {
  opacity: 0.45;
}
.option-text {
  font-size: 28rpx;
  line-height: 1.6;
  color: #1f2329;
}
.option-tag {
  margin-top: 10rpx;
  font-size: 20rpx;
  line-height: 1.6;
  color: #5f6673;
  background: #eef0f4;
  border-radius: 8rpx;
  padding: 2rpx 10rpx;
  display: inline-block;
}
/*
  结果块：白底 + 左侧竖线，与灰底选项卡区分开。
  选完选项后它是整屏唯一的白底区域，玩家的视线自然落到「我做的事造成了什么」上。
*/
.result {
  margin-top: 8rpx;
  padding: 20rpx 24rpx;
  border-left: 4rpx solid #1f2329;
  background: #ffffff;
  border-radius: 0 12rpx 12rpx 0;
}
.result-label {
  font-size: 20rpx;
  letter-spacing: 2rpx;
  color: #8a8f99;
  margin-bottom: 8rpx;
}
.result-text {
  font-size: 26rpx;
  line-height: 1.7;
  color: #1f2329;
}
.primary {
  width: 100%;
  height: 92rpx;
  line-height: 92rpx;
  margin-top: 32rpx;
  border-radius: 16rpx;
  background: #1f2329;
  color: #ffffff;
  font-size: 30rpx;
}
.primary::after {
  border: none;
}
.primary[disabled] {
  background: #c9ced8;
  color: #ffffff;
}
</style>
