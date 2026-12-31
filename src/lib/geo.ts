import { GPS_VERIFY_RADIUS_KM } from "@/lib/fieldConstants";
import {
  DEFAULT_GPS_MAX_ACCURACY_METERS,
  normalizeGpsStatus,
  type GpsVerificationStatus,
} from "@/lib/gpsVerify";

export interface GpsCaptureResult {
  lat: number | null;
  lng: number | null;
  accuracyMeters: number | null;
  distanceKm: number | null;
  verified: boolean;
  gpsStatus: GpsVerificationStatus;
  reason:
    | "verified"
    | "outside_radius"
    | "low_accuracy"
    | "no_village_coords"
    | "permission_denied"
    | "timeout"
    | "unavailable";
  attempts: number;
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

function getCurrentPositionOnce(
  options: PositionOptions
): Promise<{ ok: true; position: GeolocationPosition } | { ok: false; error: GeolocationPositionError }> {
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ ok: true, position }),
      (error) => resolve({ ok: false, error }),
      options
    );
  });
}

/**
 * Reliable GPS capture with high-accuracy attempt followed by a balanced-accuracy
 * fallback on timeout/unavailable errors. Always resolves (never throws) so field
 * reps are never blocked offline or indoors.
 */
export async function captureAndVerifyGps(
  villageLat: number | null | undefined,
  villageLng: number | null | undefined,
  radiusKm: number = GPS_VERIFY_RADIUS_KM
): Promise<GpsCaptureResult> {
  if (typeof window === "undefined" || !("geolocation" in navigator)) {
    return {
      lat: null,
      lng: null,
      accuracyMeters: null,
      distanceKm: null,
      verified: false,
      gpsStatus: "unverified",
      reason: "unavailable",
      attempts: 0,
    };
  }

  let attempts = 1;
  let result = await getCurrentPositionOnce({
    enableHighAccuracy: true,
    timeout: 7000,
    maximumAge: 15000,
  });

  // Fallback to balanced/network accuracy if first attempt timed out or failed (and wasn't denied)
  if (
    !result.ok &&
    result.error.code !== result.error.PERMISSION_DENIED
  ) {
    attempts = 2;
    result = await getCurrentPositionOnce({
      enableHighAccuracy: false,
      timeout: 10000,
      maximumAge: 60000,
    });
  }

  if (!result.ok) {
    const code = result.error.code;
    return {
      lat: null,
      lng: null,
      accuracyMeters: null,
      distanceKm: null,
      verified: false,
      gpsStatus: "unverified",
      reason:
        code === result.error.PERMISSION_DENIED
          ? "permission_denied"
          : code === result.error.TIMEOUT
            ? "timeout"
            : "unavailable",
      attempts,
    };
  }

  const lat = Number(result.position.coords.latitude.toFixed(6));
  const lng = Number(result.position.coords.longitude.toFixed(6));
  const accuracyMeters = Number.isFinite(result.position.coords.accuracy)
    ? Math.round(result.position.coords.accuracy * 10) / 10
    : null;

  if (
    accuracyMeters !== null &&
    accuracyMeters > DEFAULT_GPS_MAX_ACCURACY_METERS
  ) {
    const hasVillageCoords =
      typeof villageLat === "number" &&
      typeof villageLng === "number" &&
      !Number.isNaN(villageLat) &&
      !Number.isNaN(villageLng) &&
      (villageLat !== 0 || villageLng !== 0);
    const dist = hasVillageCoords
      ? Number(haversineDistanceKm(lat, lng, villageLat, villageLng).toFixed(2))
      : null;

    return {
      lat,
      lng,
      accuracyMeters,
      distanceKm: dist,
      verified: false,
      gpsStatus: normalizeGpsStatus("low_accuracy"),
      reason: "low_accuracy",
      attempts,
    };
  }

  const hasVillageCoords =
    typeof villageLat === "number" &&
    typeof villageLng === "number" &&
    !Number.isNaN(villageLat) &&
    !Number.isNaN(villageLng) &&
    (villageLat !== 0 || villageLng !== 0);

  if (!hasVillageCoords) {
    return {
      lat,
      lng,
      accuracyMeters,
      distanceKm: null,
      verified: false,
      gpsStatus: "unverified",
      reason: "no_village_coords",
      attempts,
    };
  }

  const distanceKm = haversineDistanceKm(lat, lng, villageLat, villageLng);
  const verified = distanceKm <= radiusKm;

  return {
    lat,
    lng,
    accuracyMeters,
    distanceKm: Number(distanceKm.toFixed(2)),
    verified,
    gpsStatus: normalizeGpsStatus(verified ? "verified" : "out_of_range"),
    reason: verified ? "verified" : "outside_radius",
    attempts,
  };
}
