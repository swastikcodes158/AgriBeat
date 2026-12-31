"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  FlaskConical,
  History,
  Loader2,
  LocateFixed,
  PencilLine,
  Send,
  Sprout,
  Store,
  Sun,
  UserCheck,
} from "lucide-react";
import {
  ACTIVITY_TYPES,
  RETAILER_SURVEY_SUBTYPES,
  getActivityMode,
  getFarmerSegmentMeta,
  isExcludedLegacyFormField,
  matchesFarmerSegment,
  resolveFarmerSegment,
  type ActivityType,
} from "@/lib/fieldConstants";
import { verifyActiveDeviceLock } from "@/lib/auth";
import {
  fetchActiveFormFields,
  fetchEmployeeTotalPoints,
  fetchLatestFarmerActivity,
  fetchLatestRetailerActivity,
  getLocalIsoDate,
  insertActivityRecord,
  scanFarmerByMobile,
  scanRetailerByMobile,
  updatePreviousFarmerActivity,
  upsertFarmerRecord,
  upsertRetailerRecord,
  type InsertActivityInput,
  type SaveFarmerInput,
  type SaveRetailerInput,
} from "@/lib/fieldApi";
import { captureAndVerifyGps } from "@/lib/geo";
import { t, type Lang } from "@/lib/i18n";
import {
  blockNegativeKeyDown,
  clampNonNegativeString,
} from "@/lib/numberInput";
import { validateFieldMobile } from "@/lib/mobileValidation";
import {
  isLikelyNetworkError,
  loadCachedDirectory,
  lookupCachedFarmer,
  lookupCachedRetailer,
  upsertCachedFarmer,
  upsertCachedRetailer,
} from "@/lib/offlineCache";
import { enqueuePendingSurvey } from "@/lib/syncQueue";
import {
  DynamicCustomFields,
  getFieldLabel,
  type CustomResponseMap,
} from "@/components/field/DynamicCustomFields";
import { GroupMeetingCard } from "@/components/field/GroupMeetingCard";
import {
  MobileScanCard,
  type ScanState,
} from "@/components/field/MobileScanCard";
import type { ToastPayload } from "@/components/field/SurveyToast";
import { VillageBeatSelector } from "@/components/field/VillageBeatSelector";
import { formatDate } from "@/lib/routing";
import { fetchFieldProducts } from "@/lib/salesOrdersApi";
import {
  formatKg,
  getPackingSizeKg,
  normalizePackingSizes,
  roundKg,
} from "@/lib/weightUtils";
import type {
  Activity,
  Company,
  Employee,
  Farmer,
  FormField,
  Json,
  Product,
  Retailer,
  VillageBeat,
} from "@/types/database";

const INTERNAL_RESPONSE_KEYS = new Set([
  "kh26_pkts",
  "kh27_planned_pkts",
  "user_status",
  "is_lg_user",
  "farmer_segment",
  "retailer_survey_type",
  "kh27_sales_plan",
]);

function extractCustomResponseMap(json: Json | null | undefined): CustomResponseMap {
  if (!json || typeof json !== "object" || Array.isArray(json)) return {};
  const map: CustomResponseMap = {};
  for (const [k, v] of Object.entries(json)) {
    if (INTERNAL_RESPONSE_KEYS.has(k) || v === null || v === undefined) continue;
    if (
      typeof v === "string" ||
      typeof v === "number" ||
      typeof v === "boolean"
    ) {
      map[k] = v;
    } else if (Array.isArray(v)) {
      map[k] = v.map((item) => String(item));
    }
  }
  return map;
}

const ACTIVITY_ICONS = {
  "One to One Farmer Visit": UserCheck,
  "One to One Retailer Visit": Store,
  "Demo / Commercial Hybrid Visit": FlaskConical,
  "PRESA RB 26": Sprout,
  "POSA KH 26": Sun,
} as const;

interface NewSurveyTabProps {
  employee: Employee;
  company: Company;
  farmerVillages: VillageBeat[];
  retailerVillages: VillageBeat[];
  villagesLoading: boolean;
  selectedVillageId: string;
  currentPoints: number;
  isOnline: boolean;
  cachedFieldsByActivity: Record<string, FormField[]>;
  pendingRetailerPotentials?: { rabiKg: number; kharifKg: number } | null;
  lang: Lang;
  onSelectVillage: (id: string) => void;
  onClearPendingRetailerPotentials?: () => void;
  onPointsUpdated: (points: number, increased: boolean) => void;
  onPendingChanged: () => void;
  onSurveySubmitted: () => void;
  onToast: (toast: ToastPayload) => void;
  onOpenAddVillage?: (scope: "farmer" | "retailer") => void;
  onDeviceLockReset?: () => void;
}

