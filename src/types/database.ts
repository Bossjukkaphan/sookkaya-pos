export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      allowed_users: {
        Row: {
          created_at: string
          email: string
          full_name: string | null
          role: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          full_name?: string | null
          role?: string
        }
        Update: {
          created_at?: string
          email?: string
          full_name?: string | null
          role?: string
        }
        Relationships: []
      }
      assistant_chat_messages: {
        Row: {
          content: string
          created_at: string
          id: number
          role: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: never
          role: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: never
          role?: string
        }
        Relationships: []
      }
      assistant_memories: {
        Row: {
          content: string
          created_at: string
          id: number
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: never
        }
        Update: {
          content?: string
          created_at?: string
          id?: never
        }
        Relationships: []
      }
      assistant_secrets: {
        Row: {
          key: string
          updated_at: string
          value: string
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value: string
        }
        Update: {
          key?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      attendance: {
        Row: {
          checked_in_at: string
          checked_out_at: string | null
          created_by: string | null
          id: string
          staff_id: string | null
          therapist_id: string | null
          work_date: string
        }
        ComputedFields: never
        Insert: {
          checked_in_at?: string
          checked_out_at?: string | null
          created_by?: string | null
          id?: string
          staff_id?: string | null
          therapist_id?: string | null
          work_date: string
        }
        Update: {
          checked_in_at?: string
          checked_out_at?: string | null
          created_by?: string | null
          id?: string
          staff_id?: string | null
          therapist_id?: string | null
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "v_leave_balance"
            referencedColumns: ["staff_id"]
          },
          {
            foreignKeyName: "attendance_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "v_package_pool_share"
            referencedColumns: ["staff_id"]
          },
          {
            foreignKeyName: "attendance_therapist_id_fkey"
            columns: ["therapist_id"]
            isOneToOne: false
            referencedRelation: "therapists"
            referencedColumns: ["id"]
          },
        ]
      }
      backup_expenses_costtype_20260720: {
        Row: {
          category: string | null
          cost_type: string | null
          id: string | null
          item: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          cost_type?: string | null
          id?: string | null
          item?: string | null
        }
        Update: {
          category?: string | null
          cost_type?: string | null
          id?: string | null
          item?: string | null
        }
        Relationships: []
      }
      backup_sales_time_20260720: {
        Row: {
          id: string | null
          receipt_no: string | null
          sale_time: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string | null
          receipt_no?: string | null
          sale_time?: string | null
        }
        Update: {
          id?: string | null
          receipt_no?: string | null
          sale_time?: string | null
        }
        Relationships: []
      }
      backup_services_cost_20260720: {
        Row: {
          id: string | null
          material_cost: number | null
          name: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string | null
          material_cost?: number | null
          name?: string | null
        }
        Update: {
          id?: string | null
          material_cost?: number | null
          name?: string | null
        }
        Relationships: []
      }
      beds: {
        Row: {
          id: string
          is_active: boolean
          name: string
          room: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_active?: boolean
          name: string
          room: string
          sort: number
        }
        Update: {
          id?: string
          is_active?: boolean
          name?: string
          room?: string
          sort?: number
        }
        Relationships: []
      }
      bill_payments: {
        Row: {
          amount: number
          bill_key: string
          created_at: string
          created_by: string | null
          edited_at: string | null
          edited_by: string | null
          id: string
          method: string
          note: string | null
          received_at: string
          received_date: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          bill_key: string
          created_at?: string
          created_by?: string | null
          edited_at?: string | null
          edited_by?: string | null
          id?: string
          method: string
          note?: string | null
          received_at?: string
          received_date: string
        }
        Update: {
          amount?: number
          bill_key?: string
          created_at?: string
          created_by?: string | null
          edited_at?: string | null
          edited_by?: string | null
          id?: string
          method?: string
          note?: string | null
          received_at?: string
          received_date?: string
        }
        Relationships: []
      }
      credit_expiry_alerts: {
        Row: {
          expiry_date: string
          sent_at: string
          source: string
          threshold: number
          topup_id: string
        }
        ComputedFields: never
        Insert: {
          expiry_date: string
          sent_at?: string
          source: string
          threshold: number
          topup_id: string
        }
        Update: {
          expiry_date?: string
          sent_at?: string
          source?: string
          threshold?: number
          topup_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_expiry_alerts_topup_id_fkey"
            columns: ["topup_id"]
            isOneToOne: false
            referencedRelation: "member_topups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_expiry_alerts_topup_id_fkey"
            columns: ["topup_id"]
            isOneToOne: false
            referencedRelation: "v_package_topups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_expiry_alerts_topup_id_fkey"
            columns: ["topup_id"]
            isOneToOne: false
            referencedRelation: "v_topup_balances"
            referencedColumns: ["topup_id"]
          },
        ]
      }
      crm_contacts: {
        Row: {
          created_at: string
          created_by: string | null
          customer_id: string
          id: string
          list_type: string
          note: string | null
          result: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          customer_id: string
          id?: string
          list_type: string
          note?: string | null
          result: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customer_id?: string
          id?: string
          list_type?: string
          note?: string | null
          result?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_contacts_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_contacts_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "member_balances"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "crm_contacts_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_issues"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "crm_contacts_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_ltv"
            referencedColumns: ["customer_id"]
          },
        ]
      }
      cron_sends: {
        Row: {
          job: string
          run_date: string
          sent_at: string
          source: string
        }
        ComputedFields: never
        Insert: {
          job: string
          run_date: string
          sent_at?: string
          source: string
        }
        Update: {
          job?: string
          run_date?: string
          sent_at?: string
          source?: string
        }
        Relationships: []
      }
      customers: {
        Row: {
          acquisition_source: string | null
          birthday: string | null
          created_at: string
          customer_type: string
          gender: string | null
          id: string
          legacy_ref: string | null
          line_id: string | null
          name: string
          nationality: string | null
          nickname: string | null
          notes: string | null
          phone: string | null
          tags: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acquisition_source?: string | null
          birthday?: string | null
          created_at?: string
          customer_type?: string
          gender?: string | null
          id?: string
          legacy_ref?: string | null
          line_id?: string | null
          name: string
          nationality?: string | null
          nickname?: string | null
          notes?: string | null
          phone?: string | null
          tags?: string | null
          updated_at?: string
        }
        Update: {
          acquisition_source?: string | null
          birthday?: string | null
          created_at?: string
          customer_type?: string
          gender?: string | null
          id?: string
          legacy_ref?: string | null
          line_id?: string | null
          name?: string
          nationality?: string | null
          nickname?: string | null
          notes?: string | null
          phone?: string | null
          tags?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      expense_category_types: {
        Row: {
          category: string
          cost_type: string
        }
        ComputedFields: never
        Insert: {
          category: string
          cost_type: string
        }
        Update: {
          category?: string
          cost_type?: string
        }
        Relationships: []
      }
      expenses: {
        Row: {
          amount: number
          category: string
          cost_type: string
          created_at: string
          expense_date: string
          id: string
          item: string
          notes: string | null
          paid_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          category: string
          cost_type?: string
          created_at?: string
          expense_date: string
          id?: string
          item: string
          notes?: string | null
          paid_by?: string | null
        }
        Update: {
          amount?: number
          category?: string
          cost_type?: string
          created_at?: string
          expense_date?: string
          id?: string
          item?: string
          notes?: string | null
          paid_by?: string | null
        }
        Relationships: []
      }
      leave_blackout_periods: {
        Row: {
          created_at: string
          from_md: string
          id: string
          is_active: boolean
          label: string
          to_md: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_md: string
          id?: string
          is_active?: boolean
          label: string
          to_md: string
        }
        Update: {
          created_at?: string
          from_md?: string
          id?: string
          is_active?: boolean
          label?: string
          to_md?: string
        }
        Relationships: []
      }
      line_accounts: {
        Row: {
          created_at: string
          customer_id: string
          display_name: string | null
          line_user_id: string
          phone: string | null
          picture_url: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_id: string
          display_name?: string | null
          line_user_id: string
          phone?: string | null
          picture_url?: string | null
        }
        Update: {
          created_at?: string
          customer_id?: string
          display_name?: string | null
          line_user_id?: string
          phone?: string | null
          picture_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "line_accounts_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "line_accounts_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "member_balances"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "line_accounts_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_issues"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "line_accounts_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_ltv"
            referencedColumns: ["customer_id"]
          },
        ]
      }
      line_groups: {
        Row: {
          group_id: string
          last_seen_at: string
          note: string | null
        }
        ComputedFields: never
        Insert: {
          group_id: string
          last_seen_at?: string
          note?: string | null
        }
        Update: {
          group_id?: string
          last_seen_at?: string
          note?: string | null
        }
        Relationships: []
      }
      member_topup_adjustments: {
        Row: {
          created_at: string
          delta: number
          edited_by: string | null
          id: string
          reason: string | null
          topup_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delta: number
          edited_by?: string | null
          id?: string
          reason?: string | null
          topup_id: string
        }
        Update: {
          created_at?: string
          delta?: number
          edited_by?: string | null
          id?: string
          reason?: string | null
          topup_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_topup_adjustments_topup_id_fkey"
            columns: ["topup_id"]
            isOneToOne: false
            referencedRelation: "member_topups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_topup_adjustments_topup_id_fkey"
            columns: ["topup_id"]
            isOneToOne: false
            referencedRelation: "v_package_topups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_topup_adjustments_topup_id_fkey"
            columns: ["topup_id"]
            isOneToOne: false
            referencedRelation: "v_topup_balances"
            referencedColumns: ["topup_id"]
          },
        ]
      }
      member_topup_edits: {
        Row: {
          created_at: string
          edited_by: string | null
          field: string
          id: string
          new_value: string | null
          old_value: string | null
          topup_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          edited_by?: string | null
          field: string
          id?: string
          new_value?: string | null
          old_value?: string | null
          topup_id: string
        }
        Update: {
          created_at?: string
          edited_by?: string | null
          field?: string
          id?: string
          new_value?: string | null
          old_value?: string | null
          topup_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_topup_edits_topup_id_fkey"
            columns: ["topup_id"]
            isOneToOne: false
            referencedRelation: "member_topups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_topup_edits_topup_id_fkey"
            columns: ["topup_id"]
            isOneToOne: false
            referencedRelation: "v_package_topups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_topup_edits_topup_id_fkey"
            columns: ["topup_id"]
            isOneToOne: false
            referencedRelation: "v_topup_balances"
            referencedColumns: ["topup_id"]
          },
        ]
      }
      member_topups: {
        Row: {
          bonus_added: number
          cash_received: number
          created_at: string
          credit_added: number
          customer_id: string
          edited_at: string | null
          edited_by: string | null
          expiry_date: string
          id: string
          is_active: boolean
          notes: string | null
          payment_method: string
          sold_by_staff_id: string | null
          sold_by_therapist_id: string | null
          tier: string
          topup_date: string
        }
        ComputedFields: never
        Insert: {
          bonus_added: number
          cash_received: number
          created_at?: string
          credit_added: number
          customer_id: string
          edited_at?: string | null
          edited_by?: string | null
          expiry_date: string
          id?: string
          is_active?: boolean
          notes?: string | null
          payment_method: string
          sold_by_staff_id?: string | null
          sold_by_therapist_id?: string | null
          tier: string
          topup_date: string
        }
        Update: {
          bonus_added?: number
          cash_received?: number
          created_at?: string
          credit_added?: number
          customer_id?: string
          edited_at?: string | null
          edited_by?: string | null
          expiry_date?: string
          id?: string
          is_active?: boolean
          notes?: string | null
          payment_method?: string
          sold_by_staff_id?: string | null
          sold_by_therapist_id?: string | null
          tier?: string
          topup_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_topups_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_topups_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "member_balances"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "member_topups_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_issues"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "member_topups_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_ltv"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "member_topups_sold_by_staff_id_fkey"
            columns: ["sold_by_staff_id"]
            isOneToOne: false
            referencedRelation: "staff_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_topups_sold_by_staff_id_fkey"
            columns: ["sold_by_staff_id"]
            isOneToOne: false
            referencedRelation: "v_leave_balance"
            referencedColumns: ["staff_id"]
          },
          {
            foreignKeyName: "member_topups_sold_by_staff_id_fkey"
            columns: ["sold_by_staff_id"]
            isOneToOne: false
            referencedRelation: "v_package_pool_share"
            referencedColumns: ["staff_id"]
          },
          {
            foreignKeyName: "member_topups_sold_by_therapist_id_fkey"
            columns: ["sold_by_therapist_id"]
            isOneToOne: false
            referencedRelation: "therapists"
            referencedColumns: ["id"]
          },
        ]
      }
      overtime_requests: {
        Row: {
          decided_at: string | null
          decided_by: string | null
          hours: number | null
          id: string
          note: string | null
          rate_per_hour: number | null
          requested_at: string
          requested_by: string | null
          staff_id: string
          status: string
          work_date: string
        }
        ComputedFields: never
        Insert: {
          decided_at?: string | null
          decided_by?: string | null
          hours?: number | null
          id?: string
          note?: string | null
          rate_per_hour?: number | null
          requested_at?: string
          requested_by?: string | null
          staff_id: string
          status?: string
          work_date: string
        }
        Update: {
          decided_at?: string | null
          decided_by?: string | null
          hours?: number | null
          id?: string
          note?: string | null
          rate_per_hour?: number | null
          requested_at?: string
          requested_by?: string | null
          staff_id?: string
          status?: string
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "overtime_requests_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_requests_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "v_leave_balance"
            referencedColumns: ["staff_id"]
          },
          {
            foreignKeyName: "overtime_requests_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "v_package_pool_share"
            referencedColumns: ["staff_id"]
          },
        ]
      }
      payout_confirmations: {
        Row: {
          computed_amount: number
          endorsed_at: string | null
          endorsed_by: string | null
          id: string
          kind: string
          month: string
          paid_at: string
          paid_by: string
          period_no: number
          recorded_amount: number
          variance_reason: string | null
        }
        ComputedFields: never
        Insert: {
          computed_amount: number
          endorsed_at?: string | null
          endorsed_by?: string | null
          id?: string
          kind: string
          month: string
          paid_at?: string
          paid_by: string
          period_no?: number
          recorded_amount: number
          variance_reason?: string | null
        }
        Update: {
          computed_amount?: number
          endorsed_at?: string | null
          endorsed_by?: string | null
          id?: string
          kind?: string
          month?: string
          paid_at?: string
          paid_by?: string
          period_no?: number
          recorded_amount?: number
          variance_reason?: string | null
        }
        Relationships: []
      }
      point_redemptions: {
        Row: {
          code: string
          created_at: string
          customer_id: string
          expires_at: string
          id: string
          points_cost: number
          reward_id: string
          reward_name: string
          status: string
          used_at: string | null
          used_by: string | null
          used_sale_id: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          customer_id: string
          expires_at: string
          id?: string
          points_cost: number
          reward_id: string
          reward_name: string
          status?: string
          used_at?: string | null
          used_by?: string | null
          used_sale_id?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          customer_id?: string
          expires_at?: string
          id?: string
          points_cost?: number
          reward_id?: string
          reward_name?: string
          status?: string
          used_at?: string | null
          used_by?: string | null
          used_sale_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "point_redemptions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "point_redemptions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "member_balances"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "point_redemptions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_issues"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "point_redemptions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_ltv"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "point_redemptions_reward_id_fkey"
            columns: ["reward_id"]
            isOneToOne: false
            referencedRelation: "point_rewards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "point_redemptions_used_sale_id_fkey"
            columns: ["used_sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      point_rewards: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          points_cost: number
          service_id: string | null
          sort: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          points_cost: number
          service_id?: string | null
          sort?: number
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          points_cost?: number
          service_id?: string | null
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "point_rewards_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      point_transactions: {
        Row: {
          created_at: string
          created_by: string | null
          customer_id: string
          delta: number
          expires_at: string | null
          id: string
          reason: string
          redemption_id: string | null
          sale_id: string | null
          topup_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          customer_id: string
          delta: number
          expires_at?: string | null
          id?: string
          reason: string
          redemption_id?: string | null
          sale_id?: string | null
          topup_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customer_id?: string
          delta?: number
          expires_at?: string | null
          id?: string
          reason?: string
          redemption_id?: string | null
          sale_id?: string | null
          topup_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "point_transactions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "point_transactions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "member_balances"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "point_transactions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_issues"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "point_transactions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_ltv"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "point_transactions_redemption_id_fkey"
            columns: ["redemption_id"]
            isOneToOne: false
            referencedRelation: "point_redemptions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "point_transactions_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "point_transactions_topup_id_fkey"
            columns: ["topup_id"]
            isOneToOne: false
            referencedRelation: "member_topups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "point_transactions_topup_id_fkey"
            columns: ["topup_id"]
            isOneToOne: false
            referencedRelation: "v_package_topups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "point_transactions_topup_id_fkey"
            columns: ["topup_id"]
            isOneToOne: false
            referencedRelation: "v_topup_balances"
            referencedColumns: ["topup_id"]
          },
        ]
      }
      pos_reconcile_recipients: {
        Row: {
          created_at: string
          is_active: boolean
          label: string
          line_user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          is_active?: boolean
          label: string
          line_user_id: string
        }
        Update: {
          created_at?: string
          is_active?: boolean
          label?: string
          line_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pos_reconcile_recipients_line_user_id_fkey"
            columns: ["line_user_id"]
            isOneToOne: true
            referencedRelation: "line_accounts"
            referencedColumns: ["line_user_id"]
          },
        ]
      }
      pos_reconcile_reports: {
        Row: {
          checked: NonNullable<Json>
          created_at: string
          issues: NonNullable<Json>
          report_date: string
          service_count: number | null
          status: string
        }
        ComputedFields: never
        Insert: {
          checked?: NonNullable<Json>
          created_at?: string
          issues?: NonNullable<Json>
          report_date: string
          service_count?: number | null
          status: string
        }
        Update: {
          checked?: NonNullable<Json>
          created_at?: string
          issues?: NonNullable<Json>
          report_date?: string
          service_count?: number | null
          status?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          role: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          role?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          role?: string
        }
        Relationships: []
      }
      promotion_aliases: {
        Row: {
          promotion_id: string | null
          raw_key: string
          sample_text: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          promotion_id?: string | null
          raw_key: string
          sample_text?: string | null
          updated_at?: string
        }
        Update: {
          promotion_id?: string | null
          raw_key?: string
          sample_text?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "promotion_aliases_promotion_id_fkey"
            columns: ["promotion_id"]
            isOneToOne: false
            referencedRelation: "promotions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promotion_aliases_promotion_id_fkey"
            columns: ["promotion_id"]
            isOneToOne: false
            referencedRelation: "v_promo_roi"
            referencedColumns: ["promotion_id"]
          },
        ]
      }
      promotions: {
        Row: {
          blocks_member_credit: boolean
          created_at: string
          discount_pct: number | null
          id: string
          is_active: boolean
          kind: string
          name: string
        }
        ComputedFields: never
        Insert: {
          blocks_member_credit?: boolean
          created_at?: string
          discount_pct?: number | null
          id?: string
          is_active?: boolean
          kind?: string
          name: string
        }
        Update: {
          blocks_member_credit?: boolean
          created_at?: string
          discount_pct?: number | null
          id?: string
          is_active?: boolean
          kind?: string
          name?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          last_success_at: string | null
          p256dh: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          last_success_at?: string | null
          p256dh: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          last_success_at?: string | null
          p256dh?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      queue_entries: {
        Row: {
          bed_id: string | null
          bed_id_2: string | null
          booking_channel: string | null
          client_key: string | null
          created_at: string
          customer_id: string | null
          customer_name: string | null
          customer_phone: string | null
          duration_min: number
          group_id: string | null
          guest_seat: number | null
          id: string
          is_request: boolean
          line_user_id: string | null
          notes: string | null
          private_room: boolean
          queue_date: string
          reject_reason: string | null
          sale_id: string | null
          service_id: string | null
          service_name: string
          source: string
          start_time: string
          started_at: string | null
          status: string
          therapist_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bed_id?: string | null
          bed_id_2?: string | null
          booking_channel?: string | null
          client_key?: string | null
          created_at?: string
          customer_id?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          duration_min: number
          group_id?: string | null
          guest_seat?: number | null
          id?: string
          is_request?: boolean
          line_user_id?: string | null
          notes?: string | null
          private_room?: boolean
          queue_date: string
          reject_reason?: string | null
          sale_id?: string | null
          service_id?: string | null
          service_name: string
          source?: string
          start_time: string
          started_at?: string | null
          status?: string
          therapist_id?: string | null
          updated_at?: string
        }
        Update: {
          bed_id?: string | null
          bed_id_2?: string | null
          booking_channel?: string | null
          client_key?: string | null
          created_at?: string
          customer_id?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          duration_min?: number
          group_id?: string | null
          guest_seat?: number | null
          id?: string
          is_request?: boolean
          line_user_id?: string | null
          notes?: string | null
          private_room?: boolean
          queue_date?: string
          reject_reason?: string | null
          sale_id?: string | null
          service_id?: string | null
          service_name?: string
          source?: string
          start_time?: string
          started_at?: string | null
          status?: string
          therapist_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "queue_entries_bed_id_2_fkey"
            columns: ["bed_id_2"]
            isOneToOne: false
            referencedRelation: "beds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "queue_entries_bed_id_fkey"
            columns: ["bed_id"]
            isOneToOne: false
            referencedRelation: "beds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "queue_entries_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "queue_entries_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "member_balances"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "queue_entries_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_issues"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "queue_entries_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_ltv"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "queue_entries_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "queue_entries_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "queue_entries_therapist_id_fkey"
            columns: ["therapist_id"]
            isOneToOne: false
            referencedRelation: "therapists"
            referencedColumns: ["id"]
          },
        ]
      }
      receipt_counters: {
        Row: {
          counter_date: string
          last_number: number
        }
        ComputedFields: never
        Insert: {
          counter_date: string
          last_number?: number
        }
        Update: {
          counter_date?: string
          last_number?: number
        }
        Relationships: []
      }
      sale_credit_allocations: {
        Row: {
          amount: number
          created_at: string
          id: string
          sale_id: string
          topup_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          sale_id: string
          topup_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          sale_id?: string
          topup_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_credit_allocations_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_credit_allocations_topup_id_fkey"
            columns: ["topup_id"]
            isOneToOne: false
            referencedRelation: "member_topups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_credit_allocations_topup_id_fkey"
            columns: ["topup_id"]
            isOneToOne: false
            referencedRelation: "v_package_topups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_credit_allocations_topup_id_fkey"
            columns: ["topup_id"]
            isOneToOne: false
            referencedRelation: "v_topup_balances"
            referencedColumns: ["topup_id"]
          },
        ]
      }
      sales: {
        Row: {
          bed_id: string | null
          bill_id: string | null
          bonus_used: number
          booking_channel: string | null
          commission: number | null
          coupon_promo: string | null
          created_at: string
          created_by: string | null
          credit_after: number | null
          credit_used: number
          customer_id: string | null
          customer_name: string | null
          customer_phone: string | null
          discount: number
          edited_by: string | null
          group_id: string | null
          guest_seat: number | null
          id: string
          is_request: boolean
          member_status: string | null
          net_amount: number
          notes: string | null
          payment_method: string
          payments_tracked: boolean
          price_normal: number
          receipt_no: string | null
          request_fee: number
          revenue_recognize: number | null
          room_fee: number
          sale_date: string
          sale_time: string | null
          service_id: string | null
          service_name: string | null
          source: string | null
          therapist_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bed_id?: string | null
          bill_id?: string | null
          bonus_used?: number
          booking_channel?: string | null
          commission?: number | null
          coupon_promo?: string | null
          created_at?: string
          created_by?: string | null
          credit_after?: number | null
          credit_used?: number
          customer_id?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          discount?: number
          edited_by?: string | null
          group_id?: string | null
          guest_seat?: number | null
          id?: string
          is_request?: boolean
          member_status?: string | null
          net_amount: number
          notes?: string | null
          payment_method: string
          payments_tracked?: boolean
          price_normal: number
          receipt_no?: string | null
          request_fee?: number
          revenue_recognize?: number | null
          room_fee?: number
          sale_date: string
          sale_time?: string | null
          service_id?: string | null
          service_name?: string | null
          source?: string | null
          therapist_id?: string | null
          updated_at?: string
        }
        Update: {
          bed_id?: string | null
          bill_id?: string | null
          bonus_used?: number
          booking_channel?: string | null
          commission?: number | null
          coupon_promo?: string | null
          created_at?: string
          created_by?: string | null
          credit_after?: number | null
          credit_used?: number
          customer_id?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          discount?: number
          edited_by?: string | null
          group_id?: string | null
          guest_seat?: number | null
          id?: string
          is_request?: boolean
          member_status?: string | null
          net_amount?: number
          notes?: string | null
          payment_method?: string
          payments_tracked?: boolean
          price_normal?: number
          receipt_no?: string | null
          request_fee?: number
          revenue_recognize?: number | null
          room_fee?: number
          sale_date?: string
          sale_time?: string | null
          service_id?: string | null
          service_name?: string | null
          source?: string | null
          therapist_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_bed_id_fkey"
            columns: ["bed_id"]
            isOneToOne: false
            referencedRelation: "beds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "member_balances"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "sales_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_issues"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "sales_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_ltv"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "sales_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_therapist_id_fkey"
            columns: ["therapist_id"]
            isOneToOne: false
            referencedRelation: "therapists"
            referencedColumns: ["id"]
          },
        ]
      }
      services: {
        Row: {
          commission: number
          commission_old: number | null
          created_at: string
          duration_min: number | null
          id: string
          is_active: boolean
          material_cost: number | null
          name: string
          price: number
          price_old: number | null
          splits_room: boolean
        }
        ComputedFields: never
        Insert: {
          commission: number
          commission_old?: number | null
          created_at?: string
          duration_min?: number | null
          id?: string
          is_active?: boolean
          material_cost?: number | null
          name: string
          price: number
          price_old?: number | null
          splits_room?: boolean
        }
        Update: {
          commission?: number
          commission_old?: number | null
          created_at?: string
          duration_min?: number | null
          id?: string
          is_active?: boolean
          material_cost?: number | null
          name?: string
          price?: number
          price_old?: number | null
          splits_room?: boolean
        }
        Relationships: []
      }
      settings: {
        Row: {
          key: string
          value: string | null
        }
        ComputedFields: never
        Insert: {
          key: string
          value?: string | null
        }
        Update: {
          key?: string
          value?: string | null
        }
        Relationships: []
      }
      shift_plans: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          plan: string
          staff_id: string | null
          therapist_id: string | null
          work_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          plan: string
          staff_id?: string | null
          therapist_id?: string | null
          work_date: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          plan?: string
          staff_id?: string | null
          therapist_id?: string | null
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "shift_plans_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_plans_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "v_leave_balance"
            referencedColumns: ["staff_id"]
          },
          {
            foreignKeyName: "shift_plans_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "v_package_pool_share"
            referencedColumns: ["staff_id"]
          },
          {
            foreignKeyName: "shift_plans_therapist_id_fkey"
            columns: ["therapist_id"]
            isOneToOne: false
            referencedRelation: "therapists"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_members: {
        Row: {
          confirmed_on: string | null
          created_at: string
          id: string
          is_active: boolean
          is_part_time: boolean
          name: string
          role: string
          shares_package_pool: boolean
          sort: number
          started_on: string | null
          therapist_id: string | null
        }
        ComputedFields: never
        Insert: {
          confirmed_on?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          is_part_time?: boolean
          name: string
          role: string
          shares_package_pool?: boolean
          sort?: number
          started_on?: string | null
          therapist_id?: string | null
        }
        Update: {
          confirmed_on?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          is_part_time?: boolean
          name?: string
          role?: string
          shares_package_pool?: boolean
          sort?: number
          started_on?: string | null
          therapist_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_members_therapist_id_fkey"
            columns: ["therapist_id"]
            isOneToOne: true
            referencedRelation: "therapists"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_pay: {
        Row: {
          base_salary: number
          staff_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          base_salary?: number
          staff_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          base_salary?: number
          staff_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_pay_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: true
            referencedRelation: "staff_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_pay_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: true
            referencedRelation: "v_leave_balance"
            referencedColumns: ["staff_id"]
          },
          {
            foreignKeyName: "staff_pay_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: true
            referencedRelation: "v_package_pool_share"
            referencedColumns: ["staff_id"]
          },
        ]
      }
      therapist_daily_commission: {
        Row: {
          guarantee_amount: number
          id: string
          is_paid: boolean
          net_commission: number | null
          notes: string | null
          request_fee: number
          status: string | null
          therapist_id: string
          total_commission: number
          total_income: number | null
          work_date: string
        }
        ComputedFields: never
        Insert: {
          guarantee_amount?: number
          id?: string
          is_paid?: boolean
          net_commission?: number | null
          notes?: string | null
          request_fee?: number
          status?: string | null
          therapist_id: string
          total_commission?: number
          total_income?: number | null
          work_date: string
        }
        Update: {
          guarantee_amount?: number
          id?: string
          is_paid?: boolean
          net_commission?: number | null
          notes?: string | null
          request_fee?: number
          status?: string | null
          therapist_id?: string
          total_commission?: number
          total_income?: number | null
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "therapist_daily_commission_therapist_id_fkey"
            columns: ["therapist_id"]
            isOneToOne: false
            referencedRelation: "therapists"
            referencedColumns: ["id"]
          },
        ]
      }
      therapists: {
        Row: {
          created_at: string
          id: string
          name: string
          started_on: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          started_on?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          started_on?: string | null
          status?: string
        }
        Relationships: []
      }
      turn_aways: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          queue_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          queue_date: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          queue_date?: string
        }
        Relationships: []
      }
    }
    Views: {
      member_balances: {
        Row: {
          bonus_granted: number | null
          cash_paid: number | null
          created_at: string | null
          credit_balance: number | null
          credit_expired: boolean | null
          credit_granted: number | null
          customer_id: string | null
          customer_type: string | null
          name: string | null
          next_expiry: string | null
          nickname: string | null
          phone: string | null
          usable_balance: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_bill_due: {
        Row: {
          bill_key: string | null
          credit_total: number | null
          due: number | null
          net_total: number | null
          paid_total: number | null
          sale_date: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_bill_payments: {
        Row: {
          amount: number | null
          bill_key: string | null
          method: string | null
          received_date: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_card_fee_daily: {
        Row: {
          card_charged: number | null
          card_fee: number | null
          fee_date: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_commission_daily: {
        Row: {
          commission: number | null
          work_date: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_customer_issues: {
        Row: {
          bad_phone: boolean | null
          credit_balance: number | null
          customer_id: string | null
          customer_type: string | null
          dup_phone: boolean | null
          has_line: boolean | null
          last_visit: string | null
          name: string | null
          negative_credit: boolean | null
          negative_points: boolean | null
          nickname: string | null
          no_phone: boolean | null
          phone: string | null
          visits: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_customer_ltv: {
        Row: {
          avg_ticket: number | null
          customer_id: string | null
          customer_type: string | null
          first_visit: string | null
          last_visit: string | null
          lifetime_value: number | null
          name: string | null
          nickname: string | null
          phone: string | null
          visits: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_daily_summary: {
        Row: {
          bills: number | null
          cash_in: number | null
          discount_total: number | null
          heads: number | null
          net_revenue: number | null
          room_fee_total: number | null
          sale_date: string | null
          sessions: number | null
          volume: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_hourly_density: {
        Row: {
          hour: number | null
          revenue: number | null
          sessions: number | null
          weekday: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_leave_balance: {
        Row: {
          comp_entitled: number | null
          comp_payout_baht: number | null
          comp_remaining: number | null
          comp_used: number | null
          legacy_leave_used: number | null
          name: string | null
          personal_paid_days: number | null
          personal_unpaid_days: number | null
          personal_used: number | null
          probation_until: string | null
          role: string | null
          sick_paid_cap: number | null
          sick_used: number | null
          staff_id: string | null
          started_on: string | null
          year: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_monthly_member_activity: {
        Row: {
          bonus_used: number | null
          credit_used: number | null
          month: string | null
          topup_in: number | null
          volume: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_monthly_pl: {
        Row: {
          card_charged: number | null
          card_fee: number | null
          cash_in: number | null
          commission_cost: number | null
          expense_total: number | null
          fixed_cost: number | null
          guarantee_topup: number | null
          month: string | null
          net_revenue: number | null
          onetime_cost: number | null
          payroll_paid: number | null
          prev_net_revenue: number | null
          profit_accrual: number | null
          profit_cash: number | null
          sessions: number | null
          variable_cost: number | null
          ytd_net_revenue: number | null
          ytd_profit_cash: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_overtime: {
        Row: {
          amount: number | null
          decided_at: string | null
          decided_by: string | null
          hours: number | null
          id: string | null
          note: string | null
          rate_per_hour: number | null
          requested_at: string | null
          requested_by: string | null
          staff_id: string | null
          staff_name: string | null
          status: string | null
          work_date: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "overtime_requests_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_requests_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "v_leave_balance"
            referencedColumns: ["staff_id"]
          },
          {
            foreignKeyName: "overtime_requests_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "v_package_pool_share"
            referencedColumns: ["staff_id"]
          },
        ]
      }
      v_package_commission_month: {
        Row: {
          commission: number | null
          goes_to_pool: boolean | null
          month: string | null
          seller_id: string | null
          seller_kind: string | null
          seller_name: string | null
          sold_amount: number | null
          topups: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_package_month_totals: {
        Row: {
          commission_pool: number | null
          month: string | null
          pool_distributed: number | null
          pool_undistributed: number | null
          reception_pool: number | null
          sold_amount: number | null
          therapist_commission: number | null
          topups: number | null
          unassigned_amount: number | null
          unassigned_commission: number | null
          unassigned_topups: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_package_pool_share: {
        Row: {
          days: number | null
          month: string | null
          name: string | null
          pool: number | null
          share: number | null
          staff_id: string | null
          total_days: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_package_reception_pool: {
        Row: {
          month: string | null
          pool: number | null
          sold_amount: number | null
          topups: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_package_topups: {
        Row: {
          cash_received: number | null
          commission: number | null
          customer_id: string | null
          customer_name: string | null
          customer_nickname: string | null
          goes_to_pool: boolean | null
          id: string | null
          month: string | null
          sold_by_staff_id: string | null
          sold_by_therapist_id: string | null
          tier: string | null
          topup_date: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "member_topups_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_topups_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "member_balances"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "member_topups_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_issues"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "member_topups_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_ltv"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "member_topups_sold_by_staff_id_fkey"
            columns: ["sold_by_staff_id"]
            isOneToOne: false
            referencedRelation: "staff_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_topups_sold_by_staff_id_fkey"
            columns: ["sold_by_staff_id"]
            isOneToOne: false
            referencedRelation: "v_leave_balance"
            referencedColumns: ["staff_id"]
          },
          {
            foreignKeyName: "member_topups_sold_by_staff_id_fkey"
            columns: ["sold_by_staff_id"]
            isOneToOne: false
            referencedRelation: "v_package_pool_share"
            referencedColumns: ["staff_id"]
          },
          {
            foreignKeyName: "member_topups_sold_by_therapist_id_fkey"
            columns: ["sold_by_therapist_id"]
            isOneToOne: false
            referencedRelation: "therapists"
            referencedColumns: ["id"]
          },
        ]
      }
      v_point_balances: {
        Row: {
          balance: number | null
          customer_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "point_transactions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "point_transactions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "member_balances"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "point_transactions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_issues"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "point_transactions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_ltv"
            referencedColumns: ["customer_id"]
          },
        ]
      }
      v_promo_roi: {
        Row: {
          customers: number | null
          discount_given: number | null
          first_used: string | null
          kind: string | null
          last_used: string | null
          promotion_id: string | null
          promotion_name: string | null
          returning_customers: number | null
          revenue: number | null
          uses: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_promo_unmatched: {
        Row: {
          raw_key: string | null
          sample_text: string | null
          uses: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_reconcile_credit_balance: {
        Row: {
          customer_name: string | null
          customer_phone: string | null
          expiry_date: string | null
          expiry_days: number | null
          is_active: boolean | null
          remaining: number | null
          tier: string | null
          topup_date: string | null
          usable_today: boolean | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_reconcile_day: {
        Row: {
          bill_key: string | null
          booking_channel: string | null
          credit_used: number | null
          customer_name: string | null
          customer_phone: string | null
          is_request: boolean | null
          net_amount: number | null
          payment_method: string | null
          payments_tracked: boolean | null
          receipt_no: string | null
          room_fee: number | null
          sale_date: string | null
          sale_time: string | null
          service_name: string | null
          therapist_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "sales_therapist_id_fkey"
            columns: ["therapist_id"]
            isOneToOne: false
            referencedRelation: "therapists"
            referencedColumns: ["id"]
          },
        ]
      }
      v_staff_month: {
        Row: {
          base_salary: number | null
          commission: number | null
          daily_rate: number | null
          guarantee_days: number | null
          month: string | null
          month_base_salary: number | null
          name: string | null
          net_salary: number | null
          ot_amount: number | null
          ot_days: number | null
          package_commission: number | null
          package_topups: number | null
          reception_days: number | null
          role: string | null
          salary_deduction: number | null
          shares_package_pool: boolean | null
          staff_id: string | null
          started_on: string | null
          therapist_days: number | null
          therapist_id: string | null
          total_income: number | null
          unpaid_leave_days: number | null
          unpaid_leave_deduction: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "staff_members_therapist_id_fkey"
            columns: ["therapist_id"]
            isOneToOne: true
            referencedRelation: "therapists"
            referencedColumns: ["id"]
          },
        ]
      }
      v_staff_month_days: {
        Row: {
          commission: number | null
          guarantee_days: number | null
          month: string | null
          name: string | null
          ot_days: number | null
          package_topups: number | null
          reception_days: number | null
          role: string | null
          shares_package_pool: boolean | null
          staff_id: string | null
          started_on: string | null
          therapist_days: number | null
          therapist_id: string | null
          unpaid_leave_days: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "staff_members_therapist_id_fkey"
            columns: ["therapist_id"]
            isOneToOne: true
            referencedRelation: "therapists"
            referencedColumns: ["id"]
          },
        ]
      }
      v_staffing_daily: {
        Row: {
          bills: number | null
          day_class: string | null
          guarantee_shortfall_count: number | null
          idle_therapists: number | null
          is_estimated: boolean | null
          peak_concurrent_therapists: number | null
          revenue: number | null
          revenue_per_therapist: number | null
          therapists_checked_in: number | null
          turn_away_count: number | null
          work_date: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_staffing_monthly: {
        Row: {
          estimated_days: number | null
          fri_sun_revenue_per_therapist: number | null
          guarantee_shortfall_pct: number | null
          guarantee_shortfall_total: number | null
          month: string | null
          therapist_days: number | null
          turn_away_total: number | null
          weekend_days: number | null
          weekend_full_days: number | null
          weekend_full_pct: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_therapist_daily: {
        Row: {
          guarantee_amount: number | null
          is_paid: boolean | null
          net_commission: number | null
          request_fee: number | null
          sessions: number | null
          status: string | null
          therapist_id: string | null
          total_commission: number | null
          total_income: number | null
          work_date: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "sales_therapist_id_fkey"
            columns: ["therapist_id"]
            isOneToOne: false
            referencedRelation: "therapists"
            referencedColumns: ["id"]
          },
        ]
      }
      v_topup_balances: {
        Row: {
          adjusted_total: number | null
          bonus_added: number | null
          cash_received: number | null
          credit_added: number | null
          customer_id: string | null
          expiry_date: string | null
          is_active: boolean | null
          notes: string | null
          payment_method: string | null
          recognize_ratio: number | null
          remaining: number | null
          status: string | null
          tier: string | null
          topup_date: string | null
          topup_id: string | null
          used_total: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "member_topups_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_topups_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "member_balances"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "member_topups_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_issues"
            referencedColumns: ["customer_id"]
          },
          {
            foreignKeyName: "member_topups_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "v_customer_ltv"
            referencedColumns: ["customer_id"]
          },
        ]
      }
    }
    Functions: {
      app_role: { Args: Record<PropertyKey, never>; Returns: string }
      assistant_sql: { Args: { query: string }; Returns: Json }
      boss_hub_rollup: { Args: { p_from: string; p_to: string }; Returns: Json }
      cron_secret_matches: { Args: { candidate: string }; Returns: boolean }
      hourly_density: {
        Args: { from_date?: string }
        Returns: {
          hour: number
          revenue: number
          sessions: number
          weekday: number
        }[]
      }
      is_leave_blackout: { Args: { p_date: string }; Returns: boolean }
      layout_bootstrap: { Args: { p_today: string }; Returns: Json }
      leave_blackout_label: { Args: { p_date: string }; Returns: string }
      member_money_rollup: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      next_receipt_no: { Args: { p_date?: string }; Returns: string }
      ot_amount: { Args: { p_hours: number; p_rate: number }; Returns: number }
      package_commission: { Args: { p_cash: number }; Returns: number }
      package_topup_is_pooled: {
        Args: { p_sold_by_therapist_id: string }
        Returns: boolean
      }
      promo_blocks_member_credit: { Args: { txt: string }; Returns: boolean }
      promo_key: { Args: { txt: string }; Returns: string }
      setting_date: {
        Args: { p_default: string; p_key: string }
        Returns: string
      }
      setting_numeric: {
        Args: { p_default: number; p_key: string }
        Returns: number
      }
      setting_text: {
        Args: { p_default: string; p_key: string }
        Returns: string
      }
      staff_daily_rate: { Args: { p_base: number }; Returns: number }
      staff_holiday_comp_entitled: {
        Args: { p_started_on: string; p_year: number }
        Returns: number
      }
      staff_month_base_salary: {
        Args: { p_base: number; p_month: string; p_started_on: string }
        Returns: number
      }
      staff_month_net_salary: {
        Args: {
          p_base: number
          p_month: string
          p_started_on: string
          p_therapist_days: number
          p_unpaid_leave_days: number
        }
        Returns: number
      }
      staff_net_salary: {
        Args: { p_base: number; p_therapist_days: number }
        Returns: number
      }
      staff_probation_unpaid_leave_days: {
        Args: { p_month: string; p_staff_id: string }
        Returns: number
      }
      staff_probation_until: {
        Args: { p_confirmed_on: string; p_started_on: string }
        Returns: string
      }
      staff_salary_expected: { Args: { p_month: string }; Returns: number }
      staff_same_role_away_count: {
        Args: { p_date: string; p_exclude_plan_id: string; p_staff_id: string }
        Returns: number
      }
      trigger_cron_route: {
        Args: { url_secret_name: string }
        Returns: undefined
      }
      update_bill_payment_amount: {
        Args: {
          p_amount: number
          p_edited_by: string
          p_payment_id: string
          p_reason: string
        }
        Returns: number
      }
      update_bill_payment_method: {
        Args: { p_edited_by: string; p_method: string; p_payment_id: string }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
