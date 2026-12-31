export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type AccessStatus =
  | "active"
  | "pending"
  | "rejected"
  | "blocked"
  | "expired"
  | "terminated";

export type EmploymentType =
  | "permanent"
  | "temporary"
  | "Permanent"
  | "1-Month Temporary"
  | (string & {});

export type Designation =
  | "FA_TEMP"
  | "FA"
  | "FS"
  | "SO_SA"
  | "TBM"
  | "ZH"
  | "ZONAL_HEAD"
  | (string & {});

export type Company = {
  id: string;
  code: string;
  name?: string | null;
  enforce_single_device?: boolean | null;
  gps_max_radius_meters?: number | null;
  gps_max_accuracy_meters?: number | null;
  allow_manager_bulk_export?: boolean | null;
  enable_sales_targets?: boolean | null;
  [key: string]: unknown;
};

export type SalesTarget = {
  id: string;
  company_id: string;
  emp_id: string;
  period_label: string;
  target_packets: number;
  target_value: number;
  last_year_packets: number;
  last_year_value: number;
  created_by: string | null;
  updated_at: string;
};

export type SalesTargetSummaryRow = {
  emp_id: string;
  employee_name: string;
  designation: string;
  territory_name: string;
  region_name: string;
  period_label: string;
  target_id: string | null;
  last_year_orders_packets: number;
  last_year_orders_kg: number;
  last_year_orders_value: number;
  last_year_baseline_packets: number;
  last_year_baseline_kg: number;
  last_year_baseline_value: number;
  last_year_total_packets: number;
  last_year_total_kg: number;
  last_year_total_value: number;
  current_packets: number;
  current_kg: number;
  current_value: number;
  target_packets: number;
  target_kg: number;
  target_value: number;
  achievement_packets_pct: number | null;
  achievement_kg_pct: number | null;
  achievement_value_pct: number | null;
  yoy_packets_pct: number | null;
  yoy_kg_pct: number | null;
  yoy_value_pct: number | null;
  updated_at: string | null;
};

export type CompanyPosition = {
  id: string;
  company_id: string;
  position_name: string;
  rank_level: number;
  can_edit_hierarchy: boolean;
  created_at?: string | null;
};

export type Employee = {
  id: string;
  company_id: string;
  emp_code: string | null;
  name: string;
  mobile: string;
  designation: Designation;
  region_name: string;
  access_status: AccessStatus | string;
  employment_type: EmploymentType;
  access_expires_at: string | null;
  approved_by: string | null;
  total_points: number | null;
  manager_id?: string | null;
  position_id?: string | null;
  territory_name?: string | null;
  terminated_at?: string | null;
  rejected_at?: string | null;
  rejection_reason?: string | null;
  is_claimed?: boolean | null;
  profile_name_confirmed?: boolean | null;
  active_device_id?: string | null;
  active_device_info?: string | null;
  device_locked_at?: string | null;
  bound_device_id?: string | null;
  device_reset_at?: string | null;
  device_reset_by?: string | null;
  last_odometer_reading?: number | null;
  last_odometer_at?: string | null;
  total_logged_km?: number | null;
  consent_accepted_at?: string | null;
  consent_version?: string | null;
  session_revoked_at?: string | null;
  is_active?: boolean | null;
  can_export_bulk?: boolean | null;
};

export type AuditLog = {
  id: string;
  company_id: string;
  actor_employee_id: string | null;
  actor_name?: string | null;
  actor_role?: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  before_json: Json | null;
  after_json: Json | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
};

export type VillageScope = "farmer" | "retailer";

export type CustomPotentialEntry = {
  key: string;
  label: string;
  kg: number;
};

export type VillageBeat = {
  id: string;
  company_id: string;
  region_name: string;
  district: string;
  taluka: string;
  tehsil?: string | null;
  village_name: string;
  corn_potential_kg?: number | null;
  bajra_potential_kg?: number | null;
  others_potential_kg?: number | null;
  custom_potentials?: CustomPotentialEntry[] | null;
  rabi_corn_potential_kg?: number | null;
  kharif_corn_potential_kg?: number | null;
  rabi_potential_kg?: number | null;
  kharif_potential_kg?: number | null;
  lat: number | null;
  lng: number | null;
  center_lat?: number | null;
  center_lng?: number | null;
  scope?: VillageScope | string | null;
  assigned_emp_id: string | null;
  beat_day: string | number | null;
};

