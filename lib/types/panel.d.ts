/**
 * GitHub panel — 五段窗口化 + 仓库速览：PR 收件箱 / Issues /
 * Discussions / 当前仓库 CI / 仓库速览。段标题常驻（空段显示标题 + 空态），
 * 折叠只留标题行并让出预算；段窗口随选择移动。
 *
 * 语义色板见 semantics.ts（一词一色）。渲染永不抛异常。
 */
import type { GhStore } from './store.js';
export interface PanelDeps {
    store: GhStore;
    openUrl: (url: string) => void;
    refresh: () => void;
}
export declare function createPanel(deps: PanelDeps): (props: any) => any;
//# sourceMappingURL=panel.d.ts.map