import type {
  Announcement,
  AnnouncementDelivery,
  AttendanceRecord,
  FinancialCategory,
  FinancialTransaction,
  Member,
  ReferralRecord,
  ServiceType,
  UserAccount,
} from '../types/church';

export function normalizePhone(phone: string): string {
  return phone.replace(/[\s\-()]/g, '').trim();
}

export function findDuplicateMember(
  existing: Member[],
  candidate: { fullName: string; phone: string; dateOfBirth?: string; excludeId?: string }
): Member | null {
  const targetPhone = normalizePhone(candidate.phone);
  const targetName = candidate.fullName.trim().toLowerCase();
  const targetDob = (candidate.dateOfBirth || '').trim();

  for (const m of existing) {
    if (candidate.excludeId && m.id === candidate.excludeId) continue;
    if (targetPhone && normalizePhone(m.phone) === targetPhone) return m;
    if (
      targetName &&
      m.fullName.trim().toLowerCase() === targetName &&
      targetDob &&
      (m.dateOfBirth || '').trim() === targetDob
    ) {
      return m;
    }
  }
  return null;
}

export function isDuplicateAttendance(
  existing: AttendanceRecord[],
  candidate: {
    churchId: string;
    memberId: string;
    date: string;
    serviceType: ServiceType;
    departmentId?: string;
    eventId?: string;
    isCorrection?: boolean;
  }
): boolean {
  if (candidate.isCorrection) return false;
  return existing.some(
    (a) =>
      a.churchId === candidate.churchId &&
      a.memberId === candidate.memberId &&
      a.date === candidate.date &&
      a.serviceType === candidate.serviceType &&
      (a.departmentId || '') === (candidate.departmentId || '') &&
      (a.eventId || '') === (candidate.eventId || '')
  );
}

export interface FinanceSummary {
  totalIncome: number;
  totalExpenditure: number;
  netBalance: number;
  pendingVerificationCount: number;
  reconciledCount: number;
}

export function calculateFinanceSummary(transactions: FinancialTransaction[]): FinanceSummary {
  let totalIncome = 0;
  let totalExpenditure = 0;
  let pendingVerificationCount = 0;
  let reconciledCount = 0;

  for (const tx of transactions) {
    if (tx.kind === 'income') totalIncome += tx.amount;
    else totalExpenditure += tx.amount;
    if (tx.paymentStatus === 'Pending Verification') pendingVerificationCount++;
    if (tx.paymentStatus === 'Reconciled') reconciledCount++;
  }

  return {
    totalIncome: Number(totalIncome.toFixed(2)),
    totalExpenditure: Number(totalExpenditure.toFixed(2)),
    netBalance: Number((totalIncome - totalExpenditure).toFixed(2)),
    pendingVerificationCount,
    reconciledCount,
  };
}

export function canDeleteFinancialCategory(
  categoryId: string,
  transactions: FinancialTransaction[]
): boolean {
  return !transactions.some((tx) => tx.categoryId === categoryId);
}

export function groupTransactionsByCategory(
  transactions: FinancialTransaction[],
  categories: FinancialCategory[]
): { categoryId: string; name: string; kind: 'income' | 'expense'; total: number; count: number }[] {
  const map = new Map<string, { categoryId: string; name: string; kind: 'income' | 'expense'; total: number; count: number }>();
  for (const cat of categories) {
    map.set(cat.id, { categoryId: cat.id, name: cat.name, kind: cat.kind, total: 0, count: 0 });
  }
  for (const tx of transactions) {
    const entry = map.get(tx.categoryId) || {
      categoryId: tx.categoryId,
      name: tx.categoryName,
      kind: tx.kind,
      total: 0,
      count: 0,
    };
    entry.total = Number((entry.total + tx.amount).toFixed(2));
    entry.count += 1;
    map.set(tx.categoryId, entry);
  }
  return Array.from(map.values()).filter((x) => x.count > 0);
}

export function encodeMemberQrPayload(churchId: string, memberId: string, membershipNumber: string): string {
  return JSON.stringify({ churchId, memberId, ref: membershipNumber });
}

