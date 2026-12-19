<template>
  <view class="page">
    <!--
      回合头与六维常驻：放在阶段分支之外，两个阶段都能看到。
      一是玩家在选选项时也需要知道自己的状态；
      二是 StatBar 靠「前后两帧对比」触发浮动数字，只挂在 action 阶段的话，
      选项带来的属性变化（发生在 option 阶段）永远闪不出来。
      条件必须带上 store.state：否则 idle（H5 直接打开本页 / HMR 后 store 被重置）
      会渲染出「第 / 15 回合」这种空值。ended 阶段也不显示。
    -->
    <template v-if="store.state && store.phase !== 'ended'">
      <view class="head">
        <view class="head-text">
          <!--
            回合总数读配置而不是写死：ADR 0019 把 16 改成 15，
            写死会让玩家看到「第 15 / 16 回合」然后游戏就结束了，以为少了东西。
          -->
          <view class="head-turn">第 {{ store.state.turn }} / {{ totalTurns }} 回合</view>
          <view class="head-label">{{ store.turnLabel }}</view>
        </view>
        <!-- 活动阶段的小主角：精力状态是处境描述，不是收益预告 -->
        <Protagonist v-if="store.phase === 'action'" class="head-hero" :mood="energyMood" size="sm" />
      </view>

      <StatBar :stats="store.pack?.stats ?? []" :values="store.state.stats" />
    </template>

    <!--
      阶段一：读事件、做选择（ADR 0012/0013）
      先让玩家看到「这学期发生了什么」，再让他安排「这学期投入什么」。
      事件以弹层呈现：弹层遮罩不透明，避免玩家提前看到背后的活动列表。
      key 用事件 id：抽到下一件时组件重建，进场动画才会重新播一次。
    -->
    <view v-if="store.phase === 'option'">
      <EventModal
        :key="store.currentEvent?.id ?? 'none'"
        :turn="store.state?.turn ?? 0"
        :turn-label="store.turnLabel"
        :title="store.currentEvent?.title ?? ''"
        :description="store.currentEvent?.description ?? ''"
        :options="visibleOptions"
        :chosen="store.chosenOption"
        :feedback="feedback"
        :mood="eventMood"
        :glossary="store.pack?.glossary ?? {}"
        @choose="choose"
        @next="next"
      />
    </view>

    <!--
      阶段二：安排这学期的活动（ADR 0012 / 0014 / 0015）
      活动不限个数，只受精力约束；每点一次弹窗确认、立刻结算、界面刷新。
      状态合并成一张卡，主按钮固定在底部 —— 两者都是为了把竖向空间留给活动网格。
    -->
    <view v-else-if="store.phase === 'action'" class="action-stage">
      <StatusCard
        v-if="energyDef"
        :value="store.state?.stats.energy ?? 0"
        :max="energyDef.max"
        :money="store.state?.stats.money ?? 0"
        :allowance="allowance"
      />

      <ActionPanel
        :actions="store.actions"
        :picked="store.turnActivities"
        :energy="store.state?.stats.energy ?? 0"
        :glossary="store.pack?.glossary ?? {}"
        @toggle="onPickAction"
      />

      <view v-if="store.error" class="error">{{ store.error }}</view>

      <!-- 固定底部：卡片数量变化时按钮位置不变，玩家不用滚到底才能结束学期 -->
      <view class="action-bar">
        <button class="primary" @click="finish">结束本学期</button>
      </view>
    </view>

    <!--
      假期阶段（ADR 0018）：假期没有活动可安排，事件答完只弹一张「过去了」的卡片。
      这一支必须放在 ended 兜底之前，否则假期会被当成「没有正在进行的这一届」。
    -->
    <VacationEnd
      v-else-if="store.phase === 'vacationEnd'"
      :label="store.turnLabel"
      :moments="vacationMoments"
      :next-label="nextTurnLabel"
      @close="finishVacation"
    />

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

    <!-- 学年小结：跨年时插一屏，把 15 回合切成 4 段 -->
    <YearSummary
      v-if="summaryGrade !== null"
      :grade="summaryGrade"
      :state="store.state"
      :pack="store.pack"
      @close="closeSummary"
    />

    <!--
      回合开场提示（ADR 0016）：盖在整屏之上，约 1.3 秒后自动淡出。
      用 z-index 盖住而不是改 phase 分支 —— 若把它做成 phase 的一个分支，
      开场期间事件/活动/兜底三个分支都不匹配，会掉进「这一届已经走完了」的假话。
    -->
    <TurnIntro
      v-if="introVisible"
      :label="store.turnLabel"
      :turn="store.state?.turn ?? 0"
      :total="totalTurns"
      @done="introVisible = false"
    />

    <!--
      毕业典礼（ADR 0019）：盖在整屏之上，z-index 50（高于 TurnIntro 的 40）。
      用 z-index 盖住而不是加 phase 分支 —— phase === 'ended' 时页面已经在渲染兜底页，
      做成分支要先改 phase 枚举、还要处理与兜底页的互斥。
    -->
    <GraduationCeremony v-if="ceremonyVisible" @close="toEnding" />

    <!--
      活动确认弹层（替代原生 uni.showModal）。
      只显示「要付出的部分」：正数金钱属于收益，按 ADR 0010 不在选前展示，
      与 ActionPanel 的 costText 口径保持一致。
    -->
    <ConfirmDialog
      v-if="pendingAction"
      eyebrow="活动确认"
      :title="pendingActionTitle"
      confirm-text="参加"
      cancel-text="算了"
      @cancel="cancelAction"
      @confirm="confirmAction"
    >
      <view class="confirm-label">这次要付出</view>
      <view v-if="pendingCosts.length" class="confirm-chips">
        <view v-for="c in pendingCosts" :key="c.name" class="cost-chip">
          <text class="chip-name">{{ c.name }}</text>
          <text class="chip-num">{{ c.value }}</text>
        </view>
      </view>
      <view class="confirm-hint">参加后立刻结算，这学期不能再参加同一项。</view>
    </ConfirmDialog>

    <!-- 结束本学期确认：展示已参加活动、结算记录与下一站，替代原生 uni.showModal -->
    <ConfirmDialog
      v-if="finishConfirmVisible"
      eyebrow="学期总结"
      title="这学期的安排"
      confirm-text="结束本学期"
      cancel-text="再看看"
      @cancel="cancelFinish"
      @confirm="confirmFinish"
    >
      <view class="confirm-section-name first">活动</view>
      <view v-if="finishActivityNames.length" class="confirm-chips">
        <view v-for="(name, i) in finishActivityNames" :key="i" class="activity-chip">{{ name }}</view>
      </view>
      <view v-else class="confirm-empty">这学期没有安排活动</view>

      <view v-if="store.lines.length">
        <view class="confirm-section-name">结算记录</view>
        <view v-for="(line, i) in store.lines" :key="i" class="confirm-line">{{ line }}</view>
      </view>

      <view class="confirm-next">确认后{{ nextTurnLabel }}</view>
    </ConfirmDialog>
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useGameStore } from '../../stores/game'
import { evalCond } from '../../engine/condition'
import StatBar from '../../components/StatBar.vue'
import EventModal from '../../components/EventModal.vue'
import ActionPanel from '../../components/ActionPanel.vue'
import StatusCard from '../../components/StatusCard.vue'
import TurnIntro from '../../components/TurnIntro.vue'
import VacationEnd from '../../components/VacationEnd.vue'
import GraduationCeremony from '../../components/GraduationCeremony.vue'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import YearSummary from '../../components/YearSummary.vue'
import Protagonist from '../../components/Protagonist.vue'
import { itemName, localize, moodFromStats } from '../../components/display'
import type { Mood } from '../../components/display'
import type { ActionConfig, StatKey } from '../../engine/types'

