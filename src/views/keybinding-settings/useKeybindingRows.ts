/**
 * 快捷键表格的数据层 hook——2026-11-30 重写（T1-1/T1-3/T1-4/T1-8/T1-9，规格 = 待抉择池 03 台账 v2 ＋ 06 审计）。
 *
 * 数据四路拉取：命令（getCommands DTO：owner/category/params/userOnly/hiddenInKeybindings）
 * ＋绑定全量（不折叠）＋冲突（壳注册表，when-aware 权威）＋插件清单（归属显示名）。
 * 纯模型在 `keybindingRowModel.ts`（直测）；本 hook 只管拉取/订阅/过滤/排序状态。
 *
 * 过滤域（06 审计吸收）：owner（一级身份）· 搜索（标题/ID/键/when/归属名）· 录制键 chord（集合等价匹配）
 * · 冲突 chip · 高级区折叠（需参数 / userOnly 默认收起——D2）。`hiddenInKeybindings` 在模型层整条排除。
 */

import { useState, useMemo, useCallback, useEffect } from "react";
import i18n from "i18next";
import { compareKeybindingRows } from "./keybindingRowSort";
import {
  buildRows,
  computeKeyGroups,
  chordMatchesBinding,
  isModifierKey,
  chordFromEvent,
  ownerLabel,
  type BindingView,
  type CommandDTO,
  type ConflictEntry,
  type OrphanModel,
  type OwnerNames,
  type RowModel,
} from "./keybindingRowModel";

export type { RowModel } from "./keybindingRowModel";
import type { KeybindingBinding } from "./types";

/** pluginManager.list() 子集中导航消费的字段——🔴 显示字段嵌在 manifest 子对象里（宿主边界已解析） */
interface ManifestSubset {
  pluginId?: string;
  manifest?: { name?: string; icon?: unknown; iconSource?: unknown };
}

/** 身份条目（含 PluginIcon 喂入——T1-R1 组件同源） */
export interface KeybindingIdentity {
  owner: string;
  label: string;
  count: number;
  iconManifest?: { icon?: unknown; iconSource?: unknown };
}

function lk() {
  return window.linkdesk;
}

export type SortCol = "title" | "key" | "src" | "when";

export interface KeybindingIdentity {
  owner: string;
  label: string;
  count: number;
}

