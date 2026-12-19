<script setup lang="ts">
import { onLaunch, onShow, onHide } from "@dcloudio/uni-app";
onLaunch(() => {
  console.log("App Launch");
});
onShow(() => {
  console.log("App Show");
});
onHide(() => {
  console.log("App Hide");
});
</script>
<style>
/* 校园条漫色板。页面与组件用 var() 取色，避免各处再写一套灰。 */
page,
body {
  --paper: #f6f0e4;
  --card: #fffdf8;
  --ink: #2a241c;
  --stamp: #c23b2e;
  --ginkgo: #e7b23c;
  --board: #3d6b4f;
  --muted: #6e6458;
  --faint: #a3988a;
  --line: 4rpx solid #2a241c;
  --shadow: 6rpx 6rpx 0 #2a241c;
  background-color: #f6f0e4;
  color: #2a241c;
}

button::after {
  border: none;
}

/*
  条漫动效。全部只动 transform 与 opacity：
  这两个属性不触发重排，固定底栏和事件滚动区的高度在动画期间不会变。
*/
@keyframes panel-in {
  from {
    opacity: 0;
    transform: translateY(24rpx) scale(0.96);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
@keyframes option-in {
  from {
    opacity: 0;
    transform: translateY(16rpx);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
@keyframes slide-in {
  from {
    opacity: 0;
    transform: translateX(-28rpx);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}
/* 印章砸下：从放大偏转收到终态角度。终态与各处的静态 transform 一致，播完不跳 */
@keyframes stamp-down {
  0% {
    opacity: 0;
    transform: scale(1.7) rotate(-34deg);
  }
  65% {
    opacity: 1;
    transform: scale(0.94) rotate(-12deg);
  }
  100% {
    opacity: 1;
    transform: scale(1) rotate(-14deg);
  }
}
/* 活动卡的章倾斜角更大，单独一份，免得砸完回弹到另一个角度 */
@keyframes stamp-down-tilt {
  0% {
    opacity: 0;
    transform: scale(1.7) rotate(-38deg);
  }
  65% {
    opacity: 1;
    transform: scale(0.94) rotate(-14deg);
  }
  100% {
    opacity: 1;
    transform: scale(1) rotate(-16deg);
  }
}
@keyframes num-pop {
  0% {
    transform: scale(1);
  }
  40% {
    transform: scale(1.16);
  }
  100% {
    transform: scale(1);
  }
}
@keyframes title-pop {
  from {
    opacity: 0;
    transform: scale(0.84);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}
@keyframes hero-bob {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-4rpx);
  }
}
@keyframes hero-blink {
  0%,
  92%,
  100% {
    transform: scaleY(1);
  }
  95% {
    transform: scaleY(0.12);
  }
}

/*
  按下时缩小一档，同时朝硬阴影方向压进去，阴影收短。
  主按钮的阴影是校徽红，次按钮是墨色，分开写才能对上颜色。
*/
uni-button,
button {
  transition: transform 120ms ease, box-shadow 120ms ease;
}
uni-button.primary:not([disabled]):active,
button.primary:not([disabled]):active {
  transform: translate(3rpx, 3rpx) scale(0.98);
  box-shadow: 2rpx 2rpx 0 var(--stamp);
}
uni-button.ghost:not([disabled]):active,
button.ghost:not([disabled]):active {
  transform: translate(2rpx, 2rpx) scale(0.98);
  box-shadow: 2rpx 2rpx 0 var(--ink);
}

/*
  系统开了「减少动态效果」时停掉所有动画，画面停在终态。
  选择器同时写 uni-* 与原生标签：H5 渲染成 uni-view，小程序渲染成 view。
*/
@media (prefers-reduced-motion: reduce) {
  uni-view,
  view,
  uni-text,
  text,
  uni-button,
  button,
  input {
    animation-duration: 0.001ms !important;
    animation-delay: 0ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
  }
}

/*
 * Android 壳（Capacitor）安全区适配，见 ADR 0021。
 * 只在 H5 构建产物里生效：小程序构建会剔除本段，普通 H5 浏览器里
 * --safe-area-inset-* 未定义时回退 env()，表现与之前一致。
 * H5 导航栏自身已按 env(safe-area-inset-top) 预留高度（pageHead.css），
 * 这里再认 Capacitor 注入的 CSS 变量兜底；选择器加权以覆盖内置样式。
 */
/* #ifdef H5 */
uni-page-head .uni-page-head {
  height: calc(44px + var(--safe-area-inset-top, env(safe-area-inset-top)));
  padding-top: calc(7px + var(--safe-area-inset-top, env(safe-area-inset-top)));
}
uni-page-head .uni-page-head ~ .uni-placeholder {
  height: calc(44px + var(--safe-area-inset-top, env(safe-area-inset-top)));
}
/* #endif */
</style>
