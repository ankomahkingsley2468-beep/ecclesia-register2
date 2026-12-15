import React, { useMemo, useState } from 'react';
import { Archive, Check, Download, Edit3, Printer, Receipt, X } from 'lucide-react';
import type { AuditLog, Church, FinancialCategory, FinancialTransaction } from '../types/church';
import { calculateFinanceSummary, canDeleteFinancialCategory, groupTransactionsByCategory } from '../utils/churchLogic';
import { exportToCsv, exportToDocx, exportToExcel, exportToPdf } from '../utils/exportService';
import { ChurchLogoMark } from './ChurchLogoMark';

interface FinanceModuleProps {
  church: Church;
  categories: FinancialCategory[];
  transactions: FinancialTransaction[];
  auditLogs: AuditLog[];
  canRecord: boolean;
  canEditTransactions: boolean;
  canManageCategories: boolean;
  onCreateCategory: (data: { kind: 'income' | 'expense'; name: string; description: string; code?: string }) => Promise<void>;
  onUpdateCategory: (id: string, data: Partial<FinancialCategory>) => Promise<void>;
  onRecordTransaction: (data: Partial<FinancialTransaction>) => Promise<void>;
  onCorrectTransaction: (id: string, data: { amount: number; paymentStatus: string; transactionReference: string; description: string; correctionReason: string }) => Promise<void>;
}

