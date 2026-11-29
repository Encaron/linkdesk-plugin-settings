/**
 * E5.8#184 快捷键设置行排序——2026-11-30 重写（用户拍板 A 案 · 台账 #10）。
 *
 * 默认排序三档（旧「有键浮顶」把用户自配的垫底、无键的夹中间——不合逻辑）：
 *   ① 用户改绑过的（keys 里任一条 source==="user"）——用户的心血置顶
 *   ② 有内置/插件默认键的
 *   ③ 还没有任何键的
 * 同档内按命令标题 zh 字母序。
 *
 * 纯函数直测（先例 effectiveBadge/deriveSourceBadge）；⛔ 不碰 React。
 */

export interface KeybindingSortRow {
  title: string;
  /** 绑定数组（多绑定不折叠）——有长度即有绑定；任一条 source==="user" 即用户改绑档 */
  keys?: ReadonlyArray<{ key: string; source?: string }>;
  /** 旧行型兼容：绑定键字符串（"—" = 无绑定） */
  key?: string;
}

/** 排序档：0 = 用户改绑 · 1 = 有默认键 · 2 = 未绑定 */
export function keybindingSortTier(row: KeybindingSortRow): 0 | 1 | 2 {
  if (row.keys) {
    if (row.keys.some((k) => k.source === "user")) return 0;
    return row.keys.length > 0 ? 1 : 2;
  }
  return row.key !== undefined && row.key !== "—" ? 1 : 2;
}

/** 默认排序比较器：档位优先，同档标题 zh 序 */
export function compareKeybindingRows(a: KeybindingSortRow, b: KeybindingSortRow): number {
  const diff = keybindingSortTier(a) - keybindingSortTier(b);
  if (diff !== 0) return diff;
  return a.title.localeCompare(b.title, "zh");
}
