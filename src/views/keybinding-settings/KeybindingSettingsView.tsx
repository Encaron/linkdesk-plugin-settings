/**
 * Keyboard Shortcuts 设置子栏——对标 VS Code Keyboard Shortcuts 页面。
 * E3f #59：双 tab + 表格视图 + 搜索 + 双击改绑定 + 冲突检测。
 * #59-C：完整命令视图——以 CommandRegistry 为数据源。
 *
 * 🔥 E5.5#7-p2 多 WebView 改造：零 import @src/core，全走 window.linkdesk.* IPC。
 *
 * 2026-11-30 重写（快捷键页改版·T1，规格 = 待抉择池 03 台账 v2 ＋ 06 实施前审计）：
 *   · 一级侧栏（归属身份，声明真值名）＋ 主区二级分节（普通设置同款——审计 #4-3：二级不进侧栏）；
 *   · 语义表格（role=table/row/columnheader/cell ＋ aria-sort）＋ **行获焦 Enter 进编辑**（审计 P1：键盘入口）；
 *   · 键位来源四态（T1-8）＋归属 chip＋多绑定 chip＋when-aware 冲突/同键多域双轨徽标（T1-4）；
 *   · 录制键反查（T1-5）· 孤儿段（T1-6，清除走 dialog.confirm）· 高级区折叠（D2）；
 *   · live region（审计 P2）· 窄面板 @container 形态（审计 P1——CSS 层）。
 * 状态互斥：编辑态由 useKeybindingEditor 全权捕获键盘；录制态只在不编辑时挂监听。
 */

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ContextMenu, InlineInput, PluginIcon, SelectBox, type SharedIconDefault } from "@linkdesk/ui";
import InlineChordEditor from "./InlineChordEditor";
import { useKeybindingEditor } from "./useKeybindingEditor";
import { useKeybindingGearMenu } from "./useKeybindingGearMenu";
import { useKeybindingRows, toEditorRow, type RowModel, type SortCol } from "./useKeybindingRows";
import { KEYBINDING_ITEM_GEAR_MENU } from "./keybindingGearTarget";
import { consumeKeybindingEdit, subscribeKeybindingEdit } from "./keybindingEditRequest";
import { setKeybindingViewMounted } from "./keybindingViewPresence";
import { clearOrphanBindings } from "./keybindingOrphanClear";
import type { KeybindingSettingsViewProps } from "./types";
import "./KeybindingSettingsView.css";

const SORT_COLUMNS: Array<{ col: SortCol; label: string }> = [
  { col: "title", label: "命令" },
  { col: "key", label: "快捷键" },
  { col: "src", label: "键位来源" },
  { col: "when", label: "when 条件" },
];