export type Farmer = {
  id: string;
  company_id: string;
  emp_id?: string | null;
  mobile: string;
  name: string;
  farmer_name?: string | null;
  village_id: string | null;
  village_name?: string | null;
  district?: string | null;
  total_acres: number | null;
  user_status: string | null;
  is_lg_user?: boolean | null;
  kh26_pkts: number | null;
  kh27_planned_pkts: number | null;
  survey_count?: number | null;
  last_visited_at?: string | null;
};

export type Retailer = {
  id: string;
  company_id: string;
  emp_id?: string | null;
  mobile: string;
  firm_name: string;
  place: string | null;
  crop_potentials?: CustomPotentialEntry[] | null;
  taluka?: string | null;
  distributor?: string | null;
  district?: string | null;
  village_id: string | null;
  kh27_sales_plan: string | number | null;
  counter_potential_kg?: number | null;
  rabi_potential_kg?: number | null;
  kharif_potential_kg?: number | null;
  kh26_sales_kg?: number | null;
  survey_count?: number | null;
  last_visited_at?: string | null;
};

export type FarmerSegment =
  | "all"
  | "lg_user"
  | "lg_non_user"
  | "retailer_pog"
  | "retailer_sales_plan";

export type FormField = {
  id: string;
  company_id: string;
  activity_type: string;
  field_key: string;
  label_en: string;
  label_hi: string | null;
  field_type: string;
  options_json: Json | null;
  is_required: boolean;
  sort_order: number;
  is_active: boolean;
  farmer_segment?: FarmerSegment | string | null;
};

export type Activity = {
  id: string;
  company_id: string;
  emp_id: string;
  village_id: string | null;
  activity_type: string;
  sub_type: string | null;
  hybrid_name: string | null;
  farmer_id: string | null;
  retailer_id: string | null;
  subject_mobile: string | null;
  custom_responses_json: Json | null;
  gps_lat: number | null;
  gps_lng: number | null;
  gps_verified: boolean | null;
  gps_accuracy_meters?: number | null;
  gps_distance_meters?: number | null;
  gps_status?: "verified" | "out_of_range" | "low_accuracy" | "unverified" | "unavailable" | null;
  photo_urls?: string[] | null;
  idempotency_key?: string | null;
  point_awarded: number | null;
  next_year_planned_packets?: number | null;
  sown_crop_kg?: number | null;
  next_year_planned_kg?: number | null;
  activity_date: string;
  created_at?: string | null;
};

export type TravelLog = {
  id: string;
  company_id: string;
  emp_id: string;
  employee_id?: string | null;
  log_date: string;
  start_odometer: number;
  start_photo_url: string | null;
  started_at: string;
  start_idempotency_key: string | null;
  end_odometer: number | null;
  end_photo_url: string | null;
  end_lat?: number | null;
  end_lng?: number | null;
  check_out_at?: string | null;
  ended_at: string | null;
  end_idempotency_key: string | null;
  distance_km: number | null;
  status: "open" | "closed" | string;
  checkout_applied: boolean;
  employee_name?: string | null;
  employee_role?: string | null;
  created_at?: string;
};

export type ComplaintSubdivision =
  | "germination"
  | "vigour"
  | "physical_purity"
  | "crop_performance"
  | "other";

export type ProductComplaint = {
  id: string;
  company_id: string;
  emp_id: string;
  employee_id?: string | null;
  subdivision: ComplaintSubdivision | string;
  complaint_category?: ComplaintSubdivision | string | null;
  complaint_subdivision?: ComplaintSubdivision | string | null;
  other_reason: string | null;
  product_id: string | null;
  product_name: string;
  batch_number: string;
  packets_purchased?: number | null;
  packets_with_complaint?: number | null;
  farmer_id: string | null;
  farmer_name: string | null;
  distributor_id: string | null;
  distributor_name: string | null;
  remarks: string | null;
  photo_urls: string[];
  status: "open" | "in_review" | "resolved" | "rejected" | string;
  admin_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  idempotency_key: string | null;
  employee_name?: string | null;
  employee_role?: string | null;
  created_at?: string;
};

export type SalesOrderStatus =
  | "PENDING_ADMIN_APPROVAL"
  | "PENDING_TBM_APPROVAL"
  | "APPROVED_SENT_TO_STOCK_POINT"
  | "REJECTED"
  | "DISPATCHED";

export type PackingSizeOption = {
  label: string;
  size_kg: number;
};

export type Product = {
  id: string;
  company_id: string;
  name: string;
  product_code: string | null;
  crop_name: string;
  price_per_kg?: number | null;
  pack_weight_kg?: number | null;
  packing_types: string[];
  packing_sizes?: PackingSizeOption[] | null;
  is_active: boolean;
  created_at?: string;
};

