import type { DatabaseSync } from 'node:sqlite';
import { generateId } from './db';
import { distributeAnnouncementAndPush } from './announcementService';
import { authorizeAttendanceAccess } from './ecosystemRoutes';
import type { UserPermissions, UserRole } from '../src/types/church';

export interface SyncActor {
  id: string;
  churchId: string | null;
  fullName: string;
  role: UserRole;
  assignedDepartmentId?: string | null;
  memberId: string | null;
  permissions?: UserPermissions;
}

export interface SyncPushItem {
  id: string;
  churchId: string;
  entityType: string;
  entityId: string;
  operation?: string;
  payload?: Record<string, any>;
  version?: number;
}

export interface SyncPushResultItem {
  id: string;
  status: 'synced' | 'conflict' | 'error';
  message?: string;
}

function writeSyncAudit(
  db: DatabaseSync,
  churchId: string,
  user: SyncActor,
  action: string,
  entityType: string,
  entityId: string,
  beforeObj: unknown,
  afterObj: unknown
) {
  db.prepare(`
    INSERT INTO audit_logs (id, church_id, actor_user_id, actor_name, action, entity_type, entity_id, before_json, after_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    generateId('aud'),
    churchId,
    user.id,
    user.fullName,
    action,
    entityType,
    entityId,
    beforeObj !== undefined ? JSON.stringify(beforeObj) : '',
    afterObj !== undefined ? JSON.stringify(afterObj) : '',
    new Date().toISOString()
  );
}

export async function processSyncPushBatch(
  db: DatabaseSync,
  user: SyncActor,
  items: SyncPushItem[]
): Promise<{ results: SyncPushResultItem[]; syncedAt: string }> {
  const churchId = user.churchId!;
  const results: SyncPushResultItem[] = [];
  const now = new Date().toISOString();

  for (const item of items) {
    try {
      if (item.churchId !== churchId) {
        results.push({ id: item.id, status: 'error', message: 'Cross-church sync blocked.' });
        continue;
      }

      const p = item.payload || {};
      const targetId = p.id || item.entityId;

      if (item.entityType === 'member') {
        if (!['CHURCH_ADMIN', 'PASTOR'].includes(user.role)) {
          results.push({ id: item.id, status: 'error', message: 'Role not permitted to sync member changes.' });
          continue;
        }
        if (p.departmentId) {
          const dept = db.prepare('SELECT id FROM departments WHERE id = ? AND church_id = ?').get(p.departmentId, churchId);
          if (!dept) {
            results.push({ id: item.id, status: 'error', message: 'Member department does not belong to your church.' });
            continue;
          }
        }
        const exists = db.prepare('SELECT * FROM members WHERE id = ? AND church_id = ?').get(targetId, churchId) as any;
        if (!exists) {
          db.prepare(`
            INSERT INTO members (
              id, church_id, membership_number, full_name, photo_url, gender, date_of_birth,
              phone, email, residential_address, community, region, emergency_contact, occupation,
              marital_status, date_joined, baptism_status, baptism_date, department_id, department_name, ministry,
              membership_category, assigned_leader, membership_status, previous_church, qr_payload, history_json, version, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            targetId, churchId, p.membershipNumber, p.fullName, p.photoUrl || '', p.gender || 'Male',
            p.dateOfBirth || '', p.phone, p.email || '', p.residentialAddress || '', p.community || '',
            p.region || 'Greater Accra', p.emergencyContact || '', p.occupation || '', p.maritalStatus || 'Single',
            p.dateJoined || now.slice(0, 10), p.baptismStatus || 'Not Baptized', p.baptismDate || '',
            p.departmentId || '', p.departmentName || '', p.ministry || '', p.membershipCategory || 'Full Member',
            p.assignedLeader || '', p.membershipStatus || 'Active', p.previousChurch || '',
            p.qrPayload || JSON.stringify({ churchId, memberId: targetId, ref: p.membershipNumber }),
            JSON.stringify(p.history || []), p.version || 1, p.createdAt || now, now
          );
          results.push({ id: item.id, status: 'synced' });
        } else {
          const incomingVersion = Number(p.version ?? item.version ?? exists.version);
          const baseVersion = p.baseVersion !== undefined ? Number(p.baseVersion) : undefined;
          const hasConflict =
            (baseVersion !== undefined && exists.version > baseVersion) ||
            (baseVersion === undefined && item.operation === 'update' && incomingVersion <= exists.version);

          if (hasConflict) {
            results.push({
              id: item.id,
              status: 'conflict',
              message: `Server member record v${exists.version} is newer than your offline edit. Please refresh and review.`,
            });
            continue;
          }

          const nextVersion = Math.max(exists.version + 1, incomingVersion);
          const mergedHistory = Array.isArray(p.history) ? JSON.stringify(p.history) : exists.history_json;
          db.prepare(`
            UPDATE members
            SET full_name = ?, photo_url = ?, gender = ?, date_of_birth = ?, phone = ?, email = ?,
                residential_address = ?, community = ?, region = ?, emergency_contact = ?, occupation = ?,
                marital_status = ?, date_joined = ?, baptism_status = ?, baptism_date = ?,
                department_id = ?, department_name = ?, ministry = ?, membership_category = ?,
                assigned_leader = ?, membership_status = ?, previous_church = ?,
                history_json = ?, version = ?, updated_at = ?
            WHERE id = ? AND church_id = ?
          `).run(
            p.fullName ?? exists.full_name,
            p.photoUrl ?? exists.photo_url,
            p.gender ?? exists.gender,
            p.dateOfBirth ?? exists.date_of_birth,
            p.phone ?? exists.phone,
            p.email ?? exists.email,
            p.residentialAddress ?? exists.residential_address,
            p.community ?? exists.community,
            p.region ?? exists.region,
            p.emergencyContact ?? exists.emergency_contact,
            p.occupation ?? exists.occupation,
            p.maritalStatus ?? exists.marital_status,
            p.dateJoined ?? exists.date_joined,
            p.baptismStatus ?? exists.baptism_status,
            p.baptismDate ?? exists.baptism_date,
            p.departmentId ?? exists.department_id,
            p.departmentName ?? exists.department_name,
            p.ministry ?? exists.ministry,
            p.membershipCategory ?? exists.membership_category,
            p.assignedLeader ?? exists.assigned_leader,
            p.membershipStatus ?? exists.membership_status,
            p.previousChurch ?? exists.previous_church,
            mergedHistory,
            nextVersion,
            now,
            targetId,
            churchId
          );
          writeSyncAudit(db, churchId, user, 'MEMBER_UPDATED_OFFLINE_SYNC', 'member', targetId, { version: exists.version }, { version: nextVersion });
          results.push({ id: item.id, status: 'synced' });
        }
      } else if (item.entityType === 'attendance') {
        const departmentId = String(p.departmentId || '').trim();
        const eventId = String(p.eventId || '').trim();
        const memberId = String(p.memberId || '').trim();
        const memberOwned = db
          .prepare('SELECT id, full_name, membership_number FROM members WHERE id = ? AND church_id = ?')
          .get(memberId, churchId) as any;
        if (!memberOwned) {
          results.push({ id: item.id, status: 'error', message: 'Attendance member does not belong to your church.' });
          continue;
        }
        const authCheck = authorizeAttendanceAccess(db, user, {
          departmentId,
          eventId,
          memberId: memberOwned.id,
          requireBranchMatch: true,
        });
        if (!authCheck.allowed) {
          results.push({ id: item.id, status: 'error', message: authCheck.error || 'Not authorized to sync attendance for this session.' });
          continue;
        }

        const validStatuses = ['present', 'late', 'excused', 'absent', 'reversed'];
        const attendanceStatus = validStatuses.includes(p.attendanceStatus) ? p.attendanceStatus : 'present';
        const isCorrection = Boolean(p.isCorrection || item.operation === 'correct');
        const correctionNote = String(p.correctionNote || '').trim();
        const correctedBy = isCorrection ? String(p.correctedBy || user.fullName) : String(p.correctedBy || '');
        const correctedAt = isCorrection ? String(p.correctedAt || now) : String(p.correctedAt || '');

        const existingById = targetId
          ? (db.prepare('SELECT * FROM attendance_records WHERE id = ? AND church_id = ?').get(targetId, churchId) as any)
          : undefined;
        const existingBySession = db
          .prepare(`
            SELECT * FROM attendance_records
            WHERE church_id = ? AND member_id = ? AND date = ? AND service_type = ? AND department_id = ? AND event_id = ?
              AND COALESCE(attendance_status, 'present') != 'reversed'
            ORDER BY version DESC, updated_at DESC LIMIT 1
          `)
          .get(churchId, memberOwned.id, p.date, p.serviceType, departmentId, eventId) as any;
        const existing = existingById || existingBySession;

        if (isCorrection) {
          if (existing) {
            const baseVersion = p.baseVersion !== undefined ? Number(p.baseVersion) : undefined;
            if (baseVersion !== undefined && existing.version > baseVersion) {
              results.push({
                id: item.id,
                status: 'conflict',
                message: `Server attendance record v${existing.version} is newer than your offline correction. Please refresh and review.`,
              });
              continue;
            }
            const nextVersion = Number(existing.version || 1) + 1;
            db.prepare(`
              UPDATE attendance_records
              SET attendance_status = ?, arrival_time = ?, is_correction = 1, correction_note = ?,
                  corrected_by = ?, corrected_at = ?, version = ?, updated_at = ?
              WHERE id = ? AND church_id = ?
            `).run(
              attendanceStatus,
              p.arrivalTime || existing.arrival_time || '09:00',
              correctionNote || existing.correction_note || 'Offline correction',
              correctedBy,
              correctedAt,
              nextVersion,
              now,
              existing.id,
              churchId
            );
            writeSyncAudit(db, churchId, user, 'ATTENDANCE_CORRECTED_OFFLINE_SYNC', 'attendance', existing.id, existing, {
              attendanceStatus,
              correctionNote: correctionNote || existing.correction_note || 'Offline correction',
              correctedBy,
              correctedAt,
              version: nextVersion,
            });
            results.push({ id: item.id, status: 'synced' });
          } else {
            db.prepare(`
              INSERT INTO attendance_records (
                id, church_id, member_id, member_name, membership_number, date, service_type,
                department_id, event_id, arrival_time, method, recorded_by, attendance_status,
                is_correction, correction_note, corrected_by, corrected_at, version, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 1, ?, ?)
            `).run(
              targetId,
              churchId,
              memberOwned.id,
              p.memberName || memberOwned.full_name,
              p.membershipNumber || memberOwned.membership_number,
              p.date,
              p.serviceType,
              departmentId,
              eventId,
              p.arrivalTime || '09:00',
              p.method || 'Manual',
              p.recordedBy || user.fullName,
              attendanceStatus,
              correctionNote,
              correctedBy,
              correctedAt,
              p.createdAt || now,
              now
            );
            writeSyncAudit(db, churchId, user, 'ATTENDANCE_CORRECTED_OFFLINE_SYNC', 'attendance', targetId, null, {
              attendanceStatus,
              correctionNote,
              correctedBy,
              correctedAt,
            });
            results.push({ id: item.id, status: 'synced' });
          }
        } else if (!existing) {
          db.prepare(`
            INSERT INTO attendance_records (
              id, church_id, member_id, member_name, membership_number, date, service_type,
              department_id, event_id, arrival_time, method, recorded_by, attendance_status,
              is_correction, correction_note, corrected_by, corrected_at, version, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '', '', '', 1, ?, ?)
          `).run(
            targetId,
            churchId,
            memberOwned.id,
            p.memberName || memberOwned.full_name,
            p.membershipNumber || memberOwned.membership_number,
            p.date,
            p.serviceType,
            departmentId,
            eventId,
            p.arrivalTime || '09:00',
            p.method || 'Manual',
            p.recordedBy || user.fullName,
            attendanceStatus,
            p.createdAt || now,
            now
          );
          results.push({ id: item.id, status: 'synced' });
        } else {
          // Idempotent duplicate handling: do not insert duplicate rows on sync retry
          results.push({ id: item.id, status: 'synced' });
        }
      } else if (item.entityType === 'transaction') {
        if (!['CHURCH_ADMIN', 'FINANCE_OFFICER'].includes(user.role)) {
          results.push({ id: item.id, status: 'error', message: 'Role not permitted to sync financial transactions.' });
          continue;
        }
        if (user.role === 'FINANCE_OFFICER' && user.permissions && !user.permissions.recordFinance) {
          results.push({ id: item.id, status: 'error', message: 'Finance officer lacks recordFinance permission.' });
          continue;
        }
        const catOwned = db.prepare('SELECT id FROM financial_categories WHERE id = ? AND church_id = ?').get(p.categoryId, churchId);
        if (!catOwned) {
          results.push({ id: item.id, status: 'error', message: 'Financial category does not belong to your church.' });
          continue;
        }
        const exists = db.prepare('SELECT id FROM financial_transactions WHERE id = ? AND church_id = ?').get(targetId, churchId);
        if (!exists) {
          db.prepare(`
            INSERT INTO financial_transactions (
              id, church_id, kind, category_id, category_name, amount, currency, date,
              payment_method, transaction_reference, payment_status, description,
              recording_officer_id, recording_officer_name, attachment_name, is_corrected,
              correction_reason, version, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 0, '', 1, ?, ?)
          `).run(
            targetId, churchId, p.kind, p.categoryId, p.categoryName, Number(p.amount), p.currency || 'GHS',
            p.date, p.paymentMethod || 'Cash', p.transactionReference || '',
            p.paymentMethod === 'Mobile Money' ? 'Pending Verification' : (p.paymentStatus || 'Recorded'),
            p.description || '', user.id, user.fullName, p.createdAt || now, now
          );
        }
        results.push({ id: item.id, status: 'synced' });
      } else if (item.entityType === 'secretary_note') {
        if (!['SECRETARY', 'CHURCH_ADMIN', 'PASTOR'].includes(user.role)) {
          results.push({ id: item.id, status: 'error', message: 'Role not permitted to sync secretary notes.' });
          continue;
        }
        if (item.operation === 'delete') {
          db.prepare('DELETE FROM secretary_notes WHERE id = ? AND church_id = ?').run(targetId, churchId);
        } else {
          const existingNote = db.prepare('SELECT version FROM secretary_notes WHERE id = ? AND church_id = ?').get(targetId, churchId) as any;
          if (existingNote && p.baseVersion !== undefined && existingNote.version > Number(p.baseVersion)) {
            results.push({
              id: item.id,
              status: 'conflict',
              message: `Server secretary note v${existingNote.version} is newer than your offline edit. Please refresh and review.`,
            });
            continue;
          }
          db.prepare(`
            INSERT INTO secretary_notes (id, church_id, author_user_id, folder, title, content, pinned, linked_meeting_id, history_json, version, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              title = excluded.title,
              content = excluded.content,
              folder = excluded.folder,
              pinned = excluded.pinned,
              version = secretary_notes.version + 1,
              updated_at = excluded.updated_at
            WHERE secretary_notes.church_id = excluded.church_id
          `).run(
            targetId, churchId, user.id, p.folder || 'General', p.title, p.content || '',
            p.pinned ? 1 : 0, p.linkedMeetingId || '', JSON.stringify(p.history || []),
            p.version || 1, p.createdAt || now, now
          );
        }
        results.push({ id: item.id, status: 'synced' });
      } else if (item.entityType === 'meeting_minute') {
        if (!['SECRETARY', 'CHURCH_ADMIN', 'PASTOR'].includes(user.role)) {
          results.push({ id: item.id, status: 'error', message: 'Role not permitted to sync meeting minutes.' });
          continue;
        }
        const existingMinute = db.prepare('SELECT * FROM meeting_minutes WHERE id = ? AND church_id = ?').get(targetId, churchId) as any;
        if (!existingMinute) {
          db.prepare(`
            INSERT INTO meeting_minutes (
              id, church_id, title, date, venue, chairperson, secretary_name, attendees_json,
              agenda, discussions, decisions, action_points_json, approval_status, approved_by,
              version, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', '', 1, ?, ?)
          `).run(
            targetId,
            churchId,
            p.title || 'Church Meeting',
            p.date || now.slice(0, 10),
            p.venue || '',
            p.chairperson || '',
            p.secretaryName || user.fullName,
            JSON.stringify(Array.isArray(p.attendees) ? p.attendees : []),
            p.agenda || '',
            p.discussions || '',
            p.decisions || '',
            JSON.stringify(Array.isArray(p.actionPoints) ? p.actionPoints : []),
            p.createdAt || now,
            now
          );
          results.push({ id: item.id, status: 'synced' });
        } else {
          const baseVersion = p.baseVersion !== undefined ? Number(p.baseVersion) : undefined;
          if (
            existingMinute.approval_status === 'approved' ||
            (baseVersion !== undefined && existingMinute.version > baseVersion)
          ) {
            results.push({
              id: item.id,
              status: 'conflict',
              message: existingMinute.approval_status === 'approved'
                ? 'Approved meeting minutes cannot be overwritten offline.'
                : `Server meeting minutes v${existingMinute.version} is newer than your offline edit.`,
            });
            continue;
          }
          db.prepare(`
            UPDATE meeting_minutes
            SET title = ?, date = ?, venue = ?, chairperson = ?, attendees_json = ?,
                agenda = ?, discussions = ?, decisions = ?, action_points_json = ?,
                version = version + 1, updated_at = ?
            WHERE id = ? AND church_id = ?
          `).run(
            p.title ?? existingMinute.title,
            p.date ?? existingMinute.date,
            p.venue ?? existingMinute.venue,
            p.chairperson ?? existingMinute.chairperson,
            JSON.stringify(Array.isArray(p.attendees) ? p.attendees : []),
            p.agenda ?? existingMinute.agenda,
            p.discussions ?? existingMinute.discussions,
            p.decisions ?? existingMinute.decisions,
            JSON.stringify(Array.isArray(p.actionPoints) ? p.actionPoints : []),
            now,
            targetId,
            churchId
          );
          results.push({ id: item.id, status: 'synced' });
        }
      } else if (item.entityType === 'announcement') {
        if (!['CHURCH_ADMIN', 'PASTOR', 'SECRETARY', 'DEPARTMENT_LEADER'].includes(user.role)) {
          results.push({ id: item.id, status: 'error', message: 'Role not permitted to publish announcements.' });
          continue;
        }
        const exists = db.prepare('SELECT id FROM announcements WHERE id = ? AND church_id = ?').get(targetId, churchId);
        if (!exists) {
          const targetType = ['all', 'department', 'leadership', 'selected_group'].includes(p.targetType)
            ? p.targetType
            : 'all';
          const targetMemberIds = Array.isArray(p.targetMemberIds) ? p.targetMemberIds : [];
          db.prepare(`
            INSERT INTO announcements (
              id, church_id, title, body, priority, target_type, target_department_id, target_group,
              target_member_ids_json, channels_json, delivery_status, scheduled_for, published_at,
              author_name, version, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
          `).run(
            targetId,
            churchId,
            p.title || 'Church Notice',
            p.body || '',
            p.priority === 'emergency' ? 'emergency' : 'normal',
            targetType,
            p.targetDepartmentId || '',
            p.targetGroup || '',
            JSON.stringify(targetMemberIds),
            JSON.stringify(p.channels || ['in_app']),
            'published_in_app',
            p.scheduledFor || '',
            p.publishedAt || now,
            p.authorName || user.fullName,
            p.createdAt || now,
            now
          );
          const deliveryRes = await distributeAnnouncementAndPush(db, churchId, {
            id: targetId,
            churchId,
            title: p.title || 'Church Notice',
            body: p.body || '',
            priority: p.priority === 'emergency' ? 'emergency' : 'normal',
            targetType,
            targetDepartmentId: p.targetDepartmentId || '',
            targetGroup: p.targetGroup || '',
            targetMemberIds,
            authorName: p.authorName || user.fullName,
            publishedAt: p.publishedAt || now,
          });
          if (deliveryRes.pushSentCount > 0) {
            db.prepare('UPDATE announcements SET channels_json = ?, delivery_status = ?, updated_at = ? WHERE id = ? AND church_id = ?')
              .run(JSON.stringify(['in_app', 'fcm_push']), 'published_with_push', new Date().toISOString(), targetId, churchId);
          }
        }
        results.push({ id: item.id, status: 'synced' });
      } else if (item.entityType === 'announcement_read') {
        const annId = p.announcementId || item.entityId;
        const ann = db.prepare('SELECT id FROM announcements WHERE id = ? AND church_id = ?').get(annId, churchId);
        if (ann) {
          const readAt = p.readAt || now;
          db.prepare(`
            UPDATE announcement_deliveries
            SET delivery_status = 'read',
                delivered_at = CASE WHEN delivered_at = '' THEN ? ELSE delivered_at END,
                read_at = CASE WHEN read_at = '' THEN ? ELSE read_at END,
                updated_at = ?
            WHERE church_id = ? AND announcement_id = ? AND (
              (recipient_user_id != '' AND recipient_user_id = ?) OR
              (recipient_member_id != '' AND recipient_member_id = ?)
            )
          `).run(readAt, readAt, now, churchId, annId, user.id, user.memberId || '__none__');
        }
        results.push({ id: item.id, status: 'synced' });
      } else if (item.entityType === 'bible_bookmark') {
        if (item.operation === 'delete') {
          db.prepare('DELETE FROM bible_bookmarks WHERE id = ? AND user_id = ? AND church_id = ?').run(targetId, user.id, churchId);
        } else {
          db.prepare(`
            INSERT OR IGNORE INTO bible_bookmarks (id, user_id, church_id, translation, book, chapter, verse, verse_text, highlight_color, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            targetId, user.id, churchId, p.translation, p.book, Number(p.chapter), Number(p.verse),
            p.verseText || '', p.highlightColor || 'amber', p.createdAt || now
          );
        }
        results.push({ id: item.id, status: 'synced' });
      } else if (item.entityType === 'bible_note') {
        db.prepare(`
          INSERT INTO bible_notes (id, user_id, church_id, translation, book, chapter, verse, note_text, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET note_text = excluded.note_text, updated_at = excluded.updated_at
          WHERE bible_notes.user_id = excluded.user_id AND bible_notes.church_id = excluded.church_id
        `).run(
          targetId, user.id, churchId, p.translation, p.book, Number(p.chapter), Number(p.verse),
          p.noteText || '', p.createdAt || now, now
        );
        results.push({ id: item.id, status: 'synced' });
      } else {
        results.push({ id: item.id, status: 'error', message: `Unsupported sync entity type: ${item.entityType}` });
      }
    } catch (err: any) {
      results.push({ id: item.id, status: 'error', message: err?.message || 'Sync item error' });
    }
  }

  return { results, syncedAt: now };
}
