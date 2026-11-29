/**
 * Settings Editor——对标 VS Code Settings UI。
 * 自壳迁入（E5.8#41.14 内置设置纯插件化）——本文件从壳 src/components/views/settings 整迁
 * 至设置插件 src/views，成为 plugin.json contributes.views[].render 直指的真实组件。
 *
 * @src 依赖处置（#41.14）：
 *   - 共享控件（InlineInput/ContextMenu/ColorPicker/Toggle/...）走 @linkdesk/ui（E6#54c）
 *   - getFilePath（壳 StorageService）→ linkdesk.path.appDataDir + join("settings.json")（零 @src/core）
 *   - getConfigurationContributions cast 已删——契约补全 LinkDeskConfigurationContribution 命名类型
 * 设计依据：docs/phase5_应用基础设施/V3-Phase5-设计.md §柱子2
 * 核心无知原则：Settings Editor 不知道有哪些设置项——全部从 ConfigurationRegistry 派生。
 *
 * E5.8#0d.10-7e：feature-folder 聚合器——SettingsView/ 6 子模块整迁：
 *   types（三接口）· helpers（lk）· renderControl（控件渲染）· SettingRow（单设置行）· useSettingsEvents（订阅 effect 组）。
 *   ⚠️ 原列的「ObjectEditor（对象编辑）」已于 2026-10-06 上移共享层（`@linkdesk/ui`，见尾巴 T2），本仓私有件删除。
 * E6#87d：再下沉四件——loadSettingsData（数据拉取与分组组装）· useSettingsSwitch（角色套/设置套切换）·
 *   filterGroups（搜索过滤）· GroupedKeys（组内二级标题渲染）。
 *   本文件仅剩：主组件 state + 数据装载 + JSX 编排。
 */

