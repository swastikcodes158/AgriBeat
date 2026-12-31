"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Info } from "lucide-react";
import { clearServerSessionCookie, clearSession } from "@/lib/auth";
import { setDeviceResetNotice } from "@/lib/deviceLock";
import { AuthGuard } from "@/components/AuthGuard";
import { ConsentOnboardingModal } from "@/components/ConsentOnboardingModal";
import { EditNameModal } from "@/components/EditNameModal";
import { PasswordModal } from "@/components/PasswordModal";
import { RealNamePromptBanner } from "@/components/RealNamePromptBanner";
import { shouldPromptForRealName } from "@/lib/profileName";
import { AddVillageModal } from "@/components/field/AddVillageModal";
import { BottomNav, type FieldTab } from "@/components/field/BottomNav";
import { DashboardTab } from "@/components/field/DashboardTab";
import { ExitConfirmModal } from "@/components/field/ExitConfirmModal";
import { FieldHeader } from "@/components/field/FieldHeader";
import { FieldTargetCard } from "@/components/field/FieldTargetCard";
import { KpiDrilldownModal } from "@/components/field/KpiDrilldownModal";
import { LeaderboardTab } from "@/components/field/LeaderboardTab";
import { MyBeatTab } from "@/components/field/MyBeatTab";
import { MyReadingsModal } from "@/components/field/MyReadingsModal";
import { NewSurveyTab } from "@/components/field/NewSurveyTab";
import { OdometerWidget } from "@/components/field/OdometerWidget";
import { OfflineSyncBanner } from "@/components/field/OfflineSyncBanner";
import { ProductComplaintModal } from "@/components/field/ProductComplaintModal";
import { SalesOrdersTab } from "@/components/field/SalesOrdersTab";
import { PageTransition } from "@/components/ui/PageTransition";
import { SurveyConfirmOverlay } from "@/components/field/SurveyConfirmOverlay";
import {
  SurveyToast,
  type ToastPayload,
} from "@/components/field/SurveyToast";
import {
  fetchAllActiveFormFields,
  fetchAllFarmersForCache,
  fetchAllRetailersForCache,
  fetchFieldVillages,
  normalizeVillageScope,
  type DrilldownCategory,
} from "@/lib/fieldApi";
import { LANG_STORAGE_KEY } from "@/lib/fieldConstants";
import type { Lang } from "@/lib/i18n";
import {
  resetScrollPosition,
  useScrollPreservation,
} from "@/hooks/useScrollPreservation";
import {
  clearAuthSnapshot,
  loadCachedDirectory,
  saveCachedDirectory,
} from "@/lib/offlineCache";
import { normalizeFarmerRow, normalizeRetailerRow } from "@/lib/rowNormalizers";
import {
  flushPendingQueue,
  getTotalPendingCountForEmployee,
} from "@/lib/syncQueue";
import type { Company, Employee, FormField, VillageBeat } from "@/types/database";

