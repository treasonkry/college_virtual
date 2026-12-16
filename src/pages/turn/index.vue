<template>
  <view class="page">
    <!--
      回合头与六维常驻：放在阶段分支之外，两个阶段都能看到。
      一是玩家在选选项时也需要知道自己的状态；
      二是 StatBar 靠「前后两帧对比」触发浮动数字，只挂在 action 阶段的话，
      选项带来的属性变化（发生在 option 阶段）永远闪不出来。
      条件必须带上 store.state：否则 idle（H5 直接打开本页 / HMR 后 store 被重置）
      会渲染出「第 / 16 回合」这种空值。ended 阶段也不显示。
    -->
    <template v-if="store.state && store.phase !== 'ended'">
      <view class="head">
        <view class="head-turn">第 {{ store.state.turn }} / 16 回合</view>
        <view class="head-label">{{ store.turnLabel }}</view>
      </view>

      <StatBar :stats="store.pack?.stats ?? []" :values="store.state.stats" />
    </template>

    <!-- 阶段一：选行动 -->
    <view v-if="store.phase === 'action'">
      <!-- 精力四档可见化：玩家要能预期「再点一下会不会掉档」 -->
      <EnergyGauge v-if="energyDef" :value="store.state?.stats.energy ?? 0" :max="energyDef.max" />

      <!-- 金钱与精力并列：这两条是四年里最真实的两个约束 -->
      <MoneyGauge :value="store.state?.stats.money ?? 0" :allowance="allowance" />

      <ActionPanel :actions="store.actions" :picked="picked" @toggle="toggle" />

      <button class="primary" @click="confirm">
        {{ picked.length === 0 ? '直接结束本学期' : '确认这回合' }}
      </button>

      <!--
        「结束本学期」始终可见（ADR 0011）：选了主线之后，玩家仍可能想改主意。
        它是独立入口而不是藏在按钮文案里 —— 藏在文案里等于「只有没选东西时才能跳过」。
      -->
      <button v-if="picked.length > 0" class="ghost" @click="skipTurn">结束本学期，不做任何安排</button>

      <!--
        允许 0 个行动（ADR 0009）：runTurn 本来就允许空数组，之前是页面把这扇门关上了。
        代价必须说清楚，否则玩家会以为是「免费跳过」——精力省下来了，但属性一点没涨，
        固定支出照扣。
      -->
      <view v-if="picked.length === 0" class="skip-hint">
        不选任何安排：精力省下来，属性不会涨，固定支出照扣。事件照常发生。
      </view>
      <view v-if="store.error" class="error">{{ store.error }}</view>
    </view>

    <!-- 阶段二：读事件、做选择 -->
    <view v-else-if="store.phase === 'option'">
      <EventCard
        :turn="store.state?.turn ?? 0"
        :turn-label="store.turnLabel"
        :title="store.currentEvent?.title ?? ''"
        :description="store.currentEvent?.description ?? ''"
        :total="store.eventTotal"
        :step="store.eventStep"
      />

      <!--
        行动结算必须可见：检定成败、成功率都算玩家付出精力换来的信息。
        只在本回合第一个事件上显示：结算属于「这一回合的行动」，不属于某个具体事件，
        翻到第二个事件后还挂着会让玩家以为它是第二个事件的后果（节点回合必现）。
      -->
      <view v-if="store.lines.length && store.answered === 0" class="results">
        <view v-for="(line, i) in store.lines" :key="i" class="result-line">{{ line }}</view>
      </view>

      <view class="list">
        <view
          v-for="o in visibleOptions"
          :key="o.index"
          class="card option"
          :class="{ picked: store.chosenOption === o.index, dim: store.chosenOption !== null && store.chosenOption !== o.index }"
          @click="store.chooseOption(o.index)"
        >
          <view class="option-text">{{ o.text }}</view>
          <!--
            只保留「需要：xx」——它解释的是「这个选项为什么出现」，属于可见性提示。
            收益倾向（科研 ↑ 精力 ↓）已移除（ADR 0010）：给方向也会被当成推荐，
            玩家会顺着箭头选，而不是按自己的性子选。
          -->
          <view v-if="o.needItem" class="option-tags">
            <text class="tag item">需要：{{ o.needItem }}</text>
          </view>
        </view>
      </view>

      <view v-if="feedback" class="feedback">{{ feedback }}</view>

      <button class="primary" :disabled="store.chosenOption === null" @click="next">
        {{ store.isLastEvent ? '下一回合' : '还有一件事' }}
      </button>
      <view v-if="store.error" class="error">{{ store.error }}</view>
    </view>

    <!--
      兜底：两种可能
      ① ended —— H5 浏览器返回到本页时局面已经结束（store 里还留着结局）
      ② idle  —— 直接打开本页 / 热更新后 store 被重置，根本没有牌局
      两者的动作不同，文案不能共用：「这一届已经走完了」在 ② 里是假话。
    -->
    <view v-else class="ended">
      <view class="ended-title">{{ store.phase === 'ended' ? '这一届已经走完了' : '没有正在进行的这一届' }}</view>
      <button v-if="store.phase === 'ended'" class="primary" @click="toEnding">看结局</button>
      <button class="ghost" @click="toHome">换一届新开局</button>
    </view>

    <!-- 学年小结：跨年时插一屏，把 16 回合切成 4 段 -->
    <YearSummary
      v-if="summaryGrade !== null"
      :grade="summaryGrade"
      :state="store.state"
      :pack="store.pack"
      @close="closeSummary"
    />
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useGameStore } from '../../stores/game'
import { evalCond } from '../../engine/condition'
import { slotOf } from '../../engine/resolve'
import StatBar from '../../components/StatBar.vue'
import EventCard from '../../components/EventCard.vue'
import ActionPanel from '../../components/ActionPanel.vue'
import EnergyGauge from '../../components/EnergyGauge.vue'
import MoneyGauge from '../../components/MoneyGauge.vue'
import YearSummary from '../../components/YearSummary.vue'
import { itemName } from '../../components/display'