const store = useGameStore()
/** 正在展示小结的学年（1/2/3）；null 表示不展示 */
const summaryGrade = ref<number | null>(null)

/** 回合开场提示是否在播（ADR 0016） */
const introVisible = ref(false)
/** 有开场提示被学年小结挡住了，等小结关掉再播 */
const introPending = ref(false)

/** 毕业典礼是否在播（ADR 0019）。本轮只做描述，不带选项 */
const ceremonyVisible = ref(false)

/** 正在等待确认的活动；非空时渲染活动确认弹层（替代原生 showModal） */
const pendingAction = ref<ActionConfig | null>(null)
/** 结束本学期确认弹层开关 */
const finishConfirmVisible = ref(false)

/**
 * 本回合答过的事件标题（ADR 0018）。
 *
 * 为什么要在页面自己记：`advanceEvent()` 抽不到下一件时会调 `clearEvents()` 把队列清空，
 * 等 `phase` 落到 `vacationEnd` 时 `store.currentEvents` 已经空了，
 * 假期结束卡片就拿不到「这个假期里发生了什么」。
 */
const turnEventTitles = ref<string[]>([])

/** 假期结束卡片要列的事件标题 */
const vacationMoments = computed(() => turnEventTitles.value)

/** 假期结束卡片的按钮文案：用下一回合的名字，比「继续」更有推进感 */
const nextTurnLabel = computed(() => {
  const turn = store.state?.turn
  const milestones = store.pack?.milestones ?? []
  if (typeof turn !== 'number') return '继续'
  const next = milestones.find((m) => m.turn === turn + 1)
  return next ? `进入${next.label}` : '毕业'
})

