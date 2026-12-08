import type { DatabaseSync } from 'node:sqlite';
import { generateId, safeJsonParse } from './db';
import { dispatchFcmMessages, getFcmConfigStatus } from './fcmService';

export interface AnnouncementTargetSpec {
  id: string;
  churchId: string;
  title: string;
  body: string;
  priority: 'normal' | 'emergency';
  targetType: 'all' | 'department' | 'leadership' | 'selected_group';
  targetDepartmentId?: string;
  targetGroup?: string;
  targetMemberIds?: string[];
  authorName?: string;
  publishedAt?: string;
}

export interface ResolvedRecipient {
  userId: string;
  memberId: string;
  fullName: string;
  role: string;
  departmentId: string;
  membershipCategory: string;
}

const LEADERSHIP_ROLES = new Set([
  'CHURCH_ADMIN',
  'PASTOR',
  'FINANCE_OFFICER',
  'SECRETARY',
  'DEPARTMENT_LEADER',
]);

export function resolveEligibleRecipients(
  db: DatabaseSync,
  churchId: string,
  spec: AnnouncementTargetSpec
): ResolvedRecipient[] {
  const members = db
    .prepare(
      `SELECT id, full_name, department_id, membership_category, membership_status
       FROM members
       WHERE church_id = ? AND membership_status NOT IN ('Archived', 'Transferred', 'Pending Approval')`
    )
    .all(churchId) as any[];

  const users = db
    .prepare(
      `SELECT id, full_name, role, assigned_department_id, member_id
       FROM users
       WHERE church_id = ? AND status = 'active'`
    )
    .all(churchId) as any[];

  const userByMemberId = new Map<string, any>();
  for (const u of users) {
    if (u.member_id) userByMemberId.set(u.member_id, u);
  }

  const unified: ResolvedRecipient[] = [];
  const coveredUserIds = new Set<string>();

  for (const m of members) {
    const linkedUser = userByMemberId.get(m.id);
    if (linkedUser) coveredUserIds.add(linkedUser.id);
    unified.push({
      userId: linkedUser?.id || '',
      memberId: m.id,
      fullName: m.full_name,
      role: linkedUser?.role || 'MEMBER',
      departmentId: m.department_id || linkedUser?.assigned_department_id || '',
      membershipCategory: m.membership_category || 'Full Member',
    });
  }

  for (const u of users) {
    if (coveredUserIds.has(u.id)) continue;
    unified.push({
      userId: u.id,
      memberId: u.member_id || '',
      fullName: u.full_name,
      role: u.role,
      departmentId: u.assigned_department_id || '',
      membershipCategory: LEADERSHIP_ROLES.has(u.role) ? 'Elder/Deacon' : 'Full Member',
    });
  }

  const targetDeptId = (spec.targetDepartmentId || '').trim();
  const targetGroup = (spec.targetGroup || '').trim();
  const targetMemberIdSet = new Set((spec.targetMemberIds || []).filter(Boolean));

  return unified.filter((r) => {
    if (spec.targetType === 'all') return true;
    if (spec.targetType === 'department') {
      return Boolean(targetDeptId) && r.departmentId === targetDeptId;
    }
    if (spec.targetType === 'leadership') {
      return LEADERSHIP_ROLES.has(r.role) || r.membershipCategory === 'Elder/Deacon';
    }
    if (spec.targetType === 'selected_group') {
      const groupMatch = targetGroup
        ? targetGroup.startsWith('dept:')
          ? r.departmentId === targetGroup.slice(5)
          : r.membershipCategory.toLowerCase() === targetGroup.toLowerCase()
        : false;
      const memberMatch = targetMemberIdSet.size > 0 && Boolean(r.memberId) && targetMemberIdSet.has(r.memberId);
      return groupMatch || memberMatch;
    }
    return true;
  });
}

export function backfillAnnouncementDeliveries(db: DatabaseSync, announcementId: string): number {
  const ann = db.prepare('SELECT * FROM announcements WHERE id = ?').get(announcementId) as any;
  if (!ann) return 0;

  const recipients = resolveEligibleRecipients(db, ann.church_id, {
    id: ann.id,
    churchId: ann.church_id,
    title: ann.title,
    body: ann.body,
    priority: ann.priority === 'emergency' ? 'emergency' : 'normal',
    targetType: ann.target_type || 'all',
    targetDepartmentId: ann.target_department_id || '',
    targetGroup: ann.target_group || '',
    targetMemberIds: safeJsonParse<string[]>(ann.target_member_ids_json, []),
  });

  const now = ann.published_at || new Date().toISOString();
  const insert = db.prepare(`
    INSERT OR IGNORE INTO announcement_deliveries (
      id, church_id, announcement_id, recipient_user_id, recipient_member_id,
      recipient_name, delivery_channel, delivery_status, fcm_message_id, error_message,
      delivered_at, read_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'in_app_sync', 'pending_delivery', '', '', '', '', ?, ?)
  `);

  let inserted = 0;
  for (const r of recipients) {
    const info = insert.run(
      generateId('adel'),
      ann.church_id,
      ann.id,
      r.userId,
      r.memberId,
      r.fullName,
      now,
      now
    );
    inserted += Number(info.changes || 0);
  }
  return inserted;
}

