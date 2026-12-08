import React, { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import type {
  AttendanceRecord,
  Church,
  Department,
  FinancialTransaction,
  Member,
  ReferralRecord,
} from '../types/church';
import {
  calculateAttendanceTrends,
  calculateDepartmentDistribution,
  calculateFinanceSummary,
  calculateReferralGrowth,
} from '../utils/churchLogic';
import { exportToCsv, exportToDocx, exportToExcel, exportToPdf, type ReportExportOptions } from '../utils/exportService';

interface AnalyticsReportsModuleProps {
  church: Church;
  members: Member[];
  attendance: AttendanceRecord[];
  transactions: FinancialTransaction[];
  departments: Department[];
  referrals: ReferralRecord[];
  canViewFinance: boolean;
}

export const AnalyticsReportsModule: React.FC<AnalyticsReportsModuleProps> = ({
  church,
  members,
  attendance,
  transactions,
  departments,
  referrals,
  canViewFinance,
}) => {
  const [reportType, setReportType] = useState<'membership' | 'attendance' | 'departments' | 'finance' | 'annual'>('membership');
  const [deptFilter, setDeptFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const filteredMembers = useMemo(
    () => members.filter((m) => deptFilter === 'all' || m.departmentId === deptFilter),
    [members, deptFilter]
  );
  const filteredAttendance = useMemo(
    () =>
      attendance.filter((a) => {
        if (dateFrom && a.date < dateFrom) return false;
        if (dateTo && a.date > dateTo) return false;
        if (deptFilter !== 'all' && a.departmentId && a.departmentId !== deptFilter) return false;
        return true;
      }),
    [attendance, dateFrom, dateTo, deptFilter]
  );
  const filteredTx = useMemo(
    () =>
      transactions.filter((t) => {
        if (dateFrom && t.date < dateFrom) return false;
        if (dateTo && t.date > dateTo) return false;
        return true;
      }),
    [transactions, dateFrom, dateTo]
  );

  const deptDist = useMemo(() => calculateDepartmentDistribution(filteredMembers), [filteredMembers]);
  const trends = useMemo(() => calculateAttendanceTrends(filteredAttendance), [filteredAttendance]);
  const finSummary = useMemo(() => calculateFinanceSummary(filteredTx), [filteredTx]);
  const refGrowth = useMemo(() => calculateReferralGrowth(referrals), [referrals]);

  const maxDeptCount = Math.max(1, ...deptDist.map((d) => d.count));
  const maxAttCount = Math.max(1, ...trends.map((t) => t.count));

  const locationCounts = useMemo(() => {
    const map = new Map<string, number>();
    filteredMembers.forEach((m) => map.set(m.community || 'Other', (map.get(m.community || 'Other') || 0) + 1));
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [filteredMembers]);

  const buildReport = (): ReportExportOptions => {
    const periodLabel = dateFrom || dateTo ? `${dateFrom || 'Start'} to ${dateTo || 'Present'}` : 'All Recorded Dates';
    if (reportType === 'attendance') {
      return {
        title: 'Attendance Register Report',
        periodLabel,
        church,
        columns: ['Date', 'Service Type', 'Member Name', 'Membership No.', 'Arrival', 'Method'],
        rows: filteredAttendance.map((a) => [a.date, a.serviceType, a.memberName, a.membershipNumber, a.arrivalTime, a.method]),
        summaryLines: [`Total Attendance Entries: ${filteredAttendance.length}`],
        fileNameBase: `${church.churchCode}-attendance-report`,
      };
    }
    if (reportType === 'departments') {
      return {
        title: 'Departmental Register Report',
        periodLabel,
        church,
        columns: ['Department', 'Type', 'Leader', 'Schedule', 'Active Members'],
        rows: departments.map((d) => [d.name, d.type, d.leaderName || 'Unassigned', d.meetingSchedule, members.filter((m) => m.departmentId === d.id && m.membershipStatus === 'Active').length]),
        fileNameBase: `${church.churchCode}-departments-report`,
      };
    }
    if (reportType === 'finance' && canViewFinance) {
      return {
        title: 'Church Financial Statement',
        periodLabel,
        church,
        columns: ['Date', 'Type', 'Category', 'Amount', 'Method', 'Reference', 'Status'],
        rows: filteredTx.map((t) => [t.date, t.kind.toUpperCase(), t.categoryName, `${t.currency} ${t.amount.toFixed(2)}`, t.paymentMethod, t.transactionReference, t.paymentStatus]),
        summaryLines: [
          `Income: ${church.currency} ${finSummary.totalIncome.toFixed(2)}`,
          `Expenditure: ${church.currency} ${finSummary.totalExpenditure.toFixed(2)}`,
          `Balance: ${church.currency} ${finSummary.netBalance.toFixed(2)}`,
        ],
        fileNameBase: `${church.churchCode}-financial-report`,
      };
    }
    if (reportType === 'annual') {
      return {
        title: 'Annual Church Growth & Stewardship Summary',
        periodLabel,
        church,
        columns: ['Metric', 'Value'],
        rows: [
          ['Total Registered Members', members.length],
          ['Active Members', members.filter((m) => m.membershipStatus === 'Active').length],
          ['Archived Members', members.filter((m) => m.membershipStatus === 'Archived').length],
          ['Total Departments', departments.length],
          ['Attendance Check-Ins Recorded', filteredAttendance.length],
          ['New Members via Invitations', refGrowth.approvedJoined],
          ...(canViewFinance
            ? [
                ['Total Income', `${church.currency} ${finSummary.totalIncome.toFixed(2)}`],
                ['Total Expenditure', `${church.currency} ${finSummary.totalExpenditure.toFixed(2)}`],
                ['Net Financial Balance', `${church.currency} ${finSummary.netBalance.toFixed(2)}`],
              ]
            : []),
        ],
        fileNameBase: `${church.churchCode}-annual-report`,
      };
    }
    return {
      title: 'Complete Church Membership Register',
      periodLabel,
      church,
      columns: ['Membership No.', 'Full Name', 'Gender', 'Phone', 'Community', 'Department', 'Status'],
      rows: filteredMembers.map((m) => [m.membershipNumber, m.fullName, m.gender, m.phone, m.community, m.departmentName || 'Unassigned', m.membershipStatus]),
      summaryLines: [`Total Members Listed: ${filteredMembers.length}`],
      fileNameBase: `${church.churchCode}-membership-register`,
    };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Church Growth Analytics & Reporting Center</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            All figures calculated directly from verified church database records.
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
        <div>
          <label className="block font-medium mb-1">Filter Department</label>
          <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
            <option value="all">All Departments</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block font-medium mb-1">From Date</label>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
        </div>
        <div>
          <label className="block font-medium mb-1">To Date</label>
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
        </div>
      </div>

      {/* Real DB Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Total Members</div>
          <div className="text-2xl font-bold tabular-nums mt-1">{filteredMembers.length}</div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Active / Archived</div>
          <div className="text-2xl font-bold tabular-nums mt-1">
            {filteredMembers.filter((m) => m.membershipStatus === 'Active').length} / {filteredMembers.filter((m) => m.membershipStatus === 'Archived').length}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Invitation Joins</div>
          <div className="text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">{refGrowth.approvedJoined}</div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="text-xs text-slate-500">Attendance Logs</div>
          <div className="text-2xl font-bold tabular-nums mt-1">{filteredAttendance.length}</div>
        </div>
        {canViewFinance && (
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="text-xs text-slate-500">Net Balance</div>
            <div className="text-xl font-bold tabular-nums mt-1">{church.currency} {finSummary.netBalance.toLocaleString()}</div>
          </div>
        )}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h3 className="text-sm font-bold">Department Distribution</h3>
          <div className="space-y-2.5 text-xs">
            {deptDist.map((d) => (
              <div key={d.department} className="space-y-1">
                <div className="flex justify-between">
                  <span className="font-medium">{d.department}</span>
                  <span className="tabular-nums text-slate-500">{d.count}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-slate-900 dark:bg-amber-500 rounded-full" style={{ width: `${(d.count / maxDeptCount) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h3 className="text-sm font-bold">Service Attendance Trends & Communities</h3>
          <div className="space-y-2 text-xs">
            {trends.length === 0 ? (
              <p className="text-slate-500">No attendance entries in the selected range.</p>
            ) : (
              trends.slice(-6).map((t) => (
                <div key={`${t.date}-${t.serviceType}`} className="space-y-1">
                  <div className="flex justify-between">
                    <span>{t.date} · {t.serviceType}</span>
                    <span className="tabular-nums font-semibold">{t.count} present</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${(t.count / maxAttCount) * 100}%` }} />
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs font-semibold mb-2">Membership by Community</div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {locationCounts.map(([loc, cnt]) => (
                <div key={loc} className="flex justify-between p-2 rounded border border-slate-200 dark:border-slate-800">
                  <span className="truncate">{loc}</span>
                  <span className="tabular-nums font-semibold">{cnt}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Document Export Center */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h3 className="text-sm font-bold">Document Generation & Export Center</h3>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {(['membership', 'attendance', 'departments', ...(canViewFinance ? ['finance'] : []), 'annual'] as const).map((rt) => (
              <button
                key={rt}
                type="button"
                onClick={() => setReportType(rt as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${reportType === rt ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 border-transparent' : 'border-slate-300 dark:border-slate-700'}`}
              >
                {rt === 'membership' ? 'Membership Register' : rt === 'attendance' ? 'Attendance Register' : rt === 'departments' ? 'Departmental Register' : rt === 'finance' ? 'Financial Statement' : 'Annual Report'}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <button type="button" onClick={() => exportToPdf(buildReport())} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-semibold">
              <Download className="w-3.5 h-3.5" /> Export PDF
            </button>
            <button type="button" onClick={() => exportToExcel(buildReport())} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium">
              <Download className="w-3.5 h-3.5" /> Export Excel (XLSX)
            </button>
            <button type="button" onClick={() => exportToCsv(buildReport())} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium">
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
            <button type="button" onClick={() => exportToDocx(buildReport())} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium">
              <Download className="w-3.5 h-3.5" /> Export Word (DOCX)
            </button>
            <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium">
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
