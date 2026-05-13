// =============================================================================
// Database types — auto-derived from supabase/migrations/*.sql
// Update when: a new migration changes a table's columns or constraints.
// Do NOT edit by hand to work around schema issues; fix the migration instead.
// =============================================================================

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

// ---------------------------------------------------------------------------
// Top-level Database type used by createClient<Database>
// ---------------------------------------------------------------------------
export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          date_of_birth: string | null; // ISO date string
          gender: 'male' | 'female' | 'other' | 'prefer_not_to_say' | null;
          conditions: string[];
          medications: string[];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string; // mirrors auth.users.id — must be provided
          full_name?: string | null;
          date_of_birth?: string | null;
          gender?: 'male' | 'female' | 'other' | 'prefer_not_to_say' | null;
          conditions?: string[];
          medications?: string[];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          full_name?: string | null;
          date_of_birth?: string | null;
          gender?: 'male' | 'female' | 'other' | 'prefer_not_to_say' | null;
          conditions?: string[];
          medications?: string[];
          updated_at?: string;
        };
      };

      supplements_catalog: {
        Row: {
          id: string;
          name: string;
          aliases: string[];
          category:
            | 'vitamin'
            | 'mineral'
            | 'herb'
            | 'amino_acid'
            | 'fatty_acid'
            | 'probiotic'
            | 'other'
            | null;
          unit: 'mg' | 'mcg' | 'IU' | 'g' | null;
          reference_url: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          aliases?: string[];
          category?:
            | 'vitamin'
            | 'mineral'
            | 'herb'
            | 'amino_acid'
            | 'fatty_acid'
            | 'probiotic'
            | 'other'
            | null;
          unit?: 'mg' | 'mcg' | 'IU' | 'g' | null;
          reference_url?: string | null;
          created_at?: string;
        };
        Update: {
          name?: string;
          aliases?: string[];
          category?:
            | 'vitamin'
            | 'mineral'
            | 'herb'
            | 'amino_acid'
            | 'fatty_acid'
            | 'probiotic'
            | 'other'
            | null;
          unit?: 'mg' | 'mcg' | 'IU' | 'g' | null;
          reference_url?: string | null;
        };
      };

      supplement_logs: {
        Row: {
          id: string;
          user_id: string;
          catalog_id: string | null;
          ocr_session_id: string | null; // added in migration 000003; null for manual
          name: string;
          quantity: number | null;
          unit: 'mg' | 'mcg' | 'IU' | 'g' | null;
          frequency: 'daily' | 'twice_daily' | 'weekly' | 'as_needed' | null;
          brand: string | null;
          sku: string | null;
          batch_number: string | null;
          time_of_day: string | null;
          with_food: boolean | null;
          every_other_day: boolean;
          label_image_path: string | null;
          notes: string | null;
          source: 'ocr' | 'manual';
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          catalog_id?: string | null;
          ocr_session_id?: string | null;
          name: string;
          quantity?: number | null;
          unit?: 'mg' | 'mcg' | 'IU' | 'g' | null;
          frequency?: 'daily' | 'twice_daily' | 'weekly' | 'as_needed' | null;
          brand?: string | null;
          sku?: string | null;
          batch_number?: string | null;
          time_of_day?: string | null;
          with_food?: boolean | null;
          every_other_day?: boolean;
          label_image_path?: string | null;
          notes?: string | null;
          source?: 'ocr' | 'manual';
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          catalog_id?: string | null;
          name?: string;
          quantity?: number | null;
          unit?: 'mg' | 'mcg' | 'IU' | 'g' | null;
          frequency?: 'daily' | 'twice_daily' | 'weekly' | 'as_needed' | null;
          brand?: string | null;
          sku?: string | null;
          batch_number?: string | null;
          time_of_day?: string | null;
          with_food?: boolean | null;
          every_other_day?: boolean;
          label_image_path?: string | null;
          notes?: string | null;
          updated_at?: string;
        };
      };

      supplement_adherence_logs: {
        Row: {
          id: string;
          user_id: string;
          supplement_log_id: string;
          log_date: string;
          taken: boolean;
          taken_at: string | null;
          skipped_reason: string | null;
          note: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          supplement_log_id: string;
          log_date?: string;
          taken?: boolean;
          taken_at?: string | null;
          skipped_reason?: string | null;
          note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          taken?: boolean;
          taken_at?: string | null;
          skipped_reason?: string | null;
          note?: string | null;
          updated_at?: string;
        };
      };

      ocr_sessions: {
        Row: {
          id: string;
          user_id: string;
          image_storage_path: string;
          raw_text: string | null;
          normalized_result: Json | null; // OCRNormalizeResponse shape
          overall_confidence: number | null;
          status: 'pending' | 'reviewed' | 'dismissed';
          created_at: string;
          reviewed_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          image_storage_path: string;
          raw_text?: string | null;
          normalized_result?: Json | null;
          overall_confidence?: number | null;
          status?: 'pending' | 'reviewed' | 'dismissed';
          created_at?: string;
          reviewed_at?: string | null;
        };
        // Authenticated clients may ONLY update status → 'dismissed'.
        // All other updates must go through /backend-api (service_role).
        // See migration 20260411000006_ocr_sessions_rls_tighten.sql.
        Update: {
          status?: 'dismissed'; // Only 'dismissed' is allowed for authenticated role
        };
      };

      nutrient_entries: {
        Row: {
          id: string;
          supplement_log_id: string;
          catalog_id: string | null;
          name: string;
          quantity: number | null;
          unit: 'mg' | 'mcg' | 'IU' | 'g' | null;
          source_text: string | null; // immutable OCR audit field
          match_confidence: number | null; // immutable audit field (0–1)
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          supplement_log_id: string;
          catalog_id?: string | null;
          name: string;
          quantity?: number | null;
          unit?: 'mg' | 'mcg' | 'IU' | 'g' | null;
          source_text?: string | null;
          match_confidence?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          catalog_id?: string | null;
          name?: string;
          quantity?: number | null;
          unit?: 'mg' | 'mcg' | 'IU' | 'g' | null;
          // source_text and match_confidence are immutable — never update
        };
      };

      recent_state_logs: {
        Row: {
          id: string;
          user_id: string;
          fatigue: boolean;
          poor_sleep: boolean;
          stress: boolean;
          stomach_discomfort: boolean;
          soreness: boolean;
          low_appetite: boolean;
          custom_note: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          fatigue?: boolean;
          poor_sleep?: boolean;
          stress?: boolean;
          stomach_discomfort?: boolean;
          soreness?: boolean;
          low_appetite?: boolean;
          custom_note?: string | null;
          created_at?: string;
        };
        Update: {
          fatigue?: boolean;
          poor_sleep?: boolean;
          stress?: boolean;
          stomach_discomfort?: boolean;
          soreness?: boolean;
          low_appetite?: boolean;
          custom_note?: string | null;
        };
      };

      wearable_daily_metrics: {
        Row: {
          id: string;
          user_id: string;
          source: string;
          metric_date: string;
          sleep_hours: number | null;
          deep_sleep_hours: number | null;
          rem_sleep_hours: number | null;
          core_sleep_hours: number | null;
          resting_hr_bpm: number | null;
          hr_p10_bpm: number | null;
          hr_p50_bpm: number | null;
          hr_p90_bpm: number | null;
          hrv_sdnn_ms: number | null;
          respiration_rate: number | null;
          workouts_summary: Json;
          training_load_7d: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
      };

      wearable_connections: {
        Row: {
          id: string;
          user_id: string;
          source: string;
          scope_status: Json;
          last_synced_at: string | null;
          last_attempted_at: string | null;
          last_error: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
      };

      recovery_summaries: {
        Row: {
          id: string;
          user_id: string;
          as_of: string;
          recovery_status: 'strained' | 'balanced' | 'fresh' | 'insufficient_data';
          uncertainty_level: 'low' | 'medium' | 'high';
          caution_signals: Json;
          suggested_focus_areas: string[];
          subjective_state_alignment: string;
          missing_data_warnings: string[];
          suggested_evidence_topics: string[];
          input_snapshot: Json;
          rules_version: string;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
      };

      analysis_runs: {
        Row: {
          id: string;
          user_id: string;
          input_snapshot: Json; // array of supplement_log + nutrient_entries
          rules_version: string; // e.g. '1.0.0'
          status: 'pending' | 'completed' | 'failed';
          error_message: string | null;
          created_at: string;
          completed_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          input_snapshot: Json;
          rules_version: string;
          status?: 'pending' | 'completed' | 'failed';
          error_message?: string | null;
          created_at?: string;
          completed_at?: string | null;
        };
        Update: {
          status?: 'pending' | 'completed' | 'failed';
          error_message?: string | null;
          completed_at?: string | null;
          // input_snapshot and rules_version are immutable
        };
      };

      analysis_results: {
        Row: {
          id: string;
          analysis_run_id: string;
          user_id: string;
          overall_status: 'on_track' | 'attention_needed' | 'incomplete';
          summary_counts: {
            reduce: number;
            keep: number;
            consider_adding: number;
            unclassified: number;
          };
          summary_display: {
            headline_key: string;
            body_key: string;
            body_params: { count: number };
          };
          classifications: Array<{
            nutrient_entry_id: string;
            catalog_id: string | null;
            name: string;
            quantity: number | null;
            unit: string;
            classification: 'reduce' | 'keep' | 'consider_adding' | 'unclassified';
            reason_code:
              | 'WITHIN_RANGE'
              | 'ABOVE_UPPER_LIMIT'
              | 'BELOW_REFERENCE_INTAKE'
              | 'DUPLICATE_NUTRIENT'
              | 'UNMATCHED_CATALOG'
              | 'MISSING_QUANTITY';
          }>;
          created_at: string;
        };
        // Fully immutable — no Insert or Update types exposed.
        // analysis_results are written exclusively by /backend-api (service_role).
        Insert: never;
        Update: never;
      };

      api_idempotency_keys: {
        Row: {
          id: string;
          user_id: string;
          endpoint: string;
          idempotency_key: string;
          request_hash: string;
          response_snapshot: Json;
          created_at: string;
        };
        Insert: never; // service_role only
        Update: never;
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
  };
}

// ---------------------------------------------------------------------------
// Convenience type helpers — match Supabase's generated client pattern
// ---------------------------------------------------------------------------

/** Row type for a given table — the shape returned by SELECT queries. */
export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row'];

/** Insert type for a given table. */
export type TablesInsert<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Insert'];

/** Update type for a given table. */
export type TablesUpdate<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Update'];
