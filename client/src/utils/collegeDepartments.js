/**
 * Centralized verified undergraduate department / branch mapping per college.
 * Keep synchronized with server/utils/collegeDepartments.js.
 */

export const COLLEGE_DEPARTMENTS = {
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

export function resolveCollegeKey(college) {
  if (!college) return null;
  const code = String(college.code || '').trim().toUpperCase();
  const name = String(college.collegeName || '').trim().toUpperCase();

  if (code === 'VCE' || name.includes('VASAVI')) return 'VCE';
  if (code === 'CBIT' || name.includes('CBIT') || name.includes('CHAITANYA BHARATHI')) return 'CBIT';
  return null;
}

export function getDepartmentsForCollege(college) {
  const key = resolveCollegeKey(college);
  return key ? COLLEGE_DEPARTMENTS[key] : [];
}
