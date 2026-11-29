/**
 * 快捷键表格的数据模型——纯函数层（E3f #59-C 完整命令视图的 2026-11-30 重写）。
 *
 * 改版要点（04 任务清单 T1-1/T1-4/T1-8/T1-9，规格 = 待抉择池 03 台账 v2 + 06 审计）：
 *   · 归属（owner）出列——`getCommands()` DTO 的 `pluginId`（壳 = "app"），显示名由 manifest 声明喂入；
 *   · 多绑定不折叠——一条命令挂多条绑定（数组），`Map` 折叠旧缺陷随之消失；
 *   · when-aware 冲突双轨——**红 = 壳注册表 `getConflicts()`（when-aware 权威）**；
 *     「同键多域」= 同键 ≥2 条绑定且不在冲突集（全部带互异非空 when 的合法共存），绿徽标展示；
 *   · 键位来源四态——未绑定 / 壳默认键 / 插件默认键 / 用户改绑（旧「来源」一词语义不清，用户 #4-9 拆分）；
 *   · 孤儿计算——绑定有、命令无（插件卸载残留），灰显＋可清除；
 *   · `hiddenInKeybindings` / `params` / `userOnly` 消费——hidden 整条不进页；需参数与 userOnly 折叠进高级区。
 *
 * ⛔ 本层不 import i18n 实例之外的东西、不发 IPC——纯函数直测（先例 effectiveBadge/deriveSourceBadge）。
 */

/** getCommands() DTO 里本层消费的字段（契约 `LinkDeskCommand` 的窄化镜像） */
export interface CommandDTO {
  id: string;
  title?: string;
  category?: string;
  params?: unknown[];
  userOnly?: boolean;
  hiddenInKeybindings?: boolean;
  pluginId?: string;
}

/** 壳快捷键注册表的一条绑定（IPC 面收窄后的形状；command 由原始绑定携带——孤儿归并消费） */
export interface BindingView {
  command?: string;
  key: string;
  source: string;
  when?: string;
}

/** 表格一行 */
export interface RowModel {
  command: string;
  title: string;
  /** 归属身份键（插件 = pluginId；壳内属主归并 = "builtin"——T1-R1） */
  owner: string;
  /** 归属显示名（builtin → t("内置命令")；插件 → manifest displayName，缺省回退 pluginId） */
  ownerLabel: string;
  /** 声明分组（未声明 = undefined → 归「未分组」节；缺口走补声明，⛔ 显示层不造兜底名） */
  category?: string;
  keys: BindingView[];
  /** 键位来源四态显示值（已翻译） */
  sourceLabel: string;
  /** 首条绑定的 when（多绑定各行其 when——列展示首条，编辑走行内编辑器） */
  when?: string;
  hasParams: boolean;
  userOnly: boolean;
}

/** 孤儿绑定——绑定有、命令无（插件已卸载残留） */
export interface OrphanModel {
  command: string;
  keys: BindingView[];
}

/** when-aware 双轨判定：红 = 壳注册表冲突集；绿 = 同键多域合法共存 */
export interface KeyGroups {
  conflict: Set<string>;
  multi: Set<string>;
}

/** 壳注册表冲突条目的窄化形状（getConflicts()） */
export interface ConflictEntry {
  key: string;
}

/** owner 显示名喂入表：pluginId → 显示名（manifest displayName，壳例外走 t("壳")） */
export type OwnerNames = Record<string, string>;

/** 键位来源显示值（SOURCE 四态）——source 原值 → i18n key */
const SOURCE_KEY: Record<string, string> = {
  user: "用户改绑",
  plugin: "插件默认键",
  builtin: "壳默认键",
};

/** 翻译注入——视图层把 `t` 传进来，本层零 i18n 依赖 */
export type Translate = (key: string) => string;

export function sourceLabel(source: string | undefined, t: Translate, bound: boolean): string {
  if (!bound || !source) return t("未绑定");
  const key = SOURCE_KEY[source];
  return key ? t(key) : source;
}

/** 身份归并（T1-R1，#5 实机打回）：壳内属主（app／ai-bridge／一切非已装插件）→ 单一身份 "builtin" */
export function ownerIdentity(pluginId: string | undefined, installed: Set<string>): string {
  const owner = pluginId ?? "app";
  return installed.has(owner) ? owner : "builtin";
}

/** 归属显示名——builtin → t("内置命令")（称谓 2026-11-30 用户拍板）；插件 = manifest displayName（宿主解析），缺省回退 pluginId */
export function ownerLabel(pluginId: string | undefined, installed: Set<string>, ownerNames: OwnerNames, t: Translate): string {
  const identity = ownerIdentity(pluginId, installed);
  if (identity === "builtin") return t("内置命令");
  return ownerNames[identity] ?? identity;
}

/**
 * 构建行模型——commands 全量 × 绑定归并（不折叠，一命令多绑定成数组）。
 * `hiddenInKeybindings === true` 的命令**整条不进页**（壳声明面，判据 = 元数据）。
 */