export function parseAndVerifyMemberQrPayload(
  rawQr: string,
  expectedChurchId: string,
  members: Member[]
): { valid: boolean; member?: Member; error?: string } {
  const trimmed = rawQr.trim();
  if (!trimmed) return { valid: false, error: 'QR code content is empty.' };

  try {
    const parsed = JSON.parse(trimmed) as { churchId?: string; memberId?: string; ref?: string };
    if (!parsed.churchId || !parsed.memberId) {
      return { valid: false, error: 'Unrecognized QR format.' };
    }
    if (parsed.churchId !== expectedChurchId) {
      return { valid: false, error: 'Cross-church QR rejected: member belongs to another church.' };
    }
    const found = members.find((m) => m.id === parsed.memberId && m.churchId === expectedChurchId);
    if (!found) {
      return { valid: false, error: 'Member ID not found in your church database.' };
    }
    return { valid: true, member: found };
  } catch {
    // Allow direct membership number fallback lookup
    const byNum = members.find(
      (m) =>
        m.churchId === expectedChurchId &&
        m.membershipNumber.toLowerCase() === trimmed.toLowerCase()
    );
    if (byNum) return { valid: true, member: byNum };
    return { valid: false, error: 'Invalid QR code payload.' };
  }
}

export function calculateAttendanceTrends(
  attendance: AttendanceRecord[]
): { date: string; count: number; serviceType: string }[] {
  const map = new Map<string, { date: string; count: number; serviceType: string }>();
  for (const a of attendance) {
    const key = `${a.date}__${a.serviceType}`;
    const existing = map.get(key) || { date: a.date, count: 0, serviceType: a.serviceType };
    existing.count += 1;
    map.set(key, existing);
  }
  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function findDecreasingAttendanceMembers(
  members: Member[],
  attendance: AttendanceRecord[],
  recentDays = 14
): Member[] {
  const cutoff = new Date(Date.now() - recentDays * 86400000).toISOString().slice(0, 10);
  const activeMembers = members.filter((m) => m.membershipStatus === 'Active');
  const recentSet = new Set(attendance.filter((a) => a.date >= cutoff).map((a) => a.memberId));
  return activeMembers.filter((m) => !recentSet.has(m.id));
}

export function calculateDepartmentDistribution(members: Member[]): { department: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const m of members) {
    if (m.membershipStatus === 'Archived') continue;
    const dept = m.departmentName || 'Unassigned';
    counts.set(dept, (counts.get(dept) || 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([department, count]) => ({ department, count }))
    .sort((a, b) => b.count - a.count);
}

export function calculateReferralGrowth(referrals: ReferralRecord[]) {
  const totalSubmitted = referrals.length;
  const approvedJoined = referrals.filter((r) => r.approvalStatus === 'approved').length;
  const pending = referrals.filter((r) => r.approvalStatus === 'pending').length;
  return { totalSubmitted, approvedJoined, pending };
}

export interface CsvImportCandidate {
  fullName: string;
  phone: string;
  gender: 'Male' | 'Female' | 'Other';
  community: string;
  residentialAddress: string;
  departmentName?: string;
  isDuplicate: boolean;
}

export function parseMemberCsvImport(csvText: string, existingMembers: Member[]): CsvImportCandidate[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const idx = (names: string[]) => headers.findIndex((h) => names.some((n) => h.includes(n)));
  const nameIdx = idx(['full name', 'fullname', 'name']);
  const phoneIdx = idx(['phone', 'mobile', 'tel']);
  const genderIdx = idx(['gender', 'sex']);
  const commIdx = idx(['community', 'town', 'city']);
  const addrIdx = idx(['address', 'residence']);
  const deptIdx = idx(['department', 'ministry']);

  const results: CsvImportCandidate[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const fullName = nameIdx >= 0 ? cols[nameIdx] || '' : cols[0] || '';
    const phone = phoneIdx >= 0 ? cols[phoneIdx] || '' : cols[1] || '';
    if (!fullName || !phone) continue;
    const rawGender = (genderIdx >= 0 ? cols[genderIdx] : 'Other') || 'Other';
    const gender: 'Male' | 'Female' | 'Other' =
      rawGender.toLowerCase().startsWith('m')
        ? 'Male'
        : rawGender.toLowerCase().startsWith('f')
        ? 'Female'
        : 'Other';
    const community = (commIdx >= 0 ? cols[commIdx] : 'Accra') || 'Accra';
    const residentialAddress = (addrIdx >= 0 ? cols[addrIdx] : community) || community;
    const departmentName = deptIdx >= 0 ? cols[deptIdx] || '' : '';
    const dup = findDuplicateMember(existingMembers, { fullName, phone });
    results.push({
      fullName,
      phone,
      gender,
      community,
      residentialAddress,
      departmentName,
      isDuplicate: Boolean(dup),
    });
  }
  return results;
}

export function isAnnouncementForRecipient(
  announcement: Announcement,
  user: Pick<UserAccount, 'id' | 'churchId' | 'role' | 'assignedDepartmentId' | 'memberId'>,
  memberProfile?: Pick<Member, 'id' | 'churchId' | 'departmentId' | 'membershipCategory' | 'membershipStatus'>
): boolean {
  if (!user.churchId || announcement.churchId !== user.churchId) {
    return false;
  }
  if (user.role === 'CHURCH_ADMIN' || user.role === 'PASTOR' || user.role === 'SECRETARY') {
    return true;
  }

  const deptId = memberProfile?.departmentId || user.assignedDepartmentId || '';
  const memberId = memberProfile?.id || user.memberId || '';
  const category = memberProfile?.membershipCategory || '';

  if (announcement.targetType === 'all') return true;
  if (announcement.targetType === 'department') {
    return Boolean(announcement.targetDepartmentId) && deptId === announcement.targetDepartmentId;
  }
  if (announcement.targetType === 'leadership') {
    return user.role !== 'MEMBER' || category === 'Elder/Deacon';
  }
  if (announcement.targetType === 'selected_group') {
    const group = (announcement.targetGroup || '').trim();
    const groupMatch = group
      ? group.startsWith('dept:')
        ? deptId === group.slice(5)
        : category.toLowerCase() === group.toLowerCase()
      : false;
    const memberIds = announcement.targetMemberIds || [];
    const memberMatch = Boolean(memberId) && memberIds.includes(memberId);
    return groupMatch || memberMatch;
  }
  return false;
}

export function filterAnnouncementsForRecipient(
  announcements: Announcement[],
  user: Pick<UserAccount, 'id' | 'churchId' | 'role' | 'assignedDepartmentId' | 'memberId'>,
  memberProfile?: Pick<Member, 'id' | 'churchId' | 'departmentId' | 'membershipCategory' | 'membershipStatus'>
): Announcement[] {
  return announcements.filter((a) => isAnnouncementForRecipient(a, user, memberProfile));
}

export function isValidFcmPayloadForChurch(
  payloadChurchId: string | undefined | null,
  activeChurchId: string | undefined | null
): boolean {
  const incoming = (payloadChurchId || '').trim();
  const active = (activeChurchId || '').trim();
  return Boolean(incoming && active && incoming === active);
}

export interface AnnouncementDeliveryStats {
  targetedCount: number;
  pushSentCount: number;
  pushFailedCount: number;
  deliveredCount: number;
  readCount: number;
  pendingCount: number;
}

export function computeAnnouncementDeliveryStats(
  announcementId: string,
  deliveries: AnnouncementDelivery[]
): AnnouncementDeliveryStats {
  const rows = deliveries.filter((d) => d.announcementId === announcementId);
  let pushSentCount = 0;
  let pushFailedCount = 0;
  let deliveredCount = 0;
  let readCount = 0;
  let pendingCount = 0;

  for (const r of rows) {
    if (r.fcmMessageId || r.deliveryStatus === 'push_sent') pushSentCount++;
    if (r.deliveryStatus === 'push_failed') pushFailedCount++;
    if (r.deliveryStatus === 'read') {
      readCount++;
      deliveredCount++;
    } else if (r.deliveryStatus === 'delivered_in_app' || r.deliveryStatus === 'push_sent') {
      deliveredCount++;
    } else {
      pendingCount++;
    }
  }

  return {
    targetedCount: rows.length,
    pushSentCount,
    pushFailedCount,
    deliveredCount,
    readCount,
    pendingCount,
  };
}
