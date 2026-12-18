<template>
  <!--
    主角：纯色块画的半身像，没有任何位图。
    待机时轻轻上下晃、会眨眼；点出结果后按 mood 换一次表情。
    表情只反映「已经结算的方向」，不显示数字、不预告收益（ADR 0010）。
  -->
  <view class="protagonist" :class="[size, 'mood-' + mood]">
    <view class="stage">
      <view class="figure">
        <view class="head">
          <view class="hair" />
          <view class="eye eye-l" />
          <view class="eye eye-r" />
          <view class="blush blush-l" />
          <view class="blush blush-r" />
          <view class="mouth" />
        </view>
        <view class="shoulder" />
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
/**
 * 主角半身像。
 *
 * 为什么不画位图：小程序主包有体积上限，而人物只需要「在动、有反应」这两件事。
 * 色块加边框已经和条漫的墨线语言一致，缩放也不糊。
 *
 * 为什么表情只分三档：玩家在结果出来时只需要一个情绪反馈。
 * 细分到「因为加了科研而高兴」这类，就等于把收益写回脸上，违反 ADR 0010。
 */
import type { Mood } from './display'

withDefaults(
  defineProps<{
    /** idle 待机 / happy 高兴 / down 低落 */
    mood?: Mood
    /** sm 用于弹层与状态栏旁，md 用于封面 */
    size?: 'sm' | 'md'
  }>(),
  { mood: 'idle', size: 'md' }
)
</script>

<style scoped>
/* 尺寸盒固定，缩放只作用于内部 stage，避免影响周围排版。
   类名不用 hero：父页面的 .hero 会通过 scoped 样式渗到子组件根节点上 */
.protagonist {
  width: 140rpx;
  height: 152rpx;
  flex: none;
}
.protagonist.sm {
  width: 92rpx;
  height: 100rpx;
}
.stage {
  transform-origin: bottom left;
}
.protagonist.sm .stage {
  transform: scale(0.65);
}
.figure {
  display: flex;
  flex-direction: column;
  align-items: center;
  animation: hero-bob 2.8s ease-in-out infinite;
}
.head {
  position: relative;
  width: 104rpx;
  height: 104rpx;
  box-sizing: border-box;
  border: 4rpx solid var(--ink);
  border-radius: 52rpx;
  background: var(--card);
  z-index: 1;
}
/* 刘海：贴着头部上沿的一整块墨色，左高右低做出分缝 */
.hair {
  position: absolute;
  top: -4rpx;
  left: -4rpx;
  right: -4rpx;
  height: 50rpx;
  background: var(--ink);
  border-radius: 52rpx 52rpx 8rpx 26rpx;
}
.eye {
  position: absolute;
  top: 58rpx;
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
  background: var(--ink);
  animation: hero-blink 4.6s ease-in-out infinite;
}
.eye-l {
  left: 24rpx;
}
.eye-r {
  right: 24rpx;
  animation-delay: 0.12s;
}
.blush {
  position: absolute;
  top: 76rpx;
  width: 16rpx;
  height: 9rpx;
  border-radius: 50%;
  background: rgba(194, 59, 46, 0.5);
  opacity: 0;
  transition: opacity 200ms ease;
}
.blush-l {
  left: 10rpx;
}
.blush-r {
  right: 10rpx;
}
.mouth {
  position: absolute;
  left: 50%;
  bottom: 18rpx;
  width: 24rpx;
  height: 8rpx;
  margin-left: -12rpx;
  box-sizing: border-box;
  border-bottom: 4rpx solid var(--ink);
  border-radius: 0 0 10rpx 10rpx;
  transition: all 180ms ease;
}
.shoulder {
  width: 128rpx;
  height: 46rpx;
  margin-top: -8rpx;
  box-sizing: border-box;
  border: 4rpx solid var(--ink);
  border-radius: 46rpx 46rpx 0 0;
  background: var(--board);
}

/* 高兴：弯眼、开口笑、脸颊泛红 */
.mood-happy .eye {
  width: 16rpx;
  height: 10rpx;
  background: transparent;
  border-top: 4rpx solid var(--ink);
  border-radius: 10rpx 10rpx 0 0;
  animation: none;
}
.mood-happy .mouth {
  height: 14rpx;
  background: var(--ink);
  border-bottom: none;
  border-radius: 0 0 12rpx 12rpx;
}
.mood-happy .blush {
  opacity: 1;
}

/* 低落：眼皮下垂、嘴角向下 */
.mood-down .eye {
  height: 8rpx;
  background: transparent;
  border-bottom: 4rpx solid var(--ink);
  border-radius: 0 0 6rpx 6rpx;
  animation: none;
}
.mood-down .mouth {
  bottom: 14rpx;
  height: 10rpx;
  border-bottom: none;
  border-top: 4rpx solid var(--ink);
  border-radius: 10rpx 10rpx 0 0;
}
</style>
