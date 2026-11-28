/**
 * The side panel itself. Four windowed sections: inbox PRs, inbox issues,
 * Discussions involving you, and the current workspace repo (open PRs with a
 * check glyph + a default-branch CI line). Long lists scroll per section —
 * the selection moves through every row and each section's window follows it.
 *
 * Repo picking: when no repo is known (or on `S`), the panel switches to an
 * in-place picker listing the account's recently pushed repos; the choice
 * persists to the state file.
 *
 * Interaction contract follows the dsh-tui side-panel props: `host.onKey`
 * while focused, `onClick` / `onWheel` per row. Rendering never throws — a
 * missing `ui` primitive or an absent store field degrades to a plain text
 * line, because the host disables a panel after three consecutive crashes.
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
/** Flat selection order: inbox PRs, inbox issues, discussions, repo PRs.
 * `filterText` is a live client-side substring filter over the inbox rows
 * only — Discussions and the repo section are never filtered. */
function buildRows(snap, filterText) {
    const ft = filterText.trim().toLowerCase();
    const match = (s) => ft === '' || s.toLowerCase().includes(ft);
    const rows = [];
    for (const item of snap.inbox) {
        if (item.kind === 'pr' && match(`${item.repo} ${item.title}`))
            rows.push({ url: item.url, kind: 'inbox', item });
    }
    for (const item of snap.inbox) {
        if (item.kind === 'issue' && match(`${item.repo} ${item.title}`))
            rows.push({ url: item.url, kind: 'inbox', item });
    }
    for (const d of snap.discussions)
        rows.push({ url: d.url, kind: 'discussion', disc: d });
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
    return total > show ? `(${from + 1}-${to}/${total})` : '';
}
function relativeDays(updatedAt) {
    if (!updatedAt)
        return 0;
    return Math.floor((Date.now() - Date.parse(updatedAt)) / 86_400_000);
}
/** Stable identity of a row across refreshes: URL plus its last change. */
function rowKey(row) {
    const at = row.item?.updatedAt ?? row.disc?.updatedAt ?? row.pr?.updatedAt ?? '';
    return `${row.url ?? ''}|${at}`;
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
        // inbox rows. Esc clears and exits; re-entering `f` restores the last
        // filter word. Enter/↑↓ keep working on the filtered list.
        const [filter, setFilter] = React.useState({ open: false, text: '' });
        const lastFilterRef = React.useRef('');
        const filterRef = React.useRef(filter);
        filterRef.current = filter;
        const ftext = filter.text.trim().toLowerCase();
        const rows = React.useMemo(() => buildRows(snap, ftext), [snap, ftext]);
        const height = Number(props.height) || 20;
        const width = Number(props.width) || 40;
        const showFooter = height >= 4;
        const errorLine = snap.error ? 1 : 0;
        const capacity = Math.max(1, height - 1 - errorLine - (showFooter ? 1 : 0));
        const prInboxRows = rows.filter(r => r.kind === 'inbox' && r.item.kind === 'pr');
        const issueInboxRows = rows.filter(r => r.kind === 'inbox' && r.item.kind === 'issue');
        const discRows = rows.filter(r => r.kind === 'discussion');
        const repoPrRows = rows.filter(r => r.kind === 'pr');
        const hasRepoData = snap.repoData !== null;
        const allEmpty = prInboxRows.length === 0 && issueInboxRows.length === 0
            && discRows.length === 0 && !hasRepoData;
        // Repo picker: an in-place mode replacing the whole body. Opened with
        // `S` (or first-run guidance); typing filters the candidate list live;
        // Enter persists via store.selectRepo.
        const [picker, setPicker] = React.useState({
            open: false, rows: [], loading: false, error: null, filter: '',
        });
        const [pickerSel, setPickerSel] = React.useState(0);
        const pickerSelRef = React.useRef(0);
        pickerSelRef.current = pickerSel;
        const pickerRef = React.useRef(picker);
        pickerRef.current = picker;
        const openPicker = () => {
            setPickerSel(0);
            setPicker({ open: true, rows: [], loading: true, error: null, filter: '' });
            store.repoCandidates()
                .then(list => setPicker((p) => ({ ...p, rows: list, loading: false })))
                .catch((e) => setPicker((p) => ({
                ...p,
                loading: false,
                error: e instanceof Error ? e.message : String(e),
            })));
        };
        const closePicker = () => setPicker((p) => ({ ...p, open: false }));
        // Sections in flat order. Folded sections (persisted preference, toggled
        // by clicking the header or keys 1-4) drop out of the visible list and
        // hand their row budget to the others.
        const fold = snap.fold;
        const sections = [
            { key: 'pr', rows: prInboxRows },
            { key: 'issue', rows: issueInboxRows },
            { key: 'disc', rows: discRows },
            { key: 'repo', rows: repoPrRows },
        ];
        const visibleSections = [];
        let vacc = 0;
        for (const def of sections) {
            if (!fold[def.key] && def.rows.length > 0) {
                visibleSections.push({ key: def.key, rows: def.rows, visOffset: vacc });
                vacc += def.rows.length;
            }
        }
        const visibleRows = React.useMemo(() => sections.filter(d => !fold[d.key] && d.rows.length > 0).flatMap(d => d.rows), [rows, fold.pr, fold.issue, fold.disc, fold.repo]);
        const [sel, setSel] = React.useState(0);
        const [hover, setHover] = React.useState(null);
        const selRef = React.useRef(0);
        selRef.current = sel;
        const rowsRef = React.useRef(visibleRows);
        rowsRef.current = visibleRows;
        const sectionsRef = React.useRef(sections);
        sectionsRef.current = sections;
        const selected = Math.min(sel, Math.max(0, visibleRows.length - 1));
        // URL-anchored selection: refreshes reorder rows by updatedAt, so the
        // cursor must follow the entry, not the line number — otherwise Enter
        // silently opens a different PR after every poll.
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
        // "New since last visit": everything on screen when you leave the panel
        // is marked seen; rows that appeared or changed while away render with a
        // marker when you come back. The very first load primes the baseline so
        // the world doesn't show up as all-new.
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
        // Header-line accounting decides how many rows can render.
        const showGuide = snap.repo === null && !hasRepoData && !snap.loading;
        const filterNoMatch = ftext !== '' && prInboxRows.length === 0 && issueInboxRows.length === 0;
        const headerLines = (prInboxRows.length > 0 || allEmpty || filterNoMatch ? 1 : 0)
            + (issueInboxRows.length > 0 ? 1 : 0)
            + (discRows.length > 0 ? 1 : 0)
            + (hasRepoData ? 1 : 0)
            + (showGuide ? 1 : 0)
            + (allEmpty || filterNoMatch ? 1 : 0)
            + (ftext !== '' || filter.open ? 1 : 0);
        const listBudget = Math.max(0, capacity - headerLines);
        // Equal split of the row budget across unfolded non-empty sections,
        // remainder to the earlier ones.
        const startRefs = React.useRef({ pr: 0, issue: 0, disc: 0, repo: 0 });
        let remaining = listBudget;
        const showOf = { pr: 0, issue: 0, disc: 0, repo: 0 };
        for (let i = 0; i < visibleSections.length; i++) {
            const def = visibleSections[i];
            const left = visibleSections.length - i;
            const share = remaining > 0 ? Math.max(1, Math.floor(remaining / left)) : 0;
            const show = Math.min(def.rows.length, share);
            showOf[def.key] = show;
            remaining = Math.max(0, remaining - show);
        }
        // Keep-selection-visible per visible section: adjust the window of the
        // section that owns the selection, clamp the others to their data range.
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
        // Refresh when the panel becomes visible with no data yet (first open,
        // or the host remounted us after another tab was active).
        const visibleRef = React.useRef(false);
        React.useEffect(() => {
            const wasVisible = visibleRef.current;
            visibleRef.current = Boolean(props.visible);
            if (!wasVisible && props.visible && !snap.lastUpdated && !snap.loading)
                deps.refresh();
        }, [props.visible]);
        // Keyboard: only while the host says the panel is focused. In picker mode
        // the arrows drive the candidate list and Enter commits; otherwise ↑↓
        // move (windows follow), return opens, r refreshes, S picks a repo.
        React.useEffect(() => {
            if (typeof host.onKey !== 'function')
                return undefined;
            return host.onKey((event) => {
                const key = event.key ?? {};
                // Filter mode consumes editing keys but keeps ↑↓/Enter working on
                // the filtered list.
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
                if (pickerRef.current.open) {
                    // Type-to-filter: keystrokes edit the candidate filter, ↑↓/Enter
                    // work on the filtered list, Esc leaves the current repo untouched.
                    const f = pickerRef.current.filter.trim().toLowerCase();
                    const list = pickerRef.current.rows.filter((r) => r.name.toLowerCase().includes(f));
                    if (key.upArrow) {
                        event.preventDefault();
                        setPickerSel((s) => Math.max(0, s - 1));
                        return;
                    }
                    if (key.downArrow) {
                        event.preventDefault();
                        setPickerSel((s) => Math.min(Math.max(0, list.length - 1), s + 1));
                        return;
                    }
                    if (key.escape || event.input === 'escape') {
                        event.preventDefault();
                        closePicker();
                        return;
                    }
                    if (key.backspace) {
                        event.preventDefault();
                        setPicker((p) => ({ ...p, filter: p.filter.slice(0, -1) }));
                        setPickerSel(0);
                        return;
                    }
                    if (key.return) {
                        event.preventDefault();
                        const pick = list[Math.min(pickerSelRef.current, Math.max(0, list.length - 1))];
                        if (pick) {
                            store.selectRepo(pick.name);
                            closePicker();
                        }
                        return;
                    }
                    const ch = event.input;
                    if (typeof ch === 'string' && ch.length === 1 && !key.ctrl && !key.meta) {
                        event.preventDefault();
                        setPicker((p) => ({ ...p, filter: p.filter + ch }));
                        setPickerSel(0);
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
                if (event.input === '1' || event.input === '2' || event.input === '3' || event.input === '4') {
                    event.preventDefault();
                    const order = ['pr', 'issue', 'disc', 'repo'];
                    store.toggleFold(order[Number(event.input) - 1]);
                    return;
                }
                if (event.input === 'a' || event.input === 'A') {
                    event.preventDefault();
                    const f = store.getSnapshot().fold;
                    if (f.pr && f.issue && f.disc && f.repo)
                        store.expandAll();
                    else
                        store.collapseAll();
                    return;
                }
                if (event.input === 'f' || event.input === 'F') {
                    event.preventDefault();
                    setFilter({ open: true, text: lastFilterRef.current });
                    return;
                }
                if (event.input === 's' || event.input === 'S') {
                    event.preventDefault();
                    openPicker();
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
        const sectionHead = (defKey, folded, inner, extra = {}) => line(inner, `${defKey}-head`, {
            width,
            onClick: () => store.toggleFold(defKey),
            onMouseOver: () => setHover(-1),
            onMouseOut: () => setHover(null),
            ...extra,
        });
        const rowLine = (absIndex, row, leftFactory, right) => {
            const isSelected = focused && absIndex === selected;
            const isHover = hover === absIndex;
            const isNew = isNewRow(row);
            const cursor = (isSelected || (isHover && !focused)) ? '❯' : isNew ? '•' : ' ';
            const cursorColor = isSelected ? SEM.selected : isNew ? SEM.isNew : undefined;
            // Row highlight: the whole line takes the accent color so the selection
            // reads at a glance, not just the two-column cursor.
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
            // Aging on every inbox row: "how many days since it last moved" is the
            // external clock a contributor never gets from the GitHub UI.
            const aging = relativeDays(item.updatedAt);
            const agingText = aging >= 1
                ? h(Text, { key: 'age', dimColor: rowColor ? undefined : true }, ` +${aging}d`)
                : null;
            // Title sits in a flexGrow box so the trailing decorations (badge →
            // comments → aging) always stay fully visible; the title truncates
            // cleanly at its own edge instead of shearing mid-glyph.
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
        // Picker mode replaces the body entirely. Typing filters the candidates
        // live; the selection walks the filtered list.
        if (picker.open) {
            const pf = picker.filter.trim().toLowerCase();
            const cand = picker.rows.filter((r) => r.name.toLowerCase().includes(pf));
            const selIdx = Math.min(pickerSel, Math.max(0, cand.length - 1));
            children.push(line([
                h(Text, { color: SEM.brand, bold: true }, '⎇ 选择仓库'),
                picker.loading
                    ? h(Text, { color: SEM.loading }, ' 列出中…')
                    : h(Text, { color: SEM.filter, bold: true }, ` ⌕ "${picker.filter}${picker.open ? '▏' : ''}"`),
                h(Text, { dimColor: true }, ` ${cand.length}/${picker.rows.length}`),
            ], 'picker-head', { width }));
            if (picker.error) {
                children.push(line([h(Text, { color: SEM.error, wrap: 'truncate-end' }, `✗ ${picker.error}`)], 'picker-error', { width }));
            }
            if (!picker.loading && picker.rows.length === 0 && !picker.error) {
                children.push(line([h(Text, { dimColor: true }, '没有找到仓库')], 'picker-empty', { width }));
            }
            if (!picker.loading && cand.length === 0 && !picker.error && picker.rows.length > 0) {
                children.push(line([h(Text, { dimColor: true }, `无匹配 "${picker.filter}" · Backspace 删字`)], 'picker-nomatch', { width }));
            }
            for (let i = 0; i < cand.length; i++) {
                const pick = cand[i];
                const isSel = focused && i === selIdx;
                const days = relativeDays(pick.pushedAt);
                children.push(line([
                    h(Text, { color: isSel ? SEM.selected : undefined }, isSel ? '❯ ' : '  '),
                    h(Text, { color: isSel ? SEM.selected : undefined }, pick.name),
                    h(Text, { dimColor: true }, days >= 1 ? `  +${days}d` : ''),
                ], `pick-${i}-${pick.name}`, {
                    width,
                    onClick: () => {
                        store.selectRepo(pick.name);
                        closePicker();
                    },
                    onMouseOver: () => setPickerSel(i),
                }));
            }
            if (showFooter) {
                children.push(line([h(Text, { dimColor: true, wrap: 'truncate-end' }, '打字筛选 · ↑↓ 选择 · Enter 确定 · Esc 取消')], 'picker-footer', { width }));
            }
            return h(Box, {
                flexDirection: 'column',
                height,
                width,
                onWheel: (event) => {
                    const delta = scrollRows(event?.deltaY);
                    if (!delta)
                        return;
                    setPickerSel((s) => Math.min(Math.max(0, pickerRef.current.rows.length - 1), s + delta));
                },
            }, ...children);
        }
        // Header — a persistent red tally (failing repo checks + failed default
        // branch run) keeps the "something is red" signal alive at all times.
        const redCount = repoPrRows.filter(r => r.pr?.check === 'failing').length
            + (snap.repoData && runGlyph(snap.repoData.runs[0]).glyph === '✗' ? 1 : 0);
        const updated = snap.lastUpdated
            ? ` ${new Date(snap.lastUpdated).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })} 刷`
            : '';
        children.push(line([
            h(Text, { color: SEM.brand, bold: true }, '⎇ GitHub'),
            h(Text, { dimColor: true }, snap.login ? ` ${snap.login} ·` : ' ·'),
            snap.loading
                ? h(Text, { color: SEM.loading }, ' 刷新中…')
                : h(Text, { dimColor: true }, updated || ' 未刷新'),
        ], 'header', { width }));
        // Filter indicator: shows the live filter word and how to leave it.
        if (ftext !== '' || filter.open) {
            children.push(line([
                h(Text, { color: SEM.isNew, bold: true }, `⌕ "${filter.text}${filter.open ? '▏' : ''}"`),
                h(Text, { dimColor: true }, filter.open ? ' 输入即过滤 · Esc 清空退出' : '（f 编辑 · Esc 清空）'),
            ], 'filter-line', { width }));
        }
        // Red alarm — independent row so it reads as ACTION, not metadata.
        if (redCount > 0) {
            children.push(line([h(Text, { color: SEM.checkFail, bold: true }, `✗ ${redCount} 个失败检查 — 按 4 展开当前仓库`)], 'red-row', { width }));
        }
        // Error
        if (snap.error) {
            children.push(line([h(Text, { color: SEM.error, wrap: 'truncate-end' }, `✗ ${snap.error}`)], 'error', { width }));
        }
        // Inbox · PR
        if (prInboxRows.length > 0 || allEmpty || filterNoMatch) {
            const folded = fold.pr;
            const prNew = newCountOf(prInboxRows);
            children.push(sectionHead('pr', folded, [
                h(Text, { bold: true }, `${folded ? '▶' : '▼'} PR ${prInboxRows.length}`),
                ...(prNew > 0 ? [h(Text, { key: 'new', color: SEM.isNew }, ` (+${prNew})`)] : []),
                ...(folded ? [] : [h(Text, { key: 'range', dimColor: true }, rangeHint(prInboxRows.length, prWin.from, prWin.from + showOf.pr, showOf.pr))]),
            ]));
            if (filterNoMatch) {
                children.push(line([h(Text, { dimColor: true, wrap: 'truncate-end' }, `无匹配 "${filter.text}" · Esc 清空`)], 'filter-empty', { width }));
            }
            else if (allEmpty) {
                children.push(line([h(Text, { dimColor: true, wrap: 'truncate-end' }, snap.loading ? '…' : '空 — 没有分配/发起/提及/等审的 open PR 或 issue')], 'inbox-empty', { width }));
            }
            if (!folded) {
                for (let i = 0; i < prWin.rows.length; i++) {
                    children.push(inboxRowLine(prWin.from + i, prWin.rows[i]));
                }
            }
        }
        // Inbox · Issue
        if (issueInboxRows.length > 0) {
            const folded = fold.issue;
            const issueNew = newCountOf(issueInboxRows);
            children.push(sectionHead('issue', folded, [
                h(Text, { bold: true }, `${folded ? '▶' : '▼'} Issue ${issueInboxRows.length}`),
                ...(issueNew > 0 ? [h(Text, { key: 'new', color: SEM.isNew }, ` (+${issueNew})`)] : []),
                ...(folded ? [] : [h(Text, { key: 'range', dimColor: true }, rangeHint(issueInboxRows.length, issueWin.from, issueWin.from + showOf.issue, showOf.issue))]),
            ]));
            if (!folded) {
                const prCount = prInboxRows.length;
                for (let i = 0; i < issueWin.rows.length; i++) {
                    children.push(inboxRowLine(prCount + issueWin.from + i, issueWin.rows[i]));
                }
            }
        }
        // Discussions
        if (discRows.length > 0) {
            const folded = fold.disc;
            const discNew = newCountOf(discRows);
            children.push(sectionHead('disc', folded, [
                h(Text, { bold: true }, `${folded ? '▶' : '▼'} Discussions ${discRows.length}`),
                ...(discNew > 0 ? [h(Text, { key: 'new', color: SEM.isNew }, ` (+${discNew})`)] : []),
                ...(folded ? [] : [h(Text, { key: 'range', dimColor: true }, rangeHint(discRows.length, discWin.from, discWin.from + showOf.disc, showOf.disc))]),
            ]));
            if (!folded) {
                const base = prInboxRows.length + issueInboxRows.length;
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
        // Current repo
        if (hasRepoData) {
            const folded = fold.repo;
            const rd = snap.repoData;
            const last = rd.runs[0];
            const g = runGlyph(last);
            const repoNew = newCountOf(repoPrRows);
            // The repo header doubles as a link: clicking it opens the repo on
            // github.com (fold stays on key 4). The ↗ hints the affordance.
            children.push(sectionHead('repo', folded, [
                h(Text, { bold: true }, `${folded ? '▶' : '▼'} ${rd.repo}`),
                h(Text, { color: g.color }, ` ${g.glyph} CI`),
                h(Text, { dimColor: true }, last ? ` ${last.workflowName}` : ''),
                h(Text, { dimColor: true }, ` · PR ${repoPrRows.length}`),
                ...(repoNew > 0 ? [h(Text, { key: 'new', color: SEM.isNew }, ` (+${repoNew})`)] : []),
                ...(folded ? [] : [h(Text, { key: 'range', dimColor: true }, rangeHint(repoPrRows.length, repoWin.from, repoWin.from + showOf.repo, showOf.repo))]),
                h(Text, { key: 'ext', dimColor: true }, ' ↗'),
            ], {
                onClick: () => deps.openUrl(`https://github.com/${rd.repo}`),
            }));
            if (!folded) {
                if (repoPrRows.length === 0) {
                    children.push(line([h(Text, { dimColor: true }, '无 open PR')], 'pr-empty', { width }));
                }
                const base = prInboxRows.length + issueInboxRows.length + discRows.length;
                for (let j = 0; j < repoWin.rows.length; j++) {
                    const row = repoWin.rows[j];
                    const abs = base + repoWin.from + j;
                    const pr = row.pr;
                    const cg = checkGlyph(pr.check);
                    // A failing check shows its name: lint vs e2e are different switch
                    // costs — the glyph alone only says "go look".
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
        else if (showGuide) {
            children.push(line([h(Text, { dimColor: true, wrap: 'truncate-end' }, '当前仓库：未识别 — 按 S 选择仓库，或配置 repo: "owner/name"')], 'repo-guide', { width }));
        }
        // Footer hint
        if (showFooter) {
            children.push(line([h(Text, { dimColor: true, wrap: 'truncate-end' }, filter.open
                    ? '输入即过滤 · Backspace 删除 · Esc 清空退出 · ↑↓/Enter 照常'
                    : focused ? '1-4 折叠 · a 全收 · f 过滤 · S 选仓 · Enter 打开 · R 更新' : 'Ctrl+B 聚焦后可用键盘 · R 更新')], 'footer', { width }));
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
function tagGlyphOf(item) {
    return item.reason === 'assigned' ? 'a' : item.reason === 'authored' ? '@' : item.reason === 'review-requested' ? 'r' : 'm';
}