export function useKeybindingRows(
  initialQuery?: string,
  /** 归一化身份喂入（#5-①）：设置页配置组同源——pluginId → { 显示名, iconManifest }，优先于 manifest 回退 */
  pluginIdentity?: Record<string, { label: string; iconManifest?: unknown }>,
) {
  const [search, setSearch] = useState(initialQuery ?? "");
  const [owner, setOwner] = useState("全部");
  const [confOnly, setConfOnly] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordedChord, setRecordedChord] = useState("");
  const [sortCol, setSortCol] = useState<SortCol | null>(null);
  const [sortDir, setSortDir] = useState<1 | -1>(1);
  const [version, setVersion] = useState(0);

  const [commands, setCommands] = useState<CommandDTO[]>([]);
  const [bindings, setBindings] = useState<KeybindingBinding[]>([]);
  const [conflicts, setConflicts] = useState<ConflictEntry[]>([]);
  const [ownerNames, setOwnerNames] = useState<OwnerNames>({});
  const [installed, setInstalled] = useState<Set<string>>(new Set());
  const [identityArt, setIdentityArt] = useState<Record<string, { icon?: unknown; iconSource?: unknown }>>({});

  const loadData = useCallback(async () => {
    const linkdesk = lk();
    const [cmds, kbs, conflicts, manifests] = await Promise.all([
      linkdesk.commands?.getCommands?.() ?? Promise.resolve([]),
      linkdesk.keybindings?.getKeybindings?.() ?? Promise.resolve([]),
      linkdesk.keybindings?.getConflicts?.() ?? Promise.resolve([]),
      linkdesk.pluginManager?.list?.() ?? Promise.resolve([]),
    ]);
    setCommands((cmds ?? []) as CommandDTO[]);
    setBindings((kbs ?? []) as KeybindingBinding[]);
    setConflicts((conflicts ?? []) as ConflictEntry[]);
    const names: OwnerNames = {};
    const installedSet = new Set<string>();
    const art: Record<string, { icon?: unknown; iconSource?: unknown }> = {};
    for (const m of ((manifests ?? []) as ManifestSubset[])) {
      const pid = m.pluginId;
      if (!pid) continue;
      installedSet.add(pid);
      if (!(pid in names)) names[pid] = m.manifest?.name ?? pid;
      art[pid] = { icon: m.manifest?.icon, iconSource: m.manifest?.iconSource };
    }
    setOwnerNames(names);
    setInstalled(installedSet);
    setIdentityArt(art);
  }, []);

  // 监听插件生命周期 + 快捷键注册表变更——表格自动刷新（#59-B）
  useEffect(() => {
    const linkdesk = lk();
    loadData();
    const unsub1 = linkdesk.configuration?.onPluginLifecycleChange?.(() => setVersion((v) => v + 1));
    const unsub2 = linkdesk.keybindings?.onChange?.(() => setVersion((v) => v + 1));
    // 🔴 #16 语言切换重拉（归一化第二腿，先例＝插件市场 `8bd10d012`「注册面保留原文，语言切换即时生效」）：
    //    分节标题来自 getCommands() DTO —— 宿主在**查询那一刻**解析成当前语言（显示文本宿主边界解析）；
    //    语言一变，旧 state 里的已解析串就冻住了 ⇒ 必须重取。这里订阅配置变更（含 app.language）与
    //    i18n languageChanged 双通道，任一到即 version+1 → loadData 重拉。
    // 120ms 去抖（对齐 useUserOverridesIpc 同款）：等壳侧 i18n 也切完再重取，避免抢跑拿到旧语言
    let langTimer: ReturnType<typeof setTimeout> | null = null;
    const bumpLang = () => {
      if (langTimer) clearTimeout(langTimer);
      langTimer = setTimeout(() => setVersion((v) => v + 1), 120);
    };
    const unsub3 = linkdesk.configuration?.onDidChangeConfiguration?.((key: string) => {
      if (key === "app.language" || key.startsWith("app.language")) bumpLang();
    });
    i18n.on("languageChanged", bumpLang);
    return () => {
      unsub1?.(); unsub2?.(); unsub3?.();
      i18n.off("languageChanged", bumpLang);
      if (langTimer) clearTimeout(langTimer);
    };
  }, [loadData]);

  useEffect(() => { loadData(); }, [version, loadData]);

  useEffect(() => {
    if (initialQuery) setSearch(initialQuery);
  }, [initialQuery]);

  // ── 归一化身份合成（#5-①）：设置页配置组喂入**优先**，manifest 投影兜底 ──
  const mergedNames = useMemo<OwnerNames>(
    () => ({ ...ownerNames, ...Object.fromEntries(Object.entries(pluginIdentity ?? {}).map(([pid, v]) => [pid, v.label])) }),
    [ownerNames, pluginIdentity],
  );
  const mergedArt = useMemo(
    () => {
      const base: Record<string, { icon?: unknown; iconSource?: unknown }> = { ...identityArt };
      // #9 用户拍板：**内置命令身份图标 = 软件 logo，壳声明单源**——壳在 hostGroupIcons 注册共享图标
      // `app.brand`（指向 public/assets/logo.svg 唯一真源），本页按名引用，⛔ 不复制图片资产。
      base["builtin"] = { icon: "app.brand", iconSource: "shared" };
      for (const [pid, v] of Object.entries(pluginIdentity ?? {})) {
        if (v.iconManifest !== undefined) base[pid] = v.iconManifest as { icon?: unknown; iconSource?: unknown };
      }
      return base;
    },
    [identityArt, pluginIdentity],
  );

  // ── 纯模型（依赖变化才重算；冲突表一次算好，⛔ 每行重算——06 审计 P2）──
  const { rows: allRows, orphans } = useMemo(
    () => buildRows(commands, bindings, installed, mergedNames, (k) => i18n.t(k)),
    [commands, bindings, installed, mergedNames],
  );
  const kg = useMemo(() => computeKeyGroups(bindings, conflicts), [bindings, conflicts]);

  const identities = useMemo<KeybindingIdentity[]>(() => {
    const counts = new Map<string, number>();
    for (const r of allRows) counts.set(r.owner, (counts.get(r.owner) ?? 0) + 1);
    const list: KeybindingIdentity[] = [{ owner: "全部", label: i18n.t("全部"), count: allRows.length }];
    for (const [pid, count] of counts) {
      list.push({
        owner: pid,
        label: ownerLabel(pid === "builtin" ? undefined : pid, installed, mergedNames, (k) => i18n.t(k)),
        count,
        iconManifest: mergedArt[pid],
      });
    }
    return list;
  }, [allRows, installed, mergedNames, mergedArt]);

  // ── 过滤 + 排序 ──
  const visible = useMemo(() => {
    const q = recordedChord ? recordedChord : search.trim().toLowerCase();
    const matchText = (r: RowModel) =>
      !q ||
      r.command.toLowerCase().includes(q) ||
      r.title.toLowerCase().includes(q) ||
      r.ownerLabel.toLowerCase().includes(q) ||
      r.keys.some((k) => k.key.toLowerCase().includes(q)) ||
      (r.keys[0]?.when ?? "").toLowerCase().includes(q);
    let list = allRows.filter((r) => {
      if (owner !== "全部" && r.owner !== owner) return false;
      if (confOnly && !r.keys.some((k) => kg.conflict.has(k.key))) return false;
      if (recordedChord) return r.keys.some((k) => chordMatchesBinding(recordedChord, k.key));
      return matchText(r);
    });
    if (sortCol) {
      // 键位来源的语义档（#14 用户打回：按中文标签拼音排 ⇒ 用户改绑被排到最后、几百条未绑定夹中间）：
      // 用户改绑 → 插件默认键 → 壳默认键 → 未绑定；同档标题 zh 序。
      const srcRank = (r: RowModel): number => {
        if (!r.keys.length) return 3;
        const s = r.keys[0].source;
        return s === "user" ? 0 : s === "plugin" ? 1 : s === "builtin" ? 2 : 3;
      };
      const cmp = (a: RowModel, b: RowModel): number => {
        if (sortCol === "title") return a.title.localeCompare(b.title, "zh");
        if (sortCol === "key")
          return (b.keys.length ? 1 : 0) - (a.keys.length ? 1 : 0) || (a.keys[0]?.key ?? "").localeCompare(b.keys[0]?.key ?? "");
        if (sortCol === "src") return srcRank(a) - srcRank(b) || a.title.localeCompare(b.title, "zh");
        return (a.keys[0]?.when ?? "").localeCompare(b.keys[0]?.when ?? "");
      };
      list = list.slice().sort((a, b) => cmp(a, b) * sortDir);
    } else {
      // 默认排序（#10 用户拍板 A 案）：用户改绑浮顶 → 有默认键 → 未绑定；同档标题 zh 序
      list = list.slice().sort(compareKeybindingRows);
    }
    return list;
  }, [allRows, kg, owner, confOnly, recordedChord, search, sortCol, sortDir]);

  const sections = useMemo(() => {
    if (owner === "全部" || sortCol) return null; // 全部＝平铺浮顶；排序态＝平铺
    const byCat = new Map<string, RowModel[]>();
    for (const r of visible) {
      const cat = r.category ?? i18n.t("未分组");
      const list = byCat.get(cat);
      if (list) list.push(r);
      else byCat.set(cat, [r]);
    }
    return Array.from(byCat.entries()).map(([cat, rows]) => ({ cat, rows }));
  }, [visible, owner, sortCol]);

  const toggleSort = useCallback((col: SortCol) => {
    // 🔴 一次 setState 拍平（硬约束 6：setState 更新器内不写副作用——B25 教训；旧实现把 setSortDir
    //    写在 setSortCol 的 updater 里，StrictMode 双跑 ⇒ 方向翻两次＝不翻 ⇒「点了不能倒序」）。
    setSortDir(sortCol === col ? (sortDir === 1 ? -1 : 1) : 1);
    setSortCol(col);
  }, [sortCol, sortDir]);

  /** 排序下拉直接设列（与表头点击同一状态源；同列重复选＝只置正序？不——下拉选同一个选项应保持当前方向，
   *  方向切换只归表头点击；这样两个入口语义清晰：下拉=选列，表头=选列＋同列翻向） */
  const setSortColumn = useCallback((col: SortCol | null) => {
    setSortCol(col);
    if (col === null) setSortDir(1);
  }, []);

  const clearSort = useCallback(() => {
    setSortCol(null);
    setSortDir(1);
  }, []);

  const setOwnerAndReset = useCallback((next: string) => {
    setOwner(next);
    setRecordedChord("");
  }, []);

  /** 录制态 keydown——修饰键单按不收（等真键）；Esc 退出；其余归一成 chord 并退出录制 */
  const captureRecordedChord = useCallback((e: KeyboardEvent): "captured" | "cancelled" | "ignored" => {
    if (e.key === "Escape") {
      setRecording(false);
      setRecordedChord("");
      return "cancelled";
    }
    if (isModifierKey(e.key)) return "ignored";
    const chord = chordFromEvent(e);
    setRecording(false);
    setRecordedChord(chord);
    return "captured";
  }, []);

  const clearRecordedChord = useCallback(() => setRecordedChord(""), []);

  return {
    search, setSearch,
    owner, setOwner: setOwnerAndReset,
    identities,
    rows: visible,
    allRows,
    bindings,
    orphans,
    kg,
    confOnly, setConfOnly,
    recording, setRecording,
    recordedChord, clearRecordedChord, captureRecordedChord,
    sortCol, sortDir, toggleSort, setSortColumn, clearSort,
    sections,
  };
}

/** 编辑器对接的旧行形状（useKeybindingEditor 按命令维度工作，取首键预填） */
export function toEditorRow(r: RowModel) {
  return { command: r.command, title: r.title, key: r.keys[0]?.key ?? "—", when: r.keys[0]?.when };
}
