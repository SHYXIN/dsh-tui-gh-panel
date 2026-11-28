/**
 * GitHub panel — 五段窗口化 + 仓库速览：PR 收件箱 / Issues /
 * Discussions / 当前仓库 CI / 仓库速览。段标题常驻（空段显示标题 + 空态），
 * 折叠只留标题行并让出预算；段窗口随选择移动。
 *
 * 语义色板见 semantics.ts（一词一色）。渲染永不抛异常。
 */
import { SEM } from './semantics.js';
function checkGlyph(check) {
    switch (check) {
        case 'passing': return { glyph: '✓', color: SEM.checkPass };
        case 'failing': return { glyph: '✗', color: SEM.checkFail };
        case 'pending': return { glyph: '●', color: SEM.checkPending };
        default: return { glyph: '·' };
    }
}
function runGlyph(run) {
    if (!run)
        return { glyph: '·' };
    if (/IN_PROGRESS|QUEUED|PENDING|RUNNING/i.test(run.status))
        return { glyph: '●', color: SEM.checkPending };
    const c = (run.conclusion ?? '').toUpperCase();
    if (c === 'SUCCESS' || c === 'NEUTRAL')
        return { glyph: '✓', color: SEM.checkPass };
    if (c === '')
        return { glyph: '·' };
    return { glyph: '✗', color: SEM.checkFail };
}
function tagGlyphOf(item) {
    return item.reason === 'assigned' ? 'a' : item.reason === 'authored' ? '@' : item.reason === 'review-requested' ? 'r' : 'm';
}
/** Flat selection order: PR / Issue / Discussions / 当前仓库 CI / 仓库速览。 */
function buildAllRows(snap, filterText) {
    const ft = filterText.trim().toLowerCase();
    const match = (s) => ft === '' || s.toLowerCase().includes(ft);
    const rows = [];
    for (const item of snap.inbox) {
        if (item.kind === 'pr' && match(`${item.repo} ${item.title}`))
            rows.push({ url: item.url, kind: 'pr', item });
    }
    for (const item of snap.inbox) {
        if (item.kind === 'issue' && match(`${item.repo} ${item.title}`))
            rows.push({ url: item.url, kind: 'issue', item });
    }
    for (const d of snap.discussions)
        rows.push({ url: d.url, kind: 'disc', disc: d });
    if (snap.repoData) {
        for (const pr of snap.repoData.prs)
            rows.push({ url: pr.url, kind: 'repo', pr });
    }
    for (const r of snap.repoList) {
        rows.push({ url: `https://github.com/${r.nameWithOwner}`, kind: 'repos', repoList: r });
    }
    return rows;
}
function relativeDays(updatedAt) {
    if (!updatedAt)
        return 0;
    return Math.floor((Date.now() - Date.parse(updatedAt)) / 86_400_000);
}
/** Stable identity of a row across refreshes: URL plus its last change. */
function rowKey(row) {
    const at = row.item?.updatedAt ?? row.disc?.updatedAt ?? row.pr?.updatedAt ?? row.repoList?.pushedAt ?? '';
    return `${row.url ?? ''}|${at}`;
}
function scrollRows(deltaY) {
    return Math.sign(Number(deltaY) || 0);
}
function rangeHint(total, from, to, show) {
    return total > show ? `(${from + 1}-${to}/${total})` : '';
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
        // Filter mode (`f`): keystrokes edit a live substring filter over the
        // PR/Issue rows. Esc clears and exits; re-entering restores the last word.
        const [filter, setFilter] = React.useState({ open: false, text: '' });
        const lastFilterRef = React.useRef('');
        const filterRef = React.useRef(filter);
        filterRef.current = filter;
        const ftext = filter.text.trim().toLowerCase();
        const rows = React.useMemo(() => buildAllRows(snap, ftext), [snap, ftext]);
        const height = Number(props.height) || 20;
        const width = Number(props.width) || 40;
        const showFooter = height >= 4;
        const errorLine = snap.error ? 1 : 0;
        const capacity = Math.max(1, height - 1 - errorLine - (showFooter ? 1 : 0));
        const prRows = rows.filter(r => r.kind === 'pr');
        const issueRows = rows.filter(r => r.kind === 'issue');
        const discRows = rows.filter(r => r.kind === 'disc');
        const repoRows = rows.filter(r => r.kind === 'repo');
        const repoListRows = rows.filter(r => r.kind === 'repos');
        const filterNoMatch = ftext !== '' && prRows.length === 0 && issueRows.length === 0;
        const fold = snap.fold;
        const sections = [
            { key: 'pr', rows: prRows },
            { key: 'issue', rows: issueRows },
            { key: 'disc', rows: discRows },
            { key: 'repo', rows: repoRows },
            { key: 'repos', rows: repoListRows },
        ];
        const visibleSections = [];
        let vacc = 0;
        for (const def of sections) {
            if (!fold[def.key] && def.rows.length > 0) {
                visibleSections.push({ key: def.key, rows: def.rows, visOffset: vacc });
                vacc += def.rows.length;
            }
        }
        const visibleRows = React.useMemo(() => sections.filter(d => !fold[d.key] && d.rows.length > 0).flatMap(d => d.rows), [rows, fold.pr, fold.issue, fold.disc, fold.repo, fold.repos]);
        const [sel, setSel] = React.useState(0);
        const [hover, setHover] = React.useState(null);
        const selRef = React.useRef(0);
        selRef.current = sel;
        const rowsRef = React.useRef(visibleRows);
        rowsRef.current = visibleRows;
        const sectionsRef = React.useRef(visibleSections);
        sectionsRef.current = visibleSections;
        const selected = Math.min(sel, Math.max(0, visibleRows.length - 1));
        // URL-anchored selection: refreshes reorder rows, cursor follows the entry.
        const lastUrlRef = React.useRef(null);
        lastUrlRef.current = visibleRows[selected]?.url ?? null;
        React.useEffect(() => {
            const url = lastUrlRef.current;
            if (!url)
                return;
            const idx = rowsRef.current.findIndex((r) => r.url === url);
            if (idx >= 0 && idx !== selRef.current)
                setSel(idx);
        }, [rows]);
        // Seen-set: leaving the panel marks everything seen; rows that changed or
        // appeared while away render with a marker on return. First load primes.
        const seenRef = React.useRef(new Set());
        const primedRef = React.useRef(false);
        React.useEffect(() => {
            if (!props.visible) {
                for (const r of rowsRef.current)
                    seenRef.current.add(rowKey(r));
                return;
            }
            if (!primedRef.current && snap.lastUpdated) {
                for (const r of rowsRef.current)
                    seenRef.current.add(rowKey(r));
                primedRef.current = true;
            }
        }, [props.visible, snap.lastUpdated]);
        const isNewRow = (row) => !seenRef.current.has(rowKey(row));
        const newCountOf = (sectionRows) => sectionRows.reduce((n, r) => n + (isNewRow(r) ? 1 : 0), 0);
        // 段标题常驻：五个段头固定渲染（空段在标题内标 (空)），预算固定可预期。
        const headerLines = 5 + (ftext !== '' || filter.open ? 1 : 0);
        const listBudget = Math.max(0, capacity - headerLines);
        const startRefs = React.useRef({ pr: 0, issue: 0, disc: 0, repo: 0, repos: 0 });
        let remaining = listBudget;
        const showOf = { pr: 0, issue: 0, disc: 0, repo: 0, repos: 0 };
        for (let i = 0; i < visibleSections.length; i++) {
            const def = visibleSections[i];
            const left = visibleSections.length - i;
            const share = remaining > 0 ? Math.max(1, Math.floor(remaining / left)) : 0;
            const show = Math.min(def.rows.length, share);
            showOf[def.key] = show;
            remaining = Math.max(0, remaining - show);
        }
        for (const def of visibleSections) {
            const start = startRefs.current[def.key] ?? 0;
            const show = showOf[def.key];
            const local = selected - def.visOffset;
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
        const sliceOf = (key) => {
            const def = visibleSections.find(d => d.key === key);
            if (!def)
                return { from: 0, rows: [] };
            const from = startRefs.current[key] ?? 0;
            return { from, rows: def.rows.slice(from, from + showOf[key]) };
        };
        const prWin = sliceOf('pr');
        const issueWin = sliceOf('issue');
        const discWin = sliceOf('disc');
        const repoWin = sliceOf('repo');
        const reposWin = sliceOf('repos');
        // Refresh when the panel becomes visible with no data yet (first open,
        // or the host remounted us after another tab was active).
        const visibleRef = React.useRef(false);
        React.useEffect(() => {
            const wasVisible = visibleRef.current;
            visibleRef.current = Boolean(props.visible);
            if (!wasVisible && props.visible && !snap.lastUpdated && !snap.loading)
                deps.refresh();
        }, [props.visible]);
        // Keyboard: filter mode keeps ↑↓/Enter working; digits fold sections;
        // `a` collapses/expands all; ←→ are left to the host capsule switching.
        React.useEffect(() => {
            if (typeof host.onKey !== 'function')
                return undefined;
            return host.onKey((event) => {
                const key = event.key ?? {};
                if (filterRef.current.open) {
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
                    if (key.backspace) {
                        event.preventDefault();
                        setFilter((f) => ({ ...f, text: f.text.slice(0, -1) }));
                        return;
                    }
                    if (key.escape || event.input === 'escape') {
                        event.preventDefault();
                        lastFilterRef.current = filterRef.current.text;
                        setFilter({ open: false, text: '' });
                        return;
                    }
                    const ch = event.input;
                    if (typeof ch === 'string' && ch.length === 1 && !key.ctrl && !key.meta) {
                        event.preventDefault();
                        setFilter((f) => ({ ...f, text: f.text + ch }));
                    }
                    return;
                }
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
                if (event.input >= '1' && event.input <= '5') {
                    event.preventDefault();
                    const order = ['pr', 'issue', 'disc', 'repo', 'repos'];
                    store.toggleFold(order[Number(event.input) - 1]);
                    return;
                }
                if (event.input === 'a' || event.input === 'A') {
                    event.preventDefault();
                    const f = store.getSnapshot().fold;
                    if (f.pr && f.issue && f.disc && f.repo && f.repos)
                        store.collapseAll();
                    else
                        store.expandAll();
                    return;
                }
                if (event.input === 'f' || event.input === 'F') {
                    event.preventDefault();
                    setFilter({ open: true, text: lastFilterRef.current });
                    return;
                }
                if (event.input === 's' || event.input === 'S') {
                    event.preventDefault();
                    deps.refresh();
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
        const sectionHead = (defKey, folded, inner) => line(inner, `${defKey}-head`, {
            width,
            onClick: () => store.toggleFold(defKey),
            onMouseOver: () => setHover(-1),
            onMouseOut: () => setHover(null),
        });
        const rowLine = (absIndex, row, leftFactory, right) => {
            const isSelected = focused && absIndex === selected;
            const isHover = hover === absIndex;
            const isNew = isNewRow(row);
            const cursor = (isSelected || (isHover && !focused)) ? '❯' : isNew ? '•' : ' ';
            const cursorColor = isSelected ? SEM.selected : isNew ? SEM.isNew : undefined;
            const rowColor = isSelected ? SEM.selected : undefined;
            return h(Box, {
                key: `${row.kind}-${absIndex}-${row.url ?? ''}`,
                height: 1,
                flexShrink: 0,
                overflow: 'hidden',
                onClick: () => openRow(row),
                onMouseOver: () => setHover(absIndex),
                onMouseOut: () => setHover(null),
            }, h(Text, { color: cursorColor }, cursor), leftFactory(rowColor), ...(right ? [right] : []));
        };
        const inboxRowLine = (absIndex, row) => {
            const item = row.item;
            const isSelected = focused && absIndex === selected;
            const rowColor = isSelected ? SEM.selected : undefined;
            const badge = item.kind === 'pr' && item.reviewDecision === 'CHANGES_REQUESTED'
                ? h(Text, { key: 'rd', color: SEM.reviewChanges }, ' ✗CR')
                : item.kind === 'pr' && item.reviewDecision === 'APPROVED'
                    ? h(Text, { key: 'ok', color: SEM.reviewApproved }, ' ✓OK')
                    : null;
            const comments = item.kind === 'pr' && (item.comments ?? 0) > 0
                ? h(Text, { key: 'cm', dimColor: rowColor ? undefined : true }, ` ↩${item.comments}`)
                : null;
            const aging = relativeDays(item.updatedAt);
            const agingText = aging >= 1
                ? h(Text, { key: 'age', dimColor: rowColor ? undefined : true }, ` +${aging}d`)
                : null;
            return rowLine(absIndex, row, () => h(Box, { key: `in-${absIndex}`, width: Math.max(10, width - 2), flexShrink: 1, overflow: 'hidden' }, [
                h(Text, { key: 'tag', dimColor: rowColor ? undefined : true }, `${tagGlyphOf(item)} `),
                h(Text, { key: 'ref', dimColor: rowColor ? undefined : true, color: rowColor }, `${item.repo}#${item.number} `),
                h(Box, { key: 'tw', flexGrow: 1, height: 1, overflow: 'hidden' }, h(Text, { key: 'title', color: rowColor, wrap: 'truncate-end' }, item.title)),
                ...(badge ? [badge] : []),
                ...(comments ? [comments] : []),
                ...(agingText ? [agingText] : []),
            ]));
        };
        const children = [];
        // Red alarm — independent row so it reads as ACTION, not metadata.
        const redCount = repoRows.filter(r => r.pr?.check === 'failing').length
            + (snap.repoData && runGlyph(snap.repoData.runs[0]).glyph === '✗' ? 1 : 0);
        if (redCount > 0) {
            children.push(line([h(Text, { color: SEM.checkFail, bold: true }, `✗ ${redCount} 个失败检查 — 按 4 展开当前仓库`)], 'red-row', { width }));
        }
        // Header
        const updated = snap.lastUpdated
            ? ` ${new Date(snap.lastUpdated).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })} 刷`
            : '';
        children.push(line([
            h(Text, { color: SEM.brand, bold: true }, '⎇ GitHub'),
            h(Text, { dimColor: true }, snap.login ? ` ${snap.login} ·` : ' ·'),
            snap.loading
                ? h(Text, { color: SEM.loading }, ' 刷新中…')
                : h(Text, { dimColor: true }, updated || ' 按 R 更新'),
        ], 'header', { width }));
        if (snap.error) {
            children.push(line([h(Text, { color: SEM.error, wrap: 'truncate-end' }, `✗ ${snap.error}`)], 'error', { width }));
        }
        // Filter indicator
        if (ftext !== '' || filter.open) {
            children.push(line([
                h(Text, { color: SEM.filter, bold: true }, `⌕ "${filter.text}${filter.open ? '▏' : ''}"`),
                h(Text, { dimColor: true }, filter.open ? ' 输入即过滤 · Esc 清空退出' : '（f 编辑 · Esc 清空）'),
            ], 'filter-line', { width }));
        }
        // PR
        {
            const folded = fold.pr;
            const prNew = newCountOf(prRows);
            const empty = prRows.length === 0;
            children.push(sectionHead('pr', folded, [
                h(Text, { bold: true }, `${folded ? '▶' : '▼'} PR ${prRows.length}`),
                ...(prNew > 0 ? [h(Text, { key: 'new', color: SEM.isNew }, ` (+${prNew})`)] : []),
                ...(folded ? [] : [h(Text, { key: 'range', dimColor: true }, rangeHint(prRows.length, prWin.from, prWin.from + showOf.pr, showOf.pr))]),
                ...(empty ? [h(Text, { key: 'empty', dimColor: true }, ' （空）')] : []),
            ]));
            if (!folded) {
                if (filterNoMatch) {
                    children.push(line([h(Text, { dimColor: true, wrap: 'truncate-end' }, `无匹配 "${filter.text}" · Esc 清空`)], 'filter-empty', { width }));
                }
                else if (empty) {
                    children.push(line([h(Text, { dimColor: true, wrap: 'truncate-end' }, snap.loading ? '…' : '没有分配/发起/提及/等审的 open PR')], 'pr-empty', { width }));
                }
                for (let i = 0; i < prWin.rows.length; i++) {
                    children.push(inboxRowLine(prWin.from + i, prWin.rows[i]));
                }
            }
        }
        // Issue
        {
            const folded = fold.issue;
            const issueNew = newCountOf(issueRows);
            const empty = issueRows.length === 0;
            children.push(sectionHead('issue', folded, [
                h(Text, { bold: true }, `${folded ? '▶' : '▼'} Issue ${issueRows.length}`),
                ...(issueNew > 0 ? [h(Text, { key: 'new', color: SEM.isNew }, ` (+${issueNew})`)] : []),
                ...(folded ? [] : [h(Text, { key: 'range', dimColor: true }, rangeHint(issueRows.length, issueWin.from, issueWin.from + showOf.issue, showOf.issue))]),
                ...(empty ? [h(Text, { key: 'empty', dimColor: true }, ' （空）')] : []),
            ]));
            if (!folded) {
                const prCount = prRows.length;
                for (let i = 0; i < issueWin.rows.length; i++) {
                    const row = issueWin.rows[i];
                    const abs = prCount + issueWin.from + i;
                    const it = row.item;
                    const tag = tagGlyphOf(it);
                    children.push(rowLine(abs, row, (rowColor) => h(Box, { key: `is-${abs}`, width: Math.max(10, width - 2), flexShrink: 1, overflow: 'hidden' }, [
                        h(Text, { key: 'tag', dimColor: rowColor ? undefined : true }, `[${tag}] `),
                        h(Text, { key: 'ref', dimColor: rowColor ? undefined : true, color: rowColor }, `${it.repo}#${it.number} `),
                        h(Box, { key: 'tw', flexGrow: 1, height: 1, overflow: 'hidden' }, h(Text, { key: 'title', color: rowColor, wrap: 'truncate-end' }, it.title)),
                    ])));
                }
            }
        }
        // Discussions
        {
            const folded = fold.disc;
            const discNew = newCountOf(discRows);
            const empty = discRows.length === 0;
            children.push(sectionHead('disc', folded, [
                h(Text, { bold: true }, `${folded ? '▶' : '▼'} Discussions ${discRows.length}`),
                ...(discNew > 0 ? [h(Text, { key: 'new', color: SEM.isNew }, ` (+${discNew})`)] : []),
                ...(folded ? [] : [h(Text, { key: 'range', dimColor: true }, rangeHint(discRows.length, discWin.from, discWin.from + showOf.disc, showOf.disc))]),
                ...(empty ? [h(Text, { key: 'empty', dimColor: true }, ' （空）')] : []),
            ]));
            if (!folded) {
                const base = prRows.length + issueRows.length;
                for (let i = 0; i < discWin.rows.length; i++) {
                    const row = discWin.rows[i];
                    const abs = base + discWin.from + i;
                    const d = row.disc;
                    children.push(rowLine(abs, row, (rowColor) => h(Box, { key: `di-${abs}`, width: Math.max(10, width - 2), flexShrink: 1, overflow: 'hidden' }, [
                        h(Text, { key: 'ref', dimColor: rowColor ? undefined : true, color: rowColor }, `${d.repo}#${d.number} `),
                        h(Box, { key: 'tw', flexGrow: 1, height: 1, overflow: 'hidden' }, h(Text, { key: 'title', color: rowColor, wrap: 'truncate-end' }, d.title)),
                    ])));
                }
            }
        }
        // 当前仓库 CI
        {
            const folded = fold.repo;
            const rd = snap.repoData;
            const g = runGlyph(rd?.runs[0]);
            const repoNew = newCountOf(repoRows);
            const empty = Boolean(rd) && repoRows.length === 0;
            children.push(sectionHead('repo', folded, [
                h(Text, { bold: true }, `${folded ? '▶' : '▼'} ${rd ? rd.repo : '当前仓库'}`),
                ...(rd ? [h(Text, { color: g.color }, ` ${g.glyph} CI`), h(Text, { dimColor: true }, rd.runs[0] ? ` ${rd.runs[0].workflowName}` : '')] : [h(Text, { dimColor: true }, ' （未识别 — 按 S 选仓）')]),
                h(Text, { dimColor: true }, ` · PR ${repoRows.length}`),
                ...(repoNew > 0 ? [h(Text, { key: 'new', color: SEM.isNew }, ` (+${repoNew})`)] : []),
                ...(folded || !rd ? [] : [h(Text, { key: 'range', dimColor: true }, rangeHint(repoRows.length, repoWin.from, repoWin.from + showOf.repo, showOf.repo))]),
                ...(empty ? [h(Text, { key: 'empty', dimColor: true }, ' （空）')] : []),
            ]));
            if (!folded && rd) {
                if (repoRows.length === 0) {
                    children.push(line([h(Text, { dimColor: true }, '无 open PR')], 'pr-empty', { width }));
                }
                const base = prRows.length + issueRows.length + discRows.length;
                for (let j = 0; j < repoWin.rows.length; j++) {
                    const row = repoWin.rows[j];
                    const abs = base + repoWin.from + j;
                    const pr = row.pr;
                    const cg = checkGlyph(pr.check);
                    const rightText = pr.check === 'failing'
                        ? ` ✗${pr.checkName ?? ''}`.trimEnd()
                        : ` ${cg.glyph}`;
                    const mergeBadge = pr.mergeState === 'CONFLICTING' || pr.mergeState === 'DIRTY'
                        ? h(Text, { key: 'ms', color: SEM.conflict }, ' ⚡CF')
                        : null;
                    children.push(rowLine(abs, row, (rowColor) => h(Box, { key: `rp-${abs}`, width: Math.max(8, width - 4), flexShrink: 1, overflow: 'hidden' }, [
                        h(Text, { key: 'num', dimColor: rowColor ? undefined : true, color: rowColor }, `#${pr.number} `),
                        h(Box, { key: 'tw', flexGrow: 1, height: 1, overflow: 'hidden' }, h(Text, { key: 'title', color: rowColor, wrap: 'truncate-end' }, pr.title)),
                        ...(mergeBadge ? [mergeBadge] : []),
                    ]), h(Text, { key: `chk-${abs}`, color: cg.color }, rightText)));
                }
            }
        }
        // 仓库速览
        {
            const folded = fold.repos;
            children.push(sectionHead('repos', folded, [
                h(Text, { bold: true }, `${folded ? '▶' : '▼'} 仓库 ${repoListRows.length}`),
                ...(snap.repo === null && !snap.loading
                    ? [h(Text, { key: 'hint', dimColor: true }, ' （按 S 选仓聚焦）')]
                    : []),
                ...(folded ? [] : [h(Text, { key: 'range', dimColor: true }, rangeHint(repoListRows.length, reposWin.from, reposWin.from + showOf.repos, showOf.repos))]),
            ]));
            if (!folded) {
                if (repoListRows.length === 0) {
                    children.push(line([h(Text, { dimColor: true }, snap.loading ? '…' : '（空）')], 'repos-empty', { width }));
                }
                const base = prRows.length + issueRows.length + discRows.length + repoRows.length;
                for (let i = 0; i < reposWin.rows.length; i++) {
                    const row = reposWin.rows[i];
                    const abs = base + reposWin.from + i;
                    const r = row.repoList;
                    const isSelected = focused && abs === selected;
                    const rowColor = isSelected ? SEM.selected : undefined;
                    const days = relativeDays(r.pushedAt);
                    children.push(rowLine(abs, row, (rc) => h(Box, { key: `rl-${abs}`, width: Math.max(8, width - 4), flexShrink: 1, overflow: 'hidden' }, [
                        h(Text, { key: 'name', color: rc }, r.nameWithOwner),
                        h(Text, { key: 'info', dimColor: true }, ` · ${r.visibility === 'Private' || r.visibility === 'PRIVATE' ? '私有' : r.visibility === 'PUBLIC' ? '公开' : r.visibility}${days >= 1 ? ` · +${days}d` : ''} ↗`),
                    ])));
                }
            }
        }
        // Footer
        if (showFooter) {
            children.push(line([h(Text, { dimColor: true, wrap: 'truncate-end' }, filter.open
                    ? '输入即过滤 · Backspace 删除 · Esc 清空退出 · ↑↓/Enter 照常'
                    : focused ? '1-5 折叠 · a 全收 · f 过滤 · S 选仓 · Enter 打开 · R 更新' : 'Ctrl+B 聚焦后可用键盘 · R 更新')], 'footer', { width }));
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
