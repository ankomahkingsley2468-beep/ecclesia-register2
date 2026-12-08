import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findDuplicateMember,
  isDuplicateAttendance,
  calculateFinanceSummary,
  canDeleteFinancialCategory,
  parseAndVerifyMemberQrPayload,
  encodeMemberQrPayload,
  parseMemberCsvImport,
  findDecreasingAttendanceMembers,
  filterAnnouncementsForRecipient,
  computeAnnouncementDeliveryStats,
  isValidFcmPayloadForChurch,
} from './churchLogic';
import type { Announcement, AnnouncementDelivery, AttendanceRecord, FinancialTransaction, Member, UserAccount } from '../types/church';

const sampleMember: Member = {
  id: 'mem_1',
  churchId: 'church_a',
  membershipNumber: 'GCI-2026-0001',
  fullName: 'Daniel Osei-Tutu',
  gender: 'Male',
  dateOfBirth: '1992-04-10',
  phone: '+233 54 221 9087',
  residentialAddress: 'Madina House 12',
  community: 'Madina',
  region: 'Greater Accra',
  dateJoined: '2026-01-01',
  baptismStatus: 'Baptized',
  departmentId: 'dept_youth',
  departmentName: 'Youth Ministry',
  membershipCategory: 'Youth',
  membershipStatus: 'Active',
  qrPayload: encodeMemberQrPayload('church_a', 'mem_1', 'GCI-2026-0001'),
  history: [],
  version: 1,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

test('duplicate member detection matches normalized phone and name+DOB', () => {
  assert.ok(findDuplicateMember([sampleMember], { fullName: 'Other Name', phone: '+233542219087' }));
  assert.ok(findDuplicateMember([sampleMember], { fullName: 'daniel osei-tutu', phone: '000', dateOfBirth: '1992-04-10' }));
  assert.equal(findDuplicateMember([sampleMember], { fullName: 'Grace Amoako', phone: '+233 27 512 8834' }), null);
});

test('attendance duplicate prevention blocks same member+service+date unless correction', () => {
  const records: AttendanceRecord[] = [
    {
      id: 'att_1',
      churchId: 'church_a',
      memberId: 'mem_1',
      memberName: 'Daniel Osei-Tutu',
      membershipNumber: 'GCI-2026-0001',
      date: '2026-12-06',
      serviceType: 'Sunday Service',
      arrivalTime: '08:30',
      method: 'QR',
      recordedBy: 'Admin',
      version: 1,
      createdAt: '2026-12-06T08:30:00Z',
      updatedAt: '2026-12-06T08:30:00Z',
    },
  ];
  assert.equal(
    isDuplicateAttendance(records, { churchId: 'church_a', memberId: 'mem_1', date: '2026-12-06', serviceType: 'Sunday Service' }),
    true
  );
  assert.equal(
    isDuplicateAttendance(records, { churchId: 'church_a', memberId: 'mem_1', date: '2026-12-06', serviceType: 'Sunday Service', isCorrection: true }),
    false
  );
});

test('finance summary and non-destructive category check compute accurately', () => {
  const txs: FinancialTransaction[] = [
    {
      id: 'tx_1', churchId: 'church_a', kind: 'income', categoryId: 'cat_1', categoryName: 'Tithes',
      amount: 1500.5, currency: 'GHS', date: '2026-12-01', paymentMethod: 'Cash', transactionReference: 'R1',
      paymentStatus: 'Reconciled', description: '', recordingOfficerId: 'u1', recordingOfficerName: 'Finance',
      version: 1, createdAt: '2026-12-01', updatedAt: '2026-12-01',
    },
    {
      id: 'tx_2', churchId: 'church_a', kind: 'expense', categoryId: 'cat_2', categoryName: 'Utilities',
      amount: 400.25, currency: 'GHS', date: '2026-12-02', paymentMethod: 'Mobile Money', transactionReference: 'MM2',
      paymentStatus: 'Pending Verification', description: '', recordingOfficerId: 'u1', recordingOfficerName: 'Finance',
      version: 1, createdAt: '2026-12-02', updatedAt: '2026-12-02',
    },
  ];
  const summary = calculateFinanceSummary(txs);
  assert.equal(summary.totalIncome, 1500.5);
  assert.equal(summary.totalExpenditure, 400.25);
  assert.equal(summary.netBalance, 1100.25);
  assert.equal(summary.pendingVerificationCount, 1);
  assert.equal(canDeleteFinancialCategory('cat_1', txs), false);
  assert.equal(canDeleteFinancialCategory('cat_unused', txs), true);
});

test('QR payload verification enforces church-level isolation', () => {
  const validQr = encodeMemberQrPayload('church_a', 'mem_1', 'GCI-2026-0001');
  const ok = parseAndVerifyMemberQrPayload(validQr, 'church_a', [sampleMember]);
  assert.equal(ok.valid, true);
  assert.equal(ok.member?.id, 'mem_1');

  const crossChurch = parseAndVerifyMemberQrPayload(validQr, 'church_b', [sampleMember]);
  assert.equal(crossChurch.valid, false);
});

test('CSV bulk import flags duplicate members before saving', () => {
  const csv = 'Full Name,Phone,Gender,Community,Address,Department\nDaniel Osei-Tutu,+233542219087,Male,Madina,House 12,Youth\nKofi Boateng,+233201112222,Male,Osu,Lane 4,Choir';
  const parsed = parseMemberCsvImport(csv, [sampleMember]);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].isDuplicate, true);
  assert.equal(parsed[1].isDuplicate, false);
});

