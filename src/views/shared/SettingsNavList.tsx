/**
 * SettingsNavList——设置插件「一级侧栏」的**唯一渲染件**（2026-11-30 归一化抽取，#5-① 实机打回）。
 *
 * 消费方（两页同源，⛔ 任何一方再造第二个导航）：
 *   · SettingsView（普通设置）——items = 配置贡献组（icon/标题经 resolveGroupIconManifest 宿主解析）；
 *   · KeybindingSettingsView（快捷键）——items = 命令归属身份（PluginIcon 喂 pluginManager.list() 的
 *     manifest 子集 {icon, iconSource}；显示名 = 宿主边界已解析的 manifest.name）。
 *
 * 契约（＝用户说的「接口」）：
 *   items[]: { key, label, count?, iconManifest?, iconPluginId?, active? }
 *     · label        已解析显示名（宿主解析纪律——组件不翻译、不回退 pluginId）
 *     · count        侧栏计数（undefined = 不渲染计数位）
 *     · iconManifest PluginIcon 的 manifest art（含 icon/iconSource；缺省 = 纯文字不空位，宁缺毋滥）
 *     · iconPluginId PluginIcon 渲染属主（缺省 = 无图标）
 *   · 加载态（loading）与空态（emptyText）由调用方给文案，组件只渲染。
 *
 * 样式复用 SettingsView.css 的 .settings-nav-*（同一插件一张样式表——硬约束 23）——两页天然同款。
 */

import { PluginIcon, type SharedIconDefault } from "@linkdesk/ui";

export interface SettingsNavItem {
  key: string;
  label: string;
  count?: number | string;
  iconManifest?: unknown;
  iconPluginId?: string;
  active?: boolean;
}

export interface SettingsNavListProps {
  items: SettingsNavItem[];
  activeKey?: string | null;
  onSelect: (key: string) => void;
  /** 共享图标快照（iconSource: "shared" 按名查——宿主 iconTheme:changed 广播，SettingsView 持有） */
  sharedIcons?: Record<string, SharedIconDefault>;
  /** items 为空时的空态文案（传了才渲染空态） */
  emptyText?: string;
  /** 加载态——true 时只渲染 loading 文案（loadingText） */
  loading?: boolean;
  loadingText?: string;
  ariaLabel?: string;
}

export function SettingsNavList({
  items,
  activeKey,
  onSelect,
  sharedIcons,
  emptyText,
  loading,
  loadingText,
  ariaLabel,
}: SettingsNavListProps) {
  return (
    <nav className="settings-nav" aria-label={ariaLabel}>
      {loading ? (
        <div className="settings-nav-empty">{loadingText}</div>
      ) : (
        <>
          {items.map((it) => (
            <button
              key={it.key}
              className={`settings-nav-item ${it.active ? "active" : ""}`}
              aria-current={it.active ? "true" : undefined}
              onClick={() => onSelect(it.key)}
            >
              <span className="settings-nav-label">
                {(() => {
                  const art = it.iconManifest;
                  return art && it.iconPluginId ? (
                    <PluginIcon
                      pluginId={it.iconPluginId}
                      manifest={art}
                      sharedIcons={sharedIcons}
                      className="settings-nav-icon"
                    />
                  ) : null;
                })()}
                {it.label}
              </span>
              {it.count !== undefined && <span className="settings-nav-count">{it.count}</span>}
            </button>
          ))}
          {items.length === 0 && emptyText && <div className="settings-nav-empty">{emptyText}</div>}
        </>
      )}
    </nav>
  );
}

export default SettingsNavList;
