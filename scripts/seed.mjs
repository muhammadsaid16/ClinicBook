/**
 * Demo seed: admin + clinic + doctor + patient + services + working hours.
 * Run with: bun run db:seed   (after `bun run db:push`)
 * Demo credentials are printed at the end — dev only, change them anywhere else.
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = (pw) => bcrypt.hash(pw, 12);

  // Clean in FK-safe order.
  await prisma.payment.deleteMany();
  await prisma.review.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.workingHour.deleteMany();
  await prisma.medicalService.deleteMany();
  await prisma.doctorProfile.deleteMany();
  await prisma.clinic.deleteMany();
  await prisma.user.deleteMany();

  const admin = await prisma.user.create({
    data: {
      email: 'admin@clinicbook.dev',
      passwordHash: await passwordHash('Admin123!'),
      fullName: 'Platform Admin',
      role: 'ADMIN',
      isEmailVerified: true,
    },
  });

  const patient = await prisma.user.create({
    data: {
      email: 'patient@clinicbook.dev',
      passwordHash: await passwordHash('Patient123!'),
      fullName: 'Demo Patient',
      phone: '+201000000000',
      role: 'PATIENT',
      isEmailVerified: true,
    },
  });

  const clinic = await prisma.clinic.create({
    data: {
      name: 'Smile Dental Center',
      address: '12 Tahrir St, Cairo',
      phone: '+20212345678',
      email: 'hello@smiledental.example',
      ownerId: admin.id,
    },
  });

  const doctorUser = await prisma.user.create({
    data: {
      email: 'doctor@clinicbook.dev',
      passwordHash: await passwordHash('Doctor123!'),
      fullName: 'Dr. Sara Ahmed',
      role: 'DOCTOR',
      isEmailVerified: true,
    },
  });

  const doctor = await prisma.doctorProfile.create({
    data: {
      userId: doctorUser.id,
      clinicId: clinic.id,
      specialty: 'Dentistry',
      consultationFeeCents: 50000,
      bio: 'Cosmetic and general dentistry, 10+ years of experience.',
    },
  });

  // Working hours every day 09:00–17:00 UTC (demo convenience).
  for (let dayOfWeek = 0; dayOfWeek <= 6; dayOfWeek += 1) {
    await prisma.workingHour.create({
      data: { doctorId: doctor.id, dayOfWeek, startTime: '09:00', endTime: '17:00' },
    });
  }

  const consultation = await prisma.medicalService.create({
    data: {
      clinicId: clinic.id,
      name: 'Consultation',
      description: 'Initial dental consultation and examination.',
      durationMinutes: 30,
      priceCents: 50000,
    },
  });

  await prisma.medicalService.create({
    data: {
      clinicId: clinic.id,
      name: 'Teeth Cleaning',
      description: 'Full cleaning and polishing session.',
      durationMinutes: 60,
      priceCents: 80000,
    },
  });

  console.log('Seed complete:');
  console.log(`  Clinic:      ${clinic.id} (${clinic.name})`);
  console.log(`  Doctor:      ${doctor.id} (${doctorUser.email} / Doctor123!)`);
  console.log(`  Consultation service: ${consultation.id}`);
  console.log('  Admin:       admin@clinicbook.dev / Admin123!');
  console.log('  Patient:     patient@clinicbook.dev / Patient123!');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