export type SalesOrderLineItem = {
  product_id?: string | null;
  product_name?: string | null;
  hybrid_name: string;
  crop: string;
  packing_type?: string | null;
  packet_size_kg?: number | null;
  pack_weight_kg?: number | null;
  total_kg?: number | null;
  qty_packets?: number;
  qty?: number;
  quantity?: number;
  quantity_packets: number;
  rate: number;
  amount: number;
};

export type Distributor = {
  id: string;
  company_id: string;
  name: string;
  distributor_code: string | null;
  mobile: string | null;
  territory_name: string | null;
  default_stock_point_name: string | null;
  default_stock_point_contact: string | null;
  is_active: boolean;
  created_at?: string;
  assigned_employee_ids?: string[];
};

export type DistributorEmployeeAssignment = {
  id: string;
  company_id: string;
  distributor_id: string;
  employee_id: string;
  assigned_by?: string | null;
  created_at?: string;
};

export type SalesOrder = {
  id: string;
  company_id: string;
  order_number: string;
  idempotency_key?: string | null;
  distributor_id?: string | null;
  distributor_name: string;
  distributor_mobile: string | null;
  territory: string | null;
  stock_point_name: string;
  stock_point_contact: string | null;
  items_json: SalesOrderLineItem[];
  total_packets: number;
  total_kg?: number | null;
  total_amount: number;
  original_total_packets?: number | null;
  edited_by?: string | null;
  edited_by_name?: string | null;
  edited_at?: string | null;
  edit_notes?: string | null;
  remarks: string | null;
  status: SalesOrderStatus | string;
  created_by: string;
  created_by_name?: string | null;
  created_by_role?: string | null;
  approver_tbm_id: string | null;
  approver_tbm_name?: string | null;
  approved_at: string | null;
  rejected_at: string | null;
  rejected_by?: string | null;
  rejection_reason: string | null;
  stock_point_notified_at: string | null;
  dispatched_at: string | null;
  created_at: string;
};

export type StockPointNotificationStatus =
  | "SENT"
  | "ACKNOWLEDGED"
  | "DISPATCHED";

export type StockPointNotification = {
  id: string;
  company_id: string;
  sales_order_id: string;
  order_number: string;
  stock_point_name: string;
  stock_point_contact: string | null;
  distributor_name: string;
  total_packets: number;
  total_amount: number;
  summary_text: string;
  status: StockPointNotificationStatus | string;
  notified_by: string | null;
  notified_by_name?: string | null;
  notified_at: string;
  acknowledged_at: string | null;
};

export type EmployeeInsert = {
  company_id: string;
  emp_code?: string | null;
  name: string;
  mobile: string;
  designation: string;
  region_name: string;
  access_status: "pending";
  employment_type: string;
  access_expires_at?: string | null;
  approved_by?: string | null;
  total_points?: number;
};

