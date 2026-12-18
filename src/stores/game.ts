/**
 * Pinia store：只持有 GameState 并转发 engine 的纯函数，规则一律不写在这里。
 *
 * 一个回合在页面上的交互顺序：
 *   playTurn(actions)   抽事件 + 结算行动（节点回合会抽到 2 个事件）
 *   chooseOption(index) 选当前事件的选项
 *   nextStep()          还有事件就翻下一页，最后一个答完才恢复精力、扣支出、推进回合
 */
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { ActionConfig, EndingConfig, EventConfig, GameState, RuntimePack } from '../engine/types'
import {
  applyAction,
  availableActions as pickAvailableActions,
  beginTurn,
  createInitialState,
  endTurn,
  energyMultiplier,
  isTermTurn,
  nextEvent,
  resolveOption,
  runTurn,
} from '../engine/resolve'
import { judgeEnding } from '../engine/endings'
import { loadPack } from '../registry/load'
import { clearState, loadState, saveState } from '../platform/storage'

/** idle=还没开局 action=在选行动 option=在选事件选项 vacationEnd=假期事件答完待推进 ended=已出结局 */
export type GamePhase = 'idle' | 'action' | 'option' | 'vacationEnd' | 'ended'

export const useGameStore = defineStore('game', () => {
  const pack = ref<RuntimePack | null>(null)
  const state = ref<GameState | null>(null)
  /** 本回合待处理的事件队列：通常 1 个，节点回合 2 个（gate 事件 + 日常调剂） */
  const currentEvents = ref<EventConfig[]>([])
  /** 队列里已经处理完几个；等于长度就说明本回合的事件都答完了 */
  const answered = ref(0)
  /** 当前事件已选的选项下标；null 表示还没选 */
  const chosenOption = ref<number | null>(null)
  const ending = ref<EndingConfig | null>(null)
  const lines = ref<string[]>([])
  const error = ref('')

  /**
   * 当前正在读的那个事件。答完最后一个后仍然指向它（用于显示最后的反馈），
   * 直到 advanceEvent 决定不再抽新事件、清空队列为止 —— 否则 phase 会瞬间跳回「选行动」。
   */
  const currentEvent = computed<EventConfig | null>(() => {
    const list = currentEvents.value
    if (list.length === 0) return null
    return list[Math.min(answered.value, list.length - 1)] ?? null
  })

  const phase = computed<GamePhase>(() => {
    if (!state.value) return 'idle'
    if (ending.value) return 'ended'
    if (currentEvents.value.length > 0) return 'option'
    // 假期：事件答完不安排活动，直接进「这个假期过去了」卡片（ADR 0018）
    if (pack.value && !isTermTurn(state.value, pack.value)) return 'vacationEnd'
    return 'action'
  })

  /** 当前可选行动（按解锁回合与解锁条件过滤） */
  const actions = computed<ActionConfig[]>(() =>
    pack.value && state.value ? pickAvailableActions(state.value, pack.value) : []
  )

  /** 当前回合在里程碑表里的名字，如「大二上学期」 */
  const turnLabel = computed(() => {
    if (!state.value || !pack.value) return ''
    return pack.value.milestones.find((m) => m.turn === state.value?.turn)?.label ?? ''
  })

  /** 精力档位倍率；页面必须显示它，不可见的系统等于不存在（ADR 0003 #2） */
  const multiplier = computed(() => (state.value ? energyMultiplier(state.value.stats.energy) : 1))

  function reset() {
    pack.value = null
    state.value = null
    currentEvents.value = []
    answered.value = 0
    chosenOption.value = null
    ending.value = null
    lines.value = []
    error.value = ''
  }

  /**
   * 开新局。major 必须是 majors/<id>/ 的目录名，由封面选中后传进来。
   * @param items 打包页选中的行李 id；不传即空手开局
   */
  function start(seed: string, major: string, items: string[] = []): boolean {
    reset()
    const loaded = loadPack(major)
    if (!loaded) {
      error.value = `专业包 ${major} 加载失败，先跑 npm run validate 看内容有没有问题`
      return false
    }
    // 专业包加载成功才清档：加载失败不该连带删掉上一局存档
    clearState()
    pack.value = loaded
    state.value = createInitialState(seed, loaded, items)
    return true
  }

  /**
   * 续玩上一局。存档损坏 / 版本不符 / 专业包缺失都返回 false，
   * 由封面页降级为「开新局」，不在这里抛错。
   */
  function resume(): boolean {
    reset()
    const saved = loadState()
    if (!saved) return false
    const loaded = loadPack(saved.major)
    if (!loaded) {
      error.value = `存档里的专业包 ${saved.major} 加载失败，已降级为开新局`
      return false
    }
    pack.value = loaded
    state.value = saved
    // 存档理论上只停在回合中，兜底处理「存档里已经走完」的情况
    if (saved.turn > loaded.milestones.length) {
      ending.value = judgeEnding(saved, loaded)
    }
    return true
  }

  function playTurn(actionIds: string[]) {
    if (!pack.value || !state.value || currentEvent.value) return
    error.value = ''
    try {
      const result = runTurn(state.value, actionIds, pack.value)
      state.value = result.state
      currentEvents.value = result.events
      answered.value = 0
      lines.value = result.lines
      chosenOption.value = null
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e)
    }
  }

  /* ------------------------------------------------------------------
   * 新流程（ADR 0012）：先抽事件 → 选选项 → 反复参加活动 → 结束本学期
   *
   * 与 playTurn 的区别：行动不再一次性提交，而是每次调用 applyActivity
   * 立刻结算一个，界面能马上看到精力与属性变化。这样「按精力连点」才成立。
   *
   * ADR 0014 之后没有「主线」了：turnActivities 是唯一的活动记录，
   * 原来那条「一回合只能定一个主线」的互斥规则随主线层一起删除。
   * ------------------------------------------------------------------ */

  /** 本回合已参加的活动 id（按顺序），用于递减计数与结束时汇总 */
  const turnActivities = ref<string[]>([])

  /**
   * 抽本回合的**第一件**事件并进入选项阶段。新流程的第一步。
   * 幂等：已经抽过（currentEvents 非空）就不重复抽，避免页面 onMounted 重复调用导致跳事件。
   *
   * ADR 0016 之后这里只抽一件，后续事件由 `advanceEvent()` 在玩家答完之后逐件决定。
   */
  function drawTurn() {
    if (!pack.value || !state.value) return
    if (currentEvents.value.length > 0) return
    error.value = ''
    try {
      const events = beginTurn(state.value, pack.value)
      markFired(events)
      currentEvents.value = events
      answered.value = 0
      chosenOption.value = null
      lines.value = []
      turnActivities.value = []
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e)
    }
  }

  /** 把抽到的事件写进 firedIds：保证「一局只出一次」的事件不会重复抽到 */
  function markFired(events: EventConfig[]) {
    if (!state.value || events.length === 0) return
    const fired = new Set(state.value.firedIds)
    for (const e of events) fired.add(e.id)
    state.value = { ...state.value, firedIds: [...fired] }
  }

  /**
   * 答完当前事件后推进：掷骰决定是否抽下一件（ADR 0016）。
   *
   * 这是「惰性抽取」在页面侧的落点 —— 玩家点「继续」之前，
   * 连代码都不知道本回合还有没有下一件事。
   *
   * @returns true = 抽到了下一件；false = 本回合事件已结束，phase 已切到 action
   */
  function advanceEvent(): boolean {
    if (!pack.value || !state.value) return false
    // 还没选选项就点「继续」属于异常操作，静默忽略（按钮本身也是 disabled 的）
    if (chosenOption.value === null) return false
    error.value = ''
    try {
      const next = nextEvent(state.value, pack.value, currentEvents.value)
      if (!next) {
        clearEvents()
        return false
      }
      markFired([next])
      currentEvents.value = [...currentEvents.value, next]
      answered.value += 1
      chosenOption.value = null
      return true
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e)
      return false
    }
  }

  /**
   * 结算一个活动，立刻写回 state。
   *
   * ADR 0014 之后没有分层：索引恒为本回合已参加的活动数，
   * 同一项一学期只能参加一次。
   *
   * @returns 是否成功（精力不够 / 未解锁 / 重复参加都返回 false，原因写进 error）
   */
  function applyActivity(actionId: string): boolean {
    if (!pack.value || !state.value) return false
    const action = pack.value.actions.find((a) => a.id === actionId)
    if (!action) {
      error.value = `行动 ${actionId} 不存在`
      return false
    }
    error.value = ''
    try {
      // 同一活动一学期只能参加一次。递减机制只负责「参加多个不同活动时收益衰减」，
      // 不负责挡住「把同一个活动连点三次」—— 那既没有叙事意义（同一件事发生三遍），
      // 也会让汇总文案出现「参加社团活动、参加社团活动、参加社团活动」。
      if (turnActivities.value.includes(actionId)) {
        error.value = `这学期已经参加过「${action.name}」了`
        return false
      }
      const index = turnActivities.value.length
      const result = applyAction(state.value, actionId, pack.value, index)
      state.value = result.state
      lines.value = [...lines.value, ...result.lines]
      turnActivities.value = [...turnActivities.value, actionId]
      return true
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e)
      return false
    }
  }

  /**
   * 推进回合的内部实现（ADR 0018 抽出）。
   *
   * `finishTurn`（学期结束）与 `finishVacation`（假期结束）除了入口语义不同，
   * 内部完全一样：endTurn → 清队列 → 判结局 / 存档。抽出来避免复制粘贴 ——
   * 复制之后一旦「清队列」漏掉一个字段，就会出现「假期结束后活动阶段还显示上学期的记录」。
   */
  function advanceTurn() {
    if (!pack.value || !state.value) return
    error.value = ''
    try {
      const next = endTurn(state.value, pack.value)
      state.value = next
      currentEvents.value = []
      answered.value = 0
      chosenOption.value = null
      lines.value = []
      turnActivities.value = []
      if (next.turn > pack.value.milestones.length) {
        ending.value = judgeEnding(next, pack.value)
        clearState()
      } else {
        saveState(next)
      }
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e)
    }
  }

  /**
   * 结束本学期：推进回合。活动已在 applyActivity 里逐个结算过，这里不再重复执行。
   * 页面在调用前会先弹汇总层让玩家确认。
   */
  function finishTurn() {
    advanceTurn()
  }

  /**
   * 结束假期（ADR 0018）：假期没有活动可安排，事件答完点一下「继续」就推进。
   * 不弹汇总 —— 没有活动可汇总，弹一个空面板只会多一次点击。
   */
  function finishVacation() {
    advanceTurn()
  }

  function chooseOption(index: number) {
    if (!pack.value || !state.value || !currentEvent.value || chosenOption.value !== null) return
    error.value = ''
    try {
      state.value = resolveOption(state.value, currentEvent.value, index, pack.value)
      chosenOption.value = index
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e)
    }
  }

  /**
   * 清空本回合的事件队列，进入「安排活动」阶段（ADR 0012）。
   * 与 nextStep 的区别：nextStep 会推进回合，这个只切阶段，让玩家接着安排活动。
   */
  function clearEvents() {
    currentEvents.value = []
    answered.value = 0
    chosenOption.value = null
  }

  /**
   * 本回合的「下一步」：队列里还有事件就翻到下一个，否则推进回合。
   * 页面只调这一个，避免「答完最后一个但还没推进」这种中间态被误判。
   * @deprecated 页面已改用 clearEvents + finishTurn（ADR 0012）；保留给旧路径。
   */
  function nextStep() {
    if (!pack.value || !state.value || chosenOption.value === null) return
    if (answered.value < currentEvents.value.length - 1) {
      answered.value += 1
      chosenOption.value = null
      return
    }
    error.value = ''
    try {
      const next = endTurn(state.value, pack.value)
      state.value = next
      currentEvents.value = []
      answered.value = 0
      chosenOption.value = null
      lines.value = []
      // 走完 15 回合（endTurn 后 turn 变成 16）就判结局，同时清档
      if (next.turn > pack.value.milestones.length) {
        ending.value = judgeEnding(next, pack.value)
        clearState()
      } else {
        // 每回合结束写快照，重开应用能续玩
        saveState(next)
      }
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e)
    }
  }

  return {
    pack,
    state,
    currentEvent,
    currentEvents,
    answered,
    chosenOption,
    ending,
    lines,
    error,
    phase,
    actions,
    turnLabel,
    multiplier,
    /** 新流程（ADR 0012，ADR 0014 后是唯一的活动记录） */
    turnActivities,
    start,
    resume,
    playTurn,
    chooseOption,
    nextStep,
    /** 新流程的动作：抽首件 / 答完再抽 / 结算活动 / 结束学期 */
    drawTurn,
    advanceEvent,
    applyActivity,
    finishTurn,
    finishVacation,
    clearEvents,
    reset,
  }
})
