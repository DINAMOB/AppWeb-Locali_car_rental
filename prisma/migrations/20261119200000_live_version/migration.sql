-- Written by hand (Prisma does not model sequences or triggers). Live updates of open pages
-- (src/app/api/live/route.ts): every row written in a table the pages show advances this
-- sequence; browsers poll its value and refresh the page when it moves. A sequence takes no
-- row lock, so it never serialises bookings; a rolled-back write only causes one extra refresh.
CREATE SEQUENCE "live_version";

CREATE FUNCTION "live_version_bump"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM nextval('"live_version"');
  RETURN NULL;
END
$$;

CREATE TRIGGER "User_live_version" AFTER INSERT OR UPDATE OR DELETE ON "User" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "Vehicle_live_version" AFTER INSERT OR UPDATE OR DELETE ON "Vehicle" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "Booking_live_version" AFTER INSERT OR UPDATE OR DELETE ON "Booking" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "Rating_live_version" AFTER INSERT OR UPDATE OR DELETE ON "Rating" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "Inspection_live_version" AFTER INSERT OR UPDATE OR DELETE ON "Inspection" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "Damage_live_version" AFTER INSERT OR UPDATE OR DELETE ON "Damage" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "Repair_live_version" AFTER INSERT OR UPDATE OR DELETE ON "Repair" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "Photo_live_version" AFTER INSERT OR UPDATE OR DELETE ON "Photo" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "RentalContract_live_version" AFTER INSERT OR UPDATE OR DELETE ON "RentalContract" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "ContractAmendment_live_version" AFTER INSERT OR UPDATE OR DELETE ON "ContractAmendment" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "ContractSignature_live_version" AFTER INSERT OR UPDATE OR DELETE ON "ContractSignature" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "Invoice_live_version" AFTER INSERT OR UPDATE OR DELETE ON "Invoice" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "Payment_live_version" AFTER INSERT OR UPDATE OR DELETE ON "Payment" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "StaffRole_live_version" AFTER INSERT OR UPDATE OR DELETE ON "StaffRole" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "SiteSettings_live_version" AFTER INSERT OR UPDATE OR DELETE ON "SiteSettings" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "LegalSettings_live_version" AFTER INSERT OR UPDATE OR DELETE ON "LegalSettings" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "TermsVersion_live_version" AFTER INSERT OR UPDATE OR DELETE ON "TermsVersion" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "Discount_live_version" AFTER INSERT OR UPDATE OR DELETE ON "Discount" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "DiscountRequest_live_version" AFTER INSERT OR UPDATE OR DELETE ON "DiscountRequest" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "CancellationRequest_live_version" AFTER INSERT OR UPDATE OR DELETE ON "CancellationRequest" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "VehicleAppointment_live_version" AFTER INSERT OR UPDATE OR DELETE ON "VehicleAppointment" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
CREATE TRIGGER "BookingExtension_live_version" AFTER INSERT OR UPDATE OR DELETE ON "BookingExtension" FOR EACH ROW EXECUTE FUNCTION "live_version_bump"();
