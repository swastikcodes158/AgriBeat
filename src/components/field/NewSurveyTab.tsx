"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  FlaskConical,
  Loader2,
  LocateFixed,
  Send,
  Store,
  UserCheck,
  UsersRound,
} from "lucide-react";
import {
  ACTIVITY_TYPES,
  POSA_ACTIVITY_TYPE_DB,
  PRESA_ACTIVITY_TYPE_DB,
  RETAILER_KH27_PLAN_OPTIONS,
  RETAILER_SURVEY_SUBTYPES,
  getActivityMode,
  getFarmerSegmentMeta,
  resolveFarmerSegment,
  type ActivityType,
  type GroupCampaign,
} from "@/lib/fieldConstants";
import {
  fetchActiveFormFields,
  fetchEmployeeTotalPoints,
  getLocalIsoDate,
  insertActivityRecord,
  scanFarmerByMobile,
  scanRetailerByMobile,
  upsertFarmerRecord,
  upsertRetailerRecord,
  type InsertActivityInput,
  type SaveFarmerInput,
  type SaveRetailerInput,
} from "@/lib/fieldApi";
import { captureAndVerifyGps } from "@/lib/geo";
import { t, type Lang } from "@/lib/i18n";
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
import type {
  Company,
  Employee,
  Farmer,
  FormField,
  Json,
  Retailer,
  VillageBeat,
} from "@/types/database";

const ACTIVITY_ICONS = {
  "One to One Farmer Visit": UserCheck,
  "One to One Retailer Visit": Store,
  "Demo / Commercial Hybrid Visit": FlaskConical,
  "Group Activity": UsersRound,
} as const;

interface NewSurveyTabProps {
  employee: Employee;
  company: Company;
  assignedVillages: VillageBeat[];
  allMpsrVillages: VillageBeat[];
  villagesLoading: boolean;
  selectedVillageId: string;
  showAllMpsr: boolean;
  currentPoints: number;
  isOnline: boolean;
  cachedFieldsByActivity: Record<string, FormField[]>;
  lang: Lang;
  onSelectVillage: (id: string) => void;
  onToggleAllMpsr: (showAll: boolean) => void;
  onPointsUpdated: (points: number, increased: boolean) => void;
  onPendingChanged: () => void;
  onSurveySubmitted: () => void;
  onToast: (toast: ToastPayload) => void;
}

