<template>
  <view class="page">
    <view class="head">
      <view class="title">行李打包</view>
      <view v-if="majorName" class="major-name">{{ majorName }}</view>
      <view class="hint">最多带 4 件，也可以一件不带。带什么，决定你这四年能少踩几个坑。</view>
    </view>

    <view v-for="group in groups" :key="group.kind" class="group">
      <view class="group-name">{{ group.label }}</view>
      <view class="list">
        <view
          v-for="item in group.items"
          :key="item.id"
          class="card"
          :class="{ picked: picked.includes(item.id), dim: isFull && !picked.includes(item.id) }"
          @click="toggle(item.id)"
        >
          <view class="item-name">{{ item.name }}</view>
          <view class="item-hint">{{ item.hint }}</view>
        </view>
      </view>
    </view>

    <view class="bar">
      <text class="count">{{ picked.length === 0 ? '不带行李开局' : `已选 ${picked.length} / ${MAX_PICK}` }}</text>
      <text v-if="error" class="error">{{ error }}</text>
    </view>

    <!--
      按钮始终可点：「一件不带」是合法且有意味的选择（更难、更纯粹）。
      原实现要求恰好选满 4 件才放行，等于告诉玩家「这个选择不存在」。
    -->
    <button class="primary" @click="confirm">装好，出发</button>
    <button class="ghost" @click="toHome">回到封面</button>
  </view>
</template>

<script setup lang="ts">
/**
 * 开局选行李：10 件里**最多**挑 4 件，也可以一件不带。
 * 选择写在 GameState.items，供事件选项的 requireItem 与 { item } 条件使用；
 * 引擎侧只认 id 数组，不关心行李的展示分组。
 *
 * 「最多」不是「必须」：原实现要求恰好选满 4 件才放行，把上限写成了下限。
 * 引擎一直支持空手（createInitialState 的 items 默认 []），只是页面把约束写反了。
 */
