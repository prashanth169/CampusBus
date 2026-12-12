/**
 * Centralized verified undergraduate department / branch mapping per college.
 * Strictly contains verified UG (B.E. / B.Tech.) branches only.
 */

const COLLEGE_DEPARTMENTS = {
  VCE: ['CIVIL', 'CSE', 'CSE AI & ML', 'EEE', 'ECE', 'IT', 'MECH'],
  CBIT: [
    'CSE',
    'CSE (AI & ML)',
    'CSE (IoT & Cyber Security including Block Chain Technology)',
    'AI & DS',
    'IT',
    'ECE',
    'EEE',
    'Electronics Engineering (VLSI Design and Technology)',
    'MECH',
    'CIVIL',
    'Biotechnology',
    'Chemical Engineering',
  ],
};

function resolveCollegeKey(college) {
  if (!college) return null;
  const code = String(college.code || '').trim().toUpperCase();
  const name = String(college.collegeName || '').trim().toUpperCase();

  if (code === 'VCE' || name.includes('VASAVI')) return 'VCE';
  if (code === 'CBIT' || name.includes('CBIT') || name.includes('CHAITANYA BHARATHI')) return 'CBIT';
  return null;
}

function getDepartmentsForCollege(college) {
  const key = resolveCollegeKey(college);
  return key ? COLLEGE_DEPARTMENTS[key] : [];
}

function isValidDepartmentForCollege(college, department) {
  const list = getDepartmentsForCollege(college);
  if (list.length === 0) return true; // Do not invent branches for unmapped colleges
  const normalized = String(department || '').trim().toLowerCase();
  return list.some((d) => d.toLowerCase() === normalized);
}

module.exports = {
  COLLEGE_DEPARTMENTS,
  resolveCollegeKey,
  getDepartmentsForCollege,
  isValidDepartmentForCollege,
};
