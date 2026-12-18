/**
 * 模拟用的「回合内选行动」逻辑 —— `simulate.ts` 与 `validate.ts` 共用这一份。
 *
 * 为什么必须抽成共享模块：这两处原先各写了一份，已经漂移过一次
 * （`validate` 是「按槽位各取一个」的旧版，`simulate` 是「按精力预算连点」的新版）。
 * 新增专业时两处都要改，漏一处就会一边用旧规则、一边用新规则，模拟分布与校验结果对不上。
 *
 * 为什么不再写死行动 id（ADR 0018）：
 * 行动 id 是专业专属的（`coding` / `cs_open_source` 只存在于计算机专业）。
 * 写死之后新增「汉语言文学」时，`planTurn` 找不到那些 id 会**静默跳过**
 * （`available.includes(id)` 为假就 continue），策略退化成「什么都不做」，
 * 而 `validate` 正是用这个分布判断死结局 —— 会误报，且不报任何错。
 *
 * 现在改成「声明想练什么属性」，由 `scoreAction` 去看每个行动的 `effects` 找最匹配的。
 * 任何专业的行动只要 `effects` 写得对，就自动被选中。
 */
import type { ActionConfig, GameState, RuntimePack, StatKey } from '../engine/types'
import { applyAction } from '../engine/resolve'

/**
 * 给一个行动打分：它对 `want` 里各属性的收益加权求和。
 *
 * 排序权重按 `want` 的顺序递减（第一个属性权重 1、第二个 0.5、第三个 0.25），
 * 这样「工程优先、社交其次」这种复合策略也能表达。
 *
 * **三类收益不在 `effects` 里，必须单独处理**（ADR 0018 实测踩过）：
 *
 * 1. **`money` 型**：`parttime` 的 `effects` 是空的，收益在 `money` 字段上。
 * 2. **检定型**：`intern` 有 `check`，成功收益在 `check.onSuccess` 里，`effects` 是空的。
 *    漏掉它会让「实习流」永远拿不到 `intern_offer`，「进大厂」变死结局。
 * 3. **flag 型**：`cs_open_source` 的 `effects.engineering = 7` 但还写 `github_project`。
 *    它的分数虚高会挤掉检定型行动 —— 所以有 `check` 的行动要额外加权，
 *    因为「能不能成」本身就是这类行动的收益。
 */
export function scoreAction(action: ActionConfig, want: StatKey[]): number {
  let score = 0
  want.forEach((key, i) => {
    const weight = 1 / Math.pow(2, i)

    if (key === 'money') {
      // money 型行动：收益在顶层字段，不在 effects 里
      if (typeof action.money === 'number' && action.money > 0) score += weight * action.money
      return
    }

    // 固定收益 + 检定成功收益，两者都要算
    const base = action.effects?.[key] ?? 0
    const onSuccess = action.check?.onSuccess?.[key] ?? 0
    const fromCheck = action.check?.tiers?.reduce((sum, t) => sum + (t.effects?.[key] ?? 0), 0) ?? 0
    const gain = base + onSuccess + fromCheck
    if (gain > 0) score += weight * gain
  })

  // 检定型行动额外加权：它的真实收益是「有机会拿到 flag / 大幅属性」，
  // 不该被一个纯固定收益的行动按数值挤掉。权重取 1.5 —— 够让它进候选，
  // 又不至于压过「工程 +8」这类稳定的高收益行动。
  if (action.check) score *= 1.5

  return score
}

export interface PlanOptions {
  /**
   * 优先点「花钱」的行动（ADR 0018）。
   *
   * 为什么需要它：`want: ['social']` 只能选出「收益在社交上」的行动，
   * 而真正把钱花光的是 `contest`（−200 金钱），它的 `effects` 是工程/科研，
   * 社交策略根本不会去点它 —— 于是余额永远为正，「负债四年」变死结局。
   * 这条开关让「月光流」这类策略能表达「我就是要把钱花掉」。
   */
  spend?: boolean
}