const store = useGameStore()
const picked = ref<string[]>([])
/** 正在展示小结的学年（1/2/3）；null 表示不展示 */
const summaryGrade = ref<number | null>(null)

/** 精力上限：优先取配置，配置缺失时退回 100（与 stats.json 默认值一致） */
const energyDef = computed(() => store.pack?.stats.find((s) => s.key === 'energy') ?? null)

/**
 * 本回合的生活费（来自 milestones 的 allowance）。
 * 单独取出来是为了让「家里给钱」这件事在金钱仪表上可见，
 * 玩家才知道余额不是凭空在涨。
 */
const allowance = computed(() => {
  const turn = store.state?.turn
  if (typeof turn !== 'number') return 0
  return store.pack?.milestones.find((m) => m.turn === turn)?.allowance ?? 0
})

/**
 * 只展示「当前真的能选」的选项。
 * 两类不可见：没带对应行李（requireItem）、状态不满足（condition）。
 * 都直接隐藏而不是置灰：一是 resolveOption 会抛错（点了就崩），
 * 二是显灰会剧透「有一件你没带的东西」或「有一条路你还走不到」。
 * 保留原下标，chooseOption 需要的是 event.options 里的位置。
 */
const visibleOptions = computed(() => {
  const event = store.currentEvent
  const state = store.state
  if (!event || !state) return []
  const owned = state.items ?? []
  const items = store.pack?.items ?? []
  return event.options
    .map((o, index) => ({
      text: o.text,
      index,
      requireItem: o.requireItem,
      condition: o.condition,
      // 走到这里说明玩家已经持有该行李，显示它是在解释「这个选项为什么出现」。
      // 不再算收益倾向标签（ADR 0010）：给方向也会被当成推荐。
      needItem: o.requireItem ? itemName(o.requireItem, items) : '',
    }))
    .filter((o) => !o.requireItem || owned.includes(o.requireItem))
    .filter((o) => !o.condition || evalCond(o.condition, state))
})

const feedback = computed(() => {
  const event = store.currentEvent
  if (!event || store.chosenOption === null) return ''
  return event.options[store.chosenOption]?.feedback ?? ''
})

/**
 * 选中/取消。分层规则（ADR 0011）：同一槽位只能选 1 个，点同组另一个就替换掉原来的。
 * 这样玩家点「考研」后再点「敲代码」，会看到考研被取消，而不是出现两个都勾上的错觉。
 */