/**
 * 播开场提示。
 *
 * 跨年时学年小结先弹，两层全屏遮罩叠在一起会互相遮挡（YearSummary z-index 10、
 * TurnIntro 40），所以小结开着的时候只记一个 pending，等它关掉再播。
 */
function playIntro() {
  if (summaryGrade.value !== null) {
    introPending.value = true
    return
  }
  introVisible.value = true
}

/** 精力上限：优先取配置，配置缺失时退回 100（与 stats.json 默认值一致） */
const energyDef = computed(() => store.pack?.stats.find((s) => s.key === 'energy') ?? null)

/** 回合总数。读配置而不是写死，ADR 0019 把 16 改成 15 后这里自动跟上 */
const totalTurns = computed(() => store.pack?.milestones.length ?? 15)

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
 * 选选项前的属性快照。
 *
 * 为什么在页面这里截：chooseOption 会立刻改写 state.stats，
 * 等 watch 回调时已经拿不到「选之前」的值了。表情必须按真正落地的变化判断，
 * 不能用配置里的 effects —— 倍率、上限、欠债惩罚都会改写实际结果。
 */
const beforeStats = ref<Partial<Record<StatKey, number>> | null>(null)

function choose(index: number) {
  if (store.state) beforeStats.value = { ...store.state.stats }
  store.chooseOption(index)
}

/**
 * 记下本回合答过的事件标题（ADR 0018）。
 * 在 `next()` 里推进之前记，因为 `advanceEvent()` 可能在这次调用里清空队列。
 */
function recordTitle() {
  const event = store.currentEvent
  if (!event) return
  if (turnEventTitles.value.includes(event.title)) return
  turnEventTitles.value = [...turnEventTitles.value, event.title]
}

/** 事件里的主角表情：选之前待机，选完按结算方向换一次 */
const eventMood = computed<Mood>(() => {
  if (store.chosenOption === null) return 'idle'
  return moodFromStats(beforeStats.value, store.state?.stats)
})

/**
 * 活动阶段的主角表情：疲惫（<40%）与透支（<20%）时低落。
 * 这是处境描述，玩家自己会判断要不要继续熬，与 ADR 0010 不冲突。
 */
const energyMood = computed<Mood>(() => {
  const max = energyDef.value?.max ?? 100
  const energy = store.state?.stats.energy ?? 0
  const ratio = max > 0 ? energy / max : 0
  return ratio < 0.4 ? 'down' : 'idle'
})

/** 行动 id → 名称，用于确认弹层与结束时汇总 */
function nameOf(id: string): string {
  return store.pack?.actions.find((a) => a.id === id)?.name ?? id
}

/** 活动确认弹层的标题（经专业术语替换，与活动卡片显示一致） */
const pendingActionTitle = computed(() =>
  pendingAction.value ? localize(pendingAction.value.name, store.pack?.glossary ?? {}) : ''
)

/** 活动确认弹层的代价条目：只显示要付出的部分（ADR 0010） */
const pendingCosts = computed<{ name: string; value: string }[]>(() => {
  const a = pendingAction.value
  if (!a) return []
  const out = [{ name: '精力', value: a.energy === 0 ? '不变' : String(a.energy) }]
  // 正数金钱属于收益，按 ADR 0010 不在选前展示（与 ActionPanel.costText 一致）
  if (typeof a.money === 'number' && a.money < 0) out.push({ name: '金钱', value: String(a.money) })
  return out
})

/** 结束确认弹层里的活动名称（按参加顺序，经专业术语替换） */
const finishActivityNames = computed(() =>
  store.turnActivities.map((id) => localize(nameOf(id), store.pack?.glossary ?? {}))
)

/**
 * 点一个活动：打开自定义确认弹层，确认后才结算。
 *
 * ADR 0014 之后没有主线分支了 —— 所有行动都走同一条确认流程。
 * 为什么必须确认：活动不限个数，误触会连扣精力且**不可撤销**。
 */
function onPickAction(id: string) {
  const action = store.pack?.actions.find((a) => a.id === id)
  if (!action) return

  // 已经参加过的直接拒绝，不要先弹确认再报错 ——
  // 玩家点了「参加」却什么都没发生，比一开始就拦住更让人困惑。
  if (store.turnActivities.includes(id)) {
    uni.showToast({ title: `这学期已经参加过「${action.name}」了`, icon: 'none' })
    return
  }

  pendingAction.value = action
}