export function buildRows(
  commands: CommandDTO[],
  bindings: BindingView[],
  installed: Set<string>,
  ownerNames: OwnerNames,
  t: Translate,
): { rows: RowModel[]; orphans: OrphanModel[] } {
  const byCommand = new Map<string, BindingView[]>();
  for (const b of bindings) {
    const cmd = b.command ?? "";
    const list = byCommand.get(cmd);
    if (list) list.push({ key: b.key, source: b.source, when: b.when });
    else byCommand.set(cmd, [{ key: b.key, source: b.source, when: b.when }]);
  }
  const rows: RowModel[] = [];
  const seen = new Set<string>();
  for (const cmd of commands) {
    if (cmd.hiddenInKeybindings === true) continue;
    seen.add(cmd.id);
    const keys = byCommand.get(cmd.id) ?? [];
    rows.push({
      command: cmd.id,
      title: cmd.title ?? cmd.id,
      owner: ownerIdentity(cmd.pluginId, installed),
      ownerLabel: ownerLabel(cmd.pluginId, installed, ownerNames, t),
      category: cmd.category,
      keys,
      sourceLabel: sourceLabel(keys[0]?.source, t, keys.length > 0),
      when: keys[0]?.when,
      hasParams: Array.isArray(cmd.params) && cmd.params.length > 0,
      userOnly: cmd.userOnly === true,
    });
  }
  const orphans = bindings
    .filter((b) => !seen.has(b.command ?? ""))
    .reduce<OrphanModel[]>((acc, b) => {
      const cmd = b.command ?? "";
      const last = acc[acc.length - 1];
      if (last && last.command === cmd) last.keys.push({ key: b.key, source: b.source, when: b.when });
      else acc.push({ command: cmd, keys: [{ key: b.key, source: b.source, when: b.when }] });
      return acc;
    }, []);
  return { rows, orphans };
}

/**
 * when-aware 双轨判定。
 * 红冲突 = **壳注册表 `getConflicts()`**（权威——宿主按 when 互斥判定，registry 同款规则）；
 * 同键多域 = 同键 ≥2 条绑定、不在冲突集、全部绑定 when 互异且非空（合法共存，绿徽标）。
 */
export function computeKeyGroups(bindings: BindingView[], conflicts: ConflictEntry[]): KeyGroups {
  const conflict = new Set(conflicts.map((c) => c.key));
  const byKey = new Map<string, BindingView[]>();
  for (const b of bindings) {
    const list = byKey.get(b.key);
    if (list) list.push(b);
    else byKey.set(b.key, [b]);
  }
  const multi = new Set<string>();
  for (const [key, list] of byKey) {
    if (list.length < 2) continue;
    // 客户端底线（registry.ts:160 同款规则镜像）：同键含无条件绑定 = 真冲突——
    // 即使注册表漏报也不上绿（多域绿徽标只给「全部互异非空 when」的合法共存）。
    const whens = list.map((b) => b.when ?? "");
    const allDistinctNonEmpty = whens.every((w) => w !== "") && new Set(whens).size === whens.length;
    if (!allDistinctNonEmpty) conflict.add(key);
    else if (!conflict.has(key)) multi.add(key);
  }
  return { conflict, multi };
}

/** 录制键捕获——keydown 归一成注册表同形 chord（"Ctrl+Shift+P"） */
export function chordFromEvent(e: {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}): string {
  const raw = e.key;
  const key = raw === " " ? "Space" : raw === "Escape" ? "Esc" : raw.length === 1 ? raw.toUpperCase() : raw;
  const parts: string[] = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  if (e.metaKey) parts.push("Win");
  parts.push(key);
  return parts.join("+");
}

const MODIFIER_TOKENS = new Set(["Ctrl", "Alt", "Shift", "Win", "Meta", "Cmd", "Command", "Control"]);

/** 修饰键单按判定——录制态按住 Ctrl 不收 chord，等真键 */
export function isModifierKey(key: string): boolean {
  return MODIFIER_TOKENS.has(key) || (key.length === 1 && ["Control", "Shift", "Alt", "Meta"].includes(key));
}

/**
 * 录制 chord ↔ 绑定键匹配——集合等价（修饰符顺序无关、大小写无关），回退子串。
 * 例：录 "Ctrl+Shift+P" 命中 "Shift+Ctrl+P" 与 "Ctrl+Shift+P"。
 */
export function chordMatchesBinding(chord: string, bindingKey: string): boolean {
  const norm = (s: string) =>
    s.split("+").map((x) => x.trim()).filter(Boolean).map((x) => (MODIFIER_TOKENS.has(x) ? x.toLowerCase() : x.toUpperCase()));
  const a = norm(chord);
  const b = norm(bindingKey);
  if (a.length && b.length && a.length === b.length && a.every((x) => b.includes(x))) return true;
  return bindingKey.toLowerCase().includes(chord.toLowerCase());
}
