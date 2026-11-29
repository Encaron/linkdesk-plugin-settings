/**
 * 孤儿绑定清除（T1-6，2026-11-30）——命令已不存在（插件已卸载）时，把它留在用户键位文件里的绑定摘除。
 *
 * 口径：孤儿绑定的「清除」＝ `removeKeybindingForCommand`（删该命令全部绑定）＋ `saveUserKeybindings`。
 * 与「清空快捷键」（keybindingClear.ts）不同：清空针对**在册命令**（还要抑制作者默认）；
 * 孤儿命令本就无作者默认可抑制，摘绑定即净。确认框由调用方（视图）先走 `dialog.confirm`。
 * ⛔ 不静默失败——面不可用时上通知（同 keybindingClear 的优雅说明纪律）。
 */

import i18n from "i18next";
import { NOTIFY_SOURCE } from "./keybindingGearTarget";

export async function clearOrphanBindings(command: string): Promise<boolean> {
  const kb = window.linkdesk?.keybindings;
  if (!kb?.removeKeybindingForCommand) {
    void window.linkdesk?.notifications?.show?.(
      i18n.t("当前 LinkDesk 版本不支持清除孤儿绑定。"),
      { type: "warning", source: NOTIFY_SOURCE }
    );
    return false;
  }
  await kb.removeKeybindingForCommand(command);
  await kb.saveUserKeybindings?.();
  return true;
}