/** 取消/关闭活动确认弹层，不产生任何副作用 */
function cancelAction() {
  pendingAction.value = null
}

/**
 * 确认参加活动：先关弹层，再立刻结算。
 * 精力不够 / 未解锁等失败原因仍然 toast 提示。
 */
function confirmAction() {
  const action = pendingAction.value
  pendingAction.value = null
  if (!action) return
  const ok = store.applyActivity(action.id)
  if (!ok && store.error) {
    // 精力不够 / 未解锁：把原因直接告诉玩家，而不是让他猜为什么点了没反应
    uni.showToast({ title: store.error, icon: 'none' })
  }
}

/** 结束本学期：打开自定义确认弹层（列出活动与结算记录），确认后才推进 */
function finish() {
  finishConfirmVisible.value = true
}

/** 取消结束确认，不推进回合 */
function cancelFinish() {
  finishConfirmVisible.value = false
}

/** 确认结束本学期：推进回合并处理后事（结局 / 毕业典礼 / 下一回合事件与开场提示） */
function confirmFinish() {
  finishConfirmVisible.value = false
  const before = store.state?.turn ?? 0
  store.finishTurn()
  if (store.phase === 'ended') {
    finishGame()
    return
  }
  afterAdvance(before)
}

/**
 * 结局已判出时的收尾（ADR 0019）：先看毕业典礼，再进结局页。
 *
 * 为什么不在结局页做：结局页是「结果」，典礼是「过程」。
 * 放在这里，玩家点完「走出校门」才看到「保研直博」这类判定，顺序才是对的。
 *
 * 异常结局（熬到住院 / 账户见底）同样播 —— 现实中身体垮了也还是会有毕业典礼，
 * 而且这些结局都是走到最后一回合才判的，跳过典礼反而突兀。
 */
function finishGame() {
  ceremonyVisible.value = true
}

/**
 * 回合推进后的收尾（ADR 0018 抽出）。
 *
 * 学期结束（`finish`）与假期结束（`finishVacation`）都要做这三件事：
 * 判跨年 → 播学年小结 → 抽下一回合第一件事件 + 播开场提示。
 * 抽出来避免两处各写一遍 —— 复制之后漏掉「playIntro」就会出现「假期结束后没有开场提示」。
 */
function afterAdvance(before: number) {
  const after = store.state?.turn ?? 0
  if (after > before) {
    const from = gradeOf(before)
    const to = gradeOf(after)
    if (to > from && from >= 1 && from <= 3) summaryGrade.value = from
  }
  // 新回合：清掉上一回合的事件记录，抽第一件事件，播开场提示
  turnEventTitles.value = []
  store.drawTurn()
  playIntro()
}

/** 学年从 milestones 表读，不靠 turn/4 硬算 —— 回合结构若调整，这里自动跟上 */
function gradeOf(turn: number): number {
  return store.pack?.milestones.find((m) => m.turn === turn)?.grade ?? 0
}

/**
 * 事件阶段的「继续」（ADR 0016）。
 *
 * 这里**不再推进回合**，也不再预知还有几件：答完就掷骰，
 * 抽到就换下一件，抽不到就进入活动阶段或假期结束（由 `advanceEvent` 内部切 phase）。
 */
function next() {
  recordTitle()
  store.advanceEvent()
}

/**
 * 假期结束（ADR 0018）：推进回合。假期没有活动可汇总，点一下就走。
 * 与学期末的 `finish()` 区别：不弹确认 —— 没有可撤销的东西，多一次点击只是拖慢节奏。
 */
function finishVacation() {
  const before = store.state?.turn ?? 0
  store.finishVacation()
  if (store.phase === 'ended') {
    finishGame()
    return
  }
  afterAdvance(before)
}

