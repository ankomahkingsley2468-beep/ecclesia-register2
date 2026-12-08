import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import { hashPassword } from './db';
import { backfillAnnouncementDeliveries } from './announcementService';

export function seedDatabaseIfEmpty(db: DatabaseSync): void {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM churches').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const lastWeek = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const twoWeeksAgo = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
  const nextSunday = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
  const nextMonth = new Date(Date.now() + 18 * 86400000).toISOString().slice(0, 10);

  const church1Id = 'church_grace_accra';
  const church2Id = 'church_bethel_kumasi';

  const insertChurch = db.prepare(`
    INSERT INTO churches (
      id, church_code, name, logo_url, contact_number, email, location, region, district,
      country, denomination, founding_date, pastor_name, admin_name, currency,
      require_approval_for_invites, welcome_intro, version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertChurch.run(
    church1Id,
    'CH-GH-1001',
    'Grace Chapel International',
    '',
    '+233 24 410 8821',
    'office@gracechapelaccra.org',
    'Plot 14, Liberation Road, Airport Residential',
    'Greater Accra',
    'Accra Metropolitan',
    'Ghana',
    'Charismatic / Non-Denominational',
    '2011-03-14',
    'Rev. Dr. Kwame Boateng',
    'Akosua Mensah',
    'GHS',
    1,
    'Welcome to Grace Chapel International, Accra. We are a Christ-centered family growing in word, worship, and community service.',
    1,
    now,
    now
  );

  insertChurch.run(
    church2Id,
    'CH-GH-2042',
    'Bethel Assembly Kumasi',
    '',
    '+233 20 887 4410',
    'admin@bethelkumasi.org',
    'Ahodwo Roundabout Avenue, Block B',
    'Ashanti',
    'Kumasi Metropolitan',
    'Ghana',
    'Pentecostal',
    '2016-08-06',
    'Pastor Yaw Frimpong',
    'Kofi Adu',
    'GHS',
    1,
    'Welcome to Bethel Assembly Kumasi — raising disciples in the Ashanti Region.',
    1,
    now,
    now
  );

  // Departments for Grace Chapel International
  const depts = [
    { id: 'dept_youth', name: 'Youth Ministry', type: 'youth', desc: 'Young adults, campus outreach, and mentorship.', sched: 'Fridays, 6:00 PM' },
    { id: 'dept_children', name: "Children's Ministry", type: 'children', desc: 'Sunday School classes ages 3-12 with guardian check-in.', sched: 'Sundays, 8:30 AM' },
    { id: 'dept_choir', name: 'Sanctuary Choir & Music', type: 'choir', desc: 'Choral worship, praise team, and instrumentals.', sched: 'Saturdays, 4:00 PM' },
    { id: 'dept_ushering', name: 'Ushering & Protocol', type: 'ushering', desc: 'Welcoming worshippers, seating, and service order.', sched: 'Sundays, 7:15 AM' },
    { id: 'dept_evangelism', name: 'Evangelism & Follow-Up', type: 'evangelism', desc: 'Community outreach, soul winning, and new convert care.', sched: 'Saturdays, 8:00 AM' },
    { id: 'dept_women', name: "Women's Fellowship", type: 'women', desc: 'Prayer, family enrichment, and community support.', sched: '1st Saturday, 10:00 AM' },
    { id: 'dept_men', name: "Men's Ministry", type: 'men', desc: 'Leadership, stewardship, and brotherhood.', sched: '2nd Saturday, 7:30 AM' },
    { id: 'dept_prayer', name: 'Intercessory Prayer Team', type: 'prayer', desc: 'Church-wide intercession and confidential prayer care.', sched: 'Wednesdays, 6:00 PM' },
    { id: 'dept_welfare', name: 'Welfare & Benevolence', type: 'welfare', desc: 'Member care, bereavement support, and medical aid.', sched: '1st Sunday after service' },
    { id: 'dept_media', name: 'Media & Technical', type: 'media', desc: 'Audio engineering, livestreaming, projection, and lighting.', sched: 'Saturdays, 2:00 PM' },
    { id: 'dept_finance', name: 'Finance & Stewardship', type: 'finance', desc: 'Counting, treasury, and financial accountability.', sched: 'Sundays, 12:30 PM' },
  ];

  const insertDept = db.prepare(`
    INSERT INTO departments (
      id, church_id, name, type, description, leader_member_id, leader_name,
      assistant_leader_member_id, assistant_leader_name, meeting_schedule,
      custom_modules_json, permissions_json, reporting_fields_json, version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const d of depts) {
    insertDept.run(
      d.id,
      church1Id,
      d.name,
      d.type,
      d.desc,
      '',
      '',
      '',
      '',
      d.sched,
      JSON.stringify([d.type]),
      JSON.stringify({
        canRecordAttendance: true,
        canPublishAnnouncements: true,
        canSubmitReports: true,
        restrictedPrivacy: d.type === 'children' || d.type === 'prayer' || d.type === 'welfare',
      }),
      JSON.stringify(['attendanceCount', 'activitiesCompleted', 'challenges', 'needs']),
      1,
      now,
      now
    );
  }

  // Members for Grace Chapel International
  const seedMembers = [
    { id: 'mem_001', num: 'GCI-2026-0001', name: 'Kwame Boateng', gender: 'Male', phone: '+233 24 410 1101', community: 'East Legon', deptId: 'dept_prayer', deptName: 'Intercessory Prayer Team', cat: 'Elder/Deacon', occ: 'Senior Pastor', marital: 'Married', status: 'Active', photo: '/src/assets/images/avatar_pastor_portrait_1796714700175.jpg' },
    { id: 'mem_002', num: 'GCI-2026-0002', name: 'Akosua Mensah', gender: 'Female', phone: '+233 24 410 1102', community: 'Airport Residential', deptId: 'dept_finance', deptName: 'Finance & Stewardship', cat: 'Full Member', occ: 'Church Administrator', marital: 'Married', status: 'Active', photo: '/src/assets/images/avatar_admin_portrait_1796714700129.jpg' },
    { id: 'mem_003', num: 'GCI-2026-0003', name: 'Daniel Osei-Tutu', gender: 'Male', phone: '+233 54 221 9087', community: 'Madina', deptId: 'dept_youth', deptName: 'Youth Ministry', cat: 'Youth', occ: 'Civil Engineer', marital: 'Single', status: 'Active', photo: '' },
    { id: 'mem_004', num: 'GCI-2026-0004', name: 'Abena Sarpong', gender: 'Female', phone: '+233 20 778 3312', community: 'Cantonments', deptId: 'dept_choir', deptName: 'Sanctuary Choir & Music', cat: 'Full Member', occ: 'Music Educator', marital: 'Single', status: 'Active', photo: '' },
    { id: 'mem_005', num: 'GCI-2026-0005', name: 'Samuel Nkrumah', gender: 'Male', phone: '+233 24 992 4401', community: 'Tema Comm. 11', deptId: 'dept_ushering', deptName: 'Ushering & Protocol', cat: 'Full Member', occ: 'Logistics Officer', marital: 'Married', status: 'Active', photo: '' },
    { id: 'mem_006', num: 'GCI-2026-0006', name: 'Grace Amoako', gender: 'Female', phone: '+233 27 512 8834', community: 'Spintex', deptId: 'dept_children', deptName: "Children's Ministry", cat: 'Full Member', occ: 'Primary Teacher', marital: 'Married', status: 'Active', photo: '' },
    { id: 'mem_007', num: 'GCI-2026-0007', name: 'Emmanuel Tetteh', gender: 'Male', phone: '+233 55 301 7742', community: 'Osu', deptId: 'dept_media', deptName: 'Media & Technical', cat: 'Youth', occ: 'Sound Technician', marital: 'Single', status: 'Active', photo: '' },
    { id: 'mem_008', num: 'GCI-2026-0008', name: 'Comfort Adjei', gender: 'Female', phone: '+233 24 611 9033', community: 'Labone', deptId: 'dept_welfare', deptName: 'Welfare & Benevolence', cat: 'Full Member', occ: 'Registered Nurse', marital: 'Married', status: 'Active', photo: '' },
    { id: 'mem_009', num: 'GCI-2026-0009', name: 'Isaac Asante', gender: 'Male', phone: '+233 26 883 1209', community: 'Dansoman', deptId: 'dept_evangelism', deptName: 'Evangelism & Follow-Up', cat: 'Full Member', occ: 'Pharmacist', marital: 'Married', status: 'Active', photo: '' },
    { id: 'mem_010', num: 'GCI-2026-0010', name: 'Beatrice Owusu', gender: 'Female', phone: '+233 24 319 5502', community: 'Adenta', deptId: 'dept_women', deptName: "Women's Fellowship", cat: 'New Convert', occ: 'Accountant', marital: 'Single', status: 'Active', photo: '' },
    { id: 'mem_011', num: 'GCI-2026-0011', name: 'Joseph Kumi', gender: 'Male', phone: '+233 20 112 7788', community: 'Dzorwulu', deptId: 'dept_men', deptName: "Men's Ministry", cat: 'Full Member', occ: 'Architect', marital: 'Married', status: 'Archived', photo: '' },
  ];

  const insertMember = db.prepare(`
    INSERT INTO members (
      id, church_id, membership_number, full_name, photo_url, gender, date_of_birth,
      phone, email, residential_address, community, region, emergency_contact,
      occupation, marital_status, date_joined, baptism_status, baptism_date,
      department_id, department_name, ministry, membership_category, assigned_leader,
      membership_status, previous_church, qr_payload, history_json, version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const m of seedMembers) {
    const qr = JSON.stringify({ churchId: church1Id, memberId: m.id, ref: m.num });
    insertMember.run(
      m.id,
      church1Id,
      m.num,
      m.name,
      m.photo,
      m.gender,
      '1991-05-12',
      m.phone,
      `${m.name.toLowerCase().replace(/[^a-z]/g, '.')}@example.org`,
      `House 18, ${m.community}`,
      m.community,
      'Greater Accra',
      '+233 24 000 9900',
      m.occ,
      m.marital,
      twoWeeksAgo,
      'Baptized',
      '2022-04-17',
      m.deptId,
      m.deptName,
      m.deptName,
      m.cat,
      'Rev. Dr. Kwame Boateng',
      m.status,
      '',
      qr,
      JSON.stringify([{ date: twoWeeksAgo, action: 'Registered', details: `Assigned to ${m.deptName}`, actor: 'Akosua Mensah' }]),
      1,
      now,
      now
    );
  }

  // Bethel Kumasi sample member to verify multi-church isolation
  insertMember.run(
    'mem_bethel_001',
    church2Id,
    'BAK-2026-0001',
    'Kofi Adu',
    '',
    'Male',
    '1987-09-20',
    '+233 20 887 4410',
    'kofi.adu@bethelkumasi.org',
    'Ahodwo Block B',
    'Ahodwo',
    'Ashanti',
    '',
    'Administrator',
    'Married',
    lastWeek,
    'Baptized',
    '2018-06-10',
    '',
    'Administration',
    'Administration',
    'Elder/Deacon',
    'Pastor Yaw Frimpong',
    'Active',
    '',
    JSON.stringify({ churchId: church2Id, memberId: 'mem_bethel_001', ref: 'BAK-2026-0001' }),
    JSON.stringify([]),
    1,
    now,
    now
  );

  // Update department leaders
  db.prepare('UPDATE departments SET leader_member_id = ?, leader_name = ? WHERE id = ?').run('mem_003', 'Daniel Osei-Tutu', 'dept_youth');
  db.prepare('UPDATE departments SET leader_member_id = ?, leader_name = ? WHERE id = ?').run('mem_006', 'Grace Amoako', 'dept_children');
  db.prepare('UPDATE departments SET leader_member_id = ?, leader_name = ? WHERE id = ?').run('mem_004', 'Abena Sarpong', 'dept_choir');
  db.prepare('UPDATE departments SET leader_member_id = ?, leader_name = ? WHERE id = ?').run('mem_005', 'Samuel Nkrumah', 'dept_ushering');
  db.prepare('UPDATE departments SET leader_member_id = ?, leader_name = ? WHERE id = ?').run('mem_009', 'Isaac Asante', 'dept_evangelism');
  db.prepare('UPDATE departments SET leader_member_id = ?, leader_name = ? WHERE id = ?').run('mem_008', 'Comfort Adjei', 'dept_welfare');
  db.prepare('UPDATE departments SET leader_member_id = ?, leader_name = ? WHERE id = ?').run('mem_007', 'Emmanuel Tetteh', 'dept_media');

  // Seed Users (password is random non-guessable per seed; demo quick-switch uses /api/auth/demo-role in preview)
  const demoSecret = crypto.randomBytes(16).toString('hex');
  const defaultHash = hashPassword(demoSecret);

  const fullPerms = JSON.stringify({
    viewFinanceSummary: true,
    recordFinance: true,
    editTransactions: true,
    manageCategories: true,
    approveMembers: true,
    manageSettings: true,
    exportReports: true,
    viewMemberAttendance: true,
  });

  const insertUser = db.prepare(`
    INSERT INTO users (
      id, church_id, full_name, email, phone, password_hash, role,
      assigned_department_id, assigned_department_type, member_id, permissions_json, status, avatar_url, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertUser.run('usr_super', null, 'Platform Super Admin', 'super@ecclesiaregister.org', '+233 30 200 1000', defaultHash, 'SUPER_ADMIN', null, null, null, fullPerms, 'active', '', now, now);
  insertUser.run('usr_admin', church1Id, 'Akosua Mensah', 'admin@gracechapelaccra.org', '+233 24 410 1102', defaultHash, 'CHURCH_ADMIN', null, null, 'mem_002', fullPerms, 'active', '/src/assets/images/avatar_admin_portrait_1796714700129.jpg', now, now);
  insertUser.run('usr_pastor', church1Id, 'Rev. Dr. Kwame Boateng', 'pastor@gracechapelaccra.org', '+233 24 410 1101', defaultHash, 'PASTOR', null, null, 'mem_001', JSON.stringify({
    viewFinanceSummary: true, recordFinance: false, editTransactions: false, manageCategories: false, approveMembers: true, manageSettings: false, exportReports: true, viewMemberAttendance: true
  }), 'active', '/src/assets/images/avatar_pastor_portrait_1796714700175.jpg', now, now);
  insertUser.run('usr_finance', church1Id, 'Kofi Mensah-Bonsu', 'finance@gracechapelaccra.org', '+233 24 410 1199', defaultHash, 'FINANCE_OFFICER', null, null, null, JSON.stringify({
    viewFinanceSummary: true, recordFinance: true, editTransactions: true, manageCategories: true, approveMembers: false, manageSettings: false, exportReports: true, viewMemberAttendance: false
  }), 'active', '', now, now);
  insertUser.run('usr_secretary', church1Id, 'Esi Nyarko', 'secretary@gracechapelaccra.org', '+233 24 410 1155', defaultHash, 'SECRETARY', null, null, null, JSON.stringify({
    viewFinanceSummary: false, recordFinance: false, editTransactions: false, manageCategories: false, approveMembers: false, manageSettings: false, exportReports: true, viewMemberAttendance: true
  }), 'active', '', now, now);
  insertUser.run('usr_youth_ldr', church1Id, 'Daniel Osei-Tutu', 'youth@gracechapelaccra.org', '+233 54 221 9087', defaultHash, 'DEPARTMENT_LEADER', 'dept_youth', 'youth', 'mem_003', JSON.stringify({
    viewFinanceSummary: false, recordFinance: false, editTransactions: false, manageCategories: false, approveMembers: false, manageSettings: false, exportReports: true, viewMemberAttendance: true
  }), 'active', '', now, now);
  insertUser.run('usr_children_ldr', church1Id, 'Grace Amoako', 'children@gracechapelaccra.org', '+233 27 512 8834', defaultHash, 'DEPARTMENT_LEADER', 'dept_children', 'children', 'mem_006', JSON.stringify({
    viewFinanceSummary: false, recordFinance: false, editTransactions: false, manageCategories: false, approveMembers: false, manageSettings: false, exportReports: true, viewMemberAttendance: true
  }), 'active', '', now, now);
  insertUser.run('usr_choir_ldr', church1Id, 'Abena Sarpong', 'choir@gracechapelaccra.org', '+233 20 778 3312', defaultHash, 'DEPARTMENT_LEADER', 'dept_choir', 'choir', 'mem_004', JSON.stringify({
    viewFinanceSummary: false, recordFinance: false, editTransactions: false, manageCategories: false, approveMembers: false, manageSettings: false, exportReports: true, viewMemberAttendance: true
  }), 'active', '', now, now);
  insertUser.run('usr_member', church1Id, 'Beatrice Owusu', 'beatrice@gracechapelaccra.org', '+233 24 319 5502', defaultHash, 'MEMBER', 'dept_women', 'women', 'mem_010', JSON.stringify({
    viewFinanceSummary: false, recordFinance: false, editTransactions: false, manageCategories: false, approveMembers: false, manageSettings: false, exportReports: false, viewMemberAttendance: true
  }), 'active', '', now, now);
  insertUser.run('usr_bethel_admin', church2Id, 'Kofi Adu', 'admin@bethelkumasi.org', '+233 20 887 4410', defaultHash, 'CHURCH_ADMIN', null, null, 'mem_bethel_001', fullPerms, 'active', '', now, now);

  // Default Income & Expense Categories
  const incomeCats = [
    ['cat_inc_tithe', 'Tithes', 'Monthly and weekly member tithes', 'INC-01'],
    ['cat_inc_sun_off', 'Sunday Offerings', 'Regular Sunday worship offerings', 'INC-02'],
    ['cat_inc_spec_off', 'Special Offerings', 'Thanksgiving and special service offerings', 'INC-03'],
    ['cat_inc_don', 'Donations', 'General voluntary donations', 'INC-04'],
    ['cat_inc_fund', 'Fundraising', 'Annual harvest and fundraising', 'INC-05'],
    ['cat_inc_bldg', 'Building Projects', 'Sanctuary and facility development fund', 'INC-06'],
    ['cat_inc_welf', 'Welfare Contributions', 'Member welfare and benevolence dues', 'INC-07'],
    ['cat_inc_miss', 'Mission Contributions', 'Rural and international missions support', 'INC-08'],
    ['cat_inc_other', 'Other Income', 'Miscellaneous church receipts', 'INC-09'],
  ];

  const expenseCats = [
    ['cat_exp_sal', 'Salaries and Allowances', 'Pastoral and staff stipends', 'EXP-01'],
    ['cat_exp_util', 'Utilities', 'ECG electricity, GWCL water, and internet', 'EXP-02'],
    ['cat_exp_trans', 'Transportation', 'Fuel, vehicle upkeep, and travel', 'EXP-03'],
    ['cat_exp_maint', 'Church Maintenance', 'Sanctuary repairs and cleaning supplies', 'EXP-04'],
    ['cat_exp_welf', 'Welfare', 'Member assistance and hospitality', 'EXP-05'],
    ['cat_exp_miss', 'Missions', 'Outreach and crusade support', 'EXP-06'],
    ['cat_exp_evt', 'Events', 'Conferences, guest ministers, and programs', 'EXP-07'],
    ['cat_exp_equip', 'Equipment', 'Sound, instruments, and media hardware', 'EXP-08'],
    ['cat_exp_bldg', 'Building Projects', 'Construction materials and contractors', 'EXP-09'],
    ['cat_exp_other', 'Other Expenses', 'General administrative expenses', 'EXP-10'],
  ];

  const insertCat = db.prepare(`
    INSERT INTO financial_categories (
      id, church_id, kind, name, description, code, is_default, status, version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const [id, name, desc, code] of incomeCats) {
    insertCat.run(id, church1Id, 'income', name, desc, code, 1, 'active', 1, now, now);
  }
  for (const [id, name, desc, code] of expenseCats) {
    insertCat.run(id, church1Id, 'expense', name, desc, code, 1, 'active', 1, now, now);
  }

  // Seed Financial Transactions (Grace Chapel)
  const insertTx = db.prepare(`
    INSERT INTO financial_transactions (
      id, church_id, kind, category_id, category_name, amount, currency, date,
      payment_method, transaction_reference, payment_status, description,
      recording_officer_id, recording_officer_name, attachment_name, is_corrected,
      correction_reason, version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertTx.run('tx_001', church1Id, 'income', 'cat_inc_tithe', 'Tithes', 6450.0, 'GHS', lastWeek, 'Bank Transfer', 'GCB-884102', 'Reconciled', 'First Sunday tithes batch', 'usr_finance', 'Kofi Mensah-Bonsu', '', 0, '', 1, now, now);
  insertTx.run('tx_002', church1Id, 'income', 'cat_inc_sun_off', 'Sunday Offerings', 4280.5, 'GHS', lastWeek, 'Cash', 'CSH-2026-114', 'Reconciled', 'Main service morning offering', 'usr_finance', 'Kofi Mensah-Bonsu', '', 0, '', 1, now, now);
  insertTx.run('tx_003', church1Id, 'income', 'cat_inc_bldg', 'Building Projects', 3500.0, 'GHS', yesterday, 'Mobile Money', 'MTN-MM-774190', 'Pending Verification', 'Youth wing roof pledge contribution', 'usr_finance', 'Kofi Mensah-Bonsu', '', 0, '', 1, now, now);
  insertTx.run('tx_004', church1Id, 'expense', 'cat_exp_util', 'Utilities', 1180.0, 'GHS', yesterday, 'Mobile Money', 'ECG-PREPAID-902', 'Reconciled', 'Sanctuary ECG prepaid power credit', 'usr_finance', 'Kofi Mensah-Bonsu', '', 0, '', 1, now, now);
  insertTx.run('tx_005', church1Id, 'expense', 'cat_exp_sal', 'Salaries and Allowances', 4200.0, 'GHS', twoWeeksAgo, 'Bank Transfer', 'PAY-2026-04', 'Reconciled', 'Staff monthly stipends', 'usr_finance', 'Kofi Mensah-Bonsu', '', 0, '', 1, now, now);
  insertTx.run('tx_006', church1Id, 'expense', 'cat_exp_welf', 'Welfare', 850.0, 'GHS', today, 'Cash', 'WLF-019', 'Recorded', 'Hospital visit & bereavement support', 'usr_finance', 'Kofi Mensah-Bonsu', '', 0, '', 1, now, now);

  // Bethel Kumasi separate transaction to prove isolation
  insertCat.run('cat_bethel_inc', church2Id, 'income', 'Sunday Offerings', 'Regular offerings', 'INC-01', 1, 'active', 1, now, now);
  insertTx.run('tx_bethel_001', church2Id, 'income', 'cat_bethel_inc', 'Sunday Offerings', 2900.0, 'GHS', lastWeek, 'Cash', 'BAK-CSH-01', 'Reconciled', 'Kumasi Sunday offering', 'usr_bethel_admin', 'Kofi Adu', '', 0, '', 1, now, now);

  // Seed Attendance Records
  const insertAtt = db.prepare(`
    INSERT INTO attendance_records (
      id, church_id, member_id, member_name, membership_number, date, service_type,
      department_id, event_id, arrival_time, method, recorded_by, is_correction, correction_note,
      version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const presentLastWeek = seedMembers.slice(0, 8);
  presentLastWeek.forEach((m, i) => {
    insertAtt.run(`att_lw_${i}`, church1Id, m.id, m.name, m.num, lastWeek, 'Sunday Service', '', '', `08:${15 + i * 3}`, 'QR', 'Akosua Mensah', 0, '', 1, now, now);
  });
  const presentToday = seedMembers.slice(0, 6);
  presentToday.forEach((m, i) => {
    insertAtt.run(`att_td_${i}`, church1Id, m.id, m.name, m.num, today, 'Sunday Service', '', '', `08:${10 + i * 4}`, i % 2 === 0 ? 'QR' : 'Manual', 'Akosua Mensah', 0, '', 1, now, now);
  });

  // Seed Events
  const insertEvt = db.prepare(`
    INSERT INTO events (
      id, church_id, title, description, date, start_time, end_time, location, category,
      responsible_department_id, responsible_department_name, expected_participants, registered_member_ids_json,
      status, version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertEvt.run('evt_001', church1Id, 'Youth Empowerment Summit', 'Career mentorship, Bible quiz, and worship night for young adults.', nextSunday, '15:00', '18:30', 'Main Sanctuary Hall', 'Youth Programme', 'dept_youth', 'Youth Ministry', 120, JSON.stringify(['mem_003', 'mem_007', 'mem_010']), 'upcoming', 1, now, now);
  insertEvt.run('evt_002', church1Id, 'East Legon Community Outreach', 'Door-to-door evangelism and medical screening.', nextMonth, '08:00', '13:00', 'East Legon Park', 'Evangelism', 'dept_evangelism', 'Evangelism & Follow-Up', 65, JSON.stringify(['mem_009', 'mem_005']), 'upcoming', 1, now, now);

  // Seed Announcements
  const insertAnn = db.prepare(`
    INSERT INTO announcements (
      id, church_id, title, body, priority, target_type, target_department_id, channels_json,
      delivery_status, scheduled_for, published_at, author_name, version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertAnn.run('ann_001', church1Id, 'Midweek Revival & Communion Service', 'Join us this Wednesday at 6:00 PM for midweek prayer and communion. Departmental leaders meet 30 minutes prior.', 'normal', 'all', '', JSON.stringify(['in_app', 'whatsapp']), 'published_in_app', '', yesterday, 'Rev. Dr. Kwame Boateng', 1, now, now);
  insertAnn.run('ann_002', church1Id, 'Sanctuary Choir Rehearsal Time Update', 'Saturday choral rehearsal begins promptly at 4:00 PM in preparation for Harvest Thanksgiving.', 'normal', 'department', 'dept_choir', JSON.stringify(['in_app']), 'published_in_app', '', today, 'Abena Sarpong', 1, now, now);
  backfillAnnouncementDeliveries(db, 'ann_001');
  backfillAnnouncementDeliveries(db, 'ann_002');

  // Seed Secretary Notes & Meeting Minutes
  db.prepare(`
    INSERT INTO secretary_notes (id, church_id, author_user_id, folder, title, content, pinned, linked_meeting_id, history_json, version, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'note_001',
    church1Id,
    'usr_secretary',
    'Leadership Meetings',
    'Q2 Stewardship & Outreach Priorities',
    '- Finalize Youth Empowerment Summit budget.\n- Confirm sound equipment calibration with Media Team.\n- Follow up on new convert baptism preparation class.',
    1,
    'min_001',
    JSON.stringify([{ timestamp: yesterday, summary: 'Created note after pastoral briefing' }]),
    1,
    now,
    now
  );

  db.prepare(`
    INSERT INTO meeting_minutes (
      id, church_id, title, date, venue, chairperson, secretary_name, attendees_json,
      agenda, discussions, decisions, action_points_json, approval_status, approved_by,
      version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'min_001',
    church1Id,
    'Monthly Church Council & Department Heads Meeting',
    lastWeek,
    'Grace Chapel Conference Room',
    'Rev. Dr. Kwame Boateng',
    'Esi Nyarko',
    JSON.stringify(['Rev. Dr. Kwame Boateng', 'Akosua Mensah', 'Kofi Mensah-Bonsu', 'Daniel Osei-Tutu', 'Grace Amoako']),
    '1. Attendance Trends Review\n2. Youth Summit Logistics\n3. Financial Reconciliation',
    'Council reviewed Sunday attendance trends and commended the Evangelism team for 4 new convert referrals.',
    'Approved GHS 1,200 allocation for outreach tracts and confirmed Sunday QR check-in rollout.',
    JSON.stringify([
      { id: 'ap_1', task: 'Print 300 member QR ID cards', owner: 'Akosua Mensah', deadline: nextSunday, done: true },
      { id: 'ap_2', task: 'Submit Youth Summit schedule', owner: 'Daniel Osei-Tutu', deadline: nextSunday, done: false },
    ]),
    'approved',
    'Rev. Dr. Kwame Boateng',
    1,
    now,
    now
  );

  // Seed Department Activities & Reports
  db.prepare(`
    INSERT INTO department_activities (id, church_id, department_id, title, activity_type, date, notes, privacy_level, metadata_json, created_by, version, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('dact_001', church1Id, 'dept_youth', 'Campus Fellowship Outreach', 'outreach', lastWeek, 'Visited Legon Hall fellowship; 18 students attended.', 'department', JSON.stringify({ location: 'University of Ghana' }), 'Daniel Osei-Tutu', 1, now, now);

  db.prepare(`
    INSERT INTO department_reports (
      id, church_id, department_id, department_name, submitted_by_user_id, submitted_by_name,
      period_type, period_label, summary, attendance_count, activities_completed, challenges, needs,
      status, reviewer_id, reviewer_comments, reviewed_at, version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'drep_001',
    church1Id,
    'dept_youth',
    'Youth Ministry',
    'usr_youth_ldr',
    'Daniel Osei-Tutu',
    'Monthly',
    'November 2026',
    'Strong Friday evening engagement with 3 new university students joining Bible study.',
    42,
    'Held 4 Friday fellowships and 1 career mentorship clinic.',
    'Need portable projector bulb replacement for youth hall.',
    'Projector lamp & 20 study booklets',
    'submitted',
    '',
    '',
    '',
    1,
    now,
    now
  );

  // Seed Invitation & Referral
  db.prepare(`
    INSERT INTO church_invitations (id, church_id, inviting_member_id, inviting_member_name, token, status, usage_count, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('inv_001', church1Id, 'mem_010', 'Beatrice Owusu', 'gci-welcome-beatrice-2026', 'active', 1, now, now);

  db.prepare(`
    INSERT INTO referral_records (
      id, church_id, invitation_id, inviting_member_id, inviting_member_name,
      applicant_name, applicant_phone, applicant_email, applicant_gender,
      applicant_community, applicant_address, registered_member_id, approval_status, referral_status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'ref_001',
    church1Id,
    'inv_001',
    'mem_010',
    'Beatrice Owusu',
    'Priscilla Mensah',
    '+233 50 441 2290',
    'priscilla.m@example.org',
    'Female',
    'Adenta',
    'Adenta Housing Down, Lane 4',
    '',
    'pending',
    'submitted',
    now,
    now
  );

  // Seed Official App Releases (Android APK & Windows EXE)
  const insertRel = db.prepare(`
    INSERT INTO app_releases (id, platform, version, min_supported_version, release_date, release_notes, download_url, file_name, sha256, is_verified, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertRel.run(
    'rel_android_100',
    'android',
    '1.0.0',
    '1.0.0',
    today,
    'Initial production release with offline SQLite, QR attendance, Offline English & Twi Bible, Member Invitation links, and Department Leadership dashboards.',
    '/api/releases/manifest/android',
    'ChurchManagement-v1.0.0.apk',
    'pending-ci-release-build-signature',
    1,
    now
  );
  insertRel.run(
    'rel_windows_100',
    'windows',
    '1.0.0',
    '1.0.0',
    today,
    'Initial Windows desktop release with offline SQLite storage, Secretary Notepad, Whisper.cpp speech-to-text bridge, and PDF/XLSX/DOCX reporting.',
    '/api/releases/manifest/windows',
    'ChurchManagement-Setup-1.0.0.exe',
    'pending-ci-release-build-signature',
    1,
    now
  );
}
