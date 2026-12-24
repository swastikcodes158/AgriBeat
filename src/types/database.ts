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
  [key: string]: unknown;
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
};

export type VillageScope = "farmer" | "retailer";

export type VillageBeat = {
  id: string;
  company_id: string;
  region_name: string;
  district: string;
  taluka: string;
  tehsil?: string | null;
  village_name: string;
  rabi_corn_potential_kg?: number | null;
  kharif_corn_potential_kg?: number | null;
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
  point_awarded: number | null;
  activity_date: string;
  created_at?: string | null;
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
    };
    Views: Record<string, never>;
    Functions: {
      expire_temporary_employees: {
        Args: Record<string, never>;
        Returns: unknown;
      };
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
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
