/**
 * 快捷键设置视图的类型——E6#87d 自 KeybindingSettingsView.tsx 搬出；
 * 2026-11-30 重写（T1）：行模型迁 `keybindingRowModel.ts`（owner/多绑定/孤儿/when-aware 双轨），
 * 本文件只留视图 props 与 IPC 面形状。
 */

export type { BindingView, CommandDTO, KeyGroups, OrphanModel, RowModel } from "./keybindingRowModel";
import type { SharedIconDefault } from "@linkdesk/ui";

/** 编辑器/齿轮的行形状（按命令维度；key = 首键或 "—"）——旧消费方（useKeybindingEditor/useKeybindingGearMenu）沿用 */
export interface KeybindingRow {
  command: string;
  title: string;
  key: string;
  source?: string;
  when?: string;
}

/** 壳快捷键注册表的一条绑定（IPC 面收窄后的形状，含命令字段——编辑器冲突过滤消费） */
export interface KeybindingBinding {
  command: string;
  key: string;
  source: string;
  when?: string;
  pluginId?: string;
}

export interface KeybindingSettingsViewProps {
  initialQuery?: string;
  /** 共享图标快照——PluginIcon 渲染身份图标（宿主 iconTheme:changed 广播，SettingsView 持有透传） */
  sharedIcons?: Record<string, SharedIconDefault>;
  /** 归一化身份喂入（#5-①）：pluginId → { 显示名, iconManifest }——**设置页配置组同源**（原班原样），
   *  SettingsView 从 groupsRaw 装配喂入；无配置组的插件由快捷键页回退 manifest 身份。 */
  pluginIdentity?: Record<string, { label: string; iconManifest?: unknown }>;
}
