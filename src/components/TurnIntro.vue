<template>
  <view class="mask" :class="{ out: leaving }" @click="skip">
    <view class="label">{{ label }}</view>
    <view class="sub">第 {{ turn }} / {{ total }} 回合</view>
  </view>
</template>

<script setup lang="ts">
/**
 * 回合开场提示（ADR 0016）。
 *
 * 每回合开始时插一屏「大一上学期」这类标题，停留约 1 秒后淡出，然后才开始事件。
 * 它承担的是「翻页」的节拍：没有它，上一回合的汇总弹窗关掉后事件弹层会立刻压上来，
 * 玩家分不清自己是不是进了新回合。
 *
 * 为什么用米纸底：事件弹层的遮罩也是不透明米纸。这里用同一底色，
 * 淡出后玩家看到的是「同一张纸上浮出事件页」，不会从深色跳到浅色。
 *
 * 为什么允许点击跳过：16 回合 × 约 1.3 秒 ≈ 21 秒。第二次开局的玩家不该被迫看完。
 * 时序完全由组件自己管，父组件只接 `done`。
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'

// 三个 prop 都只在模板里用，脚本侧不引用，所以不做赋值（避免未使用变量的告警）
defineProps<{
  /** 回合名，如「大一上学期」 */
  label: string
  /** 当前回合（从 1 开始） */
  turn: number
  /** 总回合数 */
  total: number
}>()

const emit = defineEmits<{ (e: 'done'): void }>()

/** 停留时长：够读完「大一上学期 + 第 5 / 16 回合」，又不至于让人等 */
const HOLD_MS = 1000
/** 淡出时长，必须与样式里的 transition 一致 */
const FADE_MS = 280

const leaving = ref(false)

let holdTimer: ReturnType<typeof setTimeout> | null = null
let fadeTimer: ReturnType<typeof setTimeout> | null = null
/** done 只能发一次：点击跳过与定时器会同时存在 */
let finished = false

function clearTimers() {
  if (holdTimer !== null) {
    clearTimeout(holdTimer)
    holdTimer = null
  }
  if (fadeTimer !== null) {
    clearTimeout(fadeTimer)
    fadeTimer = null
  }
}

/** 开始淡出，淡完发 done */
function startLeave() {
  if (finished || leaving.value) return
  clearTimers()
  leaving.value = true
  fadeTimer = setTimeout(() => {
    if (finished) return
    finished = true
    emit('done')
  }, FADE_MS)
}

/** 点击跳过：立即走淡出，而不是瞬间消失（瞬间消失会像闪了一下） */
function skip() {
  startLeave()
}

onMounted(() => {
  holdTimer = setTimeout(startLeave, HOLD_MS)
})

// 组件被提前卸载（例如玩家在开场期间返回上一页）时清掉定时器，
// 否则回调会在已卸载的组件上 emit
onBeforeUnmount(clearTimers)
</script>

<style scoped>
.mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  /* 与事件弹层同为米纸，淡出时不会跳成另一块底色 */
  background-color: var(--paper);
  background-image: radial-gradient(rgba(42, 36, 28, 0.1) 1.2rpx, transparent 1.4rpx);
  background-size: 18rpx 18rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  /* 高于 EventModal(20) 与 YearSummary(10)，确保盖住整屏 */
  z-index: 40;
  opacity: 1;
  transition: opacity 280ms ease;
  animation: intro-in 320ms ease both;
}
.mask.out {
  opacity: 0;
}
@keyframes intro-in {
  from {
    opacity: 0;
    transform: translateY(12rpx);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
.label {
  font-size: 72rpx;
  font-weight: 700;
  letter-spacing: 4rpx;
  color: var(--ink);
  padding-bottom: 12rpx;
  border-bottom: 8rpx solid var(--ink);
  /* 只放大不位移：开场只有 1 秒，位移会让「点击跳过」的目标看着在跑 */
  animation: title-pop 260ms cubic-bezier(0.22, 1.2, 0.36, 1) both;
}
.sub {
  margin-top: 20rpx;
  font-size: 26rpx;
  font-weight: 700;
  letter-spacing: 2rpx;
  color: var(--stamp);
  animation: title-pop 260ms 80ms cubic-bezier(0.22, 1.2, 0.36, 1) both;
}
</style>