import { computed, onMounted, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { useGameStore } from '../../stores/game'
import { loadPack } from '../../registry/load'
import type { ItemDef } from '../../engine/types'

const MAX_PICK = 4

const store = useGameStore()
const picked = ref<string[]>([])
const pool = ref<ItemDef[]>([])
/** 由封面页带过来；缺失时回封面，不在这里编造种子或专业 */
const seed = ref('')
const major = ref('')
const majorName = ref('')
/** 本页自己的错误提示：不要往 store 上写，那是全局状态 */
const error = ref('')

function decodeQuery(raw: unknown): string {
  if (typeof raw !== 'string' || !raw) return ''
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

onLoad((query) => {
  // 封面页用 encodeURIComponent 传过来，这里必须显式解码：
  // uni-app 不保证自动解码，不解会把编码串当成种子，同种子重放就失效了。
  seed.value = decodeQuery(query?.seed)
  major.value = decodeQuery(query?.major)
})

onMounted(() => {
  if (!major.value) {
    error.value = '没有拿到专业，请回到封面重新选择'
    return
  }
  const pack = loadPack(major.value)
  if (!pack) {
    error.value = '专业包加载失败，先跑 npm run validate 看内容有没有问题'
    return
  }
  majorName.value = pack.name
  pool.value = pack.items
})

const GROUP_LABELS: Record<ItemDef['kind'], string> = {
  tool: '工具',
  supply: '补给',
  fun: '别的',
}

const groups = computed(() =>
  (Object.keys(GROUP_LABELS) as ItemDef['kind'][])
    .map((kind) => ({
      kind,
      label: GROUP_LABELS[kind],
      items: pool.value.filter((i) => i.kind === kind),
    }))
    .filter((g) => g.items.length > 0)
)

const isFull = computed(() => picked.value.length >= MAX_PICK)

function toggle(id: string) {
  const index = picked.value.indexOf(id)
  if (index >= 0) {
    picked.value.splice(index, 1)
    return
  }
  if (isFull.value) return
  picked.value.push(id)
}

function confirm() {
  // 只挡超限，不挡空手：0~4 件都能开局（引擎侧 createInitialState 的 items 默认就是 []）
  if (picked.value.length > MAX_PICK) return
  if (!seed.value) {
    error.value = '没有拿到种子，请回到封面重新开始'
    return
  }
  if (!major.value) {
    error.value = '没有拿到专业，请回到封面重新选择'
    return
  }
  if (!store.start(seed.value, major.value, [...picked.value])) {
    error.value = store.error || '开局失败'
    return
  }
  // redirectTo：打包页完成后不该还能返回，否则会出现「同一 seed 两个局面」
  uni.redirectTo({ url: '/pages/turn/index' })
}

function toHome() {
  store.reset()
  uni.redirectTo({ url: '/pages/cover/index' })
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 48rpx 40rpx 200rpx;
  box-sizing: border-box;
  background-color: var(--paper);
  background-image: radial-gradient(rgba(42, 36, 28, 0.08) 1.2rpx, transparent 1.4rpx);
  background-size: 18rpx 18rpx;
}
.head {
  margin-bottom: 32rpx;
}
.title {
  font-size: 44rpx;
  font-weight: 700;
  color: var(--ink);
}
.major-name {
  margin-top: 8rpx;
  font-size: 26rpx;
  font-weight: 700;
  color: var(--stamp);
}
.hint {
  margin-top: 12rpx;
  font-size: 26rpx;
  line-height: 1.7;
  color: var(--muted);
}
.group {
  margin-bottom: 32rpx;
}
.group-name {
  display: inline-block;
  font-size: 26rpx;
  font-weight: 700;
  color: var(--ink);
  letter-spacing: 2rpx;
  margin-bottom: 16rpx;
  padding: 0 4rpx 2rpx;
  background-image: linear-gradient(var(--ginkgo), var(--ginkgo));
  background-size: 100% 10rpx;
  background-position: 0 88%;
  background-repeat: no-repeat;
}
.list {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
}
.card {
  position: relative;
  width: 48.5%;
  box-sizing: border-box;
  background: var(--card);
  border-radius: 8rpx;
  padding: 24rpx;
  margin-bottom: 20rpx;
  border: var(--line);
  box-shadow: 4rpx 4rpx 0 var(--ink);
}
.card.picked {
  border-color: var(--stamp);
  box-shadow: 4rpx 4rpx 0 var(--stamp);
}
.card.picked::after {
  content: '已选';
  position: absolute;
  top: 12rpx;
  right: 10rpx;
  padding: 2rpx 8rpx;
  font-size: 20rpx;
  font-weight: 700;
  letter-spacing: 2rpx;
  color: var(--stamp);
  background: rgba(255, 253, 248, 0.92);
  border: 3rpx solid var(--stamp);
  border-radius: 4rpx;
  transform: rotate(-14deg);
  /* 章砸下来：终态角度与上面的静态 transform 一致，播完不会跳一下 */
  animation: stamp-down 240ms cubic-bezier(0.3, 1.4, 0.5, 1) both;
}
.card.dim {
  opacity: 0.55;
  background-color: var(--card);
  background-image: radial-gradient(var(--ink) 1.2rpx, transparent 1.5rpx);
  background-size: 10rpx 10rpx;
  box-shadow: none;
}
.item-name {
  font-size: 28rpx;
  font-weight: 700;
  color: var(--ink);
  padding-right: 56rpx;
}
.item-hint {
  margin-top: 10rpx;
  font-size: 22rpx;
  line-height: 1.6;
  color: var(--muted);
}
.bar {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin: 16rpx 0 24rpx;
}
.count {
  font-size: 26rpx;
  font-weight: 700;
  color: var(--ink);
  background: var(--ginkgo);
  border: 4rpx solid var(--ink);
  border-radius: 4rpx;
  padding: 6rpx 16rpx;
  box-shadow: 4rpx 4rpx 0 var(--ink);
}
.error {
  font-size: 24rpx;
  color: var(--stamp);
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
