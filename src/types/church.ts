export type UserRole =
  | 'SUPER_ADMIN'
  | 'CHURCH_ADMIN'
  | 'PASTOR'
  | 'ADMINISTRATOR'
  | 'FINANCE_OFFICER'
  | 'SECRETARY'
  | 'DEPARTMENT_LEADER'
  | 'DEPARTMENT_ASSISTANT'
  | 'DEPARTMENT_SECRETARY'
  | 'DEPARTMENT_ORGANIZER'
  | 'DEPARTMENT_TREASURER'
  | 'MEMBER';

export type SyncStatus = 'synced' | 'pending' | 'error';

export type DepartmentType =
  | 'youth'
  | 'children'
  | 'choir'
  | 'ushering'
  | 'evangelism'
  | 'women'
  | 'men'
  | 'prayer'
  | 'welfare'
  | 'media'
  | 'finance'
  | 'custom';

export interface Church {
  id: string;
  churchCode: string;
  name: string;
  logoUrl: string;
  contactNumber: string;
  email: string;
  location: string;
  region: string;
  district: string;
  country: string;
  denomination: string;
  foundingDate: string;
  pastorName: string;
  adminName: string;
  currency: string;
  requireApprovalForInvites: boolean;
  welcomeIntro: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  syncStatus?: SyncStatus;
}

export interface UserPermissions {
  viewFinanceSummary: boolean;
  recordFinance: boolean;
  editTransactions: boolean;
  manageCategories: boolean;
  approveMembers: boolean;
  manageSettings: boolean;
  exportReports: boolean;
  viewMemberAttendance: boolean;
}

export interface UserAccount {
  id: string;
  churchId: string | null;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  assignedDepartmentId?: string | null;
  assignedDepartmentType?: DepartmentType | null;
  memberId?: string | null;
  permissions: UserPermissions;
  status: 'active' | 'disabled' | 'pending';
  avatarUrl?: string;
  accessProfile?: ComputedAccessProfile;
  createdAt: string;
  updatedAt: string;
}

export interface MemberHistoryEntry {
  date: string;
  action: string;
  details: string;
  actor: string;
}

export interface Member {
  id: string;
  churchId: string;
  membershipNumber: string;
  fullName: string;
  photoUrl?: string;
  gender: 'Male' | 'Female' | 'Other';
  dateOfBirth?: string;
  phone: string;
  email?: string;
  residentialAddress: string;
  community: string;
  region: string;
  emergencyContact?: string;
  occupation?: string;
  maritalStatus?: 'Single' | 'Married' | 'Widowed' | 'Divorced' | 'Other';
  dateJoined: string;
  baptismStatus: 'Baptized' | 'Not Baptized' | 'Scheduled';
  baptismDate?: string;
  departmentId?: string;
  departmentName?: string;
  branchId?: string;
  ministry?: string;
  membershipCategory: 'Full Member' | 'Youth' | 'Child' | 'New Convert' | 'Visitor' | 'Elder/Deacon';
  assignedLeader?: string;
  membershipStatus: 'Active' | 'Inactive' | 'Archived' | 'Pending Approval' | 'Transferred';
  previousChurch?: string;
  referredByMemberId?: string;
  invitationId?: string;
  qrPayload: string;
  history: MemberHistoryEntry[];
  version: number;
  createdAt: string;
  updatedAt: string;
  syncStatus?: SyncStatus;
}