test('decreasing attendance detector flags active members absent in recent window', () => {
  const absent = findDecreasingAttendanceMembers([sampleMember], [], 14);
  assert.equal(absent.length, 1);
});

test('announcement recipient filter enforces church isolation and targeted delivery', () => {
  const memberUser: Pick<UserAccount, 'id' | 'churchId' | 'role' | 'assignedDepartmentId' | 'memberId'> = {
    id: 'usr_youth',
    churchId: 'church_a',
    role: 'MEMBER',
    assignedDepartmentId: 'dept_youth',
    memberId: 'mem_1',
  };

  const notices: Announcement[] = [
    {
      id: 'ann_all', churchId: 'church_a', title: 'All Church', body: 'All', priority: 'normal',
      targetType: 'all', channels: ['in_app'], deliveryStatus: 'published_in_app',
      publishedAt: '2026-12-08', authorName: 'Pastor', version: 1, createdAt: '2026-12-08', updatedAt: '2026-12-08',
    },
    {
      id: 'ann_choir', churchId: 'church_a', title: 'Choir Only', body: 'Choir', priority: 'normal',
      targetType: 'department', targetDepartmentId: 'dept_choir', channels: ['in_app'], deliveryStatus: 'published_in_app',
      publishedAt: '2026-12-08', authorName: 'Choir Leader', version: 1, createdAt: '2026-12-08', updatedAt: '2026-12-08',
    },
    {
      id: 'ann_youth_group', churchId: 'church_a', title: 'Youth Group', body: 'Youth', priority: 'normal',
      targetType: 'selected_group', targetGroup: 'Youth', channels: ['in_app'], deliveryStatus: 'published_in_app',
      publishedAt: '2026-12-08', authorName: 'Pastor', version: 1, createdAt: '2026-12-08', updatedAt: '2026-12-08',
    },
    {
      id: 'ann_other_church', churchId: 'church_b', title: 'Other Church', body: 'Blocked', priority: 'emergency',
      targetType: 'all', channels: ['in_app'], deliveryStatus: 'published_in_app',
      publishedAt: '2026-12-08', authorName: 'Other Pastor', version: 1, createdAt: '2026-12-08', updatedAt: '2026-12-08',
    },
  ];

  const visible = filterAnnouncementsForRecipient(notices, memberUser, sampleMember);
  assert.deepEqual(visible.map((a) => a.id), ['ann_all', 'ann_youth_group']);
});

test('announcement delivery stats aggregate push, failed, delivered, pending, and read counts accurately', () => {
  const deliveries: AnnouncementDelivery[] = [
    {
      id: 'd1', churchId: 'church_a', announcementId: 'ann_1', recipientUserId: 'u1', recipientMemberId: 'm1',
      recipientName: 'Beatrice', deliveryChannel: 'in_app_sync', deliveryStatus: 'read',
      deliveredAt: '2026-12-08T08:00:00Z', readAt: '2026-12-08T08:05:00Z', createdAt: '2026-12-08T07:55:00Z', updatedAt: '2026-12-08T08:05:00Z',
    },
    {
      id: 'd2', churchId: 'church_a', announcementId: 'ann_1', recipientUserId: 'u2', recipientMemberId: 'm2',
      recipientName: 'Daniel', deliveryChannel: 'fcm_push', deliveryStatus: 'push_sent', fcmMessageId: 'msg_123',
      deliveredAt: '2026-12-08T07:56:00Z', createdAt: '2026-12-08T07:55:00Z', updatedAt: '2026-12-08T07:56:00Z',
    },
    {
      id: 'd3', churchId: 'church_a', announcementId: 'ann_1', recipientUserId: 'u3', recipientMemberId: 'm3',
      recipientName: 'Samuel', deliveryChannel: 'fcm_push', deliveryStatus: 'push_failed', errorMessage: 'messaging/registration-token-not-registered',
      createdAt: '2026-12-08T07:55:00Z', updatedAt: '2026-12-08T07:55:00Z',
    },
  ];
  const stats = computeAnnouncementDeliveryStats('ann_1', deliveries);
  assert.equal(stats.targetedCount, 3);
  assert.equal(stats.pushSentCount, 1);
  assert.equal(stats.pushFailedCount, 1);
  assert.equal(stats.deliveredCount, 2);
  assert.equal(stats.readCount, 1);
  assert.equal(stats.pendingCount, 1);
});

test('FCM payload church isolation rejects missing or cross-church IDs', () => {
  assert.equal(isValidFcmPayloadForChurch('church_a', 'church_a'), true);
  assert.equal(isValidFcmPayloadForChurch('church_b', 'church_a'), false);
  assert.equal(isValidFcmPayloadForChurch('', 'church_a'), false);
  assert.equal(isValidFcmPayloadForChurch('church_a', ''), false);
});
