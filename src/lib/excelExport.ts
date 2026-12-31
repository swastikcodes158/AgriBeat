import {
  computeAdminAnalytics,
  isDateInRange,
  resolveDateBounds,
} from "@/lib/adminAnalytics";
import { fetchAdminDataset } from "@/lib/adminApi";
import type { DateFilter } from "@/lib/adminConstants";
import { getVillageTehsil } from "@/lib/fieldApi";
import { formatDate } from "@/lib/routing";
import type { Employee, Json } from "@/types/database";

export type ExcelExportScope = "all" | "filtered";

export interface ExportCorporateExcelOptions {
  companyId: string;
  companyCode: string;
  regionName: string;
  scope: ExcelExportScope;
  selectedDistrict: string;
  dateFilter: DateFilter;
  /** Optional downline ID set when exported by TBM / SO_SA */
  scopedEmployeeIds?: Set<string> | null;
}

export interface ExportCorporateExcelResult {
  filename: string;
  activitiesCount: number;
  farmersCount: number;
  retailersCount: number;
  employeesCount: number;
}

function formatCustomResponses(json: Json | null | undefined): string {
  if (!json) return "";
  if (typeof json === "string") return json;
  if (typeof json !== "object" || Array.isArray(json)) return String(json);

  const parts: string[] = [];
  for (const [key, val] of Object.entries(json)) {
    if (val === undefined || val === null || val === "") continue;
    const readableKey = key
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
    if (Array.isArray(val)) {
      parts.push(`${readableKey}: ${val.join(", ")}`);
    } else if (typeof val === "boolean") {
      parts.push(`${readableKey}: ${val ? "Yes" : "No"}`);
    } else if (typeof val === "object") {
      parts.push(`${readableKey}: ${JSON.stringify(val)}`);
    } else {
      parts.push(`${readableKey}: ${String(val)}`);
    }
  }
  return parts.join(" | ");
}

function autoSizeWorksheetColumns(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  XLSX: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ws: any,
  mobileColumnIndices: number[] = [],
  maxColWidth = 48
) {
  const ref = ws["!ref"];
  if (!ref) return;
  const range = XLSX.utils.decode_range(ref);
  const mobileSet = new Set(mobileColumnIndices);

  const colWidths: Array<{ wch: number }> = [];

  for (let C = range.s.c; C <= range.e.c; C++) {
    let maxLen = 10;
    for (let R = range.s.r; R <= range.e.r; R++) {
      const addr = XLSX.utils.encode_cell({ r: R, c: C });
      const cell = ws[addr];
      if (!cell || cell.v === undefined || cell.v === null) continue;

      // Force 10-digit mobile numbers to text format so Excel never shows scientific notation (9.826E+09)
      if (mobileSet.has(C) && R > 0) {
        const textVal = String(cell.v).trim();
        if (textVal) {
          cell.t = "s";
          cell.v = textVal;
          cell.z = "@";
        }
      }

      const len = String(cell.v).length;
      if (len > maxLen) maxLen = len;
    }
    const isWideCol = C === range.e.c && maxColWidth > 48;
    const cap = isWideCol ? maxColWidth : 44;
    colWidths.push({ wch: Math.min(cap, Math.max(12, maxLen + 3)) });
  }

  ws["!cols"] = colWidths;
}

