/**
 * 快捷键行模型直测——纯函数层（先例 effectiveBadge/deriveSourceBadge）。
 * 覆盖：buildRows（归属/多绑定/hidden 排除/孤儿拆分/来源四态）· computeKeyGroups（when-aware 双轨）
 * · chordMatchesBinding（集合等价＋子串回退）· chordFromEvent 归一。
 */

import { describe, expect, it } from "vitest";
import {
  buildRows,
  chordFromEvent,
  chordMatchesBinding,
  computeKeyGroups,
  ownerLabel,
  sourceLabel,
  type CommandDTO,
} from "./keybindingRowModel";

const t = (key: string) => `«${key}»`;
const NO_NAMES = {};

const CMD = (over: Partial<CommandDTO> & { id: string }): CommandDTO => ({
  title: over.id,
  ...over,
});

describe("buildRows", () => {
  it("壳命令归属 app → 显示名走 t(壳)；插件归属吃喂入表", () => {
    const { rows } = buildRows(
      [CMD({ id: "app.openSettings", pluginId: "app" }), CMD({ id: "file-tree.newFile", pluginId: "file-tree" })],
      [],
      new Set(["file-tree"]),
      { "file-tree": "文件树" },
      t,
    );
    expect(rows[0].owner).toBe("builtin");
    expect(rows[0].ownerLabel).toBe("«内置命令»");
    expect(rows[1].ownerLabel).toBe("文件树");
  });

  it("多绑定成数组不折叠；来源四态按首键；未绑定显示未绑定", () => {
    const { rows } = buildRows(
      [CMD({ id: "editor.find", pluginId: "editor" })],
      [
        { command: "editor.find", key: "Ctrl+F", source: "plugin" },
        { command: "editor.find", key: "Ctrl+K Ctrl+F", source: "user", when: "viewFocus == 'editor'" },
      ],
      new Set(["editor"]),
      NO_NAMES,
      t,
    );
    expect(rows[0].keys).toHaveLength(2);
    expect(rows[0].sourceLabel).toBe(sourceLabel("plugin", t, true));
    expect(rows[0].sourceLabel).toBe(t("插件默认键"));
    expect(rows[0].when).toBe(undefined);
  });

  it("hiddenInKeybindings 整条不进页", () => {
    const { rows } = buildRows(
      [CMD({ id: "quickpick.show", hiddenInKeybindings: true }), CMD({ id: "app.about" })],
      [],
      new Set(),
      NO_NAMES,
      t,
    );
    expect(rows.map((r) => r.command)).toEqual(["app.about"]);
  });

  it("孤儿：绑定有、命令无 → 拆出并按命令归并", () => {
    const { rows, orphans } = buildRows(
      [CMD({ id: "app.about" })],
      [
        { command: "legacy.a", key: "Ctrl+1", source: "user" },
        { command: "legacy.a", key: "Ctrl+2", source: "user" },
        { command: "legacy.b", key: "Ctrl+3", source: "builtin" },
      ],
      new Set(),
      NO_NAMES,
      t,
    );
    expect(rows).toHaveLength(1);
    expect(orphans).toHaveLength(2);
    expect(orphans[0].command).toBe("legacy.a");
    expect(orphans[0].keys).toHaveLength(2);
    expect(orphans[1].command).toBe("legacy.b");
  });

  it("未绑定行 sourceLabel = 未绑定", () => {
    expect(sourceLabel(undefined, t, false)).toBe(t("未绑定"));
    const { rows } = buildRows([CMD({ id: "a.b" })], [], new Set(), NO_NAMES, t);
    expect(rows[0].sourceLabel).toBe(t("未绑定"));
    expect(rows[0].hasParams).toBe(false);
  });

  it("hasParams / userOnly 落行", () => {
    const { rows } = buildRows(
      [
        CMD({ id: "m.add", params: [{ name: "url" }] }),
        CMD({ id: "m.gate", userOnly: true }),
      ],
      [],
      new Set(),
      NO_NAMES,
      t,
    );
    expect(rows[0].hasParams).toBe(true);
    expect(rows[1].userOnly).toBe(true);
  });
});

describe("computeKeyGroups", () => {
  const b = (key: string, when?: string) => ({ key, source: "plugin", when });

  it("壳冲突集为权威红；同键全异非空 when = 同键多域绿", () => {
    const bindings = [b("Ctrl+Shift+P"), b("Ctrl+Shift+P"), b("Ctrl+N", "a == 1"), b("Ctrl+N", "b == 2")];
    const kg = computeKeyGroups(bindings, [{ key: "Ctrl+Shift+P" }]);
    expect(kg.conflict.has("Ctrl+Shift+P")).toBe(true);
    expect(kg.multi.has("Ctrl+N")).toBe(true);
    expect(kg.conflict.has("Ctrl+N")).toBe(false);
  });

  it("同键含无条件绑定 = 冲突（不上绿）——即使注册表漏报也有客户端底线", () => {
    const bindings = [b("Ctrl+N"), b("Ctrl+N", "a == 1")];
    const kg = computeKeyGroups(bindings, []);
    expect(kg.conflict.has("Ctrl+N")).toBe(true);
    expect(kg.multi.has("Ctrl+N")).toBe(false);
  });
});

describe("chord 匹配", () => {
  it("集合等价：修饰符顺序与大小写无关", () => {
    expect(chordMatchesBinding("Ctrl+Shift+P", "Shift+Ctrl+P")).toBe(true);
    expect(chordMatchesBinding("ctrl+shift+p", "Ctrl+Shift+P")).toBe(true);
    expect(chordMatchesBinding("Ctrl+Shift+P", "Ctrl+P")).toBe(false);
  });

  it("子串回退：片段 chord 能命中", () => {
    expect(chordMatchesBinding("Ctrl+N", "Ctrl+N foo")).toBe(true);
  });

  it("chordFromEvent 归一 + 修饰键单按不收", () => {
    expect(
      chordFromEvent({ key: "p", ctrlKey: true, altKey: false, shiftKey: true, metaKey: false })
    ).toBe("Ctrl+Shift+P");
    expect(chordFromEvent({ key: " ", ctrlKey: false, altKey: false, shiftKey: false, metaKey: false })).toBe("Space");
  });
});

describe("ownerIdentity / ownerLabel", () => {
  it("壳内属主归并：app/ai-bridge/未知 → builtin → 内置命令", () => {
    expect(ownerLabel(undefined, new Set(), NO_NAMES, t)).toBe("«内置命令»");
    expect(ownerLabel("ai-bridge", new Set(["editor"]), NO_NAMES, t)).toBe("«内置命令»");
    expect(ownerLabel("unknown-plugin", new Set(), NO_NAMES, t)).toBe("«内置命令»"); // 非已装插件＝壳内属主 → 归并
    expect(ownerLabel("file-tree", new Set(["file-tree"]), { "file-tree": "文件树" }, t)).toBe("文件树");
  });
});
