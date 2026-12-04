-- Staff blocks a car for dates to come, whatever the reason (meeting of 2026-12-04).
ALTER TYPE "AppointmentKind" ADD VALUE 'UNAVAILABLE' BEFORE 'OTHER';