function FieldAppContent({
  employee,
  company,
  rpcWarning,
  onLogout,
}: {
  employee: Employee;
  company: Company;
  rpcWarning?: string;
  onLogout: () => void;
}) {
  const router = useRouter();
  const [localEmployee, setLocalEmployee] = useState<Employee>(employee);
  const [showEditNameModal, setShowEditNameModal] = useState(false);
  const [namePromptDismissed, setNamePromptDismissed] = useState(false);
  const [lang, setLang] = useState<Lang>("en");
  const [activeTab, setActiveTab] = useState<FieldTab>("dashboard");
  const [dashboardRefreshToken, setDashboardRefreshToken] = useState(0);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showAddVillageModal, setShowAddVillageModal] = useState(false);
  const [addVillageScope, setAddVillageScope] = useState<"farmer" | "retailer">(
    "farmer"
  );
  const [pendingRetailerPotentials, setPendingRetailerPotentials] = useState<{
    rabiKg: number;
    kharifKg: number;
  } | null>(null);
  const [drilldownCategory, setDrilldownCategory] =
    useState<DrilldownCategory | null>(null);
  const [showComplaintModal, setShowComplaintModal] = useState(false);
  const [showReadingsModal, setShowReadingsModal] = useState(false);
  const [showExitModal, setShowExitModal] = useState(false);

  const { saveNow: saveFieldScroll } = useScrollPreservation(
    `field:${activeTab}`,
    true
  );

  // Refs synced for Back-button popstate priority handling
  const drilldownRef = useRef<DrilldownCategory | null>(null);
  const addVillageRef = useRef(false);
  const passwordRef = useRef(false);
  const exitRef = useRef(false);
  const tabRef = useRef<FieldTab>("dashboard");

  useEffect(() => {
    drilldownRef.current = drilldownCategory;
    addVillageRef.current = showAddVillageModal;
    passwordRef.current = showPasswordModal;
    exitRef.current = showExitModal;
    tabRef.current = activeTab;
  }, [
    activeTab,
    drilldownCategory,
    showAddVillageModal,
    showExitModal,
    showPasswordModal,
  ]);

  // Intercept browser/hardware Back button on /field
  useEffect(() => {
    const pushGuard = () => {
      window.history.pushState({ agribeatGuard: true }, "", window.location.href);
    };
    pushGuard();

    const onPopState = () => {
      if (drilldownRef.current !== null) {
        setDrilldownCategory(null);
        pushGuard();
        return;
      }
      if (addVillageRef.current) {
        setShowAddVillageModal(false);
        pushGuard();
        return;
      }
      if (passwordRef.current) {
        setShowPasswordModal(false);
        pushGuard();
        return;
      }
      if (exitRef.current) {
        setShowExitModal(false);
        pushGuard();
        return;
      }
      if (tabRef.current !== "dashboard") {
        setActiveTab("dashboard");
        window.scrollTo({ top: 0, behavior: "smooth" });
        pushGuard();
        return;
      }
      setShowExitModal(true);
      pushGuard();
    };

    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
    };
  }, []);

  // Network & Offline Sync Queue state
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);

  // Live points state synced with DB trigger
  const [totalPoints, setTotalPoints] = useState<number>(
    Number(employee.total_points ?? 0)
  );
  const [pointsPulse, setPointsPulse] = useState(false);

  // Assigned villages & cached form_fields (allRegionalVillages kept only for district options in AddVillageModal)
  const [assignedVillages, setAssignedVillages] = useState<VillageBeat[]>([]);
  const [allRegionalVillages, setAllRegionalVillages] = useState<VillageBeat[]>([]);
  const [cachedFieldsByActivity, setCachedFieldsByActivity] = useState<
    Record<string, FormField[]>
  >({});
  const [villagesLoading, setVillagesLoading] = useState(true);
  const [selectedVillageId, setSelectedVillageId] = useState("");

  // Separate farmer vs. retailer villages using `scope` column
  const farmerVillages = useMemo(
    () =>
      assignedVillages.filter(
        (v) => normalizeVillageScope(v.scope) === "farmer"
      ),
    [assignedVillages]
  );
  const retailerVillages = useMemo(
    () =>
      assignedVillages.filter(
        (v) => normalizeVillageScope(v.scope) === "retailer"
      ),
    [assignedVillages]
  );

  // Toast & Checkmark Draw overlay feedback
  const [toast, setToast] = useState<ToastPayload | null>(null);
  const [confirmOverlay, setConfirmOverlay] = useState<ToastPayload | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const overlayTimerRef = useRef<number | null>(null);

  const handleShowToast = useCallback((payload: ToastPayload) => {
    // Show celebratory Checkmark Draw overlay (~1.8s) for survey submissions
    if (payload.kind !== "synced") {
      setConfirmOverlay(payload);
      if (overlayTimerRef.current) {
        window.clearTimeout(overlayTimerRef.current);
      }
      overlayTimerRef.current = window.setTimeout(() => {
        setConfirmOverlay(null);
      }, 1850);
    }

    setToast(payload);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 5000);
  }, []);

  const handlePointsUpdated = useCallback((points: number, increased: boolean) => {
    setTotalPoints(points);
    if (increased) {
      setPointsPulse(true);
      window.setTimeout(() => setPointsPulse(false), 900);
    }
  }, []);

  const refreshPendingCount = useCallback(() => {
    void getTotalPendingCountForEmployee(company.id, employee.id)
      .then((total) => setPendingCount(total))
      .catch(() => {});
  }, [company.id, employee.id]);

  const triggerQueueSync = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    const count = await getTotalPendingCountForEmployee(company.id, employee.id);
    if (count === 0) {
      setPendingCount(0);
      return;
    }

    setSyncing(true);
    setLastSyncError(null);
    const result = await flushPendingQueue(company.id, employee.id);
    setSyncing(false);
    setPendingCount(result.remaining);

    if (result.lastError && result.remaining > 0) {
      setLastSyncError(result.lastError);
    }

    if (result.synced > 0) {
      setDashboardRefreshToken((n) => n + 1);
      if (typeof result.latestPoints === "number") {
        handlePointsUpdated(
          result.latestPoints,
          result.pointsAwardedCount > 0
        );
      }
      handleShowToast({
        kind: "synced",
        gpsVerified: false,
        distanceKm: null,
        gpsReason: "",
        syncedCount: result.synced,
      });
    }
  }, [company.id, employee.id, handlePointsUpdated, handleShowToast]);

  // Hydrate language, online status, pending count & online/offline event listeners
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
        if (saved === "hi" || saved === "en") setLang(saved);
      } catch {
        // ignore
      }
      const onlineNow = navigator.onLine;
      setIsOnline(onlineNow);
      refreshPendingCount();
      if (onlineNow) {
        void triggerQueueSync();
      }
    }, 0);

    const onOnline = () => {
      setIsOnline(true);
      void triggerQueueSync();
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        void triggerQueueSync();
      }
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refreshPendingCount, triggerQueueSync]);

  // Hydrate offline cache immediately, then refresh full directory when online
  useEffect(() => {
    let active = true;
    const cached = loadCachedDirectory(company.id, employee.id);

    const timer = window.setTimeout(() => {
      if (!active) return;

      if (cached) {
        setAssignedVillages(cached.assignedVillages);
        setAllRegionalVillages(cached.allRegionalVillages);
        setCachedFieldsByActivity(cached.formFieldsByActivity);
        setVillagesLoading(false);
      }

      if (!navigator.onLine) {
        setVillagesLoading(false);
        return;
      }

      Promise.all([
        fetchFieldVillages(company.id, employee.id),
        fetchFieldVillages(company.id),
        fetchAllFarmersForCache(company.id).catch(() => cached?.farmers ?? []),
        fetchAllRetailersForCache(company.id).catch(
          () => cached?.retailers ?? []
        ),
        fetchAllActiveFormFields(company.id).catch(
          () => cached?.formFieldsByActivity ?? {}
        ),
      ])
        .then(([assigned, all, farmers, retailers, formFieldsByActivity]) => {
          if (!active) return;
          const normalizedFarmers = farmers.map(normalizeFarmerRow);
          const normalizedRetailers = retailers.map(normalizeRetailerRow);
          setAssignedVillages(assigned);
          setAllRegionalVillages(all);
          setCachedFieldsByActivity(formFieldsByActivity);

          saveCachedDirectory({
            companyId: company.id,
            empId: employee.id,
            updatedAt: new Date().toISOString(),
            assignedVillages: assigned,
            allRegionalVillages: all,
            farmers: normalizedFarmers,
            retailers: normalizedRetailers,
            formFieldsByActivity,
          });
        })
        .catch(() => {
          // Keep cached state if network fails
        })
        .finally(() => {
          if (active) setVillagesLoading(false);
        });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [company.id, employee.id]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (overlayTimerRef.current) {
        window.clearTimeout(overlayTimerRef.current);
      }
    };
  }, []);

  function handleChangeLang(next: Lang) {
    setLang(next);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }

  function handleVillageAdded(
    newVillage: VillageBeat,
    potentials: {
      rabiPotentialKg: number;
      kharifPotentialKg: number;
      scope: "farmer" | "retailer";
    }
  ) {
    const taggedVillage: VillageBeat = {
      ...newVillage,
      scope: potentials.scope,
    };
    setAssignedVillages((prev) =>
      prev.some((v) => v.id === taggedVillage.id) ? prev : [...prev, taggedVillage]
    );
    setAllRegionalVillages((prev) =>
      prev.some((v) => v.id === taggedVillage.id) ? prev : [...prev, taggedVillage]
    );
    const cached = loadCachedDirectory(company.id, employee.id);
    if (cached) {
      saveCachedDirectory({
        ...cached,
        updatedAt: new Date().toISOString(),
        assignedVillages: cached.assignedVillages.some((v) => v.id === taggedVillage.id)
          ? cached.assignedVillages
          : [...cached.assignedVillages, taggedVillage],
        allRegionalVillages: cached.allRegionalVillages.some((v) => v.id === taggedVillage.id)
          ? cached.allRegionalVillages
          : [...cached.allRegionalVillages, taggedVillage],
      });
    }
    if (potentials.scope === "retailer") {
      setPendingRetailerPotentials({
        rabiKg: potentials.rabiPotentialKg,
        kharifKg: potentials.kharifPotentialKg,
      });
    }
    setSelectedVillageId(taggedVillage.id);
    setShowAddVillageModal(false);
    handleShowToast({
      kind: "saved",
      gpsVerified:
        typeof taggedVillage.lat === "number" &&
        typeof taggedVillage.lng === "number",
      distanceKm: null,
      gpsReason: "",
    });
  }

  function handleStartSurveyInVillage(villageId: string) {
    saveFieldScroll();
    setSelectedVillageId(villageId);
    resetScrollPosition("field:survey");
    setActiveTab("survey");
  }

  return (
    <div data-app-shell className="min-h-screen bg-[#f0f4f1] pb-[74px]">
      <FieldHeader
        employee={localEmployee}
        totalPoints={totalPoints}
        pointsPulse={pointsPulse}
        lang={lang}
        onChangeLang={handleChangeLang}
        onEditName={() => setShowEditNameModal(true)}
        onChangePassword={() => setShowPasswordModal(true)}
        onLogout={onLogout}
      />

      <SurveyConfirmOverlay
        payload={confirmOverlay}
        lang={lang}
        onDismiss={() => setConfirmOverlay(null)}
        onLogAnother={() => {
          setConfirmOverlay(null);
          resetScrollPosition("field:survey");
          setActiveTab("survey");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />

      <SurveyToast
        toast={confirmOverlay ? null : toast}
        lang={lang}
        onDismiss={() => setToast(null)}
      />

      <main className="mx-auto max-w-[430px] px-3.5 pt-3.5">
        {!namePromptDismissed && shouldPromptForRealName(localEmployee) && (
          <RealNamePromptBanner
            currentName={localEmployee.name}
            positionLabel={localEmployee.designation}
            lang={lang}
            onEditName={() => setShowEditNameModal(true)}
            onDismiss={() => setNamePromptDismissed(true)}
          />
        )}

        <OfflineSyncBanner
          isOnline={isOnline}
          pendingCount={pendingCount}
          syncing={syncing}
          lastSyncError={lastSyncError}
          lang={lang}
          onSyncNow={() => void triggerQueueSync()}
        />

        {rpcWarning && (
          <div className="mb-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>{rpcWarning}</span>
          </div>
        )}

        {/* Default landing tab: Personal Employee Dashboard */}
        {activeTab === "dashboard" && (
          <PageTransition transitionKey="dashboard">
          <div className="mb-3">
            <OdometerWidget
              companyId={company.id}
              empId={employee.id}
              lang={lang}
              onPendingChanged={refreshPendingCount}
            />
          </div>
          <FieldTargetCard lang={lang} />
          <DashboardTab
            employee={employee}
            company={company}
            assignedVillages={assignedVillages}
            villagesLoading={villagesLoading}
            totalPoints={totalPoints}
            refreshToken={dashboardRefreshToken}
            isOnline={isOnline}
            lang={lang}
            onStartNewSurvey={() => {
              saveFieldScroll();
              resetScrollPosition("field:survey");
              setActiveTab("survey");
            }}
            onStartSurveyInVillage={handleStartSurveyInVillage}
            onOpenDrilldown={(category) => setDrilldownCategory(category)}
            onOpenComplaint={() => setShowComplaintModal(true)}
            onOpenReadings={() => setShowReadingsModal(true)}
          />
          </PageTransition>
        )}

        {/* Keep New Activity mounted to preserve in-progress entries across tabs */}
        <div
          className={
            activeTab === "survey" ? "ab-page-enter block" : "hidden"
          }
        >
          <NewSurveyTab
            employee={employee}
            company={company}
            farmerVillages={farmerVillages}
            retailerVillages={retailerVillages}
            villagesLoading={villagesLoading}
            selectedVillageId={selectedVillageId}
            currentPoints={totalPoints}
            isOnline={isOnline}
            cachedFieldsByActivity={cachedFieldsByActivity}
            pendingRetailerPotentials={pendingRetailerPotentials}
            lang={lang}
            onSelectVillage={setSelectedVillageId}
            onClearPendingRetailerPotentials={() =>
              setPendingRetailerPotentials(null)
            }
            onPointsUpdated={handlePointsUpdated}
            onPendingChanged={refreshPendingCount}
            onSurveySubmitted={() => setDashboardRefreshToken((n) => n + 1)}
            onToast={handleShowToast}
            onOpenAddVillage={(scope) => {
              setAddVillageScope(scope);
              setShowAddVillageModal(true);
            }}
            onDeviceLockReset={() => {
              setDeviceResetNotice("Session ended because device lock was reset.");
              clearSession();
              clearAuthSnapshot();
              void clearServerSessionCookie().finally(() => {
                router.replace("/");
              });
            }}
          />
        </div>

        {activeTab === "orders" && (
          <PageTransition transitionKey="orders">
          <SalesOrdersTab
            employee={localEmployee}
            company={company}
            lang={lang}
          />
          </PageTransition>
        )}

        {activeTab === "beat" && (
          <PageTransition transitionKey="beat">
          <MyBeatTab
            companyId={company.id}
            empId={employee.id}
            assignedVillages={farmerVillages}
            loading={villagesLoading}
            lang={lang}
            onStartSurveyInVillage={handleStartSurveyInVillage}
            onOpenAddVillage={() => {
              setAddVillageScope("farmer");
              setShowAddVillageModal(true);
            }}
            onVillageUpdated={(updated) => {
              setAssignedVillages((prev) =>
                prev.map((v) => (v.id === updated.id ? updated : v))
              );
              setAllRegionalVillages((prev) =>
                prev.map((v) => (v.id === updated.id ? updated : v))
              );
              handleShowToast({
                kind: "saved",
                gpsVerified:
                  typeof updated.lat === "number" &&
                  typeof updated.lng === "number",
                distanceKm: null,
                gpsReason: "",
              });
            }}
          />
          </PageTransition>
        )}

        {activeTab === "leaderboard" && (
          <PageTransition transitionKey="leaderboard">
          <LeaderboardTab
            companyId={company.id}
            currentEmpId={employee.id}
            currentPoints={totalPoints}
            lang={lang}
          />
          </PageTransition>
        )}
      </main>

      <BottomNav
        activeTab={activeTab}
        lang={lang}
        onChangeTab={(tab) => {
          saveFieldScroll();
          setActiveTab(tab);
        }}
      />

      {drilldownCategory && (
        <KpiDrilldownModal
          category={drilldownCategory}
          companyId={company.id}
          empId={employee.id}
          villages={assignedVillages}
          isOnline={isOnline}
          lang={lang}
          onClose={() => setDrilldownCategory(null)}
        />
      )}

      {showExitModal && (
        <ExitConfirmModal
          lang={lang}
          onStay={() => {
            setShowExitModal(false);
            if (
              !(
                window.history.state &&
                typeof window.history.state === "object" &&
                "agribeatGuard" in window.history.state
              )
            ) {
              window.history.pushState(
                { agribeatGuard: true },
                "",
                window.location.href
              );
            }
          }}
          onLogout={() => {
            setShowExitModal(false);
            onLogout();
          }}
        />
      )}

      {showAddVillageModal && (
        <AddVillageModal
          companyId={company.id}
          empId={employee.id}
          existingVillages={allRegionalVillages}
          scope={addVillageScope}
          lang={lang}
          onClose={() => setShowAddVillageModal(false)}
          onAdded={handleVillageAdded}
        />
      )}

      {showEditNameModal && (
        <EditNameModal
          employee={localEmployee}
          company={company}
          positionLabel={localEmployee.designation}
          lang={lang}
          onClose={() => setShowEditNameModal(false)}
          onSaved={(updated) => {
            setLocalEmployee(updated);
            setShowEditNameModal(false);
            setNamePromptDismissed(true);
            handleShowToast({
              kind: "saved",
              gpsVerified: true,
              distanceKm: null,
              gpsReason: "",
            });
          }}
        />
      )}

      {showPasswordModal && (
        <PasswordModal
          mode="self_change"
          employee={localEmployee}
          actorId={localEmployee.id}
          onClose={() => setShowPasswordModal(false)}
          onSuccess={() =>
            handleShowToast({
              kind: "saved",
              gpsVerified: true,
              distanceKm: null,
              gpsReason: "",
            })
          }
        />
      )}

      <ProductComplaintModal
        open={showComplaintModal}
        companyId={company.id}
        empId={employee.id}
        lang={lang}
        onClose={() => setShowComplaintModal(false)}
        onPendingChanged={refreshPendingCount}
      />

      <MyReadingsModal
        open={showReadingsModal}
        empId={employee.id}
        lang={lang}
        onClose={() => setShowReadingsModal(false)}
      />

      <ConsentOnboardingModal
        open={localEmployee.consent_accepted_at === null}
        lang={lang}
        onAccepted={(acceptedAt, version) => {
          setLocalEmployee((prev) => ({
            ...prev,
            consent_accepted_at: acceptedAt,
            consent_version: version,
          }));
        }}
      />
    </div>
  );
}

export default function FieldPage() {
  return (
    <AuthGuard>
      {(ctx) => <FieldAppContent {...ctx} />}
    </AuthGuard>
  );
}
