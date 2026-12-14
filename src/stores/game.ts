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
  availableActions as pickAvailableActions,
  createInitialState,
  endTurn,
  energyMultiplier,
  resolveOption,
  runTurn,
} from '../engine/resolve'
import { judgeEnding } from '../engine/endings'
import { loadPack } from '../registry/load'
import { clearState, loadState, saveState } from '../platform/storage'

/** idle=还没开局 action=在选行动 option=在选事件选项 ended=已出结局 */
export type GamePhase = 'idle' | 'action' | 'option' | 'ended'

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
   * 直到 nextStep 把回合推进、队列清空 —— 否则 phase 会瞬间跳回「选行动」。
   */
  const currentEvent = computed<EventConfig | null>(() => {
    const list = currentEvents.value
    if (list.length === 0) return null
    return list[Math.min(answered.value, list.length - 1)] ?? null
  })
  /** 本回合事件总数与当前序号，页面用来显示「1/2」 */
  const eventTotal = computed(() => currentEvents.value.length)
  const eventStep = computed(() => Math.min(answered.value + 1, currentEvents.value.length || 1))
  const isLastEvent = computed(() => answered.value >= currentEvents.value.length - 1)

  const phase = computed<GamePhase>(() => {
    if (!state.value) return 'idle'
    if (ending.value) return 'ended'
    if (currentEvents.value.length > 0) return 'option'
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
   * 开新局。
   * @param items 打包页选中的行李 id；不传即空手开局
   */
  function start(seed: string, major = 'cs', items: string[] = []): boolean {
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
   * 本回合的「下一步」：队列里还有事件就翻到下一个，否则推进回合。
   * 页面只调这一个，避免「答完最后一个但还没推进」这种中间态被误判。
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
      // 走完 16 回合（endTurn 后 turn 变成 17）就判结局，同时清档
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
    eventTotal,
    eventStep,
    isLastEvent,
    chosenOption,
    ending,
    lines,
    error,
    phase,
    actions,
    turnLabel,
    multiplier,
    start,
    resume,
    playTurn,
    chooseOption,
    nextStep,
    reset,
  }
})