export async function exportCorporateExcelReport(
  options: ExportCorporateExcelOptions
): Promise<ExportCorporateExcelResult> {
  // Dynamically load SheetJS so the initial /admin bundle stays lean
  const XLSX = await import("xlsx");

  // Always fetch fresh paginated data from Supabase
  const dataset = await fetchAdminDataset(options.companyId);

  const isFiltered = options.scope === "filtered";
  const effectiveDistrict = isFiltered ? options.selectedDistrict : "ALL";
  const effectiveDateFilter: DateFilter = isFiltered
    ? options.dateFilter
    : { preset: "all", from: "", to: "" };

  const scopedEmployees: Employee[] = options.scopedEmployeeIds
    ? dataset.employees.filter((e) => options.scopedEmployeeIds!.has(e.id))
    : dataset.employees;

  const scopedEmpIds = new Set(scopedEmployees.map((e) => e.id));
  const empById = new Map(dataset.employees.map((e) => [e.id, e]));
  const villageById = new Map(dataset.villages.map((v) => [v.id, v]));
  const farmerById = new Map(dataset.farmers.map((f) => [f.id, f]));
  const retailerById = new Map(dataset.retailers.map((r) => [r.id, r]));

  const districtLower =
    effectiveDistrict === "ALL" ? "" : effectiveDistrict.trim().toLowerCase();
  const bounds = resolveDateBounds(effectiveDateFilter);

  const matchesDistrict = (villageId: string | null | undefined): boolean => {
    if (!districtLower) return true;
    if (!villageId) return false;
    return (
      (villageById.get(villageId)?.district ?? "").trim().toLowerCase() ===
      districtLower
    );
  };

  // Strictly scope villages, farmers, and retailers to the downline subtree
  const scopedVillageIdsAll = new Set<string>();
  for (const v of dataset.villages) {
    if (v.assigned_emp_id && scopedEmpIds.has(v.assigned_emp_id)) {
      scopedVillageIdsAll.add(v.id);
    }
  }

  const downlineFarmerIdsAll = new Set<string>();
  const downlineRetailerIdsAll = new Set<string>();
  for (const act of dataset.activities) {
    if (!scopedEmpIds.has(act.emp_id)) continue;
    if (act.farmer_id) downlineFarmerIdsAll.add(act.farmer_id);
    if (act.retailer_id) downlineRetailerIdsAll.add(act.retailer_id);
  }

  // Filtered activities
  const exportActivities = dataset.activities.filter((act) => {
    if (!scopedEmpIds.has(act.emp_id)) return false;
    if (!matchesDistrict(act.village_id)) return false;
    if (!isDateInRange(act.activity_date, bounds)) return false;
    return true;
  });

  const activeFarmerIds = new Set(
    exportActivities.map((a) => a.farmer_id).filter(Boolean) as string[]
  );
  const activeRetailerIds = new Set(
    exportActivities.map((a) => a.retailer_id).filter(Boolean) as string[]
  );
  const hasDateFilter = bounds.from !== "" || bounds.to !== "";

  const exportFarmers = dataset.farmers.filter((f) => {
    const inDownline =
      (f.village_id ? scopedVillageIdsAll.has(f.village_id) : false) ||
      downlineFarmerIdsAll.has(f.id);
    if (!inDownline) return false;
    if (!matchesDistrict(f.village_id)) return false;
    if (isFiltered && hasDateFilter) return activeFarmerIds.has(f.id);
    return true;
  });

  const exportRetailers = dataset.retailers.filter((r) => {
    const inDownline =
      (r.village_id ? scopedVillageIdsAll.has(r.village_id) : false) ||
      downlineRetailerIdsAll.has(r.id);
    if (!inDownline) return false;
    if (!matchesDistrict(r.village_id)) return false;
    if (isFiltered && hasDateFilter) return activeRetailerIds.has(r.id);
    return true;
  });

  // Compute analytics summary reusing existing pure TS engine
  const analytics = computeAdminAnalytics({
    scopedEmployees,
    villages: dataset.villages,
    farmers: dataset.farmers,
    retailers: dataset.retailers,
    activities: dataset.activities,
    selectedDistrict: effectiveDistrict,
    dateFilter: effectiveDateFilter,
  });

  const wb = XLSX.utils.book_new();
  const dateStamp = new Date().toISOString().slice(0, 10);
  const scopeLabel = isFiltered
    ? `Filtered (District: ${effectiveDistrict}${
        bounds.from || bounds.to
          ? ` | Dates: ${bounds.from || "Start"} to ${bounds.to || "Today"}`
          : ""
      })`
    : "All Regional Data Till Date";

  // ------------------------------------------------------------------
  // TAB 1: Executive Summary (incl. Villages & Corn Potential KG)
  // ------------------------------------------------------------------
  const scopedVillagesList = dataset.villages.filter((v) => {
    const inScope =
      !options.scopedEmployeeIds ||
      Boolean(v.assigned_emp_id && scopedEmpIds.has(v.assigned_emp_id));
    if (!inScope) return false;
    if (districtLower) {
      return (v.district ?? "").trim().toLowerCase() === districtLower;
    }
    return true;
  });

  const totalRabiPotentialKg = scopedVillagesList.reduce(
    (sum, v) => sum + Number(v.rabi_corn_potential_kg ?? 0),
    0
  );
  const totalKharifPotentialKg = scopedVillagesList.reduce(
    (sum, v) => sum + Number(v.kharif_corn_potential_kg ?? 0),
    0
  );

  const summaryRows: Array<Array<string | number>> = [
    ["AgriBeat — Regional Sales Progress Report", ""],
    ["Company", options.companyCode],
    ["Region", options.regionName],
    ["Export Scope", scopeLabel],
    ["Generated On", new Date().toLocaleString("en-IN")],
    ["", ""],
    ["KEY REGIONAL TOTALS", "Value"],
    ["Total Activities Logged", analytics.kpis.totalSurveys],
    ["Unique Farmers Covered", exportFarmers.length],
    ["Unique Retailers Covered", exportRetailers.length],
    ["Total Agri Land (Acres)", analytics.kpis.totalAcres],
    ["KH26 Sales (kg)", analytics.kpis.kh26Pkts],
    ["Total Rabi Crop Potential (KG)", totalRabiPotentialKg],
    ["Total Kharif Crop Potential (KG)", totalKharifPotentialKg],
    ["Overall GPS Verified %", `${analytics.kpis.gpsVerifiedPct}%`],
    ["", ""],
    [
      "DISTRICT-WISE BREAKDOWN",
      "",
      "",
      "",
      "",
      "",
    ],
    [
      "District",
      "Villages Covered",
      "Farmers Covered",
      "Total Agri Land (Acres)",
      "KH26 (kg)",
      "Activities Logged",
    ],
    ...analytics.districtRows.map((d) => [
      d.district,
      d.villagesCovered,
      d.farmersSurveyed,
      d.totalAcres,
      d.kh26Pkts,
      d.surveysCount,
    ]),
    ["", ""],
    [
      "VILLAGES & CROP POTENTIAL",
      "",
      "",
      "",
      "",
      "",
    ],
    [
      "Village Name",
      "District",
      "Tehsil",
      "Rabi Crop Potential (KG)",
      "Kharif Crop Potential (KG)",
      "Total Potential (KG)",
    ],
    ...scopedVillagesList.map((v) => {
      const rabi = Number(v.rabi_corn_potential_kg ?? 0);
      const kharif = Number(v.kharif_corn_potential_kg ?? 0);
      return [
        v.village_name,
        v.district,
        getVillageTehsil(v),
        rabi,
        kharif,
        rabi + kharif,
      ];
    }),
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  autoSizeWorksheetColumns(XLSX, wsSummary, []);
  XLSX.utils.book_append_sheet(wb, wsSummary, "Executive Summary");

  // ------------------------------------------------------------------
  // TAB 2: Field Activity Log
  // ------------------------------------------------------------------
  const activityHeaders = [
    "Employee Name",
    "Designation",
    "District",
    "Tehsil",
    "Village",
    "Activity Type",
    "Sub-Type",
    "Hybrid Name",
    "Subject Name",
    "10-Digit Mobile",
    "GPS Verified",
    "Latitude",
    "Longitude",
    "Activity Date",
    "Next Year Planned Packets",
    "Point Awarded",
    "Custom Responses",
  ];

  const activityRows = exportActivities.map((act) => {
    const emp = empById.get(act.emp_id);
    const v = act.village_id ? villageById.get(act.village_id) : undefined;
    const farmer = act.farmer_id ? farmerById.get(act.farmer_id) : undefined;
    const retailer = act.retailer_id ? retailerById.get(act.retailer_id) : undefined;
    const subjectName = farmer?.name || retailer?.firm_name || "";
    const subjectMobile =
      act.subject_mobile || farmer?.mobile || retailer?.mobile || "";
    const rawCustom =
      act.custom_responses_json &&
      typeof act.custom_responses_json === "object" &&
      !Array.isArray(act.custom_responses_json)
        ? (act.custom_responses_json as Record<string, unknown>)
        : {};
    const nextYearPkts = Math.max(
      0,
      Math.round(
        Number(
          act.next_year_planned_packets ??
            rawCustom.next_year_planned_packets ??
            0
        ) || 0
      )
    );

    return [
      emp?.name ?? "",
      emp?.designation ?? "",
      v?.district ?? "",
      getVillageTehsil(v),
      v?.village_name ?? "",
      act.activity_type,
      act.sub_type ?? "",
      act.hybrid_name ?? "",
      subjectName,
      String(subjectMobile),
      act.gps_verified ? "Yes" : "No",
      act.gps_lat ?? "",
      act.gps_lng ?? "",
      act.activity_date ? String(act.activity_date).slice(0, 10) : "",
      nextYearPkts,
      Number(act.point_awarded ?? 0),
      formatCustomResponses(act.custom_responses_json),
    ];
  });

  const wsActivities = XLSX.utils.aoa_to_sheet([activityHeaders, ...activityRows]);
  autoSizeWorksheetColumns(XLSX, wsActivities, [9], 72);
  XLSX.utils.book_append_sheet(wb, wsActivities, "Field Activity Log");

  // ------------------------------------------------------------------
  // TAB 3: Farmers Master
  // ------------------------------------------------------------------
  const farmerHeaders = [
    "Farmer Name",
    "10-Digit Mobile",
    "District",
    "Tehsil",
    "Village",
    "User Status",
    "Total Agri Land (Acres)",
    "KH26 (kg)",
    "Total Activities",
    "Last Visited Date",
  ];

  const farmerRows = exportFarmers.map((f) => {
    const v = f.village_id ? villageById.get(f.village_id) : undefined;
    return [
      f.name,
      String(f.mobile ?? ""),
      v?.district ?? "",
      getVillageTehsil(v),
      v?.village_name ?? "",
      f.user_status ?? "",
      Number(f.total_acres ?? 0),
      Number(f.kh26_pkts ?? 0),
      Number(f.survey_count ?? 0),
      f.last_visited_at ? formatDate(f.last_visited_at) : "",
    ];
  });

  const wsFarmers = XLSX.utils.aoa_to_sheet([farmerHeaders, ...farmerRows]);
  autoSizeWorksheetColumns(XLSX, wsFarmers, [1]);
  XLSX.utils.book_append_sheet(wb, wsFarmers, "Farmers Master");

  // ------------------------------------------------------------------
  // TAB 4: Retailers Master
  // ------------------------------------------------------------------
  const retailerHeaders = [
    "Retailer Firm Name",
    "10-Digit Mobile",
    "Place / Town",
    "Sales Plan",
    "Total Activities",
    "Last Visited Date",
  ];

  const retailerRows = exportRetailers.map((r) => [
    r.firm_name,
    String(r.mobile ?? ""),
    r.place ?? "",
    r.kh27_sales_plan ?? "",
    Number(r.survey_count ?? 0),
    r.last_visited_at ? formatDate(r.last_visited_at) : "",
  ]);

  const wsRetailers = XLSX.utils.aoa_to_sheet([
    retailerHeaders,
    ...retailerRows,
  ]);
  autoSizeWorksheetColumns(XLSX, wsRetailers, [1]);
  XLSX.utils.book_append_sheet(wb, wsRetailers, "Retailers Master");

  // ------------------------------------------------------------------
  // TAB 5: Team Performance
  // ------------------------------------------------------------------
  const assignedCounts = new Map<string, number>();
  for (const v of dataset.villages) {
    if (!v.assigned_emp_id) continue;
    assignedCounts.set(
      v.assigned_emp_id,
      (assignedCounts.get(v.assigned_emp_id) ?? 0) + 1
    );
  }

  const empSurveyStats = new Map<string, { total: number; verified: number }>();
  for (const act of exportActivities) {
    const cur = empSurveyStats.get(act.emp_id) ?? { total: 0, verified: 0 };
    cur.total += 1;
    if (act.gps_verified) cur.verified += 1;
    empSurveyStats.set(act.emp_id, cur);
  }

  const teamHeaders = [
    "Emp Code",
    "Employee Name",
    "Designation",
    "Territory",
    "Reporting Manager Name",
    "Employment Type",
    "Access Status",
    "Assigned Villages Count",
    "Total Activities Logged",
    "GPS Verified %",
    "Total Points",
  ];

  const teamRows = [...scopedEmployees]
    .sort((a, b) => Number(b.total_points ?? 0) - Number(a.total_points ?? 0))
    .map((emp) => {
      const mgr = emp.manager_id ? empById.get(emp.manager_id) : undefined;
      const stats = empSurveyStats.get(emp.id) ?? { total: 0, verified: 0 };
      const gpsPct =
        stats.total > 0 ? Math.round((stats.verified / stats.total) * 100) : 0;

      return [
        emp.emp_code ?? "",
        emp.name,
        emp.designation,
        emp.territory_name ?? emp.region_name ?? "",
        mgr?.name ?? "",
        "Permanent",
        emp.access_status,
        assignedCounts.get(emp.id) ?? 0,
        stats.total,
        `${gpsPct}%`,
        Number(emp.total_points ?? 0),
      ];
    });

  const wsTeam = XLSX.utils.aoa_to_sheet([teamHeaders, ...teamRows]);
  autoSizeWorksheetColumns(XLSX, wsTeam, []);
  XLSX.utils.book_append_sheet(wb, wsTeam, "Team Performance");

  const filename = `AgriBeat_Sales_Progress_Report_${dateStamp}.xlsx`;
  XLSX.writeFile(wb, filename);

  return {
    filename,
    activitiesCount: exportActivities.length,
    farmersCount: exportFarmers.length,
    retailersCount: exportRetailers.length,
    employeesCount: scopedEmployees.length,
  };
}
