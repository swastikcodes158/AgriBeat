export type GpsVerificationStatus =
  | "verified"
  | "out_of_range"
  | "low_accuracy"
  | "unverified";

/**
 * Normalizes any raw GPS status string to one of the values permitted by
 * `activities_gps_status_check`, falling back safely to `'unverified'`.
 */
export function normalizeGpsStatus(raw: unknown): GpsVerificationStatus {
  const normalized = String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");

  if (
    normalized === "verified" ||
    normalized === "ok" ||
    normalized === "within_radius"
  ) {
    return "verified";
  }
  if (normalized === "out_of_range" || normalized === "outside_radius") {
    return "out_of_range";
  }
  if (normalized === "low_accuracy" || normalized === "poor_accuracy") {
    return "low_accuracy";
  }
  return "unverified";
}

export interface ServerGpsCheckResult {
  lat: number | null;
  lng: number | null;
  accuracyMeters: number | null;
  distanceMeters: number | null;
  gpsStatus: GpsVerificationStatus;
  gpsVerified: boolean;
}

export const DEFAULT_GPS_MAX_RADIUS_METERS = 5000;
export const DEFAULT_GPS_MAX_ACCURACY_METERS = 150;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6_371_000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function isValidCoordinatePair(
  lat: unknown,
  lng: unknown
): { ok: true; lat: number; lng: number } | { ok: false } {
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (
    !Number.isFinite(nLat) ||
    !Number.isFinite(nLng) ||
    nLat < -90 ||
    nLat > 90 ||
    nLng < -180 ||
    nLng > 180 ||
    (nLat === 0 && nLng === 0)
  ) {
    return { ok: false };
  }
  return { ok: true, lat: Number(nLat.toFixed(6)), lng: Number(nLng.toFixed(6)) };
}

/**
 * Server-side GPS validator comparing captured location against village coordinates,
 * `companies.gps_max_radius_meters`, and `companies.gps_max_accuracy_meters`.
 */
export function verifyGpsOnServer(input: {
  lat: unknown;
  lng: unknown;
  accuracyMeters?: unknown;
  villageLat?: number | null;
  villageLng?: number | null;
  maxRadiusMeters?: number | null;
  maxAccuracyMeters?: number | null;
}): ServerGpsCheckResult {
  const coord = isValidCoordinatePair(input.lat, input.lng);
  if (!coord.ok) {
    return {
      lat: null,
      lng: null,
      accuracyMeters: null,
      distanceMeters: null,
      gpsStatus: "unverified",
      gpsVerified: false,
    };
  }

  const rawAcc =
    input.accuracyMeters !== undefined && input.accuracyMeters !== null
      ? Number(input.accuracyMeters)
      : NaN;
  const accuracyMeters =
    Number.isFinite(rawAcc) && rawAcc >= 0 ? Math.round(rawAcc * 10) / 10 : null;

  const maxAcc =
    typeof input.maxAccuracyMeters === "number" && input.maxAccuracyMeters > 0
      ? input.maxAccuracyMeters
      : DEFAULT_GPS_MAX_ACCURACY_METERS;
  const maxRad =
    typeof input.maxRadiusMeters === "number" && input.maxRadiusMeters > 0
      ? input.maxRadiusMeters
      : DEFAULT_GPS_MAX_RADIUS_METERS;

  if (accuracyMeters !== null && accuracyMeters > maxAcc) {
    const target = isValidCoordinatePair(input.villageLat, input.villageLng);
    const dist = target.ok
      ? Math.round(haversineDistanceMeters(coord.lat, coord.lng, target.lat, target.lng))
      : null;
    return {
      lat: coord.lat,
      lng: coord.lng,
      accuracyMeters,
      distanceMeters: dist,
      gpsStatus: "low_accuracy",
      gpsVerified: false,
    };
  }

  const target = isValidCoordinatePair(input.villageLat, input.villageLng);
  if (!target.ok) {
    return {
      lat: coord.lat,
      lng: coord.lng,
      accuracyMeters,
      distanceMeters: null,
      gpsStatus: "unverified",
      gpsVerified: false,
    };
  }

  const distMeters = Math.round(
    haversineDistanceMeters(coord.lat, coord.lng, target.lat, target.lng)
  );
  const verified = distMeters <= maxRad;

  return {
    lat: coord.lat,
    lng: coord.lng,
    accuracyMeters,
    distanceMeters: distMeters,
    gpsStatus: verified ? "verified" : "out_of_range",
    gpsVerified: verified,
  };
}