export function NewSurveyTab({
  employee,
  company,
  assignedVillages,
  allMpsrVillages,
  villagesLoading,
  selectedVillageId,
  showAllMpsr,
  currentPoints,
  isOnline,
  cachedFieldsByActivity,
  lang,
  onSelectVillage,
  onToggleAllMpsr,
  onPointsUpdated,
  onPendingChanged,
  onSurveySubmitted,
  onToast,
}: NewSurveyTabProps) {
  const [activityType, setActivityType] = useState<ActivityType>(
    "One to One Farmer Visit"
  );
  const mode = getActivityMode(activityType);

  // Mobile scan state
  const [mobile, setMobile] = useState("");
  const [scanState, setScanState] = useState<ScanState>("idle");
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanFromCache, setScanFromCache] = useState(false);
  const [autoFilledVillageHint, setAutoFilledVillageHint] = useState(false);

  // Farmer fields + explicit LG user selection
  const [existingFarmer, setExistingFarmer] = useState<Farmer | null>(null);
  const [isExistingFarmer, setIsExistingFarmer] = useState<boolean>(false);
  const [isLgUser, setIsLgUser] = useState<boolean>(false);
  const [farmerName, setFarmerName] = useState("");
  const [totalAcres, setTotalAcres] = useState("");
  const [kh26Pkts, setKh26Pkts] = useState("0");
  const [kh27PlannedPkts, setKh27PlannedPkts] = useState("0");
  const [hybridName, setHybridName] = useState("");

  // Retailer fields + 4 Survey Sub-Types
  const [existingRetailer, setExistingRetailer] = useState<Retailer | null>(null);
  const [retailerSubType, setRetailerSubType] = useState<string>("");
  const [firmName, setFirmName] = useState("");
  const [place, setPlace] = useState("");
  const [kh27SalesPlan, setKh27SalesPlan] = useState<string>("");

  // Group Activity (PRESA / POSA) fields
  const [groupCampaign, setGroupCampaign] = useState<GroupCampaign>("PRESA");
  const [meetingType, setMeetingType] = useState("");
  const [groupHybrid, setGroupHybrid] = useState("");
  const [hostFarmerName, setHostFarmerName] = useState("");
  const [hostFarmerMobile, setHostFarmerMobile] = useState("");
  const [groupMobiles, setGroupMobiles] = useState<string[]>([]);

  // Exact DB activity_type used for form_fields lookup & insert
  const effectiveDbActivityType =
    mode === "group_activity"
      ? groupCampaign === "PRESA"
        ? PRESA_ACTIVITY_TYPE_DB
        : POSA_ACTIVITY_TYPE_DB
      : activityType;

  // Dynamic bilingual form_fields
  const fieldsCache = useRef<Record<string, FormField[]>>({});
  const [rawFormFields, setRawFormFields] = useState<FormField[]>([]);
  const [fieldsLoading, setFieldsLoading] = useState(false);
  const [customValues, setCustomValues] = useState<CustomResponseMap>({});

  // Submit state
  const [submitPhase, setSubmitPhase] = useState<"idle" | "gps" | "saving">("idle");
  const [submitError, setSubmitError] = useState<string | null>(null);

  const activeVillageList = showAllMpsr ? allMpsrVillages : assignedVillages;
  const selectedVillage = useMemo(
    () =>
      activeVillageList.find((v) => v.id === selectedVillageId) ??
      allMpsrVillages.find((v) => v.id === selectedVillageId) ??
      assignedVillages.find((v) => v.id === selectedVillageId) ??
      null,
    [activeVillageList, allMpsrVillages, assignedVillages, selectedVillageId]
  );

  // Active farmer segment (4-segment engine)
  const activeFarmerSegment = useMemo(() => {
    if (mode !== "farmer" || scanState === "idle") return null;
    return resolveFarmerSegment(isExistingFarmer, isLgUser);
  }, [isExistingFarmer, isLgUser, mode, scanState]);

  // Active retailer segment (4 retailer survey sub-types)
  const activeRetailerSegment = useMemo(() => {
    if (mode !== "retailer" || !retailerSubType) return null;
    return (
      RETAILER_SURVEY_SUBTYPES.find((item) => item.value === retailerSubType)
        ?.segment ?? null
    );
  }, [mode, retailerSubType]);

  // Filter form_fields by active farmer OR retailer segment
  const formFields = useMemo(() => {
    if (mode === "farmer") {
      if (!activeFarmerSegment) return [];
      return rawFormFields.filter((f) => {
        const seg = String(f.farmer_segment ?? "all").trim().toLowerCase();
        return !seg || seg === "all" || seg === activeFarmerSegment;
      });
    }
    if (mode === "retailer") {
      if (!activeRetailerSegment) return [];
      return rawFormFields.filter((f) => {
        const seg = String(f.farmer_segment ?? "all").trim().toLowerCase();
        return !seg || seg === "all" || seg === activeRetailerSegment;
      });
    }
    return rawFormFields;
  }, [activeFarmerSegment, activeRetailerSegment, mode, rawFormFields]);

  const segmentBadge = useMemo(() => {
    if (mode === "farmer" && activeFarmerSegment) {
      const meta = getFarmerSegmentMeta(activeFarmerSegment);
      const labelMap = {
        existing_lg_user: t(lang, "segmentExistingLg"),
        existing_non_lg: t(lang, "segmentExistingNonLg"),
        new_lg_user: t(lang, "segmentNewLg"),
        new_non_lg: t(lang, "segmentNewNonLg"),
      } as const;
      return {
        label: labelMap[activeFarmerSegment],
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
    setIsExistingFarmer(false);
    setIsLgUser(false);
    setFarmerName("");
    setTotalAcres("");
    setKh26Pkts("0");
    setKh27PlannedPkts("0");
    setHybridName("");
    setExistingRetailer(null);
    setRetailerSubType("");
    setFirmName("");
    setPlace("");
    setKh27SalesPlan("");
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
    setActivityType(nextType);
    resetSubjectFields();
  }

  function handleCampaignChange(next: GroupCampaign) {
    if (next === groupCampaign) return;
    setGroupCampaign(next);
    setMeetingType("");
    setHostFarmerName("");
    setHostFarmerMobile("");
    setCustomValues({});
    setSubmitError(null);
  }

  function handleMobileInputChange(value: string) {
    setMobile(value);
    setScanError(null);
    if (scanState !== "idle") {
      setScanState("idle");
      setScanFromCache(false);
      setExistingFarmer(null);
      setIsExistingFarmer(false);
      setIsLgUser(false);
      setExistingRetailer(null);
      setAutoFilledVillageHint(false);
    }
  }

  function applyFoundFarmer(found: Farmer) {
    const existingLg =
      String(found.user_status ?? "").trim() === "User Farmer" ||
      Number(found.kh26_pkts ?? 0) > 0;

    setExistingFarmer(found);
    setIsExistingFarmer(true);
    setIsLgUser(existingLg);
    setFarmerName(found.name ?? "");
    setTotalAcres(
      found.total_acres !== null && found.total_acres !== undefined
        ? String(found.total_acres)
        : ""
    );
    setKh26Pkts(String(found.kh26_pkts ?? 0));
    setKh27PlannedPkts(String(found.kh27_planned_pkts ?? 0));
    if (found.village_id) {
      const inAssigned = assignedVillages.some((v) => v.id === found.village_id);
      if (!inAssigned && !showAllMpsr) {
        onToggleAllMpsr(true);
      }
      onSelectVillage(found.village_id);
      setAutoFilledVillageHint(true);
    }
    setScanState("found");
  }

  function applyNewFarmerDefaults() {
    setExistingFarmer(null);
    setIsExistingFarmer(false);
    // New farmers ALWAYS default to Non-LG User
    setIsLgUser(false);
    setFarmerName("");
    setTotalAcres("");
    setKh26Pkts("0");
    setKh27PlannedPkts("0");
    setAutoFilledVillageHint(false);
    setScanState("new");
  }

  function applyFoundRetailer(found: Retailer) {
    setExistingRetailer(found);
    setFirmName(found.firm_name ?? "");
    setPlace(found.place ?? "");
    setKh27SalesPlan(found.kh27_sales_plan ? String(found.kh27_sales_plan) : "");
    if (found.village_id) {
      const inAssigned = assignedVillages.some((v) => v.id === found.village_id);
      if (!inAssigned && !showAllMpsr) {
        onToggleAllMpsr(true);
      }
      onSelectVillage(found.village_id);
      setAutoFilledVillageHint(true);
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
          const found = await scanFarmerByMobile(
            company.id,
            validation.normalized
          );
          if (found) {
            upsertCachedFarmer(company.id, employee.id, found);
            applyFoundFarmer(found);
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
            setKh27SalesPlan("");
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
            applyFoundRetailer(found);
          } else {
            setExistingRetailer(null);
            setFirmName("");
            setPlace("");
            setKh27SalesPlan("");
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

    if (mode === "group_activity") {
      if (!meetingType) {
        setSubmitError(t(lang, "meetingTypeRequiredErr"));
        return;
      }
      if (groupCampaign === "POSA") {
        const hostCheck = validateFieldMobile(hostFarmerMobile);
        if (hostFarmerName.trim().length < 2 || !hostCheck.valid) {
          setSubmitError(t(lang, "hostFarmerRequiredErr"));
          return;
        }
      }
      if (!groupHybrid) {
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
      finalHybridName =
        activityType === "Demo / Commercial Hybrid Visit"
          ? hybridName.trim() || dynamicHybrid
          : dynamicHybrid;
      responsesPayload.kh26_pkts = parsedKh26;
      responsesPayload.kh27_planned_pkts = parsedKh27;
      responsesPayload.user_status = finalUserStatus;
      responsesPayload.is_lg_user = finalIsUserFarmer;
      if (activeFarmerSegment) {
        responsesPayload.farmer_segment = activeFarmerSegment;
      }
    } else if (mode === "retailer") {
      retailerPayload = {
        existingId: existingRetailer?.id,
        companyId: company.id,
        mobile,
        firmName,
        place,
        villageId: selectedVillageId,
        kh27SalesPlan: kh27SalesPlan || null,
      };
      subjectMobile = mobile;
      subType = retailerSubType;
      finalHybridName = dynamicHybrid;
      responsesPayload.retailer_survey_type = retailerSubType;
      if (activeRetailerSegment) {
        responsesPayload.farmer_segment = activeRetailerSegment;
      }
      if (kh27SalesPlan) {
        responsesPayload.kh27_sales_plan = kh27SalesPlan;
      }
    } else {
      // Group Activity: saves as 'PRESA RB 26' or 'POSA KH 26'
      subType = meetingType;
      finalHybridName = groupHybrid;
      subjectMobile =
        groupCampaign === "POSA"
          ? hostFarmerMobile || groupMobiles[0] || null
          : groupMobiles[0] ?? null;
      responsesPayload.campaign = groupCampaign;
      responsesPayload.meeting_type = meetingType;
      responsesPayload.hybrid_demonstrated = groupHybrid;
      responsesPayload.farmer_mobiles = groupMobiles;
      responsesPayload.farmer_count = groupMobiles.length;
      if (groupCampaign === "POSA") {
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
          kh27_sales_plan: retailerPayload.kh27SalesPlan,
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
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => handleActivityChange(item.value)}
                className={`flex min-h-[56px] flex-col items-start justify-center gap-1 rounded-xl border p-2.5 text-left transition active:scale-[0.98] ${
                  selected
                    ? "border-emerald-700 bg-emerald-700 text-white shadow-sm"
                    : "border-slate-200 bg-slate-50/70 text-slate-800 hover:border-emerald-400"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    selected ? "text-amber-300" : "text-emerald-700"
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
            villages={activeVillageList}
            selectedVillageId={selectedVillageId}
            showAllMpsr={showAllMpsr}
            loading={villagesLoading}
            lang={lang}
            autoFilledHint={autoFilledVillageHint}
            onSelectVillage={(id) => {
              onSelectVillage(id);
              setAutoFilledVillageHint(false);
              setSubmitError(null);
            }}
            onToggleAllMpsr={onToggleAllMpsr}
          />
        </div>
      )}

      {/* STEP 4: Group Activity / Farmer Profile & Packets / Retailer Details */}
      {mode === "group_activity" ? (
        <section className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
          <GroupMeetingCard
            campaign={groupCampaign}
            meetingType={meetingType}
            hybridDemonstrated={groupHybrid}
            hostFarmerName={hostFarmerName}
            hostFarmerMobile={hostFarmerMobile}
            farmerMobiles={groupMobiles}
            lang={lang}
            onChangeCampaign={handleCampaignChange}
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

          <div className="grid grid-cols-3 gap-2">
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
                min="0"
                step="0.1"
                value={totalAcres}
                onChange={(e) => setTotalAcres(e.target.value)}
                placeholder="0"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            {/* KH26 Pkts — unlocked for ALL farmers */}
            <div>
              <label
                htmlFor="farmer-kh26"
                className="mb-1 block truncate text-[11px] font-semibold text-slate-700"
              >
                {t(lang, "kh26Pkts")}
              </label>
              <input
                id="farmer-kh26"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={kh26Pkts}
                onChange={(e) => setKh26Pkts(e.target.value)}
                className={`min-h-[44px] w-full rounded-xl border px-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 ${
                  scanState === "found"
                    ? "border-emerald-200 bg-emerald-50/60"
                    : "border-slate-300 bg-white"
                }`}
              />
            </div>

            <div>
              <label
                htmlFor="farmer-kh27"
                className="mb-1 block truncate text-[11px] font-bold text-emerald-800"
              >
                {t(lang, "kh27PlannedPkts")}
              </label>
              <input
                id="farmer-kh27"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={kh27PlannedPkts}
                onChange={(e) => setKh27PlannedPkts(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border-2 border-emerald-500 bg-emerald-50/30 px-2.5 text-sm font-bold text-emerald-950 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>
          </div>

          {activityType === "Demo / Commercial Hybrid Visit" && (
            <div>
              <label
                htmlFor="demo-hybrid"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                {t(lang, "hybridName")}
              </label>
              <input
                id="demo-hybrid"
                type="text"
                value={hybridName}
                onChange={(e) => setHybridName(e.target.value)}
                placeholder={t(lang, "hybridPlaceholder")}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>
          )}
        </section>
      ) : mode === "retailer" && scanState !== "idle" ? (
        <section className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
          {/* Required 4 Retailer Survey Sub-Types with Tap Pill Glide */}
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
                const col = idx % 2;
                const row = Math.floor(idx / 2);
                return (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-1 top-1 h-[calc(50%-4px)] w-[calc(50%-4px)] rounded-lg bg-emerald-700 shadow-xs transition-transform duration-[250ms] ease-out will-change-transform"
                    style={{
                      transform: `translate3d(${col * 100}%, ${row * 100}%, 0)`,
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

          <div>
            <span className="mb-1.5 block text-xs font-bold text-emerald-800">
              {t(lang, "kh27SalesPlan")}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {RETAILER_KH27_PLAN_OPTIONS.map((plan) => {
                const selected = kh27SalesPlan === plan;
                return (
                  <button
                    key={plan}
                    type="button"
                    onClick={() => setKh27SalesPlan(plan)}
                    className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                      selected
                        ? "border-emerald-700 bg-emerald-700 text-white shadow-xs"
                        : "border-slate-300 bg-white text-slate-700 hover:border-emerald-400"
                    }`}
                  >
                    {plan}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      ) : null}

      {/* Dynamic Bilingual Custom Fields */}
      {((mode === "farmer" && scanState !== "idle") ||
        (mode === "retailer" && scanState !== "idle" && retailerSubType) ||
        mode === "group_activity") && (
        <DynamicCustomFields
          fields={formFields}
          loading={fieldsLoading}
          values={customValues}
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
          className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-800 to-emerald-600 px-4 py-3 text-base font-bold text-white shadow-lg shadow-emerald-900/20 transition hover:from-emerald-900 hover:to-emerald-700 active:scale-[0.99] disabled:opacity-65"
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
              <span>{t(lang, "submitBtn")}</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
