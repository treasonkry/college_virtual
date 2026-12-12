/**
 * 统一检定。所有「成功率」都走这里，禁止在业务里各写一套。
 * p = clamp(0.05, 0.95, base - difficulty + (stat - 50) * k + tierMod + flagMod)
 * 系数为建议值·待标定，靠万局模拟反向定。
 */

export {}