export type Database = {
  public: {
    Tables: {
      companies: {
        Row: Company;
        Insert: Partial<Company>;
        Update: Partial<Company>;
        Relationships: [];
      };
      company_positions: {
        Row: CompanyPosition;
        Insert: Partial<CompanyPosition>;
        Update: Partial<CompanyPosition>;
        Relationships: [];
      };
      employees: {
        Row: Employee;
        Insert: EmployeeInsert;
        Update: Partial<Employee>;
        Relationships: [];
      };
      villages_beat: {
        Row: VillageBeat;
        Insert: Partial<VillageBeat>;
        Update: Partial<VillageBeat>;
        Relationships: [];
      };
      farmers: {
        Row: Farmer;
        Insert: Partial<Farmer>;
        Update: Partial<Farmer>;
        Relationships: [];
      };
      retailers: {
        Row: Retailer;
        Insert: Partial<Retailer>;
        Update: Partial<Retailer>;
        Relationships: [];
      };
      form_fields: {
        Row: FormField;
        Insert: Partial<FormField>;
        Update: Partial<FormField>;
        Relationships: [];
      };
      activities: {
        Row: Activity;
        Insert: Partial<Activity>;
        Update: Partial<Activity>;
        Relationships: [];
      };
      audit_logs: {
        Row: AuditLog;
        Insert: Partial<AuditLog>;
        Update: Partial<AuditLog>;
        Relationships: [];
      };
      sales_targets: {
        Row: SalesTarget;
        Insert: Partial<SalesTarget>;
        Update: Partial<SalesTarget>;
        Relationships: [];
      };
      sales_orders: {
        Row: SalesOrder;
        Insert: Partial<SalesOrder>;
        Update: Partial<SalesOrder>;
        Relationships: [];
      };
      stock_point_notifications: {
        Row: StockPointNotification;
        Insert: Partial<StockPointNotification>;
        Update: Partial<StockPointNotification>;
        Relationships: [];
      };
      background_jobs: {
        Row: {
          id: string;
          company_id: string;
          job_type: string;
          status: string;
          payload_json: Json;
          result_json: Json | null;
          error_message: string | null;
          created_by: string | null;
          created_at: string;
          started_at: string | null;
          completed_at: string | null;
        };
        Insert: Record<string, unknown>;
        Update: Record<string, unknown>;
        Relationships: [];
      };
      travel_logs: {
        Row: TravelLog;
        Insert: Partial<TravelLog>;
        Update: Partial<TravelLog>;
        Relationships: [];
      };
      product_complaints: {
        Row: ProductComplaint;
        Insert: Partial<ProductComplaint>;
        Update: Partial<ProductComplaint>;
        Relationships: [];
      };
      distributors: {
        Row: Distributor;
        Insert: Partial<Distributor>;
        Update: Partial<Distributor>;
        Relationships: [];
      };
      distributor_employee_assignments: {
        Row: DistributorEmployeeAssignment;
        Insert: Partial<DistributorEmployeeAssignment>;
        Update: Partial<DistributorEmployeeAssignment>;
        Relationships: [];
      };
      products: {
        Row: Product;
        Insert: Partial<Product>;
        Update: Partial<Product>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      login_with_mobile_password: {
        Args: {
          p_mobile: string;
          p_password: string;
        };
        Returns:
          | {
              employee?: Employee | null;
              error?: string | null;
              success?: boolean;
              [key: string]: unknown;
            }
          | Employee
          | Employee[]
          | null;
      };
      register_employee_with_password: {
        Args: {
          p_company_id: string;
          p_name: string;
          p_mobile: string;
          p_designation: string;
          p_employment_type: string;
          p_region_name: string;
          p_password: string;
        };
        Returns: Employee | Employee[] | null;
      };
      verify_employee_session: {
        Args: {
          p_emp_id: string;
        };
        Returns:
          | {
              employee?: Employee | null;
              valid?: boolean;
              active?: boolean;
              error?: string | null;
              [key: string]: unknown;
            }
          | Employee
          | Employee[]
          | null;
      };
      set_employee_password: {
        Args: {
          p_emp_id: string;
          p_new_password: string;
          p_actor_id?: string;
        };
        Returns: unknown;
      };
      get_unclaimed_employees: {
        Args: {
          p_region: string;
        };
        Returns:
          | Employee[]
          | {
              employees?: Employee[];
              error?: string | null;
              [key: string]: unknown;
            }
          | null;
      };
      claim_employee_profile: {
        Args: {
          p_emp_id: string;
          p_activation_code: string;
          p_real_mobile: string;
          p_new_password: string;
        };
        Returns:
          | {
              employee?: Employee | null;
              error?: string | null;
              success?: boolean;
              [key: string]: unknown;
            }
          | Employee
          | Employee[]
          | null;
      };
      claim_employee_device_lock: {
        Args: {
          p_emp_id: string;
          p_device_id: string;
          p_device_info: string;
        };
        Returns:
          | {
              allowed?: boolean;
              reason?: string | null;
              device_info?: string | null;
              active_device_info?: string | null;
              [key: string]: unknown;
            }
          | Array<{
              allowed?: boolean;
              reason?: string | null;
              device_info?: string | null;
              active_device_info?: string | null;
              [key: string]: unknown;
            }>
          | null;
      };
      release_employee_device_lock: {
        Args: {
          p_emp_id: string;
          p_device_id?: string | null;
          p_force_admin?: boolean;
        };
        Returns: unknown;
      };
      add_field_village: {
        Args: {
          p_company_id: string;
          p_emp_id: string;
          p_region: string;
          p_district: string;
          p_tehsil: string;
          p_village_name: string;
          p_rabi_corn_potential_kg: number;
          p_kharif_corn_potential_kg: number;
          p_lat: number | null;
          p_lng: number | null;
          p_center_lat?: number | null;
          p_center_lng?: number | null;
          p_scope?: string;
        };
        Returns:
          | {
              village?: VillageBeat | null;
              error?: string | null;
              [key: string]: unknown;
            }
          | VillageBeat
          | VillageBeat[]
          | null;
      };
      set_employee_distributors: {
        Args: {
          p_company_id: string;
          p_emp_id: string;
          p_distributor_ids: string[];
          p_assigned_by?: string | null;
        };
        Returns: unknown;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