export const FinanceModule: React.FC<FinanceModuleProps> = ({
  church,
  categories,
  transactions,
  auditLogs,
  canRecord,
  canEditTransactions,
  canManageCategories,
  onCreateCategory,
  onUpdateCategory,
  onRecordTransaction,
  onCorrectTransaction,
}) => {
  const [catFilter, setCatFilter] = useState('all');
  const [kindFilter, setKindFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [showCatModal, setShowCatModal] = useState<'income' | 'expense' | null>(null);
  const [catForm, setCatForm] = useState({ name: '', description: '', code: '', status: 'active' });

  const [txForm, setTxForm] = useState({
    kind: 'income' as 'income' | 'expense',
    categoryId: '',
    amount: '',
    date: new Date().toISOString().slice(0, 10),
    paymentMethod: 'Cash' as FinancialTransaction['paymentMethod'],
    transactionReference: '',
    paymentStatus: 'Recorded' as FinancialTransaction['paymentStatus'],
    description: '',
    attachmentName: '',
  });

  const [correctingTx, setCorrectingTx] = useState<FinancialTransaction | null>(null);
  const [correctionForm, setCorrectionForm] = useState({ amount: '', paymentStatus: 'Reconciled', transactionReference: '', description: '', correctionReason: '' });
  const [receiptTx, setReceiptTx] = useState<FinancialTransaction | null>(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);
  const [sortBy, setSortBy] = useState<'date' | 'category' | 'method' | 'status' | 'amount'>('date');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  const summary = useMemo(() => calculateFinanceSummary(transactions), [transactions]);
  const activeCategoriesForKind = useMemo(
    () => categories.filter((c) => c.kind === txForm.kind && c.status === 'active'),
    [categories, txForm.kind]
  );

  const selectedCategoryId = useMemo(() => {
    if (activeCategoriesForKind.some((c) => c.id === txForm.categoryId)) return txForm.categoryId;
    return activeCategoriesForKind[0]?.id || '';
  }, [activeCategoriesForKind, txForm.categoryId]);

  const filteredTx = useMemo(() => {
    const rows = transactions.filter((t) => {
      if (kindFilter !== 'all' && t.kind !== kindFilter) return false;
      if (catFilter !== 'all' && t.categoryId !== catFilter) return false;
      return true;
    });
    const direction = sortDirection === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      let comparison = 0;
      if (sortBy === 'date') comparison = a.date.localeCompare(b.date);
      else if (sortBy === 'category') comparison = a.categoryName.localeCompare(b.categoryName);
      else if (sortBy === 'method') comparison = (a.paymentMethod + ' ' + a.transactionReference).localeCompare(b.paymentMethod + ' ' + b.transactionReference);
      else if (sortBy === 'status') comparison = a.paymentStatus.localeCompare(b.paymentStatus);
      else comparison = a.amount - b.amount;
      return comparison * direction || a.id.localeCompare(b.id);
    });
  }, [transactions, kindFilter, catFilter, sortBy, sortDirection]);

  const categoryTotals = useMemo(() => groupTransactionsByCategory(transactions, categories), [transactions, categories]);
  const financeAudit = useMemo(() => auditLogs.filter((a) => a.entityType.includes('transaction') || a.entityType.includes('category')), [auditLogs]);

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showCatModal || savingCategory) return;
    const normalizedName = catForm.name.trim().replace(/\s+/g, ' ');
    if (!normalizedName) {
      setFeedback('');
      setError('Enter a category name.');
      return;
    }
    const duplicate = categories.some((category) =>
      category.kind === showCatModal &&
      category.name.trim().replace(/\s+/g, ' ').toLocaleLowerCase() === normalizedName.toLocaleLowerCase()
    );
    setFeedback('');
    setError('');
    if (duplicate) {
      setError('A category with this name already exists for this transaction type.');
      return;
    }
    setSavingCategory(true);
    try {
      await onCreateCategory({ kind: showCatModal, name: normalizedName, description: catForm.description.trim(), code: catForm.code.trim() });
      setFeedback(`Added custom ${showCatModal} category "${normalizedName}".`);
      setCatForm({ name: '', description: '', code: '', status: 'active' });
      setShowCatModal(null);
    } catch (err: any) {
      setError(err?.message || 'Could not create category.');
    } finally {
      setSavingCategory(false);
    }
  };

  const handleRecordTx = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const amt = Number(txForm.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter a valid positive amount.');
      return;
    }
    const cat = categories.find((c) => c.id === selectedCategoryId);
    if (!cat) {
      setError('Select an active financial category.');
      return;
    }
    try {
      await onRecordTransaction({
        ...txForm,
        categoryId: cat.id,
        categoryName: cat.name,
        amount: amt,
        currency: church.currency,
      });
      setFeedback(`Recorded ${txForm.kind} (${cat.name}) of ${church.currency} ${amt.toFixed(2)}.`);
      setTxForm({ ...txForm, amount: '', transactionReference: '', description: '', attachmentName: '' });
    } catch (err: any) {
      setError(err?.message || 'Failed to record transaction.');
    }
  };

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctingTx) return;
    setError('');
    try {
      await onCorrectTransaction(correctingTx.id, {
        amount: Number(correctionForm.amount),
        paymentStatus: correctionForm.paymentStatus,
        transactionReference: correctionForm.transactionReference,
        description: correctionForm.description,
        correctionReason: correctionForm.correctionReason,
      });
      setFeedback(`Logged audited correction on transaction ${correctingTx.transactionReference || correctingTx.id}.`);
      setCorrectingTx(null);
    } catch (err: any) {
      setError(err?.message || 'Correction failed.');
    }
  };

  const buildExportOpts = () => ({
    title: 'Church Financial Statement & Ledger',
    periodLabel: 'All Recorded Periods',
    church,
    columns: ['Date', 'Kind', 'Category', 'Amount', 'Method', 'Reference', 'Status', 'Officer'],
    rows: filteredTx.map((t) => [t.date, t.kind.toUpperCase(), t.categoryName, `${t.currency} ${t.amount.toFixed(2)}`, t.paymentMethod, t.transactionReference, t.paymentStatus, t.recordingOfficerName]),
    summaryLines: [
      `Filtered Income: ${church.currency} ${filteredTx.filter((t) => t.kind === 'income').reduce((sum, t) => sum + t.amount, 0).toFixed(2)}`,
      `Filtered Expenditure: ${church.currency} ${filteredTx.filter((t) => t.kind === 'expense').reduce((sum, t) => sum + t.amount, 0).toFixed(2)}`,
      `Filtered Net Balance: ${church.currency} ${filteredTx.reduce((sum, t) => sum + (t.kind === 'income' ? t.amount : -t.amount), 0).toFixed(2)}`,
    ],
    fileNameBase: `${church.churchCode}-financial-statement`,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Church Finance & Accounting</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Official Church Contact: {church.contactNumber} · Currency: {church.currency} · Mobile Money references remain Pending Verification until reconciled.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManageCategories && (
            <>
              <button
                type="button"
                onClick={() => { setError(''); setShowCatModal('income'); }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 whitespace-nowrap"
              >
                + ADD NEW INCOME CATEGORY
              </button>
              <button
                type="button"
                onClick={() => { setError(''); setShowCatModal('expense'); }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 whitespace-nowrap"
              >
                + ADD NEW EXPENSE CATEGORY
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Income</div>
          <div className="text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {church.currency} {summary.totalIncome.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Expenditure</div>
          <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {church.currency} {summary.totalExpenditure.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Net Balance</div>
          <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {church.currency} {summary.netBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">Reconciliation Queue</div>
          <div className="text-2xl font-bold tabular-nums text-amber-600 mt-1">{summary.pendingVerificationCount} pending</div>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 flex justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} aria-label="Dismiss"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {canRecord && (
          <form onSubmit={handleRecordTx} className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 h-fit">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Record Financial Transaction</h3>
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
              <button type="button" onClick={() => setTxForm({ ...txForm, kind: 'income', categoryId: '' })} className={`py-1.5 text-xs font-semibold rounded-md ${txForm.kind === 'income' ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 shadow-sm' : 'text-slate-600'}`}>
                Income / Offering
              </button>
              <button type="button" onClick={() => setTxForm({ ...txForm, kind: 'expense', categoryId: '' })} className={`py-1.5 text-xs font-semibold rounded-md ${txForm.kind === 'expense' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-600'}`}>
                Expenditure
              </button>
            </div>

            <div className="text-xs space-y-2.5">
              <div>
                <label htmlFor="fin-tx-category" className="block font-medium mb-1">Category *</label>
                <select id="fin-tx-category" value={selectedCategoryId} onChange={(e) => setTxForm({ ...txForm, categoryId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  {activeCategoriesForKind.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="fin-tx-amount" className="block font-medium mb-1">Amount ({church.currency}) *</label>
                  <input id="fin-tx-amount" type="number" step="0.01" min="0.01" required value={txForm.amount} onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 tabular-nums" />
                </div>
                <div>
                  <label htmlFor="fin-tx-date" className="block font-medium mb-1">Date *</label>
                  <input id="fin-tx-date" type="date" required value={txForm.date} onChange={(e) => setTxForm({ ...txForm, date: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="fin-tx-method" className="block font-medium mb-1">Payment Method</label>
                  <select
                    id="fin-tx-method"
                    value={txForm.paymentMethod}
                    onChange={(e) => {
                      const method = e.target.value as FinancialTransaction['paymentMethod'];
                      setTxForm({
                        ...txForm,
                        paymentMethod: method,
                        paymentStatus: method === 'Mobile Money' ? 'Pending Verification' : 'Recorded',
                      });
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Mobile Money">Mobile Money</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="fin-tx-status" className="block font-medium mb-1">Verification Status</label>
                  <select id="fin-tx-status" value={txForm.paymentStatus} onChange={(e) => setTxForm({ ...txForm, paymentStatus: e.target.value as any })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                    <option value="Recorded">Recorded</option>
                    <option value="Pending Verification">Pending Verification</option>
                    <option value="Reconciled">Reconciled</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="fin-tx-ref" className="block font-medium mb-1">Transaction Reference</label>
                <input id="fin-tx-ref" value={txForm.transactionReference} onChange={(e) => setTxForm({ ...txForm, transactionReference: e.target.value })} placeholder="e.g. MTN-MM-774190 or Receipt #" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label htmlFor="fin-tx-desc" className="block font-medium mb-1">Description / Notes</label>
                <input id="fin-tx-desc" value={txForm.description} onChange={(e) => setTxForm({ ...txForm, description: e.target.value })} placeholder="Service or purpose details" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <button type="submit" className="w-full py-2.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold hover:opacity-90">
                Save Transaction
              </button>
            </div>
          </form>
        )}

        <div className={`${canRecord ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-4`}>
          {/* Filters & Export Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <select value={kindFilter} onChange={(e) => setKindFilter(e.target.value as any)} aria-label="Filter transaction kind" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5">
                <option value="all">All Income & Expenses</option>
                <option value="income">Income Only</option>
                <option value="expense">Expenses Only</option>
              </select>
              <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} aria-label="Filter by category" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5">
                <option value="all">All Categories</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.kind})</option>)}
              </select>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => exportToPdf(buildExportOpts())} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"><Download className="w-3 h-3" /> PDF</button>
              <button type="button" onClick={() => exportToExcel(buildExportOpts())} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"><Download className="w-3 h-3" /> Excel</button>
              <button type="button" onClick={() => exportToCsv(buildExportOpts())} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"><Download className="w-3 h-3" /> CSV</button>
              <button type="button" onClick={() => exportToDocx(buildExportOpts())} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"><Download className="w-3 h-3" /> Word</button>
            </div>
          </div>

          {/* Ledger Table */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  {([
                    ['date', 'Date'],
                    ['category', 'Category & Notes'],
                    ['method', 'Method / Ref'],
                    ['status', 'Status'],
                    ['amount', 'Amount'],
                  ] as const).map(([key, label]) => (
                    <th key={key} className={`py-3 px-4 ${key === 'amount' ? 'text-right' : ''}`}>
                      <button type="button" onClick={() => {
                        if (sortBy === key) setSortDirection((direction) => direction === 'asc' ? 'desc' : 'asc');
                        else { setSortBy(key); setSortDirection(key === 'date' || key === 'amount' ? 'desc' : 'asc'); }
                      }} className="inline-flex items-center gap-1 font-semibold hover:text-slate-900 dark:hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500 rounded">
                        {label}<span aria-hidden="true">{sortBy === key ? (sortDirection === 'asc' ? '↑' : '↓') : '↕'}</span>
                      </button>
                    </th>
                  ))}
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTx.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 tabular-nums whitespace-nowrap">{t.date}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{t.categoryName}</div>
                      <div className="text-slate-500">{t.description || t.recordingOfficerName}{t.isCorrected ? ` · Corrected (${t.correctionReason})` : ''}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div>{t.paymentMethod}</div>
                      <div className="font-mono text-[11px] text-slate-500">{t.transactionReference || '—'}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span className={t.paymentStatus === 'Reconciled' ? 'text-emerald-700 dark:text-emerald-400 font-medium' : t.paymentStatus === 'Pending Verification' ? 'text-amber-700 dark:text-amber-400 font-medium' : 'text-slate-600 dark:text-slate-300'}>
                        {t.paymentStatus}
                      </span>
                    </td>
                    <td className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${t.kind === 'income' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-900 dark:text-slate-100'}`}>
                      {t.kind === 'income' ? '+' : '-'}{t.currency} {t.amount.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      <button type="button" onClick={() => setReceiptTx(t)} className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 hover:underline">
                        <Receipt className="w-3.5 h-3.5" />
                        Receipt
                      </button>
                      {canEditTransactions && (
                        <button
                          type="button"
                          onClick={() => {
                            setCorrectingTx(t);
                            setCorrectionForm({
                              amount: String(t.amount),
                              paymentStatus: t.paymentStatus,
                              transactionReference: t.transactionReference,
                              description: t.description,
                              correctionReason: '',
                            });
                          }}
                          className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 hover:underline font-medium"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Correct
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Category Breakdown & Management */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <h3 className="text-sm font-semibold">Category Directory & Totals ({categories.length} categories)</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs max-h-60 overflow-y-auto">
              {categories.map((c) => {
                const stat = categoryTotals.find((x) => x.categoryId === c.id);
                const unused = canDeleteFinancialCategory(c.id, transactions);
                return (
                  <div key={c.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{c.name} <span className="font-normal text-slate-500">· {c.kind}</span></div>
                      <div className="text-slate-500 truncate tabular-nums">
                        {stat ? `${stat.count} tx · ${church.currency} ${stat.total.toFixed(2)}` : 'No transactions yet'} · {c.status}
                      </div>
                    </div>
                    {canManageCategories && (
                      <button
                        type="button"
                        onClick={() => onUpdateCategory(c.id, { status: c.status === 'active' ? 'archived' : 'active' })}
                        title={unused ? 'Archive category' : 'Category has transactions — archive instead of deleting'}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] shrink-0"
                      >
                        <Archive className="w-3 h-3" />
                        {c.status === 'active' ? 'Archive' : 'Activate'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {financeAudit.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
              <h3 className="text-sm font-semibold">Financial Audit Log</h3>
              <div className="space-y-1.5 max-h-40 overflow-y-auto text-xs">
                {financeAudit.slice(0, 12).map((a) => (
                  <div key={a.id} className="text-slate-600 dark:text-slate-400">
                    <span className="font-mono tabular-nums text-slate-500">{a.createdAt.slice(0, 16).replace('T', ' ')}</span> · <span className="font-semibold text-slate-800 dark:text-slate-200">{a.action}</span> by {a.actorName}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Add Custom Category Modal */}
      {showCatModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Add Financial Category">
          <form onSubmit={handleSaveCategory} className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Add New {showCatModal === 'income' ? 'Income' : 'Expense'} Category</h3>
              <button type="button" onClick={() => setShowCatModal(null)} aria-label="Close"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label htmlFor="fin-cat-name" className="block font-medium mb-1">Category Name *</label>
                <input id="fin-cat-name" required value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} placeholder={showCatModal === 'income' ? 'e.g. Church Bus Income, Book Sales' : 'e.g. Keyboard Repairs, Sound Maintenance'} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label htmlFor="fin-cat-desc" className="block font-medium mb-1">Description</label>
                <input id="fin-cat-desc" value={catForm.description} onChange={(e) => setCatForm({ ...catForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label htmlFor="fin-cat-code" className="block font-medium mb-1">Category Code (optional)</label>
                <input id="fin-cat-code" value={catForm.code} onChange={(e) => setCatForm({ ...catForm, code: e.target.value })} placeholder="e.g. INC-10" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCatModal(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs">Cancel</button>
              <button type="submit" disabled={savingCategory} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed">
                <Check className="w-3.5 h-3.5" />
                {savingCategory ? 'Saving Category…' : 'Save Category'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Audited Correction Modal */}
      {correctingTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Audit Logged Correction">
          <form onSubmit={handleSubmitCorrection} className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Audit-Logged Correction · {correctingTx.categoryName}</h3>
              <button type="button" onClick={() => setCorrectingTx(null)} aria-label="Close"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label htmlFor="fin-corr-amt" className="block font-medium mb-1">Corrected Amount ({correctingTx.currency})</label>
                <input id="fin-corr-amt" type="number" step="0.01" required value={correctionForm.amount} onChange={(e) => setCorrectionForm({ ...correctionForm, amount: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 tabular-nums" />
              </div>
              <div>
                <label htmlFor="fin-corr-status" className="block font-medium mb-1">Reconciliation Status</label>
                <select id="fin-corr-status" value={correctionForm.paymentStatus} onChange={(e) => setCorrectionForm({ ...correctionForm, paymentStatus: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  <option value="Recorded">Recorded</option>
                  <option value="Pending Verification">Pending Verification</option>
                  <option value="Reconciled">Reconciled</option>
                </select>
              </div>
              <div>
                <label htmlFor="fin-corr-ref" className="block font-medium mb-1">Reference</label>
                <input id="fin-corr-ref" value={correctionForm.transactionReference} onChange={(e) => setCorrectionForm({ ...correctionForm, transactionReference: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label htmlFor="fin-corr-reason" className="block font-medium mb-1">Audit Correction Reason *</label>
                <input id="fin-corr-reason" required value={correctionForm.correctionReason} onChange={(e) => setCorrectionForm({ ...correctionForm, correctionReason: e.target.value })} placeholder="Explain why this transaction is being corrected" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCorrectingTx(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-semibold">Record Audit Correction</button>
            </div>
          </form>
        </div>
      )}

      {/* Official Receipt Modal */}
      {receiptTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Official Receipt">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between no-print">
              <h3 className="text-base font-bold">Official Church Receipt</h3>
              <button type="button" onClick={() => setReceiptTx(null)} aria-label="Close receipt"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                <ChurchLogoMark logoUrl={church.logoUrl} churchName={church.name} size="sm" />
                <div>
                  <div className="font-bold text-sm">{church.name}</div>
                  <div className="text-slate-500">{church.churchCode} · {church.contactNumber}</div>
                </div>
              </div>
              <div className="flex justify-between"><span>Date:</span><span className="tabular-nums font-medium">{receiptTx.date}</span></div>
              <div className="flex justify-between"><span>Category:</span><span className="font-medium">{receiptTx.categoryName} ({receiptTx.kind})</span></div>
              <div className="flex justify-between"><span>Payment Method:</span><span>{receiptTx.paymentMethod}</span></div>
              <div className="flex justify-between"><span>Reference:</span><span className="font-mono">{receiptTx.transactionReference || 'N/A'}</span></div>
              <div className="flex justify-between"><span>Status:</span><span className="font-semibold">{receiptTx.paymentStatus}</span></div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-sm font-bold">
                <span>Amount:</span>
                <span className="tabular-nums">{receiptTx.currency} {receiptTx.amount.toFixed(2)}</span>
              </div>
              <div className="text-[11px] text-slate-500 pt-1">Recorded by: {receiptTx.recordingOfficerName}</div>
            </div>
            <div className="flex justify-end gap-2 no-print">
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold">
                <Printer className="w-3.5 h-3.5" />
                Print Receipt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
