/**
 * E5.8#184 快捷键设置行排序——复制 VS Code 默认排序第一优先级语义（keybindingsEditorModel.compareKeybindingData）。
 * 规则：有快捷键的命令浮顶 → 同组内按命令标题字母序（zh）。
 * 纯函数直测（先例 effectiveBadge/deriveSourceBadge）。
 *
 * 2026-11-30 重写适配：行型换 `RowModel`（多绑定数组）——「有绑定」判 `keys.length > 0`；
 * 旧形状（`key: "—"` 约定）容忍保留，两形同过。
 */

export interface KeybindingSortRow {
  title: string;
  /** 新行型：绑定数组（多绑定不折叠）——有长度即有绑定 */
  keys?: ReadonlyArray<{ key: string }>;
  /** 旧行型兼容：绑定键字符串（"—" = 无绑定） */
  key?: string;
}

function isBound(row: KeybindingSortRow): boolean {
  if (row.keys) return row.keys.length > 0;
  return row.key !== undefined && row.key !== "—";
}

/**
 * 比较两行：有绑定优先，同组内 title.localeCompare("zh")。
 * 对齐 VS Code：`compareKeybindingData` 的 `a.keybinding && !b.keybinding → -1` 层。
 */
export function compareKeybindingRows(a: KeybindingSortRow, b: KeybindingSortRow): number {
  const aBound = isBound(a);
  const bBound = isBound(b);
  if (aBound !== bBound) return aBound ? -1 : 1;
  return a.title.localeCompare(b.title, "zh");
}
