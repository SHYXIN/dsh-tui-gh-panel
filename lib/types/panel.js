/**
 * The side panel itself. Three windowed sections: inbox PRs, inbox issues,
 * and the current workspace repo (open PRs with a check glyph + a
 * default-branch CI line). Long lists scroll: the selection moves through
 * every row and each section's window follows it.
 *
 * Interaction contract follows the dsh-tui side-panel props: `host.onKey`
 * while focused, `onClick` / `onWheel` per row. Rendering never throws — a
 * missing `ui` primitive or an absent store field degrades to a plain text
 * line, because the host disables a panel after three consecutive crashes.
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
/** Flat selection order: inbox PRs, inbox issues, then the repo's PRs. */
function buildRows(snap) {
    const rows = [];
    for (const item of snap.inbox) {
        if (item.kind === 'pr')
            rows.push({ url: item.url, kind: 'inbox', item });
    }
    for (const item of snap.inbox) {
        if (item.kind === 'issue')
            rows.push({ url: item.url, kind: 'inbox', item });
    }
    if (snap.repoData) {
        for (const pr of snap.repoData.prs)
            rows.push({ url: pr.url, kind: 'pr', pr });
    }
    return rows;
}
/** One wheel notch moves one row (dsh-tui reports a notch as deltaY ±3). */
function scrollRows(deltaY) {
    return Math.sign(Number(deltaY) || 0);
}
function rangeHint(total, from, to, show) {
    return total > show ? `（${from + 1}-${to}/${total}）` : '';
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
        const height = Number(props.height) || 20;
        const width = Number(props.width) || 40;
        const showFooter = height >= 4;
        const errorLine = snap.error ? 1 : 0;
        const capacity = Math.max(1, height - 1 - errorLine - (showFooter ? 1 : 0));
        // Sections in flat/selection order. The repo section renders whenever its
        // data (or the setup guide) is present; empty inbox sections collapse.
        const prInboxRows = rows.filter(r => r.kind === 'inbox' && r.item.kind === 'pr');
        const issueInboxRows = rows.filter(r => r.kind === 'inbox' && r.item.kind === 'issue');
        const repoPrRows = rows.filter(r => r.kind === 'pr');
        const hasRepoData = snap.repoData !== null;
        const sectionDefs = [];
        let offsetAcc = 0;
        for (const [key, sectionRows] of [
            ['pr', prInboxRows],
            ['issue', issueInboxRows],
            ['repo', repoPrRows],
        ]) {
            sectionDefs.push({ key, rows: sectionRows, offset: offsetAcc });
            offsetAcc += sectionRows.length;
        }
        // Header-line accounting decides how many rows can render.
        const hasPrInbox = prInboxRows.length > 0;
        const hasIssueInbox = issueInboxRows.length > 0;
        const allEmpty = prInboxRows.length === 0 && issueInboxRows.length === 0 && !hasRepoData;
        const showGuide = snap.repo === null && !hasRepoData && !snap.loading;
        const headerLines = (hasPrInbox || allEmpty ? 1 : 0)
            + (hasIssueInbox ? 1 : 0)
            + (hasRepoData ? 1 : 0)
            + (showGuide ? 1 : 0)
            + (allEmpty ? 1 : 0);
        const listBudget = Math.max(0, capacity - headerLines);
        // Equal split of the row budget across non-empty sections, remainder to
        // the earlier ones so scarce space never leaves a section at zero lines.
        const startRefs = React.useRef({ pr: 0, issue: 0, repo: 0 });
        const [sel, setSel] = React.useState(0);
        const [hover, setHover] = React.useState(null);
        const selRef = React.useRef(0);
        selRef.current = sel;
        const rowsRef = React.useRef(rows);
        rowsRef.current = rows;
        const selected = Math.min(sel, Math.max(0, rows.length - 1));
        let remaining = listBudget;
        const showOf = {};
        for (let i = 0; i < sectionDefs.length; i++) {
            const def = sectionDefs[i];
            if (def.rows.length === 0) {
                showOf[def.key] = 0;
                continue;
            }
            const left = sectionDefs.length - i;
            const share = remaining > 0 ? Math.max(1, Math.floor(remaining / left)) : 0;
            const show = Math.min(def.rows.length, share);
            showOf[def.key] = show;
            remaining = Math.max(0, remaining - show);
        }
        // Keep-selection-visible per section: adjust the window of the section
        // that owns the selection, clamp the others to their data range.
        for (const def of sectionDefs) {
            const start = startRefs.current[def.key] ?? 0;
            const show = showOf[def.key];
            const local = selected - def.offset;
            if (show > 0 && local >= 0 && local < def.rows.length) {
                let next = start;
                if (local < next)
                    next = local;
                if (local >= next + show)
                    next = local - show + 1;
                startRefs.current[def.key] = Math.max(0, Math.min(next, Math.max(0, def.rows.length - show)));
            }
            else {
                startRefs.current[def.key] = Math.max(0, Math.min(start, Math.max(0, def.rows.length - show)));
            }
        }
        const inboxFrom = startRefs.current.pr ?? 0;
        const issueFrom = startRefs.current.issue ?? 0;
        const repoFrom = startRefs.current.repo ?? 0;
        const prSlice = prInboxRows.slice(inboxFrom, inboxFrom + showOf.pr);
        const issueSlice = issueInboxRows.slice(issueFrom, issueFrom + showOf.issue);
        const repoSlice = repoPrRows.slice(repoFrom, repoFrom + showOf.repo);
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
        // arrows move (windows follow the selection), return opens the row.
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
        const openRow = (row) => {
            if (row?.url)
                deps.openUrl(row.url);
        };
        const line = (children, key, extra = {}) => h(Box, { key, height: 1, flexShrink: 0, overflow: 'hidden', ...extra }, ...children);
        const rowLine = (absIndex, row, left, right) => {
            const isSelected = focused && absIndex === selected;
            const isHover = hover === absIndex;
            const cursor = (isSelected || (isHover && !focused)) ? '❯' : ' ';
            return h(Box, {
                key: `${row.kind}-${absIndex}-${row.url ?? ''}`,
                height: 1,
                flexShrink: 0,
                overflow: 'hidden',
                onClick: () => openRow(row),
                onMouseOver: () => setHover(absIndex),
                onMouseOut: () => setHover(null),
            }, h(Text, { color: isSelected ? 'accent' : undefined }, cursor), left, ...(right ? [right] : []));
        };
        const inboxRowLine = (absIndex, row) => {
            const item = row.item;
            const tag = item.reason === 'assigned' ? 'a' : item.reason === 'authored' ? '@' : 'm';
            const tagColor = item.reason === 'assigned' ? 'cyan' : item.reason === 'authored' ? 'green' : 'magenta';
            return rowLine(absIndex, row, h(Box, { key: `in-${absIndex}`, width: Math.max(10, width - 2), flexShrink: 1, overflow: 'hidden' }, [
                h(Text, { key: 'tag', color: tagColor }, `[${tag}] `),
                h(Text, { key: 'ref', dimColor: true }, `${item.repo}#${item.number} `),
                h(Text, { key: 'title' }, item.title),
            ]));
        };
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
        // Inbox · PR
        if (hasPrInbox || allEmpty) {
            children.push(line([h(Text, { bold: true, dimColor: true }, `▼ PR ${prInboxRows.length}${rangeHint(prInboxRows.length, inboxFrom, inboxFrom + showOf.pr, showOf.pr)}`)], 'pr-head', { width }));
            if (allEmpty) {
                children.push(line([h(Text, { dimColor: true, wrap: 'truncate-end' }, snap.loading ? '…' : '空 — 没有分配/发起/提及你的 open PR 或 issue')], 'inbox-empty', { width }));
            }
            for (let i = 0; i < prSlice.length; i++) {
                children.push(inboxRowLine(inboxFrom + i, prSlice[i]));
            }
        }
        // Inbox · Issue
        if (hasIssueInbox) {
            children.push(line([h(Text, { bold: true, dimColor: true }, `▼ Issue ${issueInboxRows.length}${rangeHint(issueInboxRows.length, issueFrom, issueFrom + showOf.issue, showOf.issue)}`)], 'issue-head', { width }));
            for (let i = 0; i < issueSlice.length; i++) {
                children.push(inboxRowLine(prInboxRows.length + issueFrom + i, issueSlice[i]));
            }
        }
        // Current repo
        if (hasRepoData) {
            const rd = snap.repoData;
            const last = rd.runs[0];
            const g = runGlyph(last);
            children.push(line([h(Text, { bold: true, dimColor: true }, `▼ ${rd.repo} `),
                h(Text, { color: g.color }, `${g.glyph} CI`),
                h(Text, { dimColor: true }, last ? ` ${last.workflowName}` : ''),
                h(Text, { dimColor: true }, ` · PR ${repoPrRows.length}${rangeHint(repoPrRows.length, repoFrom, repoFrom + showOf.repo, showOf.repo)}`)], 'repo-head', { width }));
            if (repoPrRows.length === 0) {
                children.push(line([h(Text, { dimColor: true }, '无 open PR')], 'pr-empty', { width }));
            }
            for (let j = 0; j < repoSlice.length; j++) {
                const row = repoSlice[j];
                const abs = prInboxRows.length + issueInboxRows.length + repoFrom + j;
                const pr = row.pr;
                const cg = checkGlyph(pr.check);
                children.push(rowLine(abs, row, h(Box, { key: `rp-${abs}`, width: Math.max(8, width - 4), flexShrink: 1, overflow: 'hidden' }, [
                    h(Text, { key: 'num', dimColor: true }, `#${pr.number} `),
                    h(Text, { key: 'title' }, pr.title),
                ]), h(Text, { key: `chk-${abs}`, color: cg.color }, ` ${cg.glyph}`)));
            }
        }
        else if (showGuide) {
            children.push(line([h(Text, { dimColor: true, wrap: 'truncate-end' }, '▼ 当前仓库：未识别（在此目录启动 dsh，或配置 repo: "owner/name"）')], 'repo-guide', { width }));
        }
        // Footer hint
        if (showFooter) {
            children.push(line([h(Text, { dimColor: true, wrap: 'truncate-end' }, focused ? '↑↓/滚轮 移动 · Enter 打开 · R 刷新' : 'Ctrl+B 聚焦后可用键盘')], 'footer', { width }));
        }
        return h(Box, {
            flexDirection: 'column',
            height,
            width,
            onWheel: (event) => {
                const delta = scrollRows(event?.deltaY);
                if (!delta)
                    return;
                setSel((s) => Math.min(Math.max(0, rowsRef.current.length - 1), s + delta));
            },
        }, ...children);
    };
}
