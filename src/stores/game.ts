/**
 * Pinia store：只持有 GameState 并转发 engine 的纯函数，规则一律不写在这里。
 *
 * 一个回合在页面上的交互顺序：
 *   playTurn(actions)  抽事件 + 结算行动
 *   chooseOption(index) 选事件选项
 *   nextTurn()          恢复精力、扣支出、推进回合；走完 16 回合就判结局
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

/** idle=还没开局 action=在选行动 option=在选事件选项 ended=已出结局 */
export type GamePhase = 'idle' | 'action' | 'option' | 'ended'

export const useGameStore = defineStore('game', () => {
  const pack = ref<RuntimePack | null>(null)
  const state = ref<GameState | null>(null)
  const currentEvent = ref<EventConfig | null>(null)
  /** 本回合已选的选项下标；null 表示还没选 */
  const chosenOption = ref<number | null>(null)
  const ending = ref<EndingConfig | null>(null)
  const lines = ref<string[]>([])
  const error = ref('')

  const phase = computed<GamePhase>(() => {
    if (!state.value) return 'idle'
    if (ending.value) return 'ended'
    if (currentEvent.value) return 'option'
    return 'action'
  })

  /** 当前可选行动（已按解锁回合、解锁条件、M1 的检定限制过滤） */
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
    currentEvent.value = null
    chosenOption.value = null
    ending.value = null
    lines.value = []
    error.value = ''
  }

  function start(seed: string, major = 'cs'): boolean {
    reset()
    const loaded = loadPack(major)
    if (!loaded) {
      error.value = `专业包 ${major} 加载失败，先跑 npm run validate 看内容有没有问题`
      return false
    }
    pack.value = loaded
    state.value = createInitialState(seed, loaded)
    return true
  }

  function playTurn(actionIds: string[]) {
    if (!pack.value || !state.value || currentEvent.value) return
    error.value = ''
    try {
      const result = runTurn(state.value, actionIds, pack.value)
      state.value = result.state
      currentEvent.value = result.event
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

  function nextTurn() {
    if (!pack.value || !state.value || !currentEvent.value) return
    error.value = ''
    try {
      state.value = endTurn(state.value, pack.value)
      currentEvent.value = null
      chosenOption.value = null
      lines.value = []
      // 走完 16 回合（endTurn 后 turn 变成 17）就判结局
      if (state.value.turn > pack.value.milestones.length) {
        ending.value = judgeEnding(state.value, pack.value)
      }
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e)
    }
  }

  return {
    pack,
    state,
    currentEvent,
    chosenOption,
    ending,
    lines,
    error,
    phase,
    actions,
    turnLabel,
    multiplier,
    start,
    playTurn,
    chooseOption,
    nextTurn,
    reset,
  }
})