import { useState, useMemo, useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { InlineInput, SectionSubtitle, ManagerView, PluginIcon, isSettingsHiddenHint, type SharedIconDefault } from "@linkdesk/ui"; // M4 AI#38.12：分节副标题件（P-3）；PluginIcon = 导航行图标位（05 settings-侧栏入口图标）；SharedIconDefault = 共享图标快照值形状（04 本体组图标）
import KeybindingSettingsView from "./keybinding-settings/KeybindingSettingsView";
import useSettingsEvents from "./SettingsView/useSettingsEvents";
import { useUserOverridesIpc } from "./hooks/useUserOverridesIpc";
import { useBaselineSeedsIpc } from "./hooks/useBaselineSeedsIpc";
import { useEffectiveTokensIpc } from "./hooks/useEffectiveTokensIpc"; // E5.8#155：生效 token 集——跟随主题生效值徽标数据源
import { useConfigurationValuesIpc } from "./hooks/useConfigurationValueIpc"; // 2026-11-24 V2：dependsOn 通用求值——一次性订阅全部声明依赖键
import { loadSettingsData } from "./SettingsView/loadSettingsData";
import { resolveGroupIconManifest } from "./SettingsView/groupIcon";
import { filterGroups } from "./SettingsView/filterGroups";
import { useSettingsSwitch } from "./SettingsView/useSettingsSwitch";
import GroupedKeys from "./SettingsView/GroupedKeys";
// 「默认打开方式」管理器（壳声明 uiHint 挂载位 → 整组渲染**共享组装视图**；2026-10-06 共享化案 2.1）
import { useFileAssociationsModel } from "./file-associations-manager/useFileAssociationsModel";
import { makeGearMenus } from "./file-associations-manager/gearMenus";
import { findManagerPluginId } from "./file-associations-manager/managerHint";
import type { GroupInfo, ConfigProperty, SettingsViewProps } from "./SettingsView/types";
// E6#87d：原 SettingsView.css（630）按现有分节整段一切三——三件同为同一屏的样式，统一在此引入
import "./SettingsView.css";
import "./SettingsView-rows.css";
// 2026-10-06《分段预览色块边缘串色》案尾巴 T2：SettingsView-objectEditor.css 整件删除——
// object/array 键值编辑器上移共享层（`@linkdesk/ui` ObjectEditor，样式随件走 ObjectEditor.css）。

/* ── 组件 ── */

function SettingsView({ isActive: _isActive, tabId }: SettingsViewProps) {
  const { t } = useTranslation();

  const [activeTab, setActiveTab] = useState<"settings" | "keybindings">("settings");
  const [search, setSearch] = useState("");
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [keybindingQuery, setKeybindingQuery] = useState<string | undefined>();
  const [version, setVersion] = useState(0);

  // ── 异步数据：配置分组 + 合并 schema ──
  const [groupsRaw, setGroupsRaw] = useState<GroupInfo[]>([]);
  const [allProps, setAllProps] = useState<Record<string, ConfigProperty>>({});
  const [dataLoaded, setDataLoaded] = useState(false);

  // 04 内置配置组图标（2026-11-18）：共享图标定义快照——iconSource:"shared" 按名查的数据源。
  // 随 iconTheme:changed 广播进池（宿主默认项 app.group-* 恒静态）；订阅时池 preload 先回放缓存值
  // （硬约束 20 缓冲回放），晚订阅不丢首帧。本体组声明 icon 在渲染期配合本快照裁决（groupIcon.ts）。
  const [sharedIcons, setSharedIcons] = useState<Record<string, SharedIconDefault> | undefined>(undefined);
  useEffect(() => {
    const events = window.linkdesk?.events;
    if (!events?.on) return;
    const off = events.on("iconTheme:changed", (payload: unknown) => {
      const p = payload as { sharedIcons?: Record<string, SharedIconDefault> };
      setSharedIcons(p.sharedIcons);
    });
    return () => { off(); };
  }, []);

  // E5.8#87：用户覆盖集——来源徽标 presence 派生（单 hook 顶升，SettingRow 按需读 prop，不重复订阅）
  const userOverrides = useUserOverridesIpc();
  // E5.8#88：基准种子集——「已修改」徽标 value-vs-baseline 判定（播种值/恰与主题同值 = 主题 🎨，非用户 ✏️）
  const baselineSeeds = useBaselineSeedsIpc();
  // E5.8#155：生效 token 集——跟随主题生效值徽标数据源（父级单拉取，SettingRow 按需读 prop，不重复订阅）
  const effectiveTokens = useEffectiveTokensIpc();
  // 2026-11-24 语义归属（V2/V3）：依赖值一次性订阅——键集 = 全部 schema 的 dependsOn/descriptionWhen 声明键，
  // 通用（任何插件、任何键）；本层不再特判 app.appearanceMode。
  const dependsOnKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const prop of Object.values(allProps)) {
      if (prop.dependsOn?.key) keys.add(prop.dependsOn.key);
      if (prop.descriptionWhen?.key) keys.add(prop.descriptionWhen.key);
      if (prop.sourceActiveWhen?.key) keys.add(prop.sourceActiveWhen.key);
    }
    return [...keys].sort();
  }, [allProps]);
  const configValues = useConfigurationValuesIpc(dependsOnKeys);

  // ── 顶部通用区（E5.8#41.13）——本角色（设置套）全部候选 + 激活 id，用于切整套设置 UI ──
  const [settingsCandidates, setSettingsCandidates] = useState<{ pluginId: string; title: string; viewId?: string }[]>([]);
  const [settingsActiveId, setSettingsActiveId] = useState<string | undefined>();

  const loadData = useCallback(async () => {
    try {
      const data = await loadSettingsData(t);
      setGroupsRaw(data.groups);
      setAllProps(data.allProps);
      setSettingsCandidates(data.candidates);
      setSettingsActiveId(data.activeId);
      setDataLoaded(true);
    } catch (e) {
      console.error("[SettingsView] 加载配置数据失败:", e);
    }
  }, [t]);

  useEffect(() => { loadData(); }, [loadData, version]);

  // ── 订阅/跳转 effect 组（配置变更/插件生命周期/M1 双通道/scrollTo 双通道/快捷键契约通道）──
  useSettingsEvents({
    setVersion,
    setSearch,
    setSelectedGroup,
    setActiveTab,
    setKeybindingQuery,
    groupsRaw,
  });

  // ── 搜索过滤 ──
  const filteredGroups = useMemo(
    () => filterGroups(groupsRaw, search, allProps),
    [groupsRaw, search, allProps],
  );

  // ── 「默认打开方式」管理器（第 4 波）──
  // 组身份按**提示词**认（`uiHint: fileAssociationsManager`），⛔ 不写死壳的 pseudo pluginId
  // `file-associations`——第三方壳换了实现、只要挂载位还带同一枚 uiHint，本管理器照挂；壳没声明
  // 这个位 ⇒ `null` ⇒ 下方不发一次 IPC、导航里也不会多出这一组。
  const managerPluginId = useMemo(
    () => findManagerPluginId(groupsRaw, allProps),
    [groupsRaw, allProps],
  );
  // 数据**住这一层**（不在管理器视图里）：左侧导航的计数徽标要数管理器的 `navCount`，而管理器视图
  // 只在该组激活时才挂载——数据若住视图里，徽标在切到那组之前永远是 0（钩子第二参 = 懒加载开关）。
  const fileAssociations = useFileAssociationsModel(search, managerPluginId !== null);
  // 三处齿轮的菜单项工厂——共享组装视图**不认识命令 id**，菜单只能由消费方造（见 `gearMenus.ts`）
  const gearMenus = useMemo(
    () => makeGearMenus({ t, openWithAvailable: fileAssociations.openWithAvailable }),
    [t, fileAssociations.openWithAvailable],
  );

  const { handleRoleSwitch, handleSettingsSwitch } = useSettingsSwitch(
    tabId,
    settingsActiveId,
    settingsCandidates,
    setVersion,
  );

  // ── 默认选中第一个分组（角色分组按 role 匹配——切换激活候选不改选中）──
  const activeGroup =
    filteredGroups.find((g) =>
      g.role ? g.role === selectedGroup : g.pluginId === selectedGroup
    ) ?? filteredGroups[0] ?? null;

  // 管理器组里的**非隐藏位**键（C3c 形态）：OS 跟随开关摘了 hint ⇒ 走通用布尔行，由 `prop.group`
  // 归进二级子节；带隐藏位 hint 的键（挂载键、例外表）一行都不画——判据住共享层，⛔ 本仓不自判名单。
  const managerExtraKeys =
    managerPluginId && activeGroup?.pluginId === managerPluginId
      ? activeGroup.keys.filter((k) => !isSettingsHiddenHint(allProps[k]?.uiHint))
      : [];

  return (
    <div className="settings-editor">
      {/* 顶部通用区（E5.8#41.13）——N 套设置插件并存切换：全部入口含自身、激活高亮、
          删除任意一套 → onPluginLifecycleChange → version 重拉 → 按钮自动消失。
          位置/形态是本套 UI 的选择（官方套 = 顶部平铺条；第三方套可自选右下角胶囊等），非壳规定 */}
      {settingsCandidates.length >= 2 && (
        <div className="settings-role-switch settings-role-switch--gen">
          <span className="settings-role-switch-label">{t("激活角色套")}</span>
          {settingsCandidates.map((c) => (
            <button
              key={c.pluginId}
              className={`settings-role-switch-btn ${
                c.pluginId === settingsActiveId ? "active" : ""
              }`}
              onClick={() => handleSettingsSwitch(c.pluginId)}
            >
              {c.title}
            </button>
          ))}
        </div>
      )}
      {/* 双 tab——设置 / 快捷键 */}
      <div className="settings-tab-bar">
        <button
          className={`settings-tab ${activeTab === "settings" ? "active" : ""}`}
          onClick={() => { setActiveTab("settings"); setKeybindingQuery(undefined); }}
        >
          {t("设置")}
        </button>
        <button
          className={`settings-tab ${activeTab === "keybindings" ? "active" : ""}`}
          onClick={() => setActiveTab("keybindings")}
        >
          {t("快捷键")}
        </button>
      </div>

      {activeTab === "keybindings" ? (
        <KeybindingSettingsView initialQuery={keybindingQuery} sharedIcons={sharedIcons} />
      ) : (
        <>
          {/* 搜索栏 + Open JSON 按钮 */}
          <div className="settings-search-bar">
            <span className="codicon codicon-search settings-search-icon" />
            <InlineInput
              size="normal"
              value={search}
              onChange={setSearch}
              onConfirm={setSearch}
              onCancel={() => setSearch("")}
              placeholder={t("搜索设置")}
            />
            <button
              className="settings-json-btn"
              data-hint={t("打开设置 (JSON)")}
              onClick={async () => {
                try {
                  // 2026-11-24 语义归属（V6/A1）：宿主存储键 → 落盘路径由壳解析（文件名映射唯一源）。
                  // 旧壳无 storage.getFilePath ⇒ 兼容兜底（到期条件：minAppVersion 抬到含该面的壳版本后删；
                  // K10 豁免账本登记，过期即红）。
                  const getFilePath = window.linkdesk.storage?.getFilePath;
                  const filePath = getFilePath
                    ? await getFilePath("settings")
                    : await (async () => {
                        const dir = await window.linkdesk.path?.appDataDir?.();
                        return dir ? window.linkdesk.path.join(dir, "settings.json") : "";
                      })();
                  if (!filePath) return;
                  const pluginId = await window.linkdesk.fileAssociation.getPluginFor("json");
                  // E5.8#0d.5：与 file-tree 打开文件同一条链——显式查关联不写死编辑器插件 ID（硬约束 #10）
                  await window.linkdesk.tabs.create(pluginId || "", {
                    filePath,
                    sourceId: filePath,
                    label: "settings.json",
                    pinned: true,
                  });
                } catch { /* 静默 */ }
              }}
            >
              <span className="codicon codicon-json" />
              <span className="settings-json-label">{t("JSON")}</span>
            </button>
          </div>

          <div className="settings-body">
            {/* 左侧分组树 */}
            {/* 🔴 本组「加载中…」的省略号必须是 U+2026（单字符 …）——三点写法只存在于
                marketplace 的字典里，靠它活着等于「卸载 marketplace 后本句在英文模式露中文」
                （E6#92d B-i18n-2）。改任何一句加载文案前先确认字符是 U+2026。 */}
            <nav className="settings-nav">
              {!dataLoaded && groupsRaw.length === 0 ? (
                <div className="settings-nav-empty">{t("加载中…")}</div>
              ) : (
                <>
                  {filteredGroups.map((g) => (
                    <button
                      key={g.role ?? g.pluginId}
                      className={`settings-nav-item ${
                        activeGroup && (g.role ? g.role === activeGroup.role : g.pluginId === activeGroup.pluginId)
                          ? "active"
                          : ""
                      }`}
                      onClick={() => setSelectedGroup(g.role ?? g.pluginId)}
                    >
                      <span className="settings-nav-label">
                        {(() => {
                          // 04 内置配置组图标（2026-11-18）：插件组 = 装配期 manifest 裁决；
                          // 本体组 = 声明 icon ＋ 共享图标快照渲染期裁决（快照缺省/名字缺省 → undefined
                          // ⇒ 纯文字不空位，宁缺毋滥口径不变）
                          const art = g.iconManifest ?? resolveGroupIconManifest(undefined, g.icon, sharedIcons);
                          return art ? (
                            <PluginIcon
                              pluginId={g.pluginId}
                              manifest={art}
                              sharedIcons={sharedIcons}
                              className="settings-nav-icon"
                            />
                          ) : null;
                        })()}
                        {g.title}
                      </span>
                      <span className="settings-nav-count">
                        {g.role
                          ? g.candidates?.length ?? 0
                          : managerPluginId && g.pluginId === managerPluginId
                            ? // 管理器组**不数配置键**（整组只有一个键）：数「还有多少类要你看」
                              // = 竞争类型数 ＋ 卡片数（08 图 renderNav 口径），随搜索即时变
                              fileAssociations.model.navCount
                            : g.keys.length}
                      </span>
                    </button>
                  ))}
                  {filteredGroups.length === 0 && (
                    <div className="settings-nav-empty">{t("无匹配设置")}</div>
                  )}
                </>
              )}
            </nav>

            {/* 右侧设置表单 */}
            <div className="settings-form" key={activeGroup?.pluginId}>
              {activeGroup ? (
                <>
                  {/* 角色分组（#41.14 ⑤）：切换按钮在顶、激活套配置在下 */}
                  {activeGroup.role && activeGroup.candidates && (
                    <div className="settings-role-switch">
                      <span className="settings-role-switch-label">{t("激活角色套")}</span>
                      {activeGroup.candidates.map((c) => (
                        <button
                          key={c.pluginId}
                          className={`settings-role-switch-btn ${
                            c.pluginId === activeGroup.activeId ? "active" : ""
                          }`}
                          onClick={() => handleRoleSwitch(activeGroup.role!, c.pluginId)}
                        >
                          {c.title}
                        </button>
                      ))}
                    </div>
                  )}
                  <h2 className="settings-group-title">{activeGroup.title}</h2>
                  {/* M4 AI#38.12（P-3 拍板 A）：分区副标题——contribution 声明即渲染（未声明 = 不渲染） */}
                  {activeGroup.subtitle && <SectionSubtitle>{t(activeGroup.subtitle)}</SectionSubtitle>}
                  {managerPluginId && activeGroup.pluginId === managerPluginId ? (
                    /* 管理器组：整组渲染共享组装视图（默认皮）。共享件不认识命令 id ⇒ 三处齿轮的
                       菜单项由本仓注入；组内**非隐藏位**键（OS 跟随开关）随后走通用行——⛔ 挂载位
                       键不进 GroupedKeys，否则会出现一行泛型对象编辑器＝D1 要防的第二处写入面。 */
                    <>
                      <ManagerView
                        model={fileAssociations.model}
                        search={search}
                        loading={fileAssociations.loading}
                        ready={fileAssociations.ready}
                        error={fileAssociations.error}
                        onPick={fileAssociations.pick}
                        contestedGearItems={gearMenus.contested}
                        cardGearItems={gearMenus.card}
                        cardRowGearItems={gearMenus.cardRow}
                      />
                      {managerExtraKeys.length > 0 && (
                        <GroupedKeys
                          keys={managerExtraKeys}
                          groupDescriptions={activeGroup.groupDescriptions}
                          allProps={allProps}
                          configValues={configValues}
                          userOverrides={userOverrides}
                          baselineSeeds={baselineSeeds}
                          effectiveTokens={effectiveTokens}
                          onChange={() => setVersion((v) => v + 1)}
                        />
                      )}
                    </>
                  ) : activeGroup.keys.length > 0 ? (
                    <GroupedKeys
                      keys={activeGroup.keys}
                      groupDescriptions={activeGroup.groupDescriptions}
                      allProps={allProps}
                      configValues={configValues}
                      userOverrides={userOverrides}
                      baselineSeeds={baselineSeeds}
                      effectiveTokens={effectiveTokens}
                      onChange={() => setVersion((v) => v + 1)}
                    />
                  ) : activeGroup.role ? (
                    <div className="settings-empty">{t("激活套无配置项")}</div>
                  ) : null}
                </>
              ) : (
                <div className="settings-empty">
                  {search ? t("无匹配设置") : t("选择一个分组以开始配置")}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default SettingsView;
