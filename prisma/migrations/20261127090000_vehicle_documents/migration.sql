-- D35: scanning is kept for vehicles only. A new kind for the other papers of a car
-- (registration, technical inspection report, insurance certificate), linked to the vehicle.
ALTER TYPE "ScanKind" ADD VALUE 'VEHICLE_DOCUMENT';