function closeSummary() {
  summaryGrade.value = null
  // 被小结挡住的出场提示，现在补播
  if (introPending.value) {
    introPending.value = false
    playIntro()
  }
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
  if (store.phase === 'ended') {
    toEnding()
    return
  }
  // 新流程第一步：进回合先抽第一件事件（ADR 0012 / 0016）。幂等，重复挂载不会重复抽。
  if (store.state) {
    store.drawTurn()
    playIntro()
  }
})
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 40rpx 40rpx 64rpx;
  box-sizing: border-box;
  background-color: var(--paper);
  background-image: radial-gradient(rgba(42, 36, 28, 0.08) 1.2rpx, transparent 1.4rpx);
  background-size: 18rpx 18rpx;
}
/*
  活动阶段的容器要额外留出底部操作条的高度，否则最后一行卡片会被固定条压住。
  96rpx（按钮）+ 32rpx（上下 padding）+ 32rpx（安全区余量）≈ 160rpx，
  再叠 .page 自身的 64rpx 下边距，取 200rpx 留一点余量。
*/
.action-stage {
  padding-bottom: 200rpx;
}
/*
  固定底部操作条。用 fixed 而不是 sticky：
  sticky 需要父容器有确定高度，而 .page 是 min-height，滚动容器在小程序里也不可靠。
*/
.action-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 16rpx 40rpx calc(16rpx + env(safe-area-inset-bottom));
  background: var(--paper);
  border-top: 4rpx solid var(--ink);
  z-index: 10;
}
/* Android 壳（Capacitor）边缘到边缘时的安全区，仅 H5 产物生效（ADR 0021） */
/* #ifdef H5 */
.action-bar {
  padding-bottom: calc(16rpx + max(env(safe-area-inset-bottom), var(--safe-area-inset-bottom, 0px)));
}
/* #endif */
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 24rpx;
  padding: 12rpx 20rpx;
  background: var(--stamp);
  border: var(--line);
  box-shadow: var(--shadow);
  transform: rotate(-1deg);
}
.head-text {
  min-width: 0;
}
/* 小主角站在丝带右侧，只在活动阶段出现；负边距让脑袋探出丝带一点 */
.head-hero {
  margin-top: -28rpx;
  margin-bottom: -20rpx;
  margin-right: -8rpx;
}
.head-turn {
  font-size: 40rpx;
  font-weight: 700;
  color: var(--card);
  margin-right: 16rpx;
}
.head-label {
  font-size: 28rpx;
  color: var(--card);
}
.ended {
  padding-top: 160rpx;
}
.ended-title {
  font-size: 34rpx;
  font-weight: 700;
  color: var(--ink);
  margin-bottom: 48rpx;
  text-align: center;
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
.primary[disabled] {
  background: #e6dcc8;
  color: var(--faint);
  border-color: var(--faint);
  box-shadow: none;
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
.error {
  margin-top: 20rpx;
  font-size: 26rpx;
  color: var(--stamp);
}
/* 确认弹层的正文内容（插槽由页面提供，样式也放页面侧） */
.confirm-label {
  font-size: 22rpx;
  letter-spacing: 2rpx;
  color: var(--muted);
  margin-bottom: 12rpx;
}
.confirm-chips {
  display: flex;
  flex-wrap: wrap;
}
.cost-chip,
.activity-chip {
  display: flex;
  align-items: center;
  margin: 0 16rpx 12rpx 0;
  padding: 6rpx 14rpx;
  background: var(--paper);
  border: 3rpx solid var(--ink);
  border-radius: 4rpx;
}
.chip-name {
  font-size: 22rpx;
  color: var(--muted);
  margin-right: 10rpx;
}
.chip-num {
  font-size: 26rpx;
  font-weight: 700;
  color: var(--stamp);
}
.activity-chip {
  font-size: 24rpx;
  font-weight: 700;
  line-height: 1.5;
  color: var(--ink);
}
.confirm-hint {
  margin-top: 12rpx;
  font-size: 24rpx;
  line-height: 1.7;
  color: var(--muted);
}
.confirm-section-name {
  display: inline-block;
  font-size: 24rpx;
  font-weight: 700;
  letter-spacing: 2rpx;
  color: var(--ink);
  margin: 24rpx 0 12rpx;
  padding: 0 4rpx;
  background-image: linear-gradient(var(--ginkgo), var(--ginkgo));
  background-size: 100% 10rpx;
  background-position: 0 88%;
  background-repeat: no-repeat;
}
.confirm-section-name.first {
  margin-top: 0;
}
.confirm-empty {
  padding: 18rpx 20rpx;
  font-size: 26rpx;
  color: var(--faint);
  border: 3rpx dashed rgba(42, 36, 28, 0.28);
  border-radius: 6rpx;
  text-align: center;
}
.confirm-line {
  margin-bottom: 10rpx;
  padding: 8rpx 14rpx;
  font-size: 26rpx;
  line-height: 1.6;
  color: var(--ink);
  background: var(--paper);
  border-left: 8rpx solid var(--stamp);
}
.confirm-next {
  margin-top: 24rpx;
  font-size: 24rpx;
  color: var(--muted);
}
</style>
