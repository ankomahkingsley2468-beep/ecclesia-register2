import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Calendar,
  CheckSquare,
  FileText,
  Megaphone,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { ComputedAccessProfile, WorkspaceToolKey } from '../types/church';

export type WorkspaceNavTarget =
  | 'attendance'
  | 'events'
  | 'announcements'
  | 'secretary'
  | 'departments'
  | 'finance'
  | 'ministry'
  | 'operations'
  | 'reports';

interface AppointedWorkspaceViewProps {
  accessProfile: ComputedAccessProfile;
  onNavigateTool: (target: WorkspaceNavTarget, departmentId?: string) => void;
}

const TOOL_ACTIONS: Record<
  WorkspaceToolKey,
  { label: string; desc: string; nav: WorkspaceNavTarget; requiredPerms: string[] }
> = {
  notes: { label: 'Digital Notepad', desc: 'Department notes & drafts', nav: 'secretary', requiredPerms: ['dept.notes.manage'] },
  minutes: { label: 'Meeting Minutes', desc: 'Record & review minutes', nav: 'secretary', requiredPerms: ['dept.minutes.manage'] },
  reports: { label: 'Department Reports', desc: 'Prepare & submit reports', nav: 'departments', requiredPerms: ['dept.reports.draft'] },
  documents: { label: 'Document Storage', desc: 'Department & member files', nav: 'operations', requiredPerms: ['dept.notes.manage', 'dept.minutes.manage', 'dept.reports.draft'] },
  budgets: { label: 'Department Budgets', desc: 'Plan & track allocations', nav: 'operations', requiredPerms: ['dept.budgets.manage'] },
  finance_summary: { label: 'Financial Summary', desc: 'Authorized giving/expense totals', nav: 'operations', requiredPerms: ['dept.finance.view', 'dept.budgets.manage'] },
  events: { label: 'Events & Programmes', desc: 'Schedule & manage programmes', nav: 'events', requiredPerms: ['dept.events.manage', 'dept.events.view'] },
  volunteers: { label: 'Volunteer Scheduling', desc: 'Assign service teams', nav: 'ministry', requiredPerms: ['dept.events.manage', 'dept.tasks.manage'] },
  attendance: { label: 'Attendance Register', desc: 'Check & confirm attendance', nav: 'attendance', requiredPerms: ['dept.attendance.record'] },
  tasks: { label: 'Assigned Tasks', desc: 'Track follow-ups & deadlines', nav: 'operations', requiredPerms: ['dept.tasks.manage'] },
  directory: { label: 'Member Directory', desc: 'View department roster', nav: 'departments', requiredPerms: ['dept.members.view'] },
  announcements: { label: 'Announcements', desc: 'Publish targeted notices', nav: 'announcements', requiredPerms: ['dept.announcements.manage'] },
  prayer: { label: 'Prayer Coordination', desc: 'Coordinate prayer care', nav: 'ministry', requiredPerms: ['dept.prayer.coordinate'] },
  sermons: { label: 'Sermons & Media', desc: 'Publish ministry media', nav: 'ministry', requiredPerms: ['dept.sermons.manage'] },
};

export const AppointedWorkspaceView: React.FC<AppointedWorkspaceViewProps> = ({
  accessProfile,
  onNavigateTool,
}) => {
  // Deduplicate workspaces by appointment/dept+title and filter out tools lacking effective permissions
  const workspaces = useMemo(() => {
    const seen = new Set<string>();
    return accessProfile.authorizedWorkspaces
      .map((ws) => {
        const permSet = new Set(ws.permissions || []);
        const authorizedTools = (ws.tools || []).filter((toolKey) => {
          const meta = TOOL_ACTIONS[toolKey];
          return Boolean(meta && meta.requiredPerms.some((p) => permSet.has(p)));
        });
        return { ...ws, tools: authorizedTools };
      })
      .filter((ws) => {
        if (ws.tools.length === 0) return false;
        const key = `${ws.departmentId}::${ws.positionTitle.toLowerCase()}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }, [accessProfile.authorizedWorkspaces]);

  const [activeIdx, setActiveIdx] = useState(0);
  const current = workspaces[activeIdx] || workspaces[0];

  if (!current) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
        No additional appointed workspaces are currently active for your account.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Briefcase className="w-5 h-5 text-amber-600" />
            My Appointed Workspaces ({workspaces.length})
          </h2>
          <p className="text-xs text-slate-500">
            Automatically assembled from your active department leadership appointments. Permissions stay strictly scoped to each department.
          </p>
        </div>
        {workspaces.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {workspaces.map((ws, i) => (
              <button
                key={ws.appointmentId}
                type="button"
                onClick={() => setActiveIdx(i)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  i === activeIdx
                    ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 border-transparent'
                    : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700'
                }`}
              >
                {ws.positionTitle} · {ws.departmentName}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <div className="text-xs font-semibold text-amber-700 dark:text-amber-400">{current.departmentName}</div>
            <h3 className="text-lg font-bold">{current.positionTitle}</h3>
            {current.endsAt && (
              <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                Active through {current.endsAt}
              </div>
            )}
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
            <ShieldCheck className="w-4 h-4" />
            Department-Scoped Access Active
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {current.tools.map((toolKey) => {
            const meta = TOOL_ACTIONS[toolKey];
            if (!meta) return null;
            const Icon =
              toolKey === 'attendance'
                ? CheckSquare
                : toolKey === 'events'
                ? Calendar
                : toolKey === 'announcements'
                ? Megaphone
                : toolKey === 'directory'
                ? Users
                : FileText;
            return (
              <button
                key={toolKey}
                type="button"
                onClick={() => onNavigateTool(meta.nav, current.departmentId)}
                className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-amber-500 transition-colors space-y-1.5 bg-slate-50/50 dark:bg-slate-950/50"
              >
                <div className="flex items-center gap-2 font-bold text-sm">
                  <Icon className="w-4 h-4 text-amber-600" />
                  <span>{meta.label}</span>
                </div>
                <p className="text-xs text-slate-500">{meta.desc}</p>
                <p className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                  Scope: {current.departmentName}
                </p>
              </button>
            );
          })}
        </div>

        {current.permissions.length > 0 && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-semibold text-slate-500 mb-1.5">Granted Permissions</div>
            <div className="flex flex-wrap gap-1.5">
              {current.permissions.map((p) => (
                <span key={p} className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px]">
                  {p}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
