<template>
  <view class="page">
    <view class="badge">毕业</view>
    <view class="ending-name">{{ store.ending?.name ?? '没有判定出结局' }}</view>
    <view class="seed">种子 {{ store.state?.seed }}</view>

    <StatBar class="stat-block" :stats="store.pack?.stats ?? []" :values="store.state?.stats" />

    <view v-if="card" class="card">
      <view class="card-label">专业真相</view>
      <view class="card-title">{{ card.title }}</view>
      <view class="card-body">{{ card.body }}</view>
      <view v-if="card.misconception" class="card-mis">常见误解：{{ card.misconception }}</view>
      <view class="card-source">出处：{{ card.source }}</view>
    </view>

    <!-- 课程清单：策划案 §5.2-3 要求「专业真相」包含大学课程清单。
         数据来自 majors/<id>/courses.json，此前装配进了 RuntimePack 却没有任何页面读取。 -->
    <view v-if="coursesByTerm.length" class="card">
      <view class="card-label">这四年上过的课</view>
      <view class="course-row" v-for="row in coursesByTerm" :key="row.turn">
        <view class="course-term">{{ row.label }}</view>
        <view class="course-names">{{ row.courses.join(' · ') }}</view>
      </view>
      <view class="card-source">
        按培养方案的大致顺序排列，各校课程设置与开课学期差异较大，以本校为准。
      </view>
    </view>

    <view class="note">这一届到此结束。换一个种子，你会遇到完全不同的人和事。</view>

    <button class="primary" @click="replay">用同一个种子再走一遍</button>
    <button class="ghost" @click="toGallery">看看走过的路（{{ unlockedCount }} 种结局）</button>
    <button class="ghost" @click="home">换一届新开局</button>
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useGameStore } from '../../stores/game'
import StatBar from '../../components/StatBar.vue'
import { getUnlockedEndings, unlockEnding } from '../../platform/storage'

const store = useGameStore()
const unlockedCount = ref(0)

/** 结局挂的科普卡；结局没写 cardId 或卡缺失时整块不显示 */
const card = computed(() => {
  const id = store.ending?.cardId
  if (!id) return null
  return store.pack?.cards?.[id] ?? null
})

/**
 * 课程清单：只列有课的学期（假期行为空数组），并配上里程碑的学期名。
 * 不铺满 15 行：结局页已经很长，铺满会让玩家直接跳过上面的科普卡。
 */
const coursesByTerm = computed(() => {
  const rows = store.pack?.courses ?? []
  const labels = new Map((store.pack?.milestones ?? []).map((m) => [m.turn, m.label]))
  return rows
    .filter((row) => row.courses.length > 0)
    .map((row) => ({ turn: row.turn, label: labels.get(row.turn) ?? `第 ${row.turn} 回合`, courses: row.courses }))
})

/**
 * 进页面就把本局结局写进收集记录。
 * 放在 onMounted 而不是判定的地方：结局页是唯一「玩家真的看到了」的时点，
 * 中途退出或续玩时判定的结局不该算收集到。
 */
onMounted(() => {
  const id = store.ending?.id
  if (id) unlockEnding(id)
  // 只数真实存在的结局：存储里可能残留旧版本或手工改过的脏 id，
  // 裸数 length 会和收集墙的「已解锁 X / 总数」对不上。
  // 从分享链接直接进本页时 store 里可能没有牌局，此时退回原始计数，不显示 0。
  const known = new Set((store.pack?.endings ?? []).map((e) => e.id))
  const list = getUnlockedEndings()
  unlockedCount.value = known.size > 0 ? list.filter((x) => known.has(x)).length : list.length
})

function toGallery() {
  uni.navigateTo({ url: '/pages/gallery/index' })
}

/**
 * 同 seed 重放：验证确定性，引擎内没有 Math.random / Date.now。
 * 必须带上原局的行李，否则重放结果会和这一局不同 —— 行李会影响可选分支。
 */
function replay() {
  const seed = store.state?.seed
  const major = store.state?.major
  const items = store.state?.items ?? []
  if (seed && major && store.start(seed, major, [...items])) {
    uni.redirectTo({ url: '/pages/turn/index' })
  } else {
    home()
  }
}

function home() {
  store.reset()
  uni.redirectTo({ url: '/pages/cover/index' })
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 120rpx 48rpx 64rpx;
  box-sizing: border-box;
  background-color: var(--paper);
  background-image: radial-gradient(rgba(42, 36, 28, 0.08) 1.2rpx, transparent 1.4rpx);
  background-size: 18rpx 18rpx;
}
.badge {
  display: inline-block;
  font-size: 22rpx;
  font-weight: 700;
  letter-spacing: 6rpx;
  color: var(--stamp);
  border: 4rpx solid var(--stamp);
  border-radius: 6rpx;
  padding: 8rpx 18rpx;
  transform: rotate(-8deg);
}
.ending-name {
  margin-top: 28rpx;
  font-size: 60rpx;
  font-weight: 700;
  line-height: 1.25;
  color: var(--ink);
  padding-bottom: 14rpx;
  background-image: linear-gradient(var(--ink), var(--ink)), linear-gradient(var(--ink), var(--ink));
  background-size: 100% 4rpx, 56% 4rpx;
  background-position: left bottom, left calc(100% - 12rpx);
  background-repeat: no-repeat;
}
.seed {
  margin-top: 16rpx;
  font-size: 24rpx;
  color: var(--faint);
}
/* StatBar 自带宽高与内边距，这里只补结局页需要的上下留白 */
.stat-block {
  margin: 48rpx 0 32rpx;
}
.note {
  font-size: 26rpx;
  line-height: 1.7;
  color: var(--muted);
  margin-bottom: 48rpx;
}
.card {
  background: var(--card);
  border: var(--line);
  border-radius: 8rpx;
  box-shadow: var(--shadow);
  padding: 32rpx;
  margin-bottom: 32rpx;
}
.card-label {
  display: inline-block;
  font-size: 22rpx;
  font-weight: 700;
  letter-spacing: 4rpx;
  color: var(--ink);
  padding: 0 4rpx;
  background-image: linear-gradient(var(--ginkgo), var(--ginkgo));
  background-size: 100% 10rpx;
  background-position: 0 88%;
  background-repeat: no-repeat;
}
.card-title {
  margin-top: 12rpx;
  font-size: 34rpx;
  font-weight: 700;
  color: var(--ink);
}
.card-body {
  margin-top: 16rpx;
  font-size: 28rpx;
  line-height: 1.75;
  color: var(--muted);
}
.card-mis {
  margin-top: 16rpx;
  font-size: 26rpx;
  line-height: 1.7;
  color: #b25a00;
}
.card-source {
  margin-top: 16rpx;
  font-size: 22rpx;
  line-height: 1.6;
  color: var(--faint);
}
.course-row {
  margin-top: 20rpx;
  padding-top: 16rpx;
  border-top: 2rpx solid rgba(42, 36, 28, 0.16);
}
.course-term {
  font-size: 24rpx;
  font-weight: 700;
  color: var(--stamp);
}
.course-names {
  margin-top: 6rpx;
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
.ghost {
  width: 100%;
  height: 88rpx;
  line-height: 80rpx;
  box-sizing: border-box;
  padding: 0;
  margin-top: 20rpx;
  border-radius: 8rpx;
  border: 4rpx solid var(--ink);
  background: transparent;
  color: var(--ink);
  font-size: 28rpx;
  box-shadow: 4rpx 4rpx 0 var(--ink);
}
.ghost::after {
  border: none;
}
</style>