function toggle(id: string) {
  const index = picked.value.indexOf(id)
  if (index >= 0) {
    picked.value.splice(index, 1)
    return
  }
  const action = store.actions.find((a) => a.id === id)
  if (!action) return
  const slot = slotOf(action)
  // 先移掉同槽位已有的选择，再放入新的
  const sameSlot = picked.value.find((pid) => {
    const other = store.actions.find((a) => a.id === pid)
    return other ? slotOf(other) === slot : false
  })
  if (sameSlot) picked.value.splice(picked.value.indexOf(sameSlot), 1)
  if (picked.value.length >= (store.state?.ap ?? 2)) return
  picked.value.push(id)
}

function confirm() {
  // 允许空数组：不选任何安排也是一个合法的选择（省精力但不涨属性）。
  // 引擎的 runTurn 只校验「不超过 ap」，0 个是允许的，不需要在这里拦。
  store.playTurn([...picked.value])
  picked.value = []
}

/** 结束本学期：清空已选、按 0 个行动推进。与「什么都不选直接确认」等价。 */
function skipTurn() {
  picked.value = []
  store.playTurn([])
}

/** 学年从 milestones 表读，不靠 turn/4 硬算 —— 16 回合结构若调整，这里自动跟上 */
function gradeOf(turn: number): number {
  return store.pack?.milestones.find((m) => m.turn === turn)?.grade ?? 0
}

function next() {
  const before = store.state?.turn ?? 0
  // 节点回合有两个事件：nextStep 自己判断是翻页还是推进回合
  store.nextStep()
  if (store.phase === 'ended') {
    toEnding()
    return
  }
  const after = store.state?.turn ?? 0
  // 只有真的推进了回合、且跨了学年，才插小结
  if (after > before) {
    const from = gradeOf(before)
    const to = gradeOf(after)
    if (to > from && from >= 1 && from <= 3) summaryGrade.value = from
  }
}

function closeSummary() {
  summaryGrade.value = null
}

function toEnding() {
  uni.redirectTo({ url: '/pages/ending/index' })
}

function toHome() {
  store.reset()
  uni.redirectTo({ url: '/pages/cover/index' })
}

// 页面被重新挂载时局面可能已经结束（H5 返回、或续玩一份走完的存档），直接送去结局页
onMounted(() => {
  if (store.phase === 'ended') toEnding()
})
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 40rpx 40rpx 64rpx;
  box-sizing: border-box;
  background: #f5f6f8;
}
.head {
  display: flex;
  align-items: baseline;
  margin-bottom: 24rpx;
}
.head-turn {
  font-size: 40rpx;
  font-weight: 700;
  color: #1f2329;
  margin-right: 16rpx;
}
.head-label {
  font-size: 28rpx;
  color: #8a8f99;
}
.list {
  margin-bottom: 32rpx;
}
.card {
  background: #ffffff;
  border-radius: 16rpx;
  padding: 24rpx;
  margin-bottom: 16rpx;
  border: 2rpx solid transparent;
}
.card.picked {
  border-color: #1f2329;
}
.option-text {
  font-size: 28rpx;
  line-height: 1.6;
  color: #1f2329;
}
.option.dim {
  opacity: 0.45;
}
.option-tags {
  display: flex;
  flex-wrap: wrap;
  margin-top: 12rpx;
}
.tag {
  font-size: 20rpx;
  line-height: 1.6;
  border-radius: 8rpx;
  padding: 2rpx 10rpx;
  margin: 0 10rpx 6rpx 0;
}
.tag.up {
  color: #1a7f37;
  background: #eaf5ee;
}
.tag.down {
  color: #b25a00;
  background: #fdf3e7;
}
.tag.item {
  color: #5f6673;
  background: #eef0f4;
}
.feedback {
  font-size: 26rpx;
  color: #5f6673;
  background: #eef0f4;
  border-radius: 12rpx;
  padding: 20rpx 24rpx;
  margin-bottom: 24rpx;
}
.results {
  background: #ffffff;
  border-left: 6rpx solid #1f2329;
  border-radius: 12rpx;
  padding: 20rpx 24rpx;
  margin-bottom: 24rpx;
}
.result-line {
  font-size: 26rpx;
  line-height: 1.8;
  color: #1f2329;
}
.ended {
  padding-top: 160rpx;
}
.ended-title {
  font-size: 34rpx;
  font-weight: 700;
  color: #1f2329;
  margin-bottom: 48rpx;
  text-align: center;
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
.error {
  margin-top: 20rpx;
  font-size: 26rpx;
  color: #d93025;
}
.skip-hint {
  margin-top: 16rpx;
  font-size: 24rpx;
  line-height: 1.7;
  color: #8a8f99;
}
</style>
