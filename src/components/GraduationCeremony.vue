<template>
  <view class="mask">
    <scroll-view scroll-y class="panel">
      <view class="eyebrow">毕业典礼</view>

      <view class="para">学位服是租的，袖子长出一截。</view>
      <view class="para">操场上摆了四百多把椅子，太阳很晒，前排已经有人开始扇帽子。</view>

      <view class="para">校长在台上讲话，音响不太好，只听见「希望你们」和「无论走到哪里」。</view>
      <view class="para">你旁边的人在拍照，室友在群里问「谁帮我拿一下证书」。</view>

      <view class="para">轮到你们学院上台，队伍走得很慢。</view>
      <view class="para">拨穗的时候，老师说了句「以后常回来」，你点了点头，没说出话。</view>

      <view class="para">散场后大家在操场上合影，有人哭，有人在约晚上的饭。</view>
      <view class="para">你站在人群外面看了一会儿，低头看了看手里的证书。</view>

      <view class="para last">四年，就这样过去了。</view>
    </scroll-view>

    <button class="primary" @click="emit('close')">走出校门</button>
  </view>
</template>

<script setup lang="ts">
/**
 * 毕业典礼（ADR 0019）。
 *
 * 位置：T15「大四下学期」推进完、判出结局之后，进结局页之前。
 * 为什么放在这里而不是结局页：结局页是「结果」（保研直博 / 进大厂 / 考公上岸），
 * 典礼是「过程」。玩家先看完典礼、点「走出校门」，才看到判定，顺序才是对的。
 *
 * **本轮只做描述**：不带选项、不显示属性、不读任何 flag。
 * 将来要加创意（按结局名换一句旁白、按 `fix_computer` / `roommate_bro` 换一段），
 * 在这个组件里加 `v-if` 即可，结构不用动。
 *
 * 文案口径：不写「恭喜」「前程似锦」。这款游戏的基调是如实描述，
 * 结局页的文案硬约束也是「写路线差异，不写高下」，典礼同样不粉饰。
 */
const emit = defineEmits<{ (e: 'close'): void }>()
</script>

<style scoped>
.mask {
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background: var(--paper);
  background-image: radial-gradient(rgba(42, 36, 28, 0.08) 1.2rpx, transparent 1.4rpx);
  background-size: 18rpx 18rpx;
  display: flex;
  flex-direction: column;
  padding: 96rpx 48rpx calc(40rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  /* 高于 TurnIntro(40) 与 VacationEnd(15)，确保盖住整屏 */
  z-index: 50;
  animation: fade-in 420ms ease both;
}
/* Android 壳（Capacitor）边缘到边缘时的安全区，仅 H5 产物生效（ADR 0021） */
/* #ifdef H5 */
.mask {
  padding-top: calc(96rpx + var(--safe-area-inset-top, env(safe-area-inset-top)));
  padding-bottom: calc(40rpx + max(env(safe-area-inset-bottom), var(--safe-area-inset-bottom, 0px)));
}
/* #endif */
@keyframes fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
.panel {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
.eyebrow {
  display: inline-block;
  align-self: flex-start;
  font-size: 24rpx;
  font-weight: 700;
  letter-spacing: 6rpx;
  color: var(--stamp);
  border: 4rpx solid var(--stamp);
  border-radius: 8rpx;
  padding: 8rpx 16rpx;
  transform: rotate(-4deg);
  margin-bottom: 56rpx;
}
.para {
  font-size: 30rpx;
  line-height: 1.9;
  color: var(--ink);
  margin-bottom: 24rpx;
}
/* 最后一句单独加重，作为整段的收束 */
.para.last {
  margin-top: 40rpx;
  font-size: 34rpx;
  font-weight: 700;
  letter-spacing: 2rpx;
}
.primary {
  width: 100%;
  height: 96rpx;
  line-height: 88rpx;
  box-sizing: border-box;
  padding: 0;
  margin-top: 32rpx;
  border-radius: 8rpx;
  border: 4rpx solid var(--stamp);
  background: var(--ink);
  color: var(--card);
  font-size: 32rpx;
  font-weight: 700;
  box-shadow: 6rpx 6rpx 0 var(--stamp);
}
.primary::after {
  border: none;
}
</style>
