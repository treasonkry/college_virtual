<template>
  <view class="mask" @click="onCancel">
    <!-- 点面板不关闭，只有按钮或点遮罩才触发 -->
    <view class="panel" @click.stop>
      <view class="tape" />
      <view class="head">
        <view class="eyebrow">{{ eyebrow }}</view>
        <view class="title">{{ title }}</view>
      </view>
      <!-- 正文区单独滚动，按钮固定在底部 -->
      <scroll-view scroll-y class="body">
        <slot />
      </scroll-view>
      <view class="actions">
        <button class="ghost" @click="onCancel">{{ cancelText }}</button>
        <button class="primary" @click="onConfirm">{{ confirmText }}</button>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
/**
 * 通用确认弹层（回合页的「参加活动」与「结束本学期」共用）。
 *
 * 为什么不用 uni.showModal：原生弹窗是系统样式，和校园条漫/纸质手账的视觉完全脱节；
 * 小程序端 content 还不支持换行，长汇总（活动 + 结算记录）会挤成一坨。
 *
 * 与 EventModal 的分工：这里只做「确认」的壳（遮罩/通知单面板/眉标/标题/双按钮），
 * 正文内容由调用方通过默认插槽传入；组件保持无状态，点击遮罩等价于取消。
 *
 * 遮罩刻意用半透明墨色：确认发生在活动列表之上，保留上下文（哪些活动已参加）更利于判断；
 * ADR 0013 的「不透明遮罩」只约束事件弹层（防止剧透活动列表），不适用于这里。
 */
withDefaults(
  defineProps<{
    /** 左上角眉标，如「活动确认」「学期总结」 */
    eyebrow: string
    title: string
    confirmText: string
    cancelText?: string
  }>(),
  { cancelText: '取消' }
)

const emit = defineEmits<{
  (e: 'confirm'): void
  (e: 'cancel'): void
}>()

function onCancel() {
  emit('cancel')
}

function onConfirm() {
  emit('confirm')
}
</script>

<style scoped>
.mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  /* 半透明墨色：确认弹层保留背后的活动列表上下文 */
  background: rgba(42, 36, 28, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48rpx;
  box-sizing: border-box;
  /* 高于底栏/学年小结(10)与事件弹层(20)，低于 TurnIntro(40) 与毕业典礼(50) */
  z-index: 30;
}
/* Android 壳（Capacitor）边缘到边缘时的安全区，仅 H5 产物生效（ADR 0021） */
/* #ifdef H5 */
.mask {
  padding: calc(48rpx + var(--safe-area-inset-top, env(safe-area-inset-top))) 48rpx
    calc(48rpx + var(--safe-area-inset-bottom, env(safe-area-inset-bottom)));
}
/* #endif */
.panel {
  position: relative;
  width: 100%;
  max-height: 100%;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  background: var(--card);
  border: var(--line);
  border-radius: 10rpx;
  box-shadow: 8rpx 8rpx 0 var(--ink);
  padding: 44rpx 32rpx 28rpx;
  animation: panel-in 300ms cubic-bezier(0.22, 1.2, 0.36, 1) both;
}
/* 顶上压一截银杏黄胶带：把弹层从「系统对话框」变成贴上去的一张纸 */
.tape {
  position: absolute;
  top: -16rpx;
  left: 50%;
  width: 140rpx;
  height: 28rpx;
  margin-left: -70rpx;
  box-sizing: border-box;
  background: var(--ginkgo);
  border: 2rpx solid var(--ink);
  transform: rotate(-2deg);
}
.head {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}
.eyebrow {
  display: inline-block;
  font-size: 22rpx;
  font-weight: 700;
  letter-spacing: 4rpx;
  color: var(--stamp);
  border: 3rpx solid var(--stamp);
  border-radius: 4rpx;
  padding: 4rpx 12rpx;
  transform: rotate(-6deg);
}
.title {
  margin-top: 18rpx;
  font-size: 40rpx;
  font-weight: 700;
  line-height: 1.35;
  color: var(--ink);
}
.body {
  flex: 1;
  min-height: 0;
  margin-top: 24rpx;
}
.actions {
  flex: none;
  display: flex;
  align-items: center;
  margin-top: 28rpx;
  padding-top: 24rpx;
  border-top: 3rpx dashed rgba(42, 36, 28, 0.3);
}
.ghost,
.primary {
  flex: 1;
  min-width: 0;
  width: auto;
  height: 88rpx;
  line-height: 80rpx;
  box-sizing: border-box;
  padding: 0;
  margin: 0;
  border-radius: 8rpx;
  font-size: 28rpx;
  font-weight: 700;
}
.ghost {
  margin-right: 20rpx;
  border: 4rpx solid var(--ink);
  background: var(--card);
  color: var(--ink);
  box-shadow: 4rpx 4rpx 0 var(--ink);
}
.primary {
  border: 4rpx solid var(--stamp);
  background: var(--ink);
  color: var(--card);
  box-shadow: 6rpx 6rpx 0 var(--stamp);
}
.ghost::after,
.primary::after {
  border: none;
}
</style>
