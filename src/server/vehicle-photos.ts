import "server-only";
import { randomUUID } from "node:crypto";
import { EXTENSIONS, validateUpload } from "@/lib/uploads";
import { VEHICLE_PHOTO_PATH } from "@/lib/vehicle-form";
import { deleteObjects, putObject, StorageUnavailableError } from "./storage";

// Fleet photos: public, unlike the rest of the bucket. They live under their own prefix, and
// /api/vehicle-photos only ever reads that prefix: condition report photos stay out of reach.

const PREFIX = "vehicles/";

/** Bucket key of a stored file name. */
export const vehiclePhotoKey = (name: string) => `${PREFIX}${name}`;

export type SaveVehiclePhotoResult =
  { ok: true; imageUrl: string } | { ok: false; error: "invalidImage" | "photoUnavailable" };

/** Real type read from the bytes. A new name each time: browsers may cache a photo for good. */
export async function saveVehiclePhoto(file: File): Promise<SaveVehiclePhotoResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = validateUpload(bytes.subarray(0, 16), bytes.length);
  if (!check.ok || check.type === "application/pdf") return { ok: false, error: "invalidImage" };
  const name = `${randomUUID()}.${EXTENSIONS[check.type]}`;
  try {
    await putObject(vehiclePhotoKey(name), bytes, check.type);
  } catch (e) {
    if (e instanceof StorageUnavailableError) return { ok: false, error: "photoUnavailable" };
    throw e;
  }
  return { ok: true, imageUrl: `${VEHICLE_PHOTO_PATH}/${name}` };
}

/** Best effort, for a photo replaced or removed. Files under public/vehicles/ are left alone. */
export async function deleteVehiclePhoto(imageUrl: string | null | undefined) {
  if (!imageUrl?.startsWith(`${VEHICLE_PHOTO_PATH}/`)) return;
  await deleteObjects([vehiclePhotoKey(imageUrl.slice(VEHICLE_PHOTO_PATH.length + 1))]);
}
