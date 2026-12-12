/**
 * 回合结算：执行行动 → 事件效果 → 精力档位倍率 → 恢复与固定支出 → 里程碑 → 红线检查。
 * 纯函数：runTurn(state, actions, pack, rng) => { state, events }，不碰任何平台 API。
 */
