export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

export type Role = 'PATIENT' | 'DOCTOR' | 'ADMIN';

export interface SafeUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: Role;
  isEmailVerified: boolean;
  createdAt: string;
}

export interface Clinic {
  id: string;
  name: string;
  address: string;
  phone: string | null;
  email: string | null;
  ownerId: string;
  createdAt: string;
  _count?: { doctors: number; services: number };
}

export interface Doctor {
  id: string;
  userId: string;
  clinicId: string;
  specialty: string;
  consultationFeeCents: number;
  bio: string | null;
  isAccepting: boolean;
  avgRating?: number | null;
  reviewsCount?: number;
  user: { id: string; fullName: string; email: string; phone: string | null; isEmailVerified?: boolean };
  clinic: { id: string; name: string; address: string };
  workingHours?: WorkingHour[];
}

export interface WorkingHour {
  id: string;
  doctorId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface MedicalService {
  id: string;
  clinicId: string;
  name: string;
  description: string | null;
  durationMinutes: number;
  priceCents: number;
  isActive: boolean;
}

export interface Payment {
  id: string;
  bookingId: string;
  amountCents: number;
  currency: string;
  provider: string;
  providerRef: string;
  status: string;
  paidAt: string | null;
}

export interface Booking {
  id: string;
  patientId: string;
  doctorId: string;
  clinicId: string;
  serviceId: string;
  startAt: string;
  endAt: string;
  status: string;
  paymentStatus: string;
  notes: string | null;
  createdAt: string;
  patient?: { id: string; fullName: string; email: string; phone: string | null };
  doctor?: Doctor;
  clinic?: { id: string; name: string; address: string };
  service?: MedicalService;
  payment?: Payment | null;
}

export interface AppNotification {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  relatedId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface Review {
  id: string;
  bookingId: string;
  doctorId: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  patient?: { id: string; fullName: string };
}

export interface Paginated<T> {
  items: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface AdminStats {
  users: number;
  doctors: number;
  clinics: number;
  bookingsTotal: number;
  upcomingBookings: number;
  bookingsByStatus: Record<string, number>;
  paidPaymentsCount: number;
  revenueCents: number;
}

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function parseError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: string | string[] };
    if (Array.isArray(body.message)) return body.message.join(', ');
    return body.message ?? `Request failed (${response.status})`;
  } catch {
    return `Request failed (${response.status})`;
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const send = () => fetch(`${API_URL}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  let response = await send();
  if (response.status === 401 && !['/auth/login', '/auth/register', '/auth/refresh'].includes(path)) {
    const refreshed = await refreshSession();
    if (refreshed) response = await send();
  }
  if (!response.ok) throw new ApiError(response.status, await parseError(response));
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

let refreshInFlight: Promise<boolean> | null = null;

function refreshSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
    })
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => { refreshInFlight = null; });
  }
  return refreshInFlight;
}

export function apiGet<T>(path: string): Promise<T> {
  return api<T>(path);
}

export function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return api<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
}

export function apiPatch<T>(path: string, body?: unknown): Promise<T> {
  return api<T>(path, { method: 'PATCH', body: body === undefined ? undefined : JSON.stringify(body) });
}

interface AuthResponse {
  user: SafeUser;
}

export function loginRequest(email: string, password: string): Promise<AuthResponse> {
  return apiPost<AuthResponse>('/auth/login', { email, password });
}

export function registerRequest(input: { email: string; fullName: string; password: string; phone?: string }): Promise<AuthResponse & { devEmailVerifyToken?: string }> {
  return apiPost('/auth/register', input);
}

export const formatMoney = (cents: number): string =>
  new Intl.NumberFormat('en-EG', {
    style: 'currency',
    currency: 'EGP',
    maximumFractionDigits: 0,
  }).format(cents / 100);

export const formatDateTime = (iso: string): string =>
  new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(iso)) + ' UTC';

export const formatTime = (iso: string): string =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).format(
    new Date(iso),
  );
