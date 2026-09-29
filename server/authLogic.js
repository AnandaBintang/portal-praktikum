/**
 * Role-Based Access Control (RBAC) & Authentication Logic
 */

export function authenticateUser(users, username, password) {
  if (!username || !password) return null;
  const user = users.find(
    (u) =>
      u.username.toLowerCase() === username.trim().toLowerCase() &&
      u.password === password
  );
  if (!user) return null;

  return {
    token: `auth_token_${user.id}_${Date.now()}`,
    user: {
      id: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      prodi: user.prodi,
      assignedClasses: user.assignedClasses,
    },
  };
}

export function isClassAuthorized(user, targetClass) {
  if (!user || !user.assignedClasses) return false;
  if (user.assignedClasses.includes("*")) return true;
  return user.assignedClasses.includes(targetClass);
}

export function isProdiAuthorized(user, prodi) {
  if (!user) return false;
  if (user.assignedClasses && user.assignedClasses.includes("*")) return true;
  if (!user.prodi) return false;
  return user.prodi.includes(prodi);
}

export function filterAssignmentsForStudent(assignments, prodi, studentClass) {
  return assignments.filter((asg) => {
    // Check prodi match (if specified on assignment)
    if (asg.prodi && asg.prodi !== prodi) return false;

    // Check class match (if targetClasses specified)
    if (asg.targetClasses && Array.isArray(asg.targetClasses)) {
      if (asg.targetClasses.includes("*")) return true;
      if (studentClass && asg.targetClasses.includes(studentClass)) return true;
      return false;
    }

    // Default legacy assignments without targetClasses belong to all classes
    return true;
  });
}

export function filterAssignmentsForUser(assignments, user) {
  if (!user) return [];
  if (user.assignedClasses && user.assignedClasses.includes("*")) {
    return assignments;
  }

  return assignments.filter((asg) => {
    // If user's prodi doesn't match assignment prodi
    if (asg.prodi && !isProdiAuthorized(user, asg.prodi)) return false;

    // If assignment has targetClasses, must intersect with user's assignedClasses
    if (asg.targetClasses && Array.isArray(asg.targetClasses)) {
      if (asg.targetClasses.includes("*")) return true;
      return asg.targetClasses.some((cls) => user.assignedClasses.includes(cls));
    }

    return true;
  });
}