export async function distributeAnnouncementAndPush(
  db: DatabaseSync,
  churchId: string,
  spec: AnnouncementTargetSpec,
  options?: { skipFcm?: boolean }
): Promise<{
  targetedCount: number;
  pushSentCount: number;
  pushFailedCount: number;
  pendingCount: number;
  fcmMode: string;
  fcmReason?: string;
}> {
  const church = db.prepare('SELECT name FROM churches WHERE id = ?').get(churchId) as { name?: string } | undefined;
  const recipients = resolveEligibleRecipients(db, churchId, spec);
  const now = new Date().toISOString();

  const insert = db.prepare(`
    INSERT OR IGNORE INTO announcement_deliveries (
      id, church_id, announcement_id, recipient_user_id, recipient_member_id,
      recipient_name, delivery_channel, delivery_status, fcm_message_id, error_message,
      delivered_at, read_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'in_app_sync', 'pending_delivery', '', '', '', '', ?, ?)
  `);

  for (const r of recipients) {
    insert.run(
      generateId('adel'),
      churchId,
      spec.id,
      r.userId,
      r.memberId,
      r.fullName,
      now,
      now
    );
  }

  let pushSentCount = 0;
  let pushFailedCount = 0;
  let fcmMode: string = getFcmConfigStatus().mode;
  let fcmReason: string | undefined;

  if (!options?.skipFcm && recipients.length > 0) {
    const recipientUserIds = new Set(recipients.map((r) => r.userId).filter(Boolean));
    const recipientMemberIds = new Set(recipients.map((r) => r.memberId).filter(Boolean));

    const activeTokens = db
      .prepare('SELECT user_id, member_id, platform, fcm_token FROM push_tokens WHERE church_id = ? AND is_active = 1')
      .all(churchId) as any[];

    const matchedTokens = activeTokens.filter(
      (t) =>
        (t.user_id && recipientUserIds.has(t.user_id)) ||
        (t.member_id && recipientMemberIds.has(t.member_id))
    );

    if (matchedTokens.length > 0) {
      const result = await dispatchFcmMessages(
        matchedTokens.map((t) => ({
          token: t.fcm_token,
          platform: t.platform,
          userId: t.user_id,
          memberId: t.member_id || '',
        })),
        {
          churchId,
          churchName: church?.name || 'Ecclesia Register',
          announcementId: spec.id,
          title: spec.title,
          body: spec.body,
          priority: spec.priority,
          authorName: spec.authorName || 'Church Leadership',
          targetType: spec.targetType,
          publishedAt: spec.publishedAt || now,
        }
      );

      fcmMode = result.mode;
      fcmReason = result.reason;
      pushSentCount = result.dispatched;
      pushFailedCount = result.failedTokens.length;

      const sentAt = new Date().toISOString();
      if (result.dispatched > 0) {
        const updateSuccess = db.prepare(`
          UPDATE announcement_deliveries
          SET delivery_channel = 'fcm_push',
              delivery_status = CASE WHEN delivery_status IN ('pending_delivery', 'push_failed') THEN 'push_sent' ELSE delivery_status END,
              fcm_message_id = ?,
              error_message = '',
              delivered_at = CASE WHEN delivered_at = '' THEN ? ELSE delivered_at END,
              updated_at = ?
          WHERE church_id = ? AND announcement_id = ? AND (
            (recipient_user_id != '' AND recipient_user_id = ?) OR
            (recipient_member_id != '' AND recipient_member_id = ?)
          )
        `);
        const clearTokenErr = db.prepare(
          "UPDATE push_tokens SET last_error = '', updated_at = ? WHERE church_id = ? AND fcm_token = ?"
        );
        for (const t of matchedTokens) {
          const msgId = result.messageIdsByToken[t.fcm_token];
          if (msgId) {
            updateSuccess.run(msgId, sentAt, sentAt, churchId, spec.id, t.user_id || '', t.member_id || '');
            clearTokenErr.run(sentAt, churchId, t.fcm_token);
          }
        }
      }

      if (result.failedTokens.length > 0) {
        const updateFailure = db.prepare(`
          UPDATE announcement_deliveries
          SET delivery_channel = 'fcm_push',
              delivery_status = CASE WHEN delivery_status = 'pending_delivery' THEN 'push_failed' ELSE delivery_status END,
              error_message = ?,
              updated_at = ?
          WHERE church_id = ? AND announcement_id = ? AND (
            (recipient_user_id != '' AND recipient_user_id = ?) OR
            (recipient_member_id != '' AND recipient_member_id = ?)
          )
        `);
        const markTokenErr = db.prepare(
          'UPDATE push_tokens SET last_error = ?, updated_at = ? WHERE church_id = ? AND fcm_token = ?'
        );
        const deactivateToken = db.prepare(
          'UPDATE push_tokens SET is_active = 0, last_error = ?, updated_at = ? WHERE church_id = ? AND fcm_token = ?'
        );
        const unregisteredSet = new Set(result.unregisteredTokens);

        for (const t of matchedTokens) {
          const errMsg = result.errorByToken[t.fcm_token];
          if (!errMsg) continue;
          updateFailure.run(errMsg, sentAt, churchId, spec.id, t.user_id || '', t.member_id || '');
          if (unregisteredSet.has(t.fcm_token)) {
            deactivateToken.run(errMsg, sentAt, churchId, t.fcm_token);
          } else {
            markTokenErr.run(errMsg, sentAt, churchId, t.fcm_token);
          }
        }
      }
    }
  }

  return {
    targetedCount: recipients.length,
    pushSentCount,
    pushFailedCount,
    pendingCount: Math.max(0, recipients.length - pushSentCount),
    fcmMode,
    ...(fcmReason ? { fcmReason } : {}),
  };
}