export interface MemberProfileUpdateRequest {
  id: string;
  churchId: string;
  memberId: string;
  memberName: string;
  requestedChanges: Partial<Pick<Member, 'phone' | 'email' | 'residentialAddress' | 'community' | 'occupation' | 'maritalStatus' | 'emergencyContact'>>;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Department {
  id: string;
  churchId: string;
  name: string;
  type: DepartmentType;
  description: string;
  leaderMemberId?: string;
  leaderName?: string;
  assistantLeaderMemberId?: string;
  assistantLeaderName?: string;
  meetingSchedule: string;
  customModules: string[];
  permissions: {
    canRecordAttendance: boolean;
    canPublishAnnouncements: boolean;
    canSubmitReports: boolean;
    restrictedPrivacy: boolean;
  };
  reportingFields: string[];
  version: number;
  createdAt: string;
  updatedAt: string;
  syncStatus?: SyncStatus;
}

export interface DepartmentActivity {
  id: string;
  churchId: string;
  departmentId: string;
  title: string;
  activityType: string;
  date: string;
  notes: string;
  privacyLevel: 'department' | 'restricted';
  metadata?: Record<string, string>;
  createdBy: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  syncStatus?: SyncStatus;
}

export interface DepartmentReport {
  id: string;
  churchId: string;
  departmentId: string;
  departmentName: string;
  submittedByUserId: string;
  submittedByName: string;
  periodType: 'Weekly' | 'Monthly' | 'Quarterly' | 'Annually';
  periodLabel: string;
  reportCategory?: string;
  attachmentName?: string;
  summary: string;
  attendanceCount: number;
  activitiesCompleted: string;
  challenges: string;
  needs: string;
  status: 'draft' | 'submitted' | 'under_review' | 'approved' | 'correction_requested' | 'returned_for_correction' | 'rejected';
  reviewerId?: string;
  reviewerComments?: string;
  reviewedAt?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  syncStatus?: SyncStatus;
}

export type ServiceType =
  | 'Sunday Service'
  | 'Midweek Service'
  | 'Special Programme'
  | 'Departmental Meeting'
  | 'Event';

export interface AttendanceRecord {
  id: string;
  churchId: string;
  memberId: string;
  memberName: string;
  membershipNumber: string;
  date: string;
  serviceType: ServiceType;
  departmentId?: string;
  eventId?: string;
  arrivalTime: string;
  method: 'QR' | 'Manual' | 'Search';
  recordedBy: string;
  attendanceStatus?: 'present' | 'late' | 'excused' | 'absent' | 'reversed';
  correctedBy?: string;
  correctedAt?: string;
  isCorrection?: boolean;
  correctionNote?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  syncStatus?: SyncStatus;
}

export interface FinancialCategory {
  id: string;
  churchId: string;
  kind: 'income' | 'expense';
  name: string;
  description: string;
  code?: string;
  isDefault: boolean;
  status: 'active' | 'archived';
  version: number;
  createdAt: string;
  updatedAt: string;
  syncStatus?: SyncStatus;
}

export interface FinancialTransaction {
  id: string;
  churchId: string;
  kind: 'income' | 'expense';
  categoryId: string;
  categoryName: string;
  amount: number;
  currency: string;
  date: string;
  paymentMethod: 'Cash' | 'Mobile Money' | 'Bank Transfer' | 'Cheque' | 'Other';
  transactionReference: string;
  paymentStatus: 'Recorded' | 'Pending Verification' | 'Reconciled';
  description: string;
  recordingOfficerId: string;
  recordingOfficerName: string;
  attachmentName?: string;
  isCorrected?: boolean;
  correctionReason?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  syncStatus?: SyncStatus;
}

export interface ChurchEvent {
  id: string;
  churchId: string;
  title: string;
  description: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  category: string;
  responsibleDepartmentId?: string;
  responsibleDepartmentName?: string;
  expectedParticipants: number;
  registeredMemberIds: string[];
  status: 'upcoming' | 'completed' | 'archived';
  version: number;
  createdAt: string;
  updatedAt: string;
  syncStatus?: SyncStatus;
}

export interface Announcement {
  id: string;
  churchId: string;
  title: string;
  body: string;
  priority: 'normal' | 'emergency';
  targetType: 'all' | 'department' | 'leadership' | 'selected_group';
  targetDepartmentId?: string;
  targetDepartmentName?: string;
  targetGroup?: string;
  targetMemberIds?: string[];
  channels: ('in_app' | 'fcm_push' | 'whatsapp' | 'sms')[];
  deliveryStatus: 'saved_locally' | 'pending_sync' | 'published_in_app' | 'published_with_push' | 'shared_externally';
  scheduledFor?: string;
  publishedAt: string;
  authorName: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  syncStatus?: SyncStatus;
}

export interface AnnouncementDelivery {
  id: string;
  churchId: string;
  announcementId: string;
  recipientUserId: string;
  recipientMemberId: string;
  recipientName: string;
  deliveryChannel: 'in_app_sync' | 'fcm_push';
  deliveryStatus: 'pending_delivery' | 'push_sent' | 'push_failed' | 'delivered_in_app' | 'read';
  fcmMessageId?: string;
  errorMessage?: string;
  deliveredAt?: string;
  readAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FcmStatusInfo {
  configured: boolean;
  mode: 'fcm_admin_v1' | 'sync_fallback';
  projectId?: string;
  androidLinked?: boolean;
  webConfigured?: boolean;
  configError?: string;
}

export interface ChurchInvitation {
  id: string;
  churchId: string;
  invitingMemberId: string;
  invitingMemberName: string;
  token: string;
  status: 'active' | 'disabled' | 'revoked';
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReferralRecord {
  id: string;
  churchId: string;
  invitationId: string;
  invitingMemberId: string;
  invitingMemberName: string;
  applicantName: string;
  applicantPhone: string;
  applicantEmail?: string;
  applicantGender: 'Male' | 'Female' | 'Other';
  applicantCommunity: string;
  applicantAddress: string;
  registeredMemberId?: string;
  approvalStatus: 'pending' | 'approved' | 'rejected';
  referralStatus: 'submitted' | 'joined' | 'declined';
  createdAt: string;
  updatedAt: string;
}

export interface SecretaryNote {
  id: string;
  churchId: string;
  authorUserId: string;
  folder: string;
  title: string;
  content: string;
  pinned: boolean;
  linkedMeetingId?: string;
  history: { timestamp: string; summary: string }[];
  version: number;
  createdAt: string;
  updatedAt: string;
  syncStatus?: SyncStatus;
}

export interface MeetingActionPoint {
  id: string;
  task: string;
  owner: string;
  deadline: string;
  done: boolean;
}

export interface MeetingMinute {
  id: string;
  churchId: string;
  title: string;
  date: string;
  venue: string;
  chairperson: string;
  secretaryName: string;
  attendees: string[];
  agenda: string;
  discussions: string;
  decisions: string;
  actionPoints: MeetingActionPoint[];
  approvalStatus: 'draft' | 'pending_approval' | 'approved';
  approvedBy?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  syncStatus?: SyncStatus;
}

export interface BibleBookmark {
  id: string;
  userId: string;
  churchId: string;
  translation: string;
  book: string;
  chapter: number;
  verse: number;
  verseText: string;
  highlightColor: 'amber' | 'emerald' | 'sky' | 'none';
  createdAt: string;
}

export interface BibleNote {
  id: string;
  userId: string;
  churchId: string;
  translation: string;
  book: string;
  chapter: number;
  verse: number;
  noteText: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppRelease {
  id: string;
  platform: 'android' | 'windows';
  version: string;
  minSupportedVersion: string;
  releaseDate: string;
  releaseNotes: string;
  downloadUrl: string;
  fileName: string;
  sizeBytes?: number;
  releaseTag?: string;
  sha256: string;
  isVerified: boolean;
  hasDirectAsset?: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  churchId: string | null;
  actorUserId: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeJson?: string;
  afterJson?: string;
  createdAt: string;
}

export interface SyncQueueItem {
  id: string;
  churchId: string;
  entityType:
    | 'member'
    | 'attendance'
    | 'transaction'
    | 'category'
    | 'department'
    | 'department_activity'
    | 'department_report'
    | 'event'
    | 'announcement'
    | 'announcement_read'
    | 'secretary_note'
    | 'meeting_minute'
    | 'bible_bookmark'
    | 'bible_note'
    | 'church';
  entityId: string;
  operation: 'upsert' | 'update' | 'correct' | 'delete';
  payload: unknown;
  version: number;
  queuedAt: string;
  status: 'pending' | 'error';
  errorMessage?: string;
}

export interface SermonItem {
  id: string;
  churchId: string;
  title: string;
  speaker: string;
  series: string;
  scriptureRef: string;
  date: string;
  mediaUrl: string;
  summary: string;
  status: 'published' | 'draft';
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface PrayerRequestItem {
  id: string;
  churchId: string;
  requesterName: string;
  submittedByUserId: string;
  category: string;
  requestText: string;
  isAnonymous: boolean;
  isConfidential: boolean;
  status: 'open' | 'praying' | 'answered';
  prayerCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceOrderItem {
  id: string;
  time: string;
  segment: string;
  leader: string;
  notes?: string;
}

export interface VolunteerAssignment {
  id: string;
  role: string;
  personName: string;
  department?: string;
  confirmed: boolean;
}

export interface ServicePlanItem {
  id: string;
  churchId: string;
  title: string;
  serviceDate: string;
  serviceTime: string;
  theme: string;
  worshipLeader: string;
  orderOfService: ServiceOrderItem[];
  volunteers: VolunteerAssignment[];
  notes: string;
  status: 'planned' | 'ready' | 'completed';
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

// ── ECCLESIA 2.0 ECOSYSTEM TYPES ───────────────────────────────────────────

export type WorkspaceToolKey =
  | 'notes'
  | 'minutes'
  | 'reports'
  | 'documents'
  | 'budgets'
  | 'finance_summary'
  | 'events'
  | 'volunteers'
  | 'attendance'
  | 'tasks'
  | 'directory'
  | 'announcements'
  | 'prayer'
  | 'sermons';

export interface WorkspaceTemplate {
  id: string;
  slug: string;
  name: string;
  description: string;
  defaultTools: WorkspaceToolKey[];
  defaultPermissions: string[];
}

export interface LeadershipPosition {
  id: string;
  churchId: string;
  departmentId: string;
  departmentName?: string;
  title: string;
  description: string;
  responsibilities: string;
  workspaceTemplateId: string;
  enabledTools: WorkspaceToolKey[];
  permissions: string[];
  isCustom: boolean;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface LeadershipAppointment {
  id: string;
  churchId: string;
  departmentId: string;
  departmentName?: string;
  positionId: string;
  positionTitle?: string;
  workspaceTemplateId?: string;
  enabledTools?: WorkspaceToolKey[];
  permissions?: string[];
  memberId: string;
  memberName?: string;
  assignedByUserId: string;
  assignedByName: string;
  status: 'active' | 'revoked' | 'expired';
  startsAt: string;
  endsAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DepartmentMembershipRecord {
  id: string;
  churchId: string;
  departmentId: string;
  departmentName?: string;
  departmentType?: DepartmentType;
  memberId: string;
  roleLabel: string;
  status: 'active' | 'inactive';
  joinedAt: string;
}

export type InterfaceType =
  | 'platform_admin'
  | 'church_leadership'
  | 'department_leader'
  | 'appointed_member'
  | 'department_member'
  | 'regular_member';

export interface ComputedAccessProfile {
  interfaceType: InterfaceType;
  branchId?: string | null;
  branchName?: string | null;
  departmentMemberships: DepartmentMembershipRecord[];
  activeAppointments: LeadershipAppointment[];
  authorizedWorkspaces: {
    appointmentId: string;
    positionId?: string;
    departmentId: string;
    departmentName: string;
    departmentType?: string;
    positionTitle: string;
    workspaceTemplateId?: string;
    endsAt?: string;
    tools: WorkspaceToolKey[];
    permissions: string[];
  }[];
}

export interface ChurchBranch {
  id: string;
  churchId: string;
  name: string;
  code: string;
  location: string;
  pastorName: string;
  phone: string;
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
}

export interface ChurchTask {
  id: string;
  churchId: string;
  departmentId: string;
  departmentName?: string;
  assignedMemberId: string;
  assignedMemberName: string;
  title: string;
  description: string;
  dueDate: string;
  priority: 'low' | 'normal' | 'high';
  status: 'open' | 'in_progress' | 'done';
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface HouseholdMemberLink {
  id: string;
  householdId: string;
  memberId: string;
  memberName?: string;
  membershipNumber?: string;
  relationship: string;
}

export interface Household {
  id: string;
  churchId: string;
  familyName: string;
  headMemberId: string;
  address: string;
  phone: string;
  notes: string;
  members: HouseholdMemberLink[];
  createdAt: string;
  updatedAt: string;
}

export interface VisitorRecord {
  id: string;
  churchId: string;
  fullName: string;
  phone: string;
  email: string;
  visitDate: string;
  invitedBy: string;
  followUpOwner: string;
  followUpStatus: 'new' | 'contacted' | 'returning' | 'integrated';
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface DepartmentBudget {
  id: string;
  churchId: string;
  departmentId: string;
  departmentName: string;
  fiscalPeriod: string;
  category: string;
  allocatedAmount: number;
  spentAmount: number;
  currency: string;
  status: 'draft' | 'approved' | 'closed';
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChurchAsset {
  id: string;
  churchId: string;
  name: string;
  assetTag: string;
  category: string;
  location: string;
  condition: 'Excellent' | 'Good' | 'Fair' | 'Needs Repair' | 'Retired';
  quantity: number;
  estimatedValue: number;
  acquiredDate: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface MemberDocument {
  id: string;
  churchId: string;
  memberId: string;
  memberName: string;
  title: string;
  docType: string;
  fileRef: string;
  uploadedBy: string;
  createdAt: string;
}

