export type Role = 'PATIENT' | 'DOCTOR' | 'ADMIN';

export const ROLES: readonly Role[] = ['PATIENT', 'DOCTOR', 'ADMIN'];

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: Role;
}
