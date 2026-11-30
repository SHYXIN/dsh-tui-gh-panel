/**
 * GitHub panel — 四段窗口化：PR 收件箱 / Issues / Discussions / 仓库速览。
 * 仓库速览段内含 Starred 子区（行首 ★，紧随自有仓库之后）。
 * 段标题常驻（空段标 (空)）；段窗口随选择移动；URL 锚定选择；变化标记。
 * 语义色板见 semantics.ts。渲染永不抛异常。
 */
import type { GhStore } from './store.js';
export interface PanelDeps {
    store: GhStore;
    openUrl: (url: string) => void;
    refresh: () => void;
}
export declare function createPanel(deps: PanelDeps): (props: any) => any;
//# sourceMappingURL=panel.d.ts.map