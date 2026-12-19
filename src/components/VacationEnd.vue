<template>
  <view class="mask">
    <view class="panel">
      <view class="eyebrow">假期结束</view>
      <view class="title">{{ label }} 过去了</view>

      <view class="section">
        <view class="section-name">这个假期里发生的事</view>
        <view v-if="moments.length === 0" class="empty">这个假期过得很安静。</view>
        <view v-for="(m, i) in moments" :key="i" class="moment">
          <text class="moment-title">{{ m }}</text>
        </view>
      </view>

      <button class="primary" @click="emit('close')">{{ nextLabel }}</button>
    </view>
  </view>
</template>

<script setup lang="ts">
/**
 * 假期结束卡片（ADR 0018）。
 *
 * 假期没有活动可安排，事件答完之后需要一个「这一段结束了」的落点，
 * 否则玩家点完最后一个事件的「继续」会直接跳到下一回合的开场提示，
 * 中间的过渡完全没有交代。
 *
 * 与学期末的汇总弹窗（turn/index.vue 的 finish）区别：
 * 那个要列「活动：xxx」，假期没有活动，列出来是空面板。
 * 这里只列这个假期撞上的事件标题。
 *
 * 样式复用 YearSummary 的浮层结构（遮罩 + 面板 + 固定按钮），
 * z-index 15：低于 TurnIntro 的 40，高于页面内容与学年小结的 10。
 */
const props = defineProps<{
  /** 刚结束的假期名，如「大一寒假」 */
  label: string
  /** 这个假期里答过的事件标题，按顺序 */
  moments: string[]
  /** 下一回合的名字，用于按钮文案 */
  nextLabel: string
}>()

const emit = defineEmits<{ (e: 'close'): void }>()

// props 只在模板里用；显式 void 一下避免「声明了但未使用」的告警
void props
</script>

<style scoped>
.mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background: rgba(42, 36, 28, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48rpx 40rpx;
  box-sizing: border-box;
  /* 低于 TurnIntro(40)，高于页面内容与学年小结(10) */
  z-index: 15;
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
  background: var(--paper);
  border: var(--line);
  border-radius: 8rpx;
  box-shadow: 8rpx 8rpx 0 var(--ink);
  padding: 40rpx 32rpx 32rpx;
  box-sizing: border-box;
  animation: panel-in 300ms cubic-bezier(0.22, 1.2, 0.36, 1) both;
}
@keyframes panel-in {
  from {
    opacity: 0;
    transform: translateY(16rpx) scale(0.98);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
.eyebrow {
  display: inline-block;
  align-self: flex-start;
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
  margin-top: 16rpx;
  font-size: 44rpx;
  font-weight: 700;
  color: var(--ink);
}
.section {
  margin-top: 32rpx;
}
.section-name {
  display: inline-block;
  font-size: 24rpx;
  font-weight: 700;
  color: var(--ink);
  letter-spacing: 2rpx;
  margin-bottom: 12rpx;
  padding: 0 4rpx;
  background-image: linear-gradient(var(--ginkgo), var(--ginkgo));
  background-size: 100% 10rpx;
  background-position: 0 88%;
  background-repeat: no-repeat;
}
.empty {
  font-size: 26rpx;
  color: var(--faint);
}
.moment {
  display: flex;
  align-items: baseline;
  padding: 10rpx 0;
  border-bottom: 2rpx solid rgba(42, 36, 28, 0.18);
}
.moment-title {
  font-size: 26rpx;
  line-height: 1.6;
  color: var(--ink);
}
.primary {
  width: 100%;
  height: 92rpx;
  line-height: 84rpx;
  box-sizing: border-box;
  padding: 0;
  margin-top: 40rpx;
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
</style>