function KeybindingSettingsView({ initialQuery, sharedIcons }: KeybindingSettingsViewProps) {
  const { t } = useTranslation();
  const {
    search, setSearch,
    owner, setOwner,
    identities,
    rows, orphans, kg,
    confOnly, setConfOnly,
    recording, setRecording,
    recordedChord, clearRecordedChord, captureRecordedChord,
    sortCol, sortDir, toggleSort, clearSort,
    sections, bindings,
  } = useKeybindingRows(initialQuery);
  const editor = useKeybindingEditor(bindings);
  const { gear, handleGearClick, handleGearClose } = useKeybindingGearMenu();
  const { editingRow, editRowRef, startEdit, splitChord } = editor;

  // ── 2026-10-05：本页在场标志（修「齿轮点『修改快捷键』被弹回左侧栏」）──
  useEffect(() => {
    setKeybindingViewMounted(true);
    return () => setKeybindingViewMounted(false);
  }, []);

  // ── M2 AI#25：命令侧的「改这条」意图 → 同一个编辑态（与双击/Enter 同一条路）──
  const [editRequest, setEditRequest] = useState<string | null>(null);
  useEffect(() => {
    const pending = consumeKeybindingEdit();
    if (pending) setEditRequest(pending);
    return subscribeKeybindingEdit((command) => setEditRequest(command));
  }, []);
  useEffect(() => {
    if (!editRequest) return;
    const row = rows.find((r) => r.command === editRequest);
    if (!row) return;
    setEditRequest(null);
    startEdit(toEditorRow(row));
    splitChord(toEditorRow(row));
  }, [editRequest, rows, startEdit, splitChord]);

  // ── 行编辑入口（审计 P1）：行获焦 Enter ＝ 双击同一条路 ──
  const beginEdit = (row: RowModel) => {
    if (editingRow?.command === row.command) return;
    const er = toEditorRow(row);
    startEdit(er);
    splitChord(er);
  };

  // ── 录制键捕获（T1-5）——只在录制态挂（编辑态由编辑器独占捕获，两态互斥）──
  useEffect(() => {
    if (!recording || editingRow) return undefined;
    const handler = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      captureRecordedChord(e);
    };
    // eslint-disable-next-line linkdesk/no-global-key-listener -- 录制键：capture=true 要在被吞前抓原始键，正当形态豁免（同编辑器先例）
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [recording, editingRow, captureRecordedChord]);

  // ── live region（审计 P2）：编辑/录制状态对读屏可闻 ──
  const liveMessage = recording
    ? t("录制中——按下组合键（Esc 退出）")
    : editingRow
      ? t("正在编辑：{{title}}——Enter 确认，Esc 取消", { title: editingRow.title })
      : recordedChord
        ? t("已按过滤：{{chord}}", { chord: recordedChord })
        : "";

  const startOrphanClear = async (command: string, keys: number) => {
    const ok = await window.linkdesk?.dialog?.confirm?.(
      t("确定要清除「{{command}}」的 {{count}} 条孤儿绑定吗？对应的命令已不存在。", { command, count: keys })
    );
    if (!ok) return;
    await clearOrphanBindings(command);
  };

  const renderRow = (row: RowModel) => {
    const isEditing = editingRow?.command === row.command;
    const conflicted = row.keys.some((k) => kg.conflict.has(k.key));
    const multi = row.keys.some((k) => kg.multi.has(k.key));
    return (
      <div
        key={row.command}
        ref={isEditing ? editRowRef : undefined}
        role="row"
        tabIndex={0}
        className={`settings-keybindings-row ${conflicted ? "conflict" : ""} ${isEditing ? "editing" : ""}`}
        onDoubleClick={isEditing ? undefined : () => beginEdit(row)}
        onKeyDown={(e) => {
          if (isEditing) return;
          if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
            e.preventDefault();
            beginEdit(row);
          }
        }}
      >
        <div role="cell" className="settings-keybindings-col-command">
          <div className="settings-keybindings-cmd-title">
            <span className="settings-keybindings-owner">{row.ownerLabel}</span>
            <span className="settings-keybindings-title-text">{t(row.title)}</span>
            {row.hasParams && (
              <span className="settings-keybindings-badge param" data-hint={t("带参数命令——按键触发不带实参，通常由界面或 AI 调用")}>
                {t("需参数")}
              </span>
            )}
            {row.userOnly && <span className="settings-keybindings-badge internal" data-hint={t("userOnly——AI 正门不可调，仅用户可触发")}>{t("内部")}</span>}
            {multi && <span className="settings-keybindings-badge multi">{t("同键多域")}</span>}
            {row.keys.some((k) => k.source === "user") && (
              <span className="settings-keybindings-badge user">{t("已改")}</span>
            )}
          </div>
          <div className="settings-keybindings-col-command-id">{row.command}</div>
        </div>
        <div role="cell" className="settings-keybindings-col-keys">
          {isEditing ? (
            <InlineChordEditor editor={editor} />
          ) : row.keys.length === 0 ? (
            <span className="settings-keybindings-col-key-none">—</span>
          ) : (
            row.keys.map((k) => (
              <kbd key={k.key} className={`settings-keybindings-key ${kg.conflict.has(k.key) ? "conflict-key" : ""} ${k.source === "user" ? "user-key" : ""}`}>
                {k.key}
              </kbd>
            ))
          )}
          {!isEditing && (
            <button
              className="settings-keybindings-row-gear"
              data-hint={t("更多操作")} aria-label={t("更多操作")}
              onClick={(e) => { e.stopPropagation(); handleGearClick(e, toEditorRow(row)); }}
            >
              <span className="codicon codicon-gear" />
            </button>
          )}
        </div>
        <div role="cell" className="settings-keybindings-col-source">{row.sourceLabel}</div>
        <div role="cell" className="settings-keybindings-col-when">{row.keys[0]?.when || "—"}</div>
      </div>
    );
  };

  return (
    <div className="settings-keybindings-view">
      <div className="settings-keybindings-toolbar">
        <div className="settings-keybindings-search">
          <span className="codicon codicon-search settings-keybindings-search-icon" />
          <InlineInput
            size="normal"
            value={search}
            onChange={setSearch}
            onConfirm={setSearch}
            onCancel={() => setSearch("")}
            placeholder={t("搜索快捷键")}
          />
        </div>
        <button
          type="button"
          className={`settings-keybindings-btn ${recording ? "recording" : ""}`}
          aria-pressed={recording}
          onClick={() => { setRecording(!recording); clearRecordedChord(); }}
        >
          {t("录制键")}
        </button>
        <button
          type="button"
          className={`settings-keybindings-chip ${kg.conflict.size > 0 ? "hot" : ""} ${confOnly ? "on" : ""}`}
          aria-pressed={confOnly}
          onClick={() => setConfOnly(!confOnly)}
        >
          {t("冲突")} <span className="settings-keybindings-chip-count">{kg.conflict.size}</span>
        </button>
        <div className="settings-keybindings-spacer" />
        <SelectBox
          value={sortCol ?? "default"}
          options={[
            { value: "default", label: t("排序：默认") },
            { value: "title", label: t("排序：命令") },
            { value: "key", label: t("排序：快捷键") },
            { value: "src", label: t("排序：键位来源") },
            { value: "when", label: t("排序：when 条件") },
          ]}
          onChange={(v) => {
            if (v === "default") clearSort();
            else toggleSort(v as SortCol);
          }}
          aria-label={t("排序")}
        />
      </div>

      <div className="settings-keybindings-body">
        <nav className="settings-keybindings-nav" aria-label={t("命令分组")}>
          {identities.map((it) => (
            <button
              key={it.owner}
              type="button"
              className={`settings-keybindings-nav-item ${owner === it.owner ? "active" : ""}`}
              aria-current={owner === it.owner ? "true" : undefined}
              onClick={() => setOwner(it.owner)}
            >
              <span className="settings-keybindings-nav-label">
                {it.iconManifest && (
                  <PluginIcon
                    pluginId={it.owner}
                    manifest={it.iconManifest}
                    sharedIcons={sharedIcons}
                    className="settings-keybindings-nav-icon"
                  />
                )}
                {it.label}
              </span>
              <span className="settings-keybindings-nav-count">{it.count}</span>
            </button>
          ))}
        </nav>

        <div className="settings-keybindings-table" role="table" aria-label={t("键盘快捷键")} aria-rowcount={rows.length}>
          <div className="settings-keybindings-header" role="row">
            {SORT_COLUMNS.map((c) => (
              <span key={c.col} role="columnheader" aria-sort={sortCol === c.col ? (sortDir > 0 ? "ascending" : "descending") : "none"}>
                <button type="button" className="settings-keybindings-sort" onClick={() => toggleSort(c.col)}>
                  {t(c.label)} <span className="settings-keybindings-sort-arrow">{sortCol === c.col ? (sortDir > 0 ? "▲" : "▼") : ""}</span>
                </button>
              </span>
            ))}
            <span role="columnheader" aria-label={t("更多操作")} />
            {sortCol && (
              <button type="button" className="settings-keybindings-clearsort" onClick={clearSort}>{t("恢复默认排序")}</button>
            )}
          </div>

          {sections ? (
            sections.map((sec) => (
              <div key={sec.cat} className="settings-keybindings-section">
                <div className="settings-keybindings-section-head" role="row">
                  <span>{sec.cat}</span>
                  <span className="settings-keybindings-section-count">{sec.rows.length}</span>
                </div>
                {sec.rows.map(renderRow)}
              </div>
            ))
          ) : (
            rows.map(renderRow)
          )}

          {owner === "全部" && !confOnly && orphans.length > 0 && (
            <div className="settings-keybindings-orphan">
              <div className="settings-keybindings-orphan-head" role="row">
                <span>{t("孤儿绑定——命令不存在（插件已卸载）")}</span>
                <span className="settings-keybindings-section-count">{orphans.length}</span>
              </div>
              {orphans.map((o) => (
                <div key={o.command} role="row" className="settings-keybindings-row orphan">
                  <div role="cell" className="settings-keybindings-col-command">
                    <div className="settings-keybindings-cmd-title">{t("（命令不存在）")}</div>
                    <div className="settings-keybindings-col-command-id">{o.command}</div>
                  </div>
                  <div role="cell" className="settings-keybindings-col-keys">
                    {o.keys.map((k) => <kbd key={k.key} className="settings-keybindings-key">{k.key}</kbd>)}
                  </div>
                  <div role="cell" className="settings-keybindings-col-source">—</div>
                  <div role="cell" className="settings-keybindings-col-when">{t("插件已卸载")}</div>
                  <div role="cell">
                    <button
                      type="button"
                      className="settings-keybindings-mini"
                      onClick={() => { void startOrphanClear(o.command, o.keys.length); }}
                    >
                      {t("清除")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {rows.length === 0 && orphans.length === 0 && (
            <div className="settings-keybindings-empty">{t("无匹配快捷键")}</div>
          )}
        </div>
      </div>

      <div aria-live="polite" className="settings-keybindings-live">{liveMessage}</div>

      {gear && (
        /* 非模态：行内轻量菜单不吞首击（与设置页行齿轮同款） */
        <ContextMenu
          menuId={KEYBINDING_ITEM_GEAR_MENU}
          anchor={gear.anchor}
          context={gear.context}
          onClose={handleGearClose}
          variant="non-modal"
        />
      )}
    </div>
  );
}

export default KeybindingSettingsView;
