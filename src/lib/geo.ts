import { GPS_VERIFY_RADIUS_KM } from "@/lib/fieldConstants";

export interface GpsCaptureResult {
  lat: number | null;
  lng: number | null;
  distanceKm: number | null;
  verified: boolean;
  reason: "verified" | "outside_radius" | "no_village_coords" | "permission_denied" | "unavailable";
}

function toRad(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Great-circle distance in kilometers using the Haversine formula.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * One-shot GPS capture on submit (does not poll or watch location).
 * Always resolves (never throws) so denied GPS still allows form submission
 * with `verified = false`.
 */
export function captureAndVerifyGps(
  villageLat: number | null | undefined,
  villageLng: number | null | undefined,
  radiusKm: number = GPS_VERIFY_RADIUS_KM
): Promise<GpsCaptureResult> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      resolve({
        lat: null,
        lng: null,
        distanceKm: null,
        verified: false,
        reason: "unavailable",
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));

        const hasVillageCoords =
          typeof villageLat === "number" &&
          typeof villageLng === "number" &&
          !Number.isNaN(villageLat) &&
          !Number.isNaN(villageLng) &&
          (villageLat !== 0 || villageLng !== 0);

        if (!hasVillageCoords) {
          resolve({
            lat,
            lng,
            distanceKm: null,
            verified: false,
            reason: "no_village_coords",
          });
          return;
        }

        const distanceKm = haversineDistanceKm(lat, lng, villageLat, villageLng);
        const verified = distanceKm <= radiusKm;

        resolve({
          lat,
          lng,
          distanceKm: Number(distanceKm.toFixed(2)),
          verified,
          reason: verified ? "verified" : "outside_radius",
        });
      },
      (error) => {
        resolve({
          lat: null,
          lng: null,
          distanceKm: null,
          verified: false,
          reason:
            error.code === error.PERMISSION_DENIED
              ? "permission_denied"
              : "unavailable",
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 30000,
      }
    );
  });
}