export function NewSurveyTab({
  employee,
  company,
  farmerVillages,
  retailerVillages,
  villagesLoading,
  selectedVillageId,
  currentPoints,
  isOnline,
  cachedFieldsByActivity,
  pendingRetailerPotentials = null,
  lang,
  onSelectVillage,
  onClearPendingRetailerPotentials,
  onPointsUpdated,
  onPendingChanged,
  onSurveySubmitted,
  onToast,
  onOpenAddVillage,
  onDeviceLockReset,
}: NewSurveyTabProps) {
  const [activityType, setActivityType] = useState<ActivityType>(
    "One to One Farmer Visit"
  );
  const mode = getActivityMode(activityType);
  const activeVillageScope: "farmer" | "retailer" =
    mode === "retailer" ? "retailer" : "farmer";
  const activeVillages =
    activeVillageScope === "retailer" ? retailerVillages : farmerVillages;

  // Mobile scan state
  const [mobile, setMobile] = useState("");
  const [scanState, setScanState] = useState<ScanState>("idle");
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanFromCache, setScanFromCache] = useState(false);
  const [autoFilledVillageHint, setAutoFilledVillageHint] = useState(false);

  // Farmer fields + explicit LG User / LG Non-User selection
  const [existingFarmer, setExistingFarmer] = useState<Farmer | null>(null);
  const [previousActivity, setPreviousActivity] = useState<Activity | null>(null);
  const [previousCustomValues, setPreviousCustomValues] =
    useState<CustomResponseMap | null>(null);
  const [isLgUser, setIsLgUser] = useState<boolean>(false);
  const [farmerName, setFarmerName] = useState("");
  const [totalAcres, setTotalAcres] = useState("");
  const [kh26Pkts, setKh26Pkts] = useState("0");
  const [kh27PlannedPkts, setKh27PlannedPkts] = useState("0");
  const [packProducts, setPackProducts] = useState<Product[]>([]);
  const [selectedPackProductId, setSelectedPackProductId] = useState("");
  const [selectedPackLabel, setSelectedPackLabel] = useState("");
  const [packetSizeKg, setPacketSizeKg] = useState("1");

  useEffect(() => {
    let active = true;
    const t = window.setTimeout(() => {
      if (!active || (typeof navigator !== "undefined" && !navigator.onLine)) {
        return;
      }
      void fetchFieldProducts()
        .then((res) => {
          if (active) setPackProducts(res.products);
        })
        .catch(() => {
          // Offline / unconfigured catalog falls back cleanly to manual packet size (default 1 kg)
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, []);

  const selectedPackProduct = useMemo(
    () => packProducts.find((p) => p.id === selectedPackProductId) ?? null,
    [packProducts, selectedPackProductId]
  );

  const resolvedPacketSizeKg = useMemo(() => {
    const num = Number(packetSizeKg);
    return Number.isFinite(num) && num > 0 ? roundKg(num) : 1;
  }, [packetSizeKg]);

  // Retailer fields + 2 Activity Types (POG & Sales Plan) + Repeat Visit History
  const [existingRetailer, setExistingRetailer] = useState<Retailer | null>(null);
  const [previousRetailerActivity, setPreviousRetailerActivity] =
    useState<Activity | null>(null);
  const [previousRetailerEmpName, setPreviousRetailerEmpName] = useState<
    string | null
  >(null);
  const [previousRetailerCustomValues, setPreviousRetailerCustomValues] =
    useState<CustomResponseMap | null>(null);
  const [retailerSubType, setRetailerSubType] = useState<string>("");
  const [firmName, setFirmName] = useState("");
  const [place, setPlace] = useState("");
  const [retailerRabiPotential, setRetailerRabiPotential] = useState("");
  const [retailerKharifPotential, setRetailerKharifPotential] = useState("");
  const [retailerCropPotentials, setRetailerCropPotentials] = useState<
    Array<{ id: string; crop: string; kg: string }>
  >([]);
  const [demoCropPackets, setDemoCropPackets] = useState<
    Array<{ id: string; crop: string; packets: string }>
  >([{ id: "corn-default", crop: "Corn", packets: "" }]);

  // Sync newly entered Retailer potentials returned from AddVillageModal (scope='retailer')
  useEffect(() => {
    if (!pendingRetailerPotentials) return;
    const timer = window.setTimeout(() => {
      setRetailerRabiPotential(String(pendingRetailerPotentials.rabiKg));
      setRetailerKharifPotential(String(pendingRetailerPotentials.kharifKg));
      onClearPendingRetailerPotentials?.();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [onClearPendingRetailerPotentials, pendingRetailerPotentials]);

  // Standalone PRESA / POSA fields
  const isGroupCampaign = mode === "presa" || mode === "posa";
  const groupCampaign: "PRESA" | "POSA" = mode === "posa" ? "POSA" : "PRESA";
  const [meetingType, setMeetingType] = useState("");
  const [groupHybrid, setGroupHybrid] = useState("");
  const [hostFarmerName, setHostFarmerName] = useState("");
  const [hostFarmerMobile, setHostFarmerMobile] = useState("");
  const [groupMobiles, setGroupMobiles] = useState<string[]>([]);

  // Exact DB activity_type directly matches standalone ActivityType
  const effectiveDbActivityType = activityType;

  // Dynamic bilingual form_fields
  const fieldsCache = useRef<Record<string, FormField[]>>({});
  const [rawFormFields, setRawFormFields] = useState<FormField[]>([]);
  const [fieldsLoading, setFieldsLoading] = useState(false);
  const [customValues, setCustomValues] = useState<CustomResponseMap>({});

  // Submit state
  const [submitPhase, setSubmitPhase] = useState<
    "idle" | "gps" | "saving" | "updating_prev"
  >("idle");
  const [submitError, setSubmitError] = useState<string | null>(null);

  const selectedVillage = useMemo(
    () => activeVillages.find((v) => v.id === selectedVillageId) ?? null,
    [activeVillages, selectedVillageId]
  );

  // Active farmer segment (2-category engine: LG User | LG Non-User)
  const activeFarmerSegment = useMemo(() => {
    if (mode !== "farmer" || scanState === "idle") return null;
    return resolveFarmerSegment(isLgUser);
  }, [isLgUser, mode, scanState]);

  // Active retailer segment (2 retailer activity types: POG | Sales Plan)
  const activeRetailerSegment = useMemo(() => {
    if (mode !== "retailer" || !retailerSubType) return null;
    return (
      RETAILER_SURVEY_SUBTYPES.find((item) => item.value === retailerSubType)
        ?.segment ?? null
    );
  }, [mode, retailerSubType]);

  // Filter form_fields by active farmer OR retailer segment & exclude retired legacy questions
  const formFields = useMemo(() => {
    const cleanRows = rawFormFields.filter((f) => !isExcludedLegacyFormField(f));
    if (mode === "farmer") {
      if (!activeFarmerSegment) return [];
      return cleanRows.filter((f) =>
        matchesFarmerSegment(f.farmer_segment, activeFarmerSegment)
      );
    }
    if (mode === "retailer") {
      if (!activeRetailerSegment) return [];
      return cleanRows.filter((f) => {
        const seg = String(f.farmer_segment ?? "all").trim().toLowerCase();
        return !seg || seg === "all" || seg === activeRetailerSegment;
      });
    }
    return cleanRows;
  }, [activeFarmerSegment, activeRetailerSegment, mode, rawFormFields]);

  const segmentBadge = useMemo(() => {
    if (mode === "farmer" && activeFarmerSegment) {
      const meta = getFarmerSegmentMeta(activeFarmerSegment);
      return {
        label:
          activeFarmerSegment === "lg_user"
            ? t(lang, "segmentLgUser")
            : t(lang, "segmentLgNonUser"),
        className: meta.badgeClass,
      };
    }
    if (mode === "retailer" && activeRetailerSegment) {
      const meta = getFarmerSegmentMeta(activeRetailerSegment);
      return {
        label: meta.shortLabel,
        className: meta.badgeClass,
      };
    }
    return null;
  }, [activeFarmerSegment, activeRetailerSegment, lang, mode]);

  // Sync preloaded cached form_fields from parent
  useEffect(() => {
    for (const [key, list] of Object.entries(cachedFieldsByActivity)) {
      if (list && !fieldsCache.current[key]) {
        fieldsCache.current[key] = list;
      }
    }
  }, [cachedFieldsByActivity]);

  // Load dynamic form_fields for effectiveDbActivityType
  useEffect(() => {
    let active = true;
    const cached =
      fieldsCache.current[effectiveDbActivityType] ??
      cachedFieldsByActivity[effectiveDbActivityType];
    if (cached) {
      const timer = window.setTimeout(() => {
        if (!active) return;
        setRawFormFields(cached);
        setFieldsLoading(false);
      }, 0);
      return () => {
        active = false;
        window.clearTimeout(timer);
      };
    }

    if (!isOnline) {
      const dir = loadCachedDirectory(company.id, employee.id);
      const offlineRows =
        dir?.formFieldsByActivity[effectiveDbActivityType] ?? [];
      const timer = window.setTimeout(() => {
        if (!active) return;
        setRawFormFields(offlineRows);
        setFieldsLoading(false);
      }, 0);
      return () => {
        active = false;
        window.clearTimeout(timer);
      };
    }

    const timer = window.setTimeout(() => {
      if (!active) return;
      setFieldsLoading(true);
      fetchActiveFormFields(company.id, effectiveDbActivityType)
        .then((rows) => {
          fieldsCache.current[effectiveDbActivityType] = rows;
          if (active) setRawFormFields(rows);
        })
        .catch(() => {
          const dir = loadCachedDirectory(company.id, employee.id);
          if (active) {
            setRawFormFields(
              dir?.formFieldsByActivity[effectiveDbActivityType] ?? []
            );
          }
        })
        .finally(() => {
          if (active) setFieldsLoading(false);
        });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [cachedFieldsByActivity, company.id, effectiveDbActivityType, employee.id, isOnline]);

  const resetSubjectFields = useCallback(() => {
    setMobile("");
    setScanState("idle");
    setScanError(null);
    setScanFromCache(false);
    setAutoFilledVillageHint(false);
    setExistingFarmer(null);
    setPreviousActivity(null);
    setPreviousCustomValues(null);
    setIsLgUser(false);
    setFarmerName("");
    setTotalAcres("");
    setKh26Pkts("0");
    setKh27PlannedPkts("0");
    setExistingRetailer(null);
    setPreviousRetailerActivity(null);
    setPreviousRetailerEmpName(null);
    setPreviousRetailerCustomValues(null);
    setRetailerSubType("");
    setFirmName("");
    setPlace("");
    setRetailerRabiPotential("");
    setRetailerKharifPotential("");
    setMeetingType("");
    setGroupHybrid("");
    setHostFarmerName("");
    setHostFarmerMobile("");
    setGroupMobiles([]);
    setCustomValues({});
    setSubmitError(null);
  }, []);

  function handleActivityChange(nextType: ActivityType) {
    if (nextType === activityType) return;
    const nextScope =
      getActivityMode(nextType) === "retailer" ? "retailer" : "farmer";
    const nextPool =
      nextScope === "retailer" ? retailerVillages : farmerVillages;
    if (selectedVillageId && !nextPool.some((v) => v.id === selectedVillageId)) {
      onSelectVillage("");
    }
    setActivityType(nextType);
    resetSubjectFields();
  }

  function handleMobileInputChange(value: string) {
    setMobile(value);
    setScanError(null);
    if (scanState !== "idle") {
      setScanState("idle");
      setScanFromCache(false);
      setExistingFarmer(null);
      setPreviousActivity(null);
      setPreviousCustomValues(null);
      setIsLgUser(false);
      setExistingRetailer(null);
      setPreviousRetailerActivity(null);
      setPreviousRetailerEmpName(null);
      setPreviousRetailerCustomValues(null);
      setAutoFilledVillageHint(false);
    }
  }

  function applyFoundFarmer(found: Farmer, latestAct: Activity | null = null) {
    const existingLg =
      found.is_lg_user === true ||
      String(found.user_status ?? "").trim() === "User Farmer" ||
      Number(found.kh26_pkts ?? 0) > 0;

    setExistingFarmer(found);
    setIsLgUser(existingLg);
    setFarmerName(found.name ?? "");
    setTotalAcres(
      found.total_acres !== null && found.total_acres !== undefined
        ? String(found.total_acres)
        : ""
    );
    setKh26Pkts(String(found.kh26_pkts ?? 0));
    setKh27PlannedPkts(String(found.kh27_planned_pkts ?? 0));

    setPreviousActivity(latestAct);
    if (latestAct) {
      const prevMap = extractCustomResponseMap(latestAct.custom_responses_json);
      setPreviousCustomValues(prevMap);
      setCustomValues({ ...prevMap });
    } else {
      setPreviousCustomValues(null);
    }

    if (found.village_id) {
      const inAssigned = farmerVillages.some((v) => v.id === found.village_id);
      if (inAssigned) {
        onSelectVillage(found.village_id);
        setAutoFilledVillageHint(true);
      } else {
        setAutoFilledVillageHint(false);
      }
    }
    setScanState("found");
  }

  function applyNewFarmerDefaults() {
    setExistingFarmer(null);
    setPreviousActivity(null);
    setPreviousCustomValues(null);
    // New farmers ALWAYS default to LG Non-User
    setIsLgUser(false);
    setFarmerName("");
    setTotalAcres("");
    setKh26Pkts("0");
    setKh27PlannedPkts("0");
    setAutoFilledVillageHint(false);
    setScanState("new");
  }

  function applyFoundRetailer(
    found: Retailer,
    latestInfo: { activity: Activity; empName: string | null } | null = null
  ) {
    setExistingRetailer(found);
    setFirmName(found.firm_name ?? "");
    setPlace(found.place ?? "");
    setRetailerRabiPotential(
      found.rabi_potential_kg !== null && found.rabi_potential_kg !== undefined
        ? String(found.rabi_potential_kg)
        : ""
    );
    setRetailerKharifPotential(
      found.kharif_potential_kg !== null && found.kharif_potential_kg !== undefined
        ? String(found.kharif_potential_kg)
        : ""
    );

    if (latestInfo?.activity) {
      setPreviousRetailerActivity(latestInfo.activity);
      setPreviousRetailerEmpName(latestInfo.empName);
      const prevMap = extractCustomResponseMap(
        latestInfo.activity.custom_responses_json
      );
      setPreviousRetailerCustomValues(prevMap);
    } else {
      setPreviousRetailerActivity(null);
      setPreviousRetailerEmpName(null);
      setPreviousRetailerCustomValues(null);
    }

    if (found.village_id) {
      const inAssigned = retailerVillages.some((v) => v.id === found.village_id);
      if (inAssigned) {
        onSelectVillage(found.village_id);
        setAutoFilledVillageHint(true);
      } else {
        setAutoFilledVillageHint(false);
      }
    }
    setScanState("found");
  }

  async function handleScan() {
    setScanError(null);
    setSubmitError(null);
    setScanFromCache(false);

    const validation = validateFieldMobile(mobile);
    if (!validation.valid) {
      setScanError(t(lang, validation.errorKey));
      return;
    }

    setScanning(true);
    try {
      if (mode === "farmer") {
        if (!isOnline) {
          const cached = lookupCachedFarmer(
            company.id,
            employee.id,
            validation.normalized
          );
          setScanFromCache(true);
          if (cached) applyFoundFarmer(cached);
          else applyNewFarmerDefaults();
          return;
        }

        try {
          const [found, latestAct] = await Promise.all([
            scanFarmerByMobile(company.id, validation.normalized),
            fetchLatestFarmerActivity(company.id, validation.normalized).catch(
              () => null
            ),
          ]);
          if (found) {
            upsertCachedFarmer(company.id, employee.id, found);
            applyFoundFarmer(found, latestAct);
          } else {
            applyNewFarmerDefaults();
          }
        } catch (netErr) {
          if (isLikelyNetworkError(netErr)) {
            const cached = lookupCachedFarmer(
              company.id,
              employee.id,
              validation.normalized
            );
            setScanFromCache(true);
            if (cached) applyFoundFarmer(cached);
            else applyNewFarmerDefaults();
          } else {
            throw netErr;
          }
        }
      } else if (mode === "retailer") {
        if (!isOnline) {
          const cached = lookupCachedRetailer(
            company.id,
            employee.id,
            validation.normalized
          );
          setScanFromCache(true);
          if (cached) applyFoundRetailer(cached);
          else {
            setExistingRetailer(null);
            setFirmName("");
            setPlace("");
            setAutoFilledVillageHint(false);
            setScanState("new");
          }
          return;
        }

        try {
          const found = await scanRetailerByMobile(
            company.id,
            validation.normalized
          );
          if (found) {
            upsertCachedRetailer(company.id, employee.id, found);
            const latestInfo = await fetchLatestRetailerActivity(
              company.id,
              validation.normalized,
              found.id
            ).catch(() => null);
            applyFoundRetailer(found, latestInfo);
          } else {
            setExistingRetailer(null);
            setPreviousRetailerActivity(null);
            setPreviousRetailerEmpName(null);
            setPreviousRetailerCustomValues(null);
            setFirmName("");
            setPlace("");
            setRetailerRabiPotential("");
            setRetailerKharifPotential("");
            setAutoFilledVillageHint(false);
            setScanState("new");
          }
        } catch (netErr) {
          if (isLikelyNetworkError(netErr)) {
            const cached = lookupCachedRetailer(
              company.id,
              employee.id,
              validation.normalized
            );
            setScanFromCache(true);
            if (cached) applyFoundRetailer(cached);
            else {
              setExistingRetailer(null);
              setScanState("new");
            }
          } else {
            throw netErr;
          }
        }
      }
    } catch (err) {
      setScanError(
        `${t(lang, "scanError")} ${err instanceof Error ? err.message : "Error"}`
      );
    } finally {
      setScanning(false);
    }
  }

  function handleCustomFieldChange(
    fieldKey: string,
    value: string | number | boolean | string[]
  ) {
    setCustomValues((prev) => ({ ...prev, [fieldKey]: value }));
  }

  /**
   * "Update Previous Record Only (Edit Mistake)":
   * Updates the existing farmer master row AND the previous activities row's custom_responses_json
   * in-place without inserting a duplicate activity row.
   */
  async function handleUpdatePreviousRecordOnly() {
    if (mode !== "farmer" || !previousActivity || !existingFarmer) return;
    setSubmitError(null);

    if (!selectedVillageId) {
      setSubmitError(t(lang, "villageRequired"));
      return;
    }
    if (farmerName.trim().length < 2) {
      setSubmitError(t(lang, "farmerNameErr"));
      return;
    }

    for (const field of formFields) {
      if (!field.is_required) continue;
      const val = customValues[field.field_key];
      const empty =
        val === undefined ||
        val === null ||
        val === "" ||
        (Array.isArray(val) && val.length === 0);
      if (empty) {
        setSubmitError(
          `${t(lang, "requiredFieldErr")} ${getFieldLabel(field, lang)}`
        );
        return;
      }
    }

    setSubmitPhase("updating_prev");
    try {
      const parsedAcres = totalAcres.trim() === "" ? null : Number(totalAcres);
      const parsedKh26 = Math.max(0, Number(kh26Pkts) || 0);
      const parsedKh27 = Math.max(0, Number(kh27PlannedPkts) || 0);
      const cropPacketsClean = demoCropPackets
        .map((c) => ({
          crop: c.crop.trim(),
          packets: Math.max(0, Math.round(Number(c.packets) || 0)),
        }))
        .filter((c) => c.crop.length > 0 && c.packets > 0);
      const finalIsUserFarmer = isLgUser || parsedKh26 > 0;
      const finalUserStatus = finalIsUserFarmer ? "User Farmer" : "New Farmer";

      const updatedFarmer = await upsertFarmerRecord({
        existingId: existingFarmer.id,
        existingUserStatus: existingFarmer.user_status,
        isLgUser: finalIsUserFarmer,
        companyId: company.id,
        mobile,
        name: farmerName,
        villageId: selectedVillageId,
        totalAcres:
          parsedAcres !== null && !Number.isNaN(parsedAcres) ? parsedAcres : null,
        kh26Pkts: parsedKh26,
        kh27PlannedPkts: parsedKh27,
      });

      const mergedResponses: Record<string, Json | undefined> = {
        ...extractCustomResponseMap(previousActivity.custom_responses_json),
        ...customValues,
        kh26_pkts: parsedKh26,
        kh27_planned_pkts: parsedKh27,
        user_status: finalUserStatus,
        is_lg_user: finalIsUserFarmer,
        ...(cropPacketsClean.length > 0 ? { crop_packets: cropPacketsClean } : {}),
        ...(activeFarmerSegment ? { farmer_segment: activeFarmerSegment } : {}),
      };

      const dynamicHybrid =
        typeof customValues.hybrid_name === "string"
          ? customValues.hybrid_name
          : null;

      await updatePreviousFarmerActivity(previousActivity.id, {
        villageId: selectedVillageId,
        hybridName: dynamicHybrid,
        farmerId: updatedFarmer.id,
        customResponsesJson: mergedResponses as Json,
      });

      upsertCachedFarmer(company.id, employee.id, updatedFarmer);
      onSurveySubmitted();
      onToast({
        kind: "saved",
        gpsVerified: Boolean(previousActivity.gps_verified),
        distanceKm: null,
        gpsReason: "",
      });
      resetSubjectFields();
    } catch (err) {
      setSubmitError(
        `${t(lang, "submitError")} ${
          err instanceof Error ? err.message : "Unexpected error"
        }`
      );
    } finally {
      setSubmitPhase("idle");
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    if (mode === "farmer" || mode === "retailer") {
      const mobileCheck = validateFieldMobile(mobile);
      if (!mobileCheck.valid) {
        setSubmitError(t(lang, mobileCheck.errorKey));
        return;
      }
      if (scanState === "idle") {
        setSubmitError(t(lang, "scanRequiredErr"));
        return;
      }
    }

    if (!selectedVillageId) {
      setSubmitError(t(lang, "villageRequired"));
      return;
    }

    if (mode === "farmer" && farmerName.trim().length < 2) {
      setSubmitError(t(lang, "farmerNameErr"));
      return;
    }

    if (mode === "retailer") {
      if (!retailerSubType) {
        setSubmitError(t(lang, "retailerSubTypeRequiredErr"));
        return;
      }
      if (firmName.trim().length < 2) {
        setSubmitError(t(lang, "firmNameErr"));
        return;
      }
    }

    if (isGroupCampaign) {
      if (!meetingType.trim()) {
        setSubmitError(t(lang, "meetingTypeRequiredErr"));
        return;
      }
      if (mode === "posa") {
        const hostCheck = validateFieldMobile(hostFarmerMobile);
        if (hostFarmerName.trim().length < 2 || !hostCheck.valid) {
          setSubmitError(t(lang, "hostFarmerRequiredErr"));
          return;
        }
      }
      if (!groupHybrid.trim()) {
        setSubmitError(t(lang, "hybridRequiredErr"));
        return;
      }
      if (groupMobiles.length === 0) {
        setSubmitError(t(lang, "groupMobileRequiredErr"));
        return;
      }
    }

    // Validate required dynamic custom fields
    for (const field of formFields) {
      if (!field.is_required) continue;
      const val = customValues[field.field_key];
      const empty =
        val === undefined ||
        val === null ||
        val === "" ||
        (Array.isArray(val) && val.length === 0);
      if (empty) {
        setSubmitError(
          `${t(lang, "requiredFieldErr")} ${getFieldLabel(field, lang)}`
        );
        return;
      }
    }

    // 0) Single-Device Lock Check before submitting online
    if (isOnline) {
      setSubmitPhase("saving");
      const lockCheck = await verifyActiveDeviceLock();
      if (!lockCheck.valid) {
        setSubmitPhase("idle");
        onDeviceLockReset?.();
        return;
      }
    }

    // 1) One-shot GPS verification
    setSubmitPhase("gps");
    const gps = await captureAndVerifyGps(
      selectedVillage?.lat ?? null,
      selectedVillage?.lng ?? null
    );

    // 2) Prepare payloads
    setSubmitPhase("saving");

    const responsesPayload: Record<string, Json | undefined> = {
      ...customValues,
    };

    let farmerPayload: SaveFarmerInput | undefined;
    let retailerPayload: SaveRetailerInput | undefined;
    let subjectMobile: string | null = null;
    let subType: string | null = null;
    let finalHybridName: string | null = null;

    const dynamicHybrid =
      typeof customValues.hybrid_name === "string"
        ? customValues.hybrid_name
        : null;
    const dynamicSubType =
      typeof customValues.sub_type === "string" ? customValues.sub_type : null;

    if (mode === "farmer") {
      const parsedAcres = totalAcres.trim() === "" ? null : Number(totalAcres);
      // KH26 is now unlocked for all farmers!
      const parsedKh26 = Math.max(0, Number(kh26Pkts) || 0);
      const parsedKh27 = Math.max(0, Number(kh27PlannedPkts) || 0);
      const cropPacketsClean = demoCropPackets
        .map((c) => ({
          crop: c.crop.trim(),
          packets: Math.max(0, Math.round(Number(c.packets) || 0)),
        }))
        .filter((c) => c.crop.length > 0 && c.packets > 0);
      const finalIsUserFarmer = isLgUser || parsedKh26 > 0;
      const finalUserStatus = finalIsUserFarmer ? "User Farmer" : "New Farmer";

      farmerPayload = {
        existingId: existingFarmer?.id,
        existingUserStatus: existingFarmer?.user_status,
        isLgUser: finalIsUserFarmer,
        companyId: company.id,
        mobile,
        name: farmerName,
        villageId: selectedVillageId,
        totalAcres:
          parsedAcres !== null && !Number.isNaN(parsedAcres) ? parsedAcres : null,
        kh26Pkts: parsedKh26,
        kh27PlannedPkts: parsedKh27,
      };
      subjectMobile = mobile;
      subType = dynamicSubType;
      finalHybridName = dynamicHybrid;
      responsesPayload.kh26_pkts = parsedKh26;
      responsesPayload.kh27_planned_pkts = parsedKh27;
      responsesPayload.next_year_planned_packets = parsedKh27;
      responsesPayload.packet_size_kg = resolvedPacketSizeKg;
      responsesPayload.sown_crop_kg = roundKg(parsedKh26 * resolvedPacketSizeKg);
      responsesPayload.next_year_planned_kg = roundKg(
        parsedKh27 * resolvedPacketSizeKg
      );
      if (selectedPackProduct) {
        responsesPayload.pack_product_name = selectedPackProduct.name;
      }
      if (selectedPackLabel) {
        responsesPayload.pack_label = selectedPackLabel;
      }
      responsesPayload.user_status = finalUserStatus;
      responsesPayload.is_lg_user = finalIsUserFarmer;
      if (cropPacketsClean.length > 0) {
        responsesPayload.crop_packets = cropPacketsClean;
      }
      if (activeFarmerSegment) {
        responsesPayload.farmer_segment = activeFarmerSegment;
      }
    } else if (mode === "retailer") {
      const parsedRabi =
        retailerRabiPotential.trim() === ""
          ? null
          : Number(retailerRabiPotential);
      const parsedKharif =
        retailerKharifPotential.trim() === ""
          ? null
          : Number(retailerKharifPotential);
      const safeRabi =
        parsedRabi !== null && !Number.isNaN(parsedRabi) ? parsedRabi : null;
      const safeKharif =
        parsedKharif !== null && !Number.isNaN(parsedKharif)
          ? parsedKharif
          : null;

      retailerPayload = {
        existingId: existingRetailer?.id,
        companyId: company.id,
        mobile,
        firmName,
        place,
        villageId: selectedVillageId,
        rabiPotentialKg: safeRabi,
        kharifPotentialKg: safeKharif,
      };
      subjectMobile = mobile;
      subType = retailerSubType;
      finalHybridName = dynamicHybrid;
      const cleanRetCrops = retailerCropPotentials
        .map((c) => ({
          crop: c.crop.trim(),
          kg: Math.max(0, Number(c.kg) || 0),
        }))
        .filter((c) => c.crop.length > 0);
      if (cleanRetCrops.length > 0) {
        responsesPayload.crop_potentials = cleanRetCrops;
      }
      responsesPayload.retailer_survey_type = retailerSubType;
      if (safeRabi !== null) responsesPayload.rabi_potential_kg = safeRabi;
      if (safeKharif !== null) responsesPayload.kharif_potential_kg = safeKharif;
      if (activeRetailerSegment) {
        responsesPayload.farmer_segment = activeRetailerSegment;
      }
    } else {
      // Standalone PRESA ('PRESA RB 26') or POSA ('POSA KH 26')
      subType = meetingType.trim();
      finalHybridName = groupHybrid.trim();
      subjectMobile =
        mode === "posa"
          ? hostFarmerMobile || groupMobiles[0] || null
          : groupMobiles[0] ?? null;
      responsesPayload.campaign = groupCampaign;
      responsesPayload.meeting_type = meetingType.trim();
      responsesPayload.hybrid_demonstrated = groupHybrid.trim();
      responsesPayload.farmer_mobiles = groupMobiles;
      responsesPayload.farmer_count = groupMobiles.length;
      if (mode === "posa") {
        responsesPayload.host_farmer_name = hostFarmerName.trim();
        responsesPayload.host_farmer_mobile = hostFarmerMobile;
      }
    }

    const baseActivityPayload: InsertActivityInput = {
      companyId: company.id,
      empId: employee.id,
      villageId: selectedVillageId,
      activityType: effectiveDbActivityType,
      subType,
      hybridName: finalHybridName,
      farmerId: null,
      retailerId: null,
      subjectMobile,
      customResponsesJson: responsesPayload as Json,
      gpsLat: gps.lat,
      gpsLng: gps.lng,
      gpsVerified: gps.verified,
      activityDate: getLocalIsoDate(),
    };

    const queueOffline = () => {
      const nowIso = new Date().toISOString();
      if (farmerPayload) {
        const finalIsUser =
          Boolean(farmerPayload.isLgUser) || farmerPayload.kh26Pkts > 0;
        const prevCount = Number(existingFarmer?.survey_count ?? 0);
        upsertCachedFarmer(company.id, employee.id, {
          id: farmerPayload.existingId ?? `offline-${Date.now()}`,
          company_id: farmerPayload.companyId,
          mobile: farmerPayload.mobile,
          name: farmerPayload.name.trim(),
          village_id: farmerPayload.villageId,
          total_acres: farmerPayload.totalAcres,
          user_status: finalIsUser ? "User Farmer" : "New Farmer",
          kh26_pkts: Math.max(0, farmerPayload.kh26Pkts),
          kh27_planned_pkts: farmerPayload.kh27PlannedPkts,
          survey_count: prevCount + 1,
          last_visited_at: nowIso,
        });
      }
      if (retailerPayload) {
        const prevCount = Number(existingRetailer?.survey_count ?? 0);
        upsertCachedRetailer(company.id, employee.id, {
          id: retailerPayload.existingId ?? `offline-${Date.now()}`,
          company_id: retailerPayload.companyId,
          mobile: retailerPayload.mobile,
          firm_name: retailerPayload.firmName.trim(),
          place: retailerPayload.place.trim() || null,
          village_id: retailerPayload.villageId,
          kh27_sales_plan: existingRetailer?.kh27_sales_plan ?? null,
          survey_count: prevCount + 1,
          last_visited_at: nowIso,
        });
      }

      enqueuePendingSurvey({
        companyId: company.id,
        empId: employee.id,
        villageId: selectedVillageId,
        activityType: effectiveDbActivityType,
        farmerPayload,
        retailerPayload,
        activityPayload: baseActivityPayload,
      });

      onPendingChanged();
      onToast({
        kind: "queued",
        gpsVerified: gps.verified,
        distanceKm: gps.distanceKm,
        gpsReason: gps.reason,
      });
      resetSubjectFields();
    };

    if (!isOnline) {
      queueOffline();
      setSubmitPhase("idle");
      return;
    }

    try {
      let farmerId: string | null = null;
      let retailerId: string | null = null;

      let savedFarmerObj: Farmer | null = null;
      let savedRetailerObj: Retailer | null = null;

      if (farmerPayload) {
        const cleanExistingId = farmerPayload.existingId?.startsWith("offline-")
          ? undefined
          : farmerPayload.existingId;
        const savedFarmer = await upsertFarmerRecord({
          ...farmerPayload,
          existingId: cleanExistingId,
        });
        savedFarmerObj = savedFarmer;
        farmerId = savedFarmer.id;
      }

      if (retailerPayload) {
        const cleanExistingId = retailerPayload.existingId?.startsWith("offline-")
          ? undefined
          : retailerPayload.existingId;
        const savedRetailer = await upsertRetailerRecord({
          ...retailerPayload,
          existingId: cleanExistingId,
        });
        savedRetailerObj = savedRetailer;
        retailerId = savedRetailer.id;
      }

      const activity = await insertActivityRecord({
        ...baseActivityPayload,
        farmerId,
        retailerId,
      });

      // Immediately update local cache with incremented survey_count & last_visited_at
      const nowIso = new Date().toISOString();
      if (savedFarmerObj) {
        const baseCount = Number(
          savedFarmerObj.survey_count ?? existingFarmer?.survey_count ?? 0
        );
        upsertCachedFarmer(company.id, employee.id, {
          ...savedFarmerObj,
          survey_count: baseCount + 1,
          last_visited_at: nowIso,
        });
      }
      if (savedRetailerObj) {
        const baseCount = Number(
          savedRetailerObj.survey_count ?? existingRetailer?.survey_count ?? 0
        );
        upsertCachedRetailer(company.id, employee.id, {
          ...savedRetailerObj,
          survey_count: baseCount + 1,
          last_visited_at: nowIso,
        });
      }

      let refreshedPoints = currentPoints;
      try {
        refreshedPoints = await fetchEmployeeTotalPoints(employee.id);
      } catch {
        if ((activity.point_awarded ?? 0) > 0) {
          refreshedPoints = currentPoints + Number(activity.point_awarded);
        }
      }

      const pointsAwarded = Number(activity.point_awarded ?? 0);
      const increased = refreshedPoints > currentPoints || pointsAwarded > 0;
      onPointsUpdated(refreshedPoints, increased);
      onSurveySubmitted();

      if (increased) {
        onToast({
          kind: "point",
          gpsVerified: gps.verified,
          distanceKm: gps.distanceKm,
          gpsReason: gps.reason,
        });
      } else if (mode === "farmer" || mode === "retailer") {
        onToast({
          kind: "duplicate",
          gpsVerified: gps.verified,
          distanceKm: gps.distanceKm,
          gpsReason: gps.reason,
        });
      } else {
        onToast({
          kind: "saved",
          gpsVerified: gps.verified,
          distanceKm: gps.distanceKm,
          gpsReason: gps.reason,
        });
      }

      resetSubjectFields();
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        queueOffline();
      } else {
        setSubmitError(
          `${t(lang, "submitError")} ${
            err instanceof Error ? err.message : "Unknown error"
          }`
        );
      }
    } finally {
      setSubmitPhase("idle");
    }
  }

  const parsedKh26 = Math.max(0, Number(kh26Pkts) || 0);
  const computedUserFarmer = isLgUser || parsedKh26 > 0;
  const submitting = submitPhase !== "idle";

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5 pb-6">
      {/* STEP 1: Activity Type (4 clean 2x2 cards) + Mobile Scan */}
      <section className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
        <p className="text-[11px] font-extrabold uppercase tracking-wide text-emerald-800">
          {mode === "farmer" ? t(lang, "step1Heading") : t(lang, "activityType")}
        </p>

        <div className="grid grid-cols-2 gap-2">
          {ACTIVITY_TYPES.map((item) => {
            const Icon = ACTIVITY_ICONS[item.value];
            const selected = activityType === item.value;
            const isFullWidth = item.value === "Demo / Commercial Hybrid Visit";
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => handleActivityChange(item.value)}
                className={`flex min-h-[52px] rounded-xl border p-2.5 text-left transition active:scale-[0.98] ${
                  isFullWidth
                    ? "col-span-2 flex-row items-center gap-2.5"
                    : "flex-col items-start justify-center gap-1"
                } ${
                  selected
                    ? item.mode === "posa"
                      ? "border-amber-600 bg-amber-500 text-emerald-950 shadow-sm"
                      : "border-emerald-700 bg-emerald-700 text-white shadow-sm"
                    : "border-slate-200 bg-slate-50/70 text-slate-800 hover:border-emerald-400"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    selected
                      ? item.mode === "posa"
                        ? "text-emerald-950"
                        : "text-amber-300"
                      : item.mode === "posa"
                        ? "text-amber-600"
                        : "text-emerald-700"
                  }`}
                />
                <span className="text-[12px] font-bold leading-tight">
                  {t(lang, item.shortKey)}
                </span>
              </button>
            );
          })}
        </div>

        {(mode === "farmer" || mode === "retailer") && (
          <div className="space-y-1.5 border-t border-slate-100 pt-3">
            <MobileScanCard
              mode={mode}
              mobile={mobile}
              scanState={scanState}
              scanning={scanning}
              error={scanError}
              surveyCount={
                mode === "farmer"
                  ? existingFarmer?.survey_count ?? 0
                  : existingRetailer?.survey_count ?? 0
              }
              lastVisitedAt={
                mode === "farmer"
                  ? existingFarmer?.last_visited_at ?? null
                  : existingRetailer?.last_visited_at ?? null
              }
              lang={lang}
              onChangeMobile={handleMobileInputChange}
              onScan={() => void handleScan()}
              onClear={resetSubjectFields}
            />
            {scanFromCache && scanState !== "idle" && (
              <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                {t(lang, "cachedScanBadge")}
              </span>
            )}

            {/* Previous Activity Record Summary Card (cross-check older farmer data) */}
            {mode === "farmer" &&
              existingFarmer &&
              previousActivity &&
              (() => {
                const prevEntries = Object.entries(previousCustomValues ?? {});
                const labelByKey = new Map<string, string>();
                for (const f of rawFormFields) {
                  labelByKey.set(f.field_key, getFieldLabel(f, lang));
                }
                const lastDate =
                  previousActivity.activity_date ||
                  existingFarmer.last_visited_at;
                return (
                  <div className="mt-2 space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-xs text-indigo-950">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-extrabold text-indigo-900">
                        <History className="h-3.5 w-3.5 text-indigo-700" />
                        {t(lang, "prevRecordHeading")}
                      </span>
                      {lastDate && (
                        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-800 ring-1 ring-indigo-200">
                          {t(lang, "prevLastVisitedPrefix")}: {formatDate(lastDate)}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 text-center">
                      <div className="rounded-lg bg-white px-2 py-1.5 ring-1 ring-indigo-100">
                        <p className="truncate text-[9px] font-semibold text-slate-500">
                          {t(lang, "totalAcres")}
                        </p>
                        <p className="font-extrabold text-slate-900">
                          {existingFarmer.total_acres ?? 0} ac
                        </p>
                      </div>
                      <div className="rounded-lg bg-white px-2 py-1.5 ring-1 ring-indigo-100">
                        <p className="truncate text-[9px] font-semibold text-slate-500">
                          {t(lang, "kh26Pkts")}
                        </p>
                        <p className="font-extrabold text-slate-900">
                          {existingFarmer.kh26_pkts ?? 0}
                        </p>
                      </div>
                    </div>

                    {prevEntries.length > 0 && (
                      <ul className="space-y-1 border-t border-indigo-200/70 pt-2 text-[11px]">
                        {prevEntries.slice(0, 8).map(([key, val]) => (
                          <li
                            key={key}
                            className="flex items-start justify-between gap-2"
                          >
                            <span className="truncate text-indigo-800">
                              {labelByKey.get(key) ?? key.replace(/_/g, " ")}
                            </span>
                            <strong className="shrink-0 text-right text-slate-900">
                              {typeof val === "boolean"
                                ? val
                                  ? t(lang, "yes")
                                  : t(lang, "no")
                                : Array.isArray(val)
                                  ? val.join(", ")
                                  : String(val)}
                            </strong>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })()}
            {/* Previous Activity Summary Card for Repeat Retailer Visits (2nd+ visit) */}
            {mode === "retailer" &&
              existingRetailer &&
              (previousRetailerActivity ||
                Number(existingRetailer.survey_count ?? 0) > 0) &&
              (() => {
                const prevEntries = Object.entries(
                  previousRetailerCustomValues ?? {}
                );
                const labelByKey = new Map<string, string>();
                for (const f of rawFormFields) {
                  labelByKey.set(f.field_key, getFieldLabel(f, lang));
                }
                const lastDate =
                  previousRetailerActivity?.activity_date ||
                  existingRetailer.last_visited_at;
                return (
                  <div className="mt-2 space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-xs text-indigo-950">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1.5 font-extrabold text-indigo-900">
                        <History className="h-3.5 w-3.5 text-indigo-700" />
                        {t(lang, "prevRetailerHeading")}
                      </span>
                      {lastDate && (
                        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-800 ring-1 ring-indigo-200">
                          {t(lang, "prevLastVisitedPrefix")}: {formatDate(lastDate)}
                        </span>
                      )}
                    </div>

                    {(previousRetailerEmpName ||
                      previousRetailerActivity?.sub_type) && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        {previousRetailerEmpName && (
                          <span className="rounded-md bg-white px-2 py-0.5 font-semibold text-slate-700 ring-1 ring-indigo-100">
                            {t(lang, "prevVisitedByPrefix")}:{" "}
                            <strong className="text-slate-900">
                              {previousRetailerEmpName}
                            </strong>
                          </span>
                        )}
                        {previousRetailerActivity?.sub_type && (
                          <span className="rounded-md bg-purple-100 px-2 py-0.5 font-bold text-purple-900">
                            {previousRetailerActivity.sub_type}
                          </span>
                        )}
                      </div>
                    )}

                    {(existingRetailer.rabi_potential_kg !== null &&
                      existingRetailer.rabi_potential_kg !== undefined) ||
                    (existingRetailer.kharif_potential_kg !== null &&
                      existingRetailer.kharif_potential_kg !== undefined) ? (
                      <div className="grid grid-cols-2 gap-1.5 text-center">
                        <div className="rounded-lg bg-white px-2 py-1.5 ring-1 ring-indigo-100">
                          <p className="truncate text-[9px] font-semibold text-slate-500">
                            {t(lang, "rabiPotentialShort")}
                          </p>
                          <p className="font-extrabold text-slate-900">
                            {existingRetailer.rabi_potential_kg ?? 0} kg
                          </p>
                        </div>
                        <div className="rounded-lg bg-white px-2 py-1.5 ring-1 ring-indigo-100">
                          <p className="truncate text-[9px] font-semibold text-slate-500">
                            {t(lang, "kharifPotentialShort")}
                          </p>
                          <p className="font-extrabold text-emerald-800">
                            {existingRetailer.kharif_potential_kg ?? 0} kg
                          </p>
                        </div>
                      </div>
                    ) : null}

                    {prevEntries.length > 0 ? (
                      <ul className="space-y-1 border-t border-indigo-200/70 pt-2 text-[11px]">
                        {prevEntries.slice(0, 8).map(([key, val]) => (
                          <li
                            key={key}
                            className="flex items-start justify-between gap-2"
                          >
                            <span className="truncate text-indigo-800">
                              {labelByKey.get(key) ?? key.replace(/_/g, " ")}
                            </span>
                            <strong className="shrink-0 text-right text-slate-900">
                              {typeof val === "boolean"
                                ? val
                                  ? t(lang, "yes")
                                  : t(lang, "no")
                                : Array.isArray(val)
                                  ? val.join(", ")
                                  : String(val)}
                            </strong>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[11px] font-medium text-indigo-800">
                        {t(lang, "prevHistoricalOnlyNote")} (
                        {existingRetailer.survey_count ?? 0})
                      </p>
                    )}
                  </div>
                );
              })()}
          </div>
        )}
      </section>

      {/* STEP 2 (Farmer/Demo): Explicit LG Product User Selection */}
      {mode === "farmer" && scanState !== "idle" && (
        <section className="space-y-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3.5 shadow-xs">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-emerald-900">
            {t(lang, "step2Heading")}
          </p>
          <div>
            <p className="text-xs font-bold leading-snug text-slate-900">
              {t(lang, "lgUserQuestion")} *
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600">
              {t(lang, "lgUserQuestionSub")}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setIsLgUser(true)}
              className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                isLgUser
                  ? "border-emerald-700 bg-emerald-700 text-white shadow-xs"
                  : "border-slate-300 bg-white text-slate-700 hover:border-emerald-400"
              }`}
            >
              {t(lang, "lgUserYes")}
            </button>
            <button
              type="button"
              onClick={() => setIsLgUser(false)}
              className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                !isLgUser
                  ? "border-amber-500 bg-amber-400 text-emerald-950 shadow-xs"
                  : "border-slate-300 bg-white text-slate-700 hover:border-amber-400"
              }`}
            >
              {t(lang, "lgUserNo")}
            </button>
          </div>
        </section>
      )}

      {/* STEP 3 (Farmer/Demo) / Village Selector for other modes */}
      {(mode !== "farmer" || scanState !== "idle") && (
        <div className="space-y-1.5">
          {mode === "farmer" && (
            <p className="px-1 text-[11px] font-extrabold uppercase tracking-wide text-emerald-800">
              {t(lang, "step3Heading")}
            </p>
          )}
          <VillageBeatSelector
            villages={activeVillages}
            selectedVillageId={selectedVillageId}
            loading={villagesLoading}
            lang={lang}
            autoFilledHint={autoFilledVillageHint}
            onSelectVillage={(id) => {
              onSelectVillage(id);
              setAutoFilledVillageHint(false);
              setSubmitError(null);
            }}
            onOpenAddVillage={
              onOpenAddVillage
                ? () => onOpenAddVillage(activeVillageScope)
                : undefined
            }
          />
        </div>
      )}

      {/* STEP 4: Standalone PRESA/POSA / Farmer Profile & Packets / Retailer Details */}
      {isGroupCampaign ? (
        <section className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
          <GroupMeetingCard
            campaign={groupCampaign}
            meetingType={meetingType}
            hybridDemonstrated={groupHybrid}
            hostFarmerName={hostFarmerName}
            hostFarmerMobile={hostFarmerMobile}
            farmerMobiles={groupMobiles}
            lang={lang}
            onChangeMeetingType={(v) => {
              setMeetingType(v);
              setSubmitError(null);
            }}
            onChangeHybrid={(v) => {
              setGroupHybrid(v);
              setSubmitError(null);
            }}
            onChangeHostName={(v) => {
              setHostFarmerName(v);
              setSubmitError(null);
            }}
            onChangeHostMobile={(v) => {
              setHostFarmerMobile(v);
              setSubmitError(null);
            }}
            onChangeMobiles={(m) => {
              setGroupMobiles(m);
              setSubmitError(null);
            }}
          />
        </section>
      ) : mode === "farmer" && scanState !== "idle" ? (
        <section className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-emerald-800">
              {t(lang, "step4Heading")}
            </p>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                computedUserFarmer
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-sky-100 text-sky-900"
              }`}
            >
              {computedUserFarmer
                ? t(lang, "userFarmerTag")
                : t(lang, "nonLgFarmerBadge")}
            </span>
          </div>

          <div>
            <label
              htmlFor="farmer-name"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              {t(lang, "farmerName")} *
            </label>
            <input
              id="farmer-name"
              type="text"
              value={farmerName}
              onChange={(e) => setFarmerName(e.target.value)}
              placeholder={t(lang, "farmerNamePlaceholder")}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          {/* Product / Pack Size (kg) helper for live KG conversion */}
          <div className="grid grid-cols-1 gap-2 rounded-xl border border-sky-100 bg-sky-50/55 p-2.5 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-sky-900">
                {lang === "hi" ? "उत्पाद (वैकल्पिक)" : "Product (optional)"}
              </label>
              <select
                value={selectedPackProductId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedPackProductId(id);
                  const prod = packProducts.find((p) => p.id === id);
                  if (prod) {
                    const variants = normalizePackingSizes(
                      prod.packing_sizes,
                      prod.packing_types
                    );
                    const first = variants[0];
                    setSelectedPackLabel(first?.label ?? "");
                    setPacketSizeKg(String(first?.size_kg ?? 1));
                  } else {
                    setSelectedPackLabel("");
                  }
                }}
                className="min-h-[38px] w-full rounded-lg border border-sky-200 bg-white px-2 text-xs font-semibold text-slate-900 outline-none focus:border-emerald-600"
              >
                <option value="">
                  {lang === "hi" ? "कस्टम पैक साइज" : "Custom / Manual pack size"}
                </option>
                {packProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.crop_name})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-sky-900">
                {lang === "hi" ? "पैकिंग प्रकार" : "Packing Variant"}
              </label>
              <select
                disabled={!selectedPackProduct}
                value={selectedPackLabel}
                onChange={(e) => {
                  const lbl = e.target.value;
                  setSelectedPackLabel(lbl);
                  if (selectedPackProduct && lbl) {
                    setPacketSizeKg(
                      String(getPackingSizeKg(selectedPackProduct, lbl))
                    );
                  }
                }}
                className="min-h-[38px] w-full rounded-lg border border-sky-200 bg-white px-2 text-xs font-semibold text-slate-900 outline-none focus:border-emerald-600 disabled:bg-slate-100 disabled:text-slate-400"
              >
                <option value="">
                  {selectedPackProduct
                    ? lang === "hi"
                      ? "पैकिंग चुनें..."
                      : "Select packing..."
                    : lang === "hi"
                      ? "पहले उत्पाद चुनें"
                      : "Select product first"}
                </option>
                {(selectedPackProduct
                  ? normalizePackingSizes(
                      selectedPackProduct.packing_sizes,
                      selectedPackProduct.packing_types
                    )
                  : []
                ).map((ps) => (
                  <option key={`${ps.label}-${ps.size_kg}`} value={ps.label}>
                    {ps.label} ({ps.size_kg} kg)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-sky-900">
                {lang === "hi" ? "पैकेट साइज (kg)" : "Packet Size (kg)"}
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="0.001"
                  step="0.001"
                  inputMode="decimal"
                  value={packetSizeKg}
                  onKeyDown={blockNegativeKeyDown}
                  onChange={(e) =>
                    setPacketSizeKg(clampNonNegativeString(e.target.value))
                  }
                  onBlur={() => {
                    const n = Number(packetSizeKg);
                    if (!Number.isFinite(n) || n <= 0) setPacketSizeKg("1");
                  }}
                  className="min-h-[38px] w-full rounded-lg border border-sky-200 bg-white pl-2.5 pr-8 text-xs font-bold tabular-nums text-slate-900 outline-none focus:border-emerald-600"
                />
                <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400">
                  kg
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="farmer-acres"
                className="mb-1 block truncate text-[11px] font-semibold text-slate-700"
              >
                {t(lang, "totalAcres")}
              </label>
              <input
                id="farmer-acres"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.1"
                value={totalAcres}
                onKeyDown={blockNegativeKeyDown}
                onChange={(e) =>
                  setTotalAcres(clampNonNegativeString(e.target.value))
                }
                onBlur={() =>
                  setTotalAcres(clampNonNegativeString(totalAcres))
                }
                placeholder="0"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            {/* Sown Crop Packets */}
            <div>
              <label
                htmlFor="farmer-kh26"
                className="mb-1 block truncate text-[11px] font-semibold text-slate-700"
              >
                {lang === "hi" ? "बोए गए फसल पैकेट" : "Sown Crop Packets"}
              </label>
              <input
                id="farmer-kh26"
                type="number"
                inputMode="numeric"
                min={0}
                step="1"
                value={kh26Pkts}
                onKeyDown={blockNegativeKeyDown}
                onChange={(e) =>
                  setKh26Pkts(clampNonNegativeString(e.target.value))
                }
                onBlur={() => setKh26Pkts(clampNonNegativeString(kh26Pkts))}
                className={`min-h-[44px] w-full rounded-xl border px-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 ${
                  scanState === "found"
                    ? "border-emerald-200 bg-emerald-50/60"
                    : "border-slate-300 bg-white"
                }`}
              />
              <span className="mt-1 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold tabular-nums text-slate-700">
                = {formatKg(roundKg((Number(kh26Pkts) || 0) * resolvedPacketSizeKg))}
              </span>
            </div>

            {/* Next Year Planned Packets (default 0, non-negative integer) */}
            <div>
              <label
                htmlFor="farmer-next-year-planned"
                className="mb-1 block truncate text-[11px] font-semibold text-emerald-800"
              >
                {lang === "hi"
                  ? "अगले वर्ष संभावित पैकेट"
                  : "Next Year Planned Packets"}
              </label>
              <input
                id="farmer-next-year-planned"
                type="number"
                inputMode="numeric"
                min={0}
                step="1"
                value={kh27PlannedPkts}
                onKeyDown={blockNegativeKeyDown}
                onChange={(e) =>
                  setKh27PlannedPkts(clampNonNegativeString(e.target.value))
                }
                onBlur={() =>
                  setKh27PlannedPkts(
                    clampNonNegativeString(kh27PlannedPkts) || "0"
                  )
                }
                placeholder="0"
                className="min-h-[44px] w-full rounded-xl border border-emerald-300 bg-emerald-50/40 px-2.5 text-sm font-semibold text-emerald-950 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
              />
              <span className="mt-1 inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold tabular-nums text-emerald-800 ring-1 ring-emerald-200">
                = {formatKg(roundKg((Number(kh27PlannedPkts) || 0) * resolvedPacketSizeKg))}
              </span>
            </div>
          </div>

          {/* Individual Crop Packets + Add Other Crop Repeater (Item #10) */}
          <div className="space-y-2 border-t border-slate-100 pt-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-700">
                {lang === "hi"
                  ? "फसल-वार पैकेट विवरण"
                  : "Individual Crop Packets"}
              </span>
              <button
                type="button"
                onClick={() =>
                  setDemoCropPackets((prev) => [
                    ...prev,
                    {
                      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      crop: "",
                      packets: "",
                    },
                  ])
                }
                className="rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100"
              >
                + {lang === "hi" ? "अन्य फसल जोड़ें" : "Add Other Crop"}
              </button>
            </div>
            {demoCropPackets.map((row) => (
              <div key={row.id} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={row.crop}
                  onChange={(e) =>
                    setDemoCropPackets((prev) =>
                      prev.map((r) =>
                        r.id === row.id ? { ...r, crop: e.target.value } : r
                      )
                    )
                  }
                  placeholder={lang === "hi" ? "फसल नाम" : "Crop (e.g. Corn)"}
                  className="min-h-[38px] min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs outline-none focus:border-emerald-600"
                />
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step="1"
                  value={row.packets}
                  onKeyDown={blockNegativeKeyDown}
                  onChange={(e) =>
                    setDemoCropPackets((prev) =>
                      prev.map((r) =>
                        r.id === row.id
                          ? { ...r, packets: clampNonNegativeString(e.target.value) }
                          : r
                      )
                    )
                  }
                  placeholder={lang === "hi" ? "पैकेट" : "Pkts"}
                  className="min-h-[38px] w-20 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold outline-none focus:border-emerald-600"
                />
                {demoCropPackets.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDemoCropPackets((prev) =>
                        prev.filter((r) => r.id !== row.id)
                      )
                    }
                    aria-label="Remove crop"
                    className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-2 text-[10px] font-bold text-rose-700"
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      ) : mode === "retailer" && scanState !== "idle" ? (
        <section className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
          {/* Required 2 Retailer Activity Types (POG | Sales Plan) with Tap Pill Glide */}
          <div>
            <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-emerald-800">
              {t(lang, "retailerSurveyTypeLabel")} *
            </span>
            <div className="relative grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-100 p-1">
              {(() => {
                const idx = RETAILER_SURVEY_SUBTYPES.findIndex(
                  (st) => st.value === retailerSubType
                );
                if (idx < 0) return null;
                return (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-1 left-1 top-1 w-[calc(50%-4px)] rounded-lg bg-emerald-700 shadow-xs transition-transform duration-[250ms] ease-out will-change-transform"
                    style={{
                      transform: `translate3d(${idx * 100}%, 0, 0)`,
                    }}
                  />
                );
              })()}
              {RETAILER_SURVEY_SUBTYPES.map((st) => {
                const selected = retailerSubType === st.value;
                return (
                  <button
                    key={st.value}
                    type="button"
                    onClick={() => {
                      setRetailerSubType(st.value);
                      setCustomValues({});
                      setSubmitError(null);
                    }}
                    className={`relative z-10 min-h-[44px] rounded-lg px-3 py-2 text-center text-xs font-bold transition-colors duration-200 ${
                      selected
                        ? "text-white"
                        : "text-slate-700 hover:text-slate-900"
                    }`}
                  >
                    {lang === "hi" ? st.labelHi : st.labelEn}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3">
            <label
              htmlFor="retailer-firm"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              {t(lang, "firmName")} *
            </label>
            <input
              id="retailer-firm"
              type="text"
              value={firmName}
              onChange={(e) => setFirmName(e.target.value)}
              placeholder={t(lang, "firmNamePlaceholder")}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          <div>
            <label
              htmlFor="retailer-place"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              {t(lang, "place")}
            </label>
            <input
              id="retailer-place"
              type="text"
              value={place}
              onChange={(e) => setPlace(e.target.value)}
              placeholder={t(lang, "placePlaceholder")}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          {/* Dynamic Custom Individual Crop Potential List (Item #8) */}
          <div className="space-y-2 rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-emerald-950">
                {lang === "hi"
                  ? "फसल-वार रिटेलर क्षमता (किलो में)"
                  : "Retailer Crop Potential (in kg)"}
              </span>
              <button
                type="button"
                onClick={() =>
                  setRetailerCropPotentials((prev) => [
                    ...prev,
                    {
                      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      crop: "",
                      kg: "",
                    },
                  ])
                }
                className="rounded-lg bg-emerald-700 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-800"
              >
                + {lang === "hi" ? "फसल जोड़ें" : "Add Crop"}
              </button>
            </div>
            {retailerCropPotentials.length === 0 ? (
              <p className="text-[11px] text-slate-500">
                {lang === "hi"
                  ? "व्यक्तिगत फसल क्षमता जोड़ने के लिए '+ फसल जोड़ें' दबाएं।"
                  : "Tap '+ Add Crop' to add individual crop potentials."}
              </p>
            ) : (
              <div className="space-y-1.5">
                {retailerCropPotentials.map((row) => (
                  <div key={row.id} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={row.crop}
                      onChange={(e) =>
                        setRetailerCropPotentials((prev) =>
                          prev.map((r) =>
                            r.id === row.id ? { ...r, crop: e.target.value } : r
                          )
                        )
                      }
                      placeholder={lang === "hi" ? "फसल (उदा. मक्का)" : "Crop (e.g. Corn)"}
                      className="min-h-[38px] min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs outline-none focus:border-emerald-600"
                    />
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      value={row.kg}
                      onKeyDown={blockNegativeKeyDown}
                      onChange={(e) =>
                        setRetailerCropPotentials((prev) =>
                          prev.map((r) =>
                            r.id === row.id
                              ? { ...r, kg: clampNonNegativeString(e.target.value) }
                              : r
                          )
                        )
                      }
                      placeholder="kg"
                      className="min-h-[38px] w-20 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold outline-none focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setRetailerCropPotentials((prev) =>
                          prev.filter((r) => r.id !== row.id)
                        )
                      }
                      aria-label="Remove crop"
                      className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-2 text-[10px] font-bold text-rose-700"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : null}

      {/* Dynamic Bilingual Custom Fields */}
      {((mode === "farmer" && scanState !== "idle") ||
        (mode === "retailer" && scanState !== "idle" && retailerSubType) ||
        isGroupCampaign) && (
        <DynamicCustomFields
          fields={formFields}
          loading={fieldsLoading}
          values={customValues}
          previousValues={
            mode === "farmer"
              ? previousCustomValues
              : mode === "retailer"
                ? previousRetailerCustomValues
                : null
          }
          lang={lang}
          segmentBadge={segmentBadge}
          onChange={handleCustomFieldChange}
        />
      )}

      {/* Submit Error */}
      {submitError && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{submitError}</span>
        </div>
      )}

      {/* GPS Note + Primary Submit */}
      <div className="space-y-2 pt-0.5">
        <div className="flex items-center gap-1.5 px-1 text-[11px] text-slate-500">
          <LocateFixed className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          <span>{t(lang, "gpsNote")}</span>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-800 to-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-900/20 transition hover:from-emerald-900 hover:to-emerald-700 active:scale-[0.99] disabled:opacity-65"
        >
          {submitPhase === "gps" ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>{t(lang, "gettingGps")}</span>
            </>
          ) : submitPhase === "saving" ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>{t(lang, "savingSurvey")}</span>
            </>
          ) : (
            <>
              <Send className="h-4 w-4" />
              <span>
                {mode === "farmer" && previousActivity
                  ? t(lang, "submitNewVisitAndUpdate")
                  : t(lang, "submitBtn")}
              </span>
            </>
          )}
        </button>

        {mode === "farmer" && previousActivity && (
          <button
            type="button"
            disabled={submitting || !isOnline}
            onClick={() => void handleUpdatePreviousRecordOnly()}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-indigo-300 bg-indigo-50 px-4 py-2.5 text-xs font-extrabold text-indigo-900 transition hover:bg-indigo-100 active:scale-[0.99] disabled:opacity-55"
          >
            {submitPhase === "updating_prev" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{t(lang, "updatingPreviousRecord")}</span>
              </>
            ) : (
              <>
                <PencilLine className="h-4 w-4" />
                <span>{t(lang, "updatePreviousRecordOnly")}</span>
              </>
            )}
          </button>
        )}
      </div>
    </form>
  );
}