/**
 * 按「想练的属性」挑出本回合要点的行动，按分数降序、精力够就继续点。
 *
 * **`money` 在 `want` 里是特殊的**：它不是「要练的能力」，而是「缺钱时要去挣」。
 * 所以钱类行动一律排在最后 —— 先花（社团要 −100）再借，才会真的走到「连续欠债」；
 * 反过来先借再花，余额永远为正，「负债四年」就变成死结局（ADR 0018 实测踩过）。
 *
 * 两个关键约束（沿用 ADR 0012/0014 的结论）：
 *
 * 1. **`applyAction` 必须保持纯函数**。这里为了让后面的候选看到前面候选的效果
 *    （精力扣减、解锁条件由不成立变成立），会对 `cur` 逐个真实 `applyAction` 试算。
 *    一旦 `applyAction` 加入副作用（写 `firedIds`、累计计数器、改 `pack`），
 *    试算就会污染真实状态 —— 表现为「数值对不上」，极难定位。
 *
 * 2. **同一行动不能重复**。页面侧对应的是 `store.applyActivity` 对已参加活动的拒绝，
 *    两边语义必须一致，否则模拟跑出的分布不代表玩家能达成的分布。
 *
 * @param want      想练的属性，按优先级降序。`money` 表示「也去挣点钱」，会排在最后
 * @param available 本回合可用的行动 id（已过解锁条件）
 * @param s         当前状态
 * @param pack      运行时包
 * @param opts      额外行为开关（如「优先花钱」）
 */
export function planTurn(
  want: StatKey[],
  available: string[],
  s: GameState,
  pack: RuntimePack,
  opts: PlanOptions = {}
): string[] {
  const growthWant = want.filter((k) => k !== 'money')
  const wantMoney = want.includes('money')

  // 成长型行动按分数降序；want 为空时保持 available 原顺序，行为可预测
  const growthIds =
    growthWant.length === 0
      ? []
      : available
          .map((id) => {
            const a = pack.actions.find((x) => x.id === id)
            return { id, score: a ? scoreAction(a, growthWant) : 0 }
          })
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score)
          .map((x) => x.id)

  // 钱类行动永远排在最后：先花再借，才走得到「连续欠债」
  const moneyIds = wantMoney
    ? available.filter((id) => {
        const a = pack.actions.find((x) => x.id === id)
        return !!a && typeof a.money === 'number' && a.money > 0
      })
    : []

  // 花钱型行动（ADR 0018）：`opts.spend` 打开时排在最前。
  // 它让「月光流」能主动去点 contest（−200）这类真正吃钱的行动，
  // 而不受 effects 打分限制 —— 见 PlanOptions.spend 的说明。
  const spendIds = opts.spend
    ? available.filter((id) => {
        const a = pack.actions.find((x) => x.id === id)
        return !!a && typeof a.money === 'number' && a.money < 0
      })
    : []

  const ordered = [...spendIds, ...growthIds, ...moneyIds]

  const picked: string[] = []
  let cur = s

  for (const id of ordered) {
    if (picked.includes(id)) continue
    const action = pack.actions.find((a) => a.id === id)
    if (!action) continue
    // 精力不够付这个行动就跳过（恢复型 energy > 0 永远够）
    if (action.energy < 0 && cur.stats.energy + action.energy < 0) continue

    // 用当前状态试算：解锁条件 / 精力不足都会抛错，抛了就跳过这个候选
    try {
      const result = applyAction(cur, id, pack, picked.length)
      cur = result.state
      picked.push(id)
    } catch {
      // 这个候选此刻不可用（条件不满足 / 精力不够），跳过继续看下一个
    }
  }

  return picked
}

/**
 * 兜底补位：策略一个行动都没选中时（例如所有候选都被解锁条件挡住），
 * 按 want 从可用列表里硬取。绝不返回空数组 —— `runTurn` 收到空数组会跑出
 * 「这一回合什么都没做」的局，让分布失真。
 */
export function fillTurn(
  want: StatKey[],
  available: string[],
  s: GameState,
  pack: RuntimePack,
  opts: PlanOptions = {}
): string[] {
  const picked = planTurn(want, available, s, pack, opts)
  if (picked.length > 0) return picked
  // 全被挡住时退化为「第一个可用行动」，保证回合能推进
  return available.length > 0 ? [available[0]] : []
}
