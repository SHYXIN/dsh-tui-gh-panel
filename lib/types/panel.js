/**
 * The side panel itself. Renders two sections: the global inbox (open
 * PRs/issues assigned to or mentioning the logged-in account) and the current
 * workspace repo (open PRs with a check glyph + a default-branch CI line).
 *
 * Interaction contract follows the dsh-tui side-panel props: `host.onKey`
 * while focused, `onClick` per row. Rendering never throws — a missing `ui`
 * primitive or an absent store field degrades to a plain text line, because
 * the host disables a panel after three consecutive crashes.
 */
function checkGlyph(check) {
    switch (check) {
        case 'passing': return { glyph: '✓', color: 'green' };
        case 'failing': return { glyph: '✗', color: 'red' };
        case 'pending': return { glyph: '●', color: 'yellow' };
        default: return { glyph: '·' };
    }
}
function runGlyph(run) {
    if (!run)
        return { glyph: '·' };
    if (/IN_PROGRESS|QUEUED|PENDING|RUNNING/i.test(run.status))
        return { glyph: '●', color: 'yellow' };
    const c = (run.conclusion ?? '').toUpperCase();
    if (c === 'SUCCESS' || c === 'NEUTRAL')
        return { glyph: '✓', color: 'green' };
    if (c === '')
        return { glyph: '·' };
    return { glyph: '✗', color: 'red' };
}
function buildRows(snap) {
    const rows = [];
    for (const item of snap.inbox)
        rows.push({ url: item.url, kind: 'inbox', item });
    if (snap.repoData)
        for (const pr of snap.repoData.prs)
            rows.push({ url: pr.url, kind: 'pr', pr });
    return rows;
}
export function createPanel(deps) {
    const { store } = deps;
    return function GhPanel(props) {
        const React = props.React;
        const ui = props.ui ?? {};
        const host = props.host ?? {};
        const focused = Boolean(props.focused);
        const h = React.createElement;
        const { Box, Text } = ui;
        const snap = React.useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
        const rows = React.useMemo(() => buildRows(snap), [snap]);
        // Height budget: header + error are fixed; the rest splits between the
        // two sections, inbox first but never squeezing the repo section away.
        const height = Number(props.height) || 20;
        const width = Number(props.width) || 40;
        const showFooter = height >= 4;
        const errorLine = snap.error ? 1 : 0;
        const capacity = Math.max(1, height - 1 - errorLine - (showFooter ? 1 : 0));
        const inboxRows = rows.filter(r => r.kind === 'inbox');
        const prRows = rows.filter(r => r.kind === 'pr');
        const hasRepoSection = Boolean(snap.repoData) || snap.repo === null;
        const sectionHeads = hasRepoSection ? 2 : 1;
        const listBudget = Math.max(0, capacity - sectionHeads);
        const inboxCap = Math.min(inboxRows.length, Math.max(0, Math.ceil(listBudget * 0.6)));
        const prCap = Math.min(prRows.length, Math.max(0, listBudget - inboxCap));
        const inboxSlice = inboxRows.slice(0, inboxCap);
        const prSlice = prRows.slice(0, prCap);
        // Selection lives on the rows that are actually rendered — letting it
        // walk into unrendered rows made the cursor vanish at the bottom edge.
        const visibleRows = React.useMemo(() => [...inboxSlice, ...prSlice], [snap, height]);
        const [sel, setSel] = React.useState(0);
        const [hover, setHover] = React.useState(null);
        const selRef = React.useRef(0);
        selRef.current = sel;
        const rowsRef = React.useRef(visibleRows);
        rowsRef.current = visibleRows;
        // Refresh when the panel becomes visible with no data yet (first open,
        // or the host remounted us after another tab was active).
        const visibleRef = React.useRef(false);
        React.useEffect(() => {
            const wasVisible = visibleRef.current;
            visibleRef.current = Boolean(props.visible);
            if (!wasVisible && props.visible && !snap.lastUpdated && !snap.loading)
                deps.refresh();
        }, [props.visible]);
        // Keyboard: only while the host says the panel is focused. `r` refreshes,
        // arrows move, return opens the selected row in the browser.
        React.useEffect(() => {
            if (typeof host.onKey !== 'function')
                return undefined;
            return host.onKey((event) => {
                const key = event.key ?? {};
                if (key.upArrow) {
                    event.preventDefault();
                    setSel((s) => Math.max(0, s - 1));
                    return;
                }
                if (key.downArrow) {
                    event.preventDefault();
                    setSel((s) => Math.min(Math.max(0, rowsRef.current.length - 1), s + 1));
                    return;
                }
                if (key.return) {
                    event.preventDefault();
                    const row = rowsRef.current[selRef.current];
                    if (row?.url)
                        deps.openUrl(row.url);
                    return;
                }
                if (event.input === 'r' || event.input === 'R') {
                    event.preventDefault();
                    deps.refresh();
                }
            });
        }, [host]);
        const selected = Math.min(sel, Math.max(0, visibleRows.length - 1));
        const openRow = (row) => {
            if (row?.url)
                deps.openUrl(row.url);
        };
        const line = (children, key, extra = {}) => h(Box, { key, height: 1, flexShrink: 0, overflow: 'hidden', ...extra }, ...children);
        const rowLine = (index, row, left, right) => {
            const isSelected = focused && index === selected;
            const isHover = hover === index;
            const cursor = (isSelected || (isHover && !focused)) ? '❯' : ' ';
            return h(Box, {
                key: `${row.kind}-${index}-${row.url ?? ''}`,
                height: 1,
                flexShrink: 0,
                overflow: 'hidden',
                onClick: () => openRow(row),
                onMouseOver: () => setHover(index),
                onMouseOut: () => setHover(null),
            }, h(Text, { color: isSelected ? 'accent' : undefined }, cursor), left, ...(right ? [right] : []));
        };
        let rowCursor = -1;
        const absIndex = () => { rowCursor += 1; return rowCursor; };
        const children = [];
        // Header
        const updated = snap.lastUpdated
            ? ` ${Math.max(0, Math.round((Date.now() - Date.parse(snap.lastUpdated)) / 1000))}s 前`
            : '';
        children.push(line([
            h(Text, { color: 'accent', bold: true }, '⎇ GitHub'),
            h(Text, { dimColor: true }, snap.login ? ` ${snap.login} ·` : ' ·'),
            snap.loading
                ? h(Text, { color: 'yellow' }, ' 刷新中…')
                : h(Text, { dimColor: true }, updated || ' 未刷新'),
        ], 'header', { width }));
        // Error
        if (snap.error) {
            children.push(line([h(Text, { color: 'red', wrap: 'truncate-end' }, `✗ ${snap.error}`)], 'error', { width }));
        }
        // Inbox section
        children.push(line([h(Text, { bold: true, dimColor: true }, `▼ 收件箱 ${snap.inbox.length}`)], 'inbox-head', { width }));
        if (inboxSlice.length === 0) {
            children.push(line([h(Text, { dimColor: true, wrap: 'truncate-end' }, snap.loading ? '…' : '空 — 没有分配或提及你的 open PR/issue')], 'inbox-empty', { width }));
        }
        else {
            for (const row of inboxSlice) {
                const item = row.item;
                const i = absIndex();
                const tag = item.reason === 'assigned' ? 'a' : item.reason === 'authored' ? '@' : 'm';
                const tagColor = item.reason === 'assigned' ? 'cyan' : item.reason === 'authored' ? 'green' : 'magenta';
                children.push(rowLine(i, row, h(Box, { key: `in-${i}`, width: Math.max(10, width - 2), flexShrink: 1, overflow: 'hidden' }, [
                    h(Text, { key: 'tag', color: tagColor }, `[${tag}] `),
                    h(Text, { key: 'ref', dimColor: true }, `${item.repo}#${item.number} `),
                    h(Text, { key: 'title' }, item.title),
                ])));
            }
        }
        // Repo section
        if (hasRepoSection) {
            if (snap.repoData) {
                const rd = snap.repoData;
                const last = rd.runs[0];
                const g = runGlyph(last);
                children.push(line([h(Text, { bold: true, dimColor: true }, `▼ ${rd.repo} `),
                    h(Text, { color: g.color }, `${g.glyph} CI`),
                    h(Text, { dimColor: true }, last ? ` ${last.workflowName}` : '')], 'repo-head', { width }));
                if (prSlice.length === 0) {
                    children.push(line([h(Text, { dimColor: true }, '无 open PR')], 'pr-empty', { width }));
                }
                else {
                    for (const row of prSlice) {
                        const pr = row.pr;
                        const i = absIndex();
                        const cg = checkGlyph(pr.check);
                        children.push(rowLine(i, row, h(Box, { key: `pr-${i}`, width: Math.max(8, width - 4), flexShrink: 1, overflow: 'hidden' }, [
                            h(Text, { key: 'num', dimColor: true }, `#${pr.number} `),
                            h(Text, { key: 'title' }, pr.title),
                        ]), h(Text, { key: `chk-${i}`, color: cg.color }, ` ${cg.glyph}`)));
                    }
                }
            }
            else if (snap.repo === null && !snap.loading) {
                children.push(line([h(Text, { dimColor: true, wrap: 'truncate-end' }, '▼ 当前仓库：未识别（在此目录启动 dsh，或配置 repo: "owner/name"）')], 'repo-guide', { width }));
            }
        }
        // Footer hint
        if (showFooter) {
            children.push(line([h(Text, { dimColor: true, wrap: 'truncate-end' }, focused ? '↑↓ 选择 · Enter 打开 · R 刷新' : 'Ctrl+B 聚焦后可用键盘')], 'footer', { width }));
        }
        return h(Box, { flexDirection: 'column', height, width }, ...children);
    };
}
