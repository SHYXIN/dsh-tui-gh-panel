/**
 * GitHub panel — 四段窗口化：PR 收件箱 / Issues / Discussions / 仓库速览。
 * 段标题常驻（空段标 (空)）；段窗口随选择移动；URL 锚定选择；变化标记。
 * 当前仓库 CI 信号并入 PR 收件箱行（statusCheckRollup → 行尾 glyph/失败名）。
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