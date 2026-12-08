export const BookingCreated = 'booking.created';
export const BookingCancelled = 'booking.cancelled';
export const BookingUpdated = 'booking.updated';
export const PaymentUpdated = 'payment.updated';
export const NotificationCreated = 'notification.created';

export interface BookingEventPayload {
  bookingId: string;
  patientId: string;
  doctorUserId: string;
  doctorId: string;
  clinicId: string;
  startAt: Date | string;
  status: string;
}

export interface PaymentEventPayload {
  paymentId: string;
  bookingId: string;
  patientId: string;
  status: string;
  amountCents: number;
}
