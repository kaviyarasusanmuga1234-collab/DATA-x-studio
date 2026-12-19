import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Database,
  Globe,
  Link2,
  Play,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import {
  LIVE_PAGE_PRESETS,
  LivePagePresetField,
  autoLinkPageToTable,
  buildLiveRowFromSubmission,
  createLiveOrderSubmission,
  linkEntireProjectToDatabase,
  parseHtmlFormFields,
} from '../engine/liveLink';
import { DatabaseProject, LivePageLinkConfig, TableRow } from '../types/schema';

interface LiveLinkModalProps {
  isOpen: boolean;
  project: DatabaseProject;
  selectedTableId: string | null;
  initialMode?: 'page-link' | 'total-project';
  onClose: () => void;
  onApplyLinkProject: (nextProject: DatabaseProject, targetTableId: string, message: string) => void;
  onLiveRowInserted: (tableId: string, row: TableRow, message: string) => void;
}

export function LiveLinkModal({
  isOpen,
  project,
  selectedTableId,
  initialMode = 'page-link',
  onClose,
  onApplyLinkProject,
  onLiveRowInserted,
}: LiveLinkModalProps) {
  const [modalTab, setModalTab] = useState<'page-link' | 'total-project'>(initialMode);
  const [orderCustomerName, setOrderCustomerName] = useState('Aarav Sharma');
  const [orderCustomerEmail, setOrderCustomerEmail] = useState('customer@shop.com');
  const [orderProductId, setOrderProductId] = useState<string>('');
  const [orderQty, setOrderQty] = useState<number>(2);
  const [orderStatus, setOrderStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setModalTab(initialMode);
    }
  }, [isOpen, initialMode]);
  const [selectedPresetId, setSelectedPresetId] = useState<string>('login');
  const [customMode, setCustomMode] = useState(false);
  const [customHtml, setCustomHtml] = useState(
    '<form>\n  <input type="email" name="email" placeholder="Email Address" required />\n  <input type="password" name="password" placeholder="Password" required />\n  <input type="text" name="role" placeholder="Role" />\n</form>'
  );
  const [pageTitle, setPageTitle] = useState('Login Page');
  const [pageSlug, setPageSlug] = useState('/login');
  const [targetTableChoice, setTargetTableChoice] = useState<string>(() => {
    const loginTbl = project.tables.find((t) =>
      /(login|auth|user|account)/i.test(t.name)
    );
    return loginTbl?.id ?? '__create_new__';
  });
  const [newTableName, setNewTableName] = useState('Login_Sessions');

  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [submitStatus, setSubmitStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [lastInsertedRowId, setLastInsertedRowId] = useState<string | null>(null);

  useEffect(() => {
    if (!lastInsertedRowId) return;
    const timer = setTimeout(() => setLastInsertedRowId(null), 1600);
    return () => clearTimeout(timer);
  }, [lastInsertedRowId]);

  const activePreset =
    LIVE_PAGE_PRESETS.find((p) => p.id === selectedPresetId) ?? LIVE_PAGE_PRESETS[0];

  const activeFields: LivePagePresetField[] = useMemo(() => {
    if (customMode) {
      const parsed = parseHtmlFormFields(customHtml);
      return parsed.length > 0 ? parsed : activePreset.fields;
    }
    return activePreset.fields;
  }, [customMode, customHtml, activePreset]);

  const activeLinkConfig: LivePageLinkConfig | null = useMemo(() => {
    const links = project.liveLinks ?? [];
    if (targetTableChoice !== '__create_new__') {
      const byTbl = links.find((l) => l.tableId === targetTableChoice);
      if (byTbl) return byTbl;
    }
    if (selectedTableId) {
      const bySelected = links.find((l) => l.tableId === selectedTableId);
      if (bySelected) return bySelected;
    }
    return links[0] ?? null;
  }, [project.liveLinks, targetTableChoice, selectedTableId]);

  const linkedTable = useMemo(
    () =>
      activeLinkConfig
        ? project.tables.find((t) => t.id === activeLinkConfig.tableId) ?? null
        : null,
    [project.tables, activeLinkConfig]
  );

  if (!isOpen) return null;

  const handleSelectPreset = (presetId: string) => {
    setCustomMode(false);
    setSelectedPresetId(presetId);
    const p = LIVE_PAGE_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setPageTitle(p.pageTitle);
    setPageSlug(p.pageSlug);
    setNewTableName(p.suggestedTableName);

    const matchTable = project.tables.find((t) =>
      t.name.toLowerCase().includes(p.suggestedTableName.toLowerCase().split('_')[0])
    );
    setTargetTableChoice(matchTable?.id ?? '__create_new__');
    setSubmitStatus(null);
  };

  const handleConfirmLink = async () => {
    const result = autoLinkPageToTable(project, {
      pageTitle,
      pageSlug,
      targetTableId: targetTableChoice,
      newTableName,
      fields: activeFields,
    });

    // Save immediately to backend so the live endpoint works right away
    try {
      await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project: result.project }),
      });
    } catch {
      // Local state still updates smoothly
    }

    onApplyLinkProject(
      result.project,
      result.tableId,
      `Linked "${result.linkConfig.pageTitle}" directly to table "${result.linkConfig.tableName}".`
    );
    setTargetTableChoice(result.tableId);
    setSubmitStatus({
      type: 'success',
      text: `Database connected to ${result.linkConfig.tableName}. Enter data below to save live rows.`,
    });
  };

  const handleLiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLinkConfig || !linkedTable) return;

    const built = buildLiveRowFromSubmission(linkedTable, activeLinkConfig, formValues);
    if (!built.ok) {
      setSubmitStatus({ type: 'error', text: built.error });
      return;
    }

    setSubmitting(true);
    setSubmitStatus(null);
    try {
      await fetch(`/api/live-link/${project.id}/${linkedTable.id}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ row: built.row }),
      });
    } catch {
      // Fall back cleanly to local project state sync
    } finally {
      setSubmitting(false);
    }

    setLastInsertedRowId(built.row.id);
    onLiveRowInserted(
      linkedTable.id,
      built.row,
      `Saved live submission from "${activeLinkConfig.pageTitle}" into "${linkedTable.name}".`
    );
    setFormValues({});
    setSubmitStatus({
      type: 'success',
      text: `Stored new record in "${linkedTable.name}" (${linkedTable.rows.length + 1} rows total).`,
    });
  };

  const endpointUrl = linkedTable
    ? `/api/live-link/${project.id}/${linkedTable.id}/submit`
    : '/api/live-link/:projectId/:tableId/submit';

  const snippetHtml = linkedTable && activeLinkConfig
    ? `<form id="jarvis-live-form">\n${activeLinkConfig.fields
        .map(
          (f) =>
            `  <input type="${f.inputType === 'textarea' ? 'text' : f.inputType}" name="${f.columnName}" placeholder="${f.label}"${f.required ? ' required' : ''} />`
        )
        .join('\n')}\n  <button type="submit">Submit</button>\n</form>\n<script>\n  document.getElementById('jarvis-live-form').addEventListener('submit', async (e) => {\n    e.preventDefault();\n    const payload = Object.fromEntries(new FormData(e.target));\n    await fetch('${endpointUrl}', {\n      method: 'POST',\n      headers: { 'Content-Type': 'application/json' },\n      body: JSON.stringify(payload),\n    });\n  });\n</script>`
    : '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="live-link-title"
        data-testid="live-link-modal"
        className="w-full max-w-4xl max-h-[90vh] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Link2 className="w-4 h-4 text-emerald-500" />
            <div>
              <h2 id="live-link-title" className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                Live Project &amp; Database Link
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Link your entire e-commerce project or individual pages to capture live orders and records directly in your database.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-100 dark:bg-slate-950">
              <button
                type="button"
                data-testid="live-tab-total-project"
                onClick={() => setModalTab('total-project')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  modalTab === 'total-project'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Total Project &amp; Live Orders
              </button>
              <button
                type="button"
                data-testid="live-tab-page-link"
                onClick={() => setModalTab('page-link')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  modalTab === 'page-link'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Single Page Link
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close live database link modal"
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        {modalTab === 'total-project' ? (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {(() => {
              const productsTbl = project.tables.find((t) => /(^products$|product|bag|item|catalog)/i.test(t.name));
              const ordersTbl = project.tables.find((t) => /(^orders$|order|cart|checkout)/i.test(t.name));
              const prodPkCol = productsTbl?.columns.find((c) => c.isPrimaryKey) ?? productsTbl?.columns[0];
              const prodNameCol = productsTbl?.columns.find((c) => /(product_name|name|title)/i.test(c.name));
              const prodRateCol = productsTbl?.columns.find((c) => /(rate|price|amount|cost)/i.test(c.name));

              const handleLinkTotal = async () => {
                const res = linkEntireProjectToDatabase(project);
                try {
                  await fetch('/api/projects', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ project: res.project }),
                  });
                } catch {
                  // Local state still updates
                }
                onApplyLinkProject(
                  res.project,
                  res.ordersTableId,
                  `Total project "${project.name}" linked across ${res.linkedTablesCount} live endpoints.`
                );
                setOrderStatus({
                  type: 'success',
                  text: `Total project linked! Place an order below or send POST /api/live-link/${project.id}/${res.ordersTableId}/submit.`,
                });
              };

              const handlePlaceLiveOrder = async (e: React.FormEvent) => {
                e.preventDefault();
                const selProdRow = productsTbl?.rows.find(
                  (r) => prodPkCol && String(r.values[prodPkCol.id]) === orderProductId
                ) ?? productsTbl?.rows[0];

                const built = createLiveOrderSubmission(project, {
                  customerName: orderCustomerName,
                  customerEmail: orderCustomerEmail,
                  productId: selProdRow && prodPkCol ? (selProdRow.values[prodPkCol.id] as string | number) : 1,
                  productName:
                    selProdRow && prodNameCol ? String(selProdRow.values[prodNameCol.id] ?? 'Store Product') : 'Classic Travel Bag',
                  unitPrice:
                    selProdRow && prodRateCol && Number.isFinite(Number(selProdRow.values[prodRateCol.id]))
                      ? Number(selProdRow.values[prodRateCol.id])
                      : 1499,
                  quantity: orderQty,
                });

                if (!built.ok) {
                  setOrderStatus({ type: 'error', text: built.error });
                  return;
                }

                setSubmitting(true);
                try {
                  if (!project.isTotalProjectLinked) {
                    await fetch('/api/projects', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ project: built.project }),
                    });
                  } else {
                    await fetch(`/api/live-link/${project.id}/${built.ordersTableId}/submit`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ row: built.row }),
                    });
                  }
                } catch {
                  // Local fallback works seamlessly
                } finally {
                  setSubmitting(false);
                }

                setLastInsertedRowId(built.row.id);
                if (!project.isTotalProjectLinked) {
                  onApplyLinkProject(built.project, built.ordersTableId, built.summary);
                } else {
                  onLiveRowInserted(built.ordersTableId, built.row, built.summary);
                }
                setOrderStatus({ type: 'success', text: built.summary });
              };

              return (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-5 space-y-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        Total Project DB Connection
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold ${
                          project.isTotalProjectLinked
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                        }`}
                      >
                        {project.isTotalProjectLinked ? 'LINKED LIVE' : 'READY TO LINK'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Connects Login, Users, Products, and Orders tables into one synchronized app database. Every new storefront order or sign-in immediately updates the canvas tables.
                    </p>
                    <div className="space-y-1.5 text-[11px] font-mono">
                      {project.tables.map((t) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                        >
                          <span className="font-semibold text-slate-700 dark:text-slate-200">{t.name}</span>
                          <span className="text-emerald-600 dark:text-emerald-400">{t.rows.length} rows</span>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      data-testid="modal-link-total-project-btn"
                      onClick={handleLinkTotal}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 transition-colors"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>{project.isTotalProjectLinked ? 'Re-Sync Total Project Database' : 'Link Total Project to Database'}</span>
                    </button>
                  </div>

                  <div className="lg:col-span-7 space-y-3">
                    <form
                      onSubmit={handlePlaceLiveOrder}
                      data-testid="live-ecommerce-order-form"
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
                    >
                      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                        <span className="text-xs font-semibold flex items-center gap-1.5 text-slate-900 dark:text-slate-100">
                          <ShoppingBag className="w-3.5 h-3.5 text-sky-500" />
                          Live E-Commerce Website Order Simulator
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">
                          Target → {ordersTbl?.name ?? 'Orders'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                            Customer Name
                          </label>
                          <input
                            type="text"
                            data-testid="live-order-customer-name"
                            value={orderCustomerName}
                            onChange={(e) => setOrderCustomerName(e.target.value)}
                            required
                            className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                            Customer Email
                          </label>
                          <input
                            type="email"
                            data-testid="live-order-customer-email"
                            value={orderCustomerEmail}
                            onChange={(e) => setOrderCustomerEmail(e.target.value)}
                            required
                            className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                            Product Ordered
                          </label>
                          {productsTbl && productsTbl.rows.length > 0 && prodPkCol ? (
                            <select
                              data-testid="live-order-product-select"
                              value={orderProductId || String(productsTbl.rows[0].values[prodPkCol.id] ?? '')}
                              onChange={(e) => setOrderProductId(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                            >
                              {productsTbl.rows.map((r) => {
                                const pid = String(r.values[prodPkCol.id] ?? '');
                                const pname = prodNameCol ? String(r.values[prodNameCol.id] ?? `Item #${pid}`) : `Item #${pid}`;
                                const prate = prodRateCol ? r.values[prodRateCol.id] : '';
                                return (
                                  <option key={r.id} value={pid}>
                                    {pname}{prate ? ` (${prate})` : ''}
                                  </option>
                                );
                              })}
                            </select>
                          ) : (
                            <input
                              type="text"
                              readOnly
                              value="Classic Travel Bag (1499)"
                              className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                            />
                          )}
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                            Quantity
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={99}
                            data-testid="live-order-qty-input"
                            value={orderQty}
                            onChange={(e) => setOrderQty(Math.max(1, Number(e.target.value) || 1))}
                            className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={submitting}
                        data-testid="live-order-submit-btn"
                        className="w-full flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-50 transition-colors"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{submitting ? 'Recording Order...' : 'Place Live E-Commerce Order'}</span>
                      </button>
                    </form>

                    {orderStatus && (
                      <div
                        data-testid="live-order-status"
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs ${
                          orderStatus.type === 'success'
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{orderStatus.text}</span>
                      </div>
                    )}

                    {ordersTbl && (
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                        <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold flex items-center justify-between">
                          <span>Live Orders Feed ({ordersTbl.name})</span>
                          <span className="font-mono tabular-nums text-emerald-500">{ordersTbl.rows.length} rows</span>
                        </div>
                        <div className="max-h-36 overflow-auto">
                          <table className="w-full text-[11px] border-collapse">
                            <thead>
                              <tr className="bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
                                {ordersTbl.columns.map((c) => (
                                  <th key={c.id} className="px-2 py-1 text-left font-mono font-semibold whitespace-nowrap">
                                    {c.name}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                              {ordersTbl.rows.slice(-5).map((r) => {
                                const isFlashing = r.id === lastInsertedRowId;
                                return (
                                <tr
                                  key={r.id}
                                  data-row-flashing={isFlashing ? 'true' : undefined}
                                  className={isFlashing ? 'jarvis-row-flash' : undefined}
                                >
                                  {ordersTbl.columns.map((c) => (
                                    <td key={c.id} className="px-2 py-1 font-mono tabular-nums whitespace-nowrap">
                                      {r.values[c.id] === null || r.values[c.id] === undefined ? '—' : String(r.values[c.id])}
                                    </td>
                                  ))}
                                </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        ) : (
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
          {/* Left: Step 1 — Configure & Link Page -> Table */}
          <div className="lg:col-span-6 min-w-0 p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                1. Choose Page & Target Database Table
              </span>
              <button
                type="button"
                onClick={() => setCustomMode((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:border-sky-400"
              >
                <Code2 className="w-3 h-3 text-sky-500" />
                <span>{customMode ? 'Use Presets' : 'Paste HTML Page'}</span>
              </button>
            </div>

            {!customMode ? (
              <div className="grid grid-cols-2 gap-1.5">
                {LIVE_PAGE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`live-preset-${preset.id}`}
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`p-2 rounded-lg border text-left transition-colors ${
                      selectedPresetId === preset.id
                        ? 'border-sky-500 bg-sky-500/10 text-sky-700 dark:text-sky-200'
                        : 'border-slate-200 dark:border-slate-800 hover:border-sky-400 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-semibold truncate">{preset.pageTitle}</div>
                    <div className="text-[10px] font-mono text-slate-500 truncate">{preset.pageSlug}</div>
                  </button>
                ))}
              </div>
            ) : (
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Paste HTML Form Code (auto-extracts inputs)
                </label>
                <textarea
                  rows={4}
                  value={customHtml}
                  onChange={(e) => setCustomHtml(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:border-sky-500"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="live-page-title" className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Page Name
                </label>
                <input
                  id="live-page-title"
                  type="text"
                  value={pageTitle}
                  onChange={(e) => setPageTitle(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label htmlFor="live-target-table" className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Link to Database Table
                </label>
                <select
                  id="live-target-table"
                  data-testid="live-target-table-select"
                  value={targetTableChoice}
                  onChange={(e) => setTargetTableChoice(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="__create_new__">+ Create New Table ({newTableName})</option>
                  {project.tables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.columns.length} cols)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {targetTableChoice === '__create_new__' && (
              <div>
                <label htmlFor="live-new-table-name" className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  New Table Name
                </label>
                <input
                  id="live-new-table-name"
                  type="text"
                  value={newTableName}
                  onChange={(e) => setNewTableName(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            )}

            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-1">
              <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                Auto-mapped Fields ({activeFields.length})
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px] font-mono text-slate-700 dark:text-slate-300">
                {activeFields.map((f, idx) => (
                  <span key={f.fieldName}>
                    {f.fieldName} ({f.dataType}){idx < activeFields.length - 1 ? ' · ' : ''}
                  </span>
                ))}
              </div>
            </div>

            <button
              type="button"
              data-testid="confirm-live-link-btn"
              onClick={handleConfirmLink}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Link Page Directly to Database</span>
            </button>

            {snippetHtml && (
              <div className="space-y-1 pt-1">
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="min-w-0 truncate">
                    Endpoint: <code className="font-mono text-sky-500">{endpointUrl}</code>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(snippetHtml);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 1600);
                    }}
                    className="inline-flex items-center gap-1 text-sky-500 hover:text-sky-400 whitespace-nowrap shrink-0"
                  >
                    {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedCode ? 'Copied' : 'Copy Form HTML'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right: Step 2 — Live Connected Page Runner & Real-Time Table Feed */}
          <div className="lg:col-span-6 min-w-0 p-4 space-y-3.5 bg-slate-50/50 dark:bg-slate-950/40">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 min-w-0">
                <Globe className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                <span className="truncate">2. Test Live Page & Store Data</span>
              </span>
              {linkedTable && (
                <span className="text-[11px] font-mono tabular-nums text-emerald-600 dark:text-emerald-400 flex items-center gap-1 whitespace-nowrap shrink-0">
                  <Database className="w-3 h-3 shrink-0" />
                  <span>{linkedTable.name} · {linkedTable.rows.length} rows</span>
                </span>
              )}
            </div>

            {!activeLinkConfig || !linkedTable ? (
              <div className="p-6 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
                Click <strong>Link Page Directly to Database</strong> on the left to bind a live interactive form to your table.
              </div>
            ) : (
              <>
                <form
                  onSubmit={handleLiveSubmit}
                  data-testid="live-linked-form"
                  className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5"
                >
                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {activeLinkConfig.pageTitle}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {activeLinkConfig.pageSlug} → {linkedTable.name}
                    </span>
                  </div>

                  {activeLinkConfig.fields.map((field) => (
                    <div key={field.fieldName}>
                      <label
                        htmlFor={`live-input-${field.fieldName}`}
                        className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1"
                      >
                        {field.label} {field.required && <span className="text-rose-500">*</span>}
                        <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                          → {field.columnName}
                        </span>
                      </label>
                      {field.inputType === 'textarea' ? (
                        <textarea
                          id={`live-input-${field.fieldName}`}
                          required={field.required}
                          rows={2}
                          value={formValues[field.fieldName] ?? ''}
                          onChange={(e) =>
                            setFormValues((prev) => ({
                              ...prev,
                              [field.fieldName]: e.target.value,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:border-sky-500"
                        />
                      ) : (
                        <input
                          id={`live-input-${field.fieldName}`}
                          type={field.inputType}
                          required={field.required}
                          value={formValues[field.fieldName] ?? ''}
                          onChange={(e) =>
                            setFormValues((prev) => ({
                              ...prev,
                              [field.fieldName]: e.target.value,
                            }))
                          }
                          placeholder={`Enter ${field.label.toLowerCase()}...`}
                          className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:border-sky-500"
                        />
                      )}
                    </div>
                  ))}

                  <button
                    type="submit"
                    disabled={submitting}
                    data-testid="live-link-submit-btn"
                    className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-50 transition-colors"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>{submitting ? 'Saving...' : 'Submit & Store Live in Table'}</span>
                  </button>
                </form>

                {submitStatus && (
                  <div
                    role="status"
                    data-testid="live-link-status"
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs ${
                      submitStatus.type === 'success'
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{submitStatus.text}</span>
                  </div>
                )}

                {/* Live Stored Rows Preview */}
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-between">
                    <span>Live Stored Rows in {linkedTable.name}</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {linkedTable.rows.length} total
                    </span>
                  </div>
                  <div className="max-h-36 overflow-auto">
                    <table className="w-full text-[11px] border-collapse">
                      <thead>
                        <tr className="bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
                          {linkedTable.columns.map((c) => (
                            <th key={c.id} className="px-2 py-1 text-left font-mono font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {c.name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {linkedTable.rows.length === 0 ? (
                          <tr>
                            <td colSpan={linkedTable.columns.length} className="px-2 py-3 text-center text-slate-400">
                              No records yet. Submit the form above to store the first row live.
                            </td>
                          </tr>
                        ) : (
                          linkedTable.rows.slice(-5).map((r) => {
                            const isFlashing = r.id === lastInsertedRowId;
                            return (
                            <tr
                              key={r.id}
                              data-row-flashing={isFlashing ? 'true' : undefined}
                              className={isFlashing ? 'jarvis-row-flash' : undefined}
                            >
                              {linkedTable.columns.map((c) => (
                                <td key={c.id} className="px-2 py-1 font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                                  {r.values[c.id] === null || r.values[c.id] === undefined
                                    ? '—'
                                    : String(r.values[c.id])}
                                </td>
                              ))}
                            </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
