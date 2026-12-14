<template>
  <view class="page">
    <view class="head">
      <view class="title">行李打包</view>
      <view class="hint">只能带 4 件。带什么，决定你这四年能少踩几个坑。</view>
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
      <text class="count">已选 {{ picked.length }} / {{ MAX_PICK }}</text>
      <text v-if="error" class="error">{{ error }}</text>
    </view>

    <button class="primary" :disabled="picked.length !== MAX_PICK" @click="confirm">装好，出发</button>
    <button class="ghost" @click="toHome">回到封面</button>
  </view>
</template>

<script setup lang="ts">
/**
 * 开局限选：12 件里挑 4 件。
 * 选择写在 GameState.items，供事件选项的 requireItem 与 { item } 条件使用；
 * 引擎侧只认 id 数组，不关心行李的展示分组。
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
/** 由封面页带过来；缺失时回封面，不在这里编造种子 */
const seed = ref('')
/** 本页自己的错误提示：不要往 store 上写，那是全局状态 */
const error = ref('')

onLoad((query) => {
  // 封面页用 encodeURIComponent 传过来，这里必须显式解码：
  // uni-app 不保证自动解码，不解会把编码串当成种子，同种子重放就失效了。
  const raw = query?.seed
  try {
    seed.value = typeof raw === 'string' ? decodeURIComponent(raw) : ''
  } catch {
    seed.value = typeof raw === 'string' ? raw : ''
  }
})

onMounted(() => {
  const pack = loadPack('cs')
  if (!pack) {
    error.value = '专业包加载失败，先跑 npm run validate 看内容有没有问题'
    return
  }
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
  if (picked.value.length !== MAX_PICK) return
  if (!seed.value) {
    error.value = '没有拿到种子，请回到封面重新开始'
    return
  }
  if (!store.start(seed.value, 'cs', [...picked.value])) {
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
  background: #f5f6f8;
}
.head {
  margin-bottom: 32rpx;
}
.title {
  font-size: 44rpx;
  font-weight: 700;
  color: #1f2329;
}
.hint {
  margin-top: 12rpx;
  font-size: 26rpx;
  line-height: 1.7;
  color: #8a8f99;
}
.group {
  margin-bottom: 32rpx;
}
.group-name {
  font-size: 24rpx;
  color: #8a8f99;
  letter-spacing: 2rpx;
  margin-bottom: 16rpx;
}
.list {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
}
.card {
  width: 48.5%;
  box-sizing: border-box;
  background: #ffffff;
  border-radius: 16rpx;
  padding: 24rpx;
  margin-bottom: 16rpx;
  border: 2rpx solid transparent;
}
.card.picked {
  border-color: #1f2329;
}
.card.dim {
  opacity: 0.4;
}
.item-name {
  font-size: 28rpx;
  font-weight: 600;
  color: #1f2329;
}
.item-hint {
  margin-top: 10rpx;
  font-size: 22rpx;
  line-height: 1.6;
  color: #8a8f99;
}
.bar {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin: 16rpx 0 24rpx;
}
.count {
  font-size: 26rpx;
  color: #5f6673;
}
.error {
  font-size: 24rpx;
  color: #d93025;
}
.primary {
  width: 100%;
  height: 92rpx;
  line-height: 92rpx;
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
.ghost {
  width: 100%;
  height: 88rpx;
  line-height: 88rpx;
  margin-top: 16rpx;
  border-radius: 16rpx;
  background: transparent;
  color: #5f6673;
  font-size: 28rpx;
}
.ghost::after {
  border: none;
}
</style>
