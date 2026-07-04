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
      app_settings: {
        Row: {
          team_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          team_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          team_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      calendar_events: {
        Row: {
          case_id: string | null
          created_at: string
          created_by: string | null
          deal_id: string | null
          description: string | null
          ends_at: string | null
          event_type: Database["public"]["Enums"]["event_type"]
          id: string
          lead_id: string | null
          location: string | null
          owner_id: string | null
          starts_at: string
          team_id: string
          title: string
        }
        Insert: {
          case_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          description?: string | null
          ends_at?: string | null
          event_type?: Database["public"]["Enums"]["event_type"]
          id?: string
          lead_id?: string | null
          location?: string | null
          owner_id?: string | null
          starts_at: string
          team_id?: string
          title: string
        }
        Update: {
          case_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          description?: string | null
          ends_at?: string | null
          event_type?: Database["public"]["Enums"]["event_type"]
          id?: string
          lead_id?: string | null
          location?: string | null
          owner_id?: string | null
          starts_at?: string
          team_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_events_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      case_events: {
        Row: {
          case_id: string
          created_at: string
          created_by: string | null
          description: string | null
          event_date: string
          event_type: string | null
          id: string
          team_id: string
        }
        Insert: {
          case_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          event_date?: string
          event_type?: string | null
          id?: string
          team_id?: string
        }
        Update: {
          case_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          event_date?: string
          event_type?: string | null
          id?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_events_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      cases: {
        Row: {
          case_number: string | null
          case_type: Database["public"]["Enums"]["case_type"]
          client_id: string | null
          court: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          lawyer_id: string | null
          next_hearing: string | null
          opponent: string | null
          stage: Database["public"]["Enums"]["case_stage"]
          statute_deadline: string | null
          team_id: string
          title: string
          updated_at: string
        }
        Insert: {
          case_number?: string | null
          case_type?: Database["public"]["Enums"]["case_type"]
          client_id?: string | null
          court?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          lawyer_id?: string | null
          next_hearing?: string | null
          opponent?: string | null
          stage?: Database["public"]["Enums"]["case_stage"]
          statute_deadline?: string | null
          team_id?: string
          title: string
          updated_at?: string
        }
        Update: {
          case_number?: string | null
          case_type?: Database["public"]["Enums"]["case_type"]
          client_id?: string | null
          court?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          lawyer_id?: string | null
          next_hearing?: string | null
          opponent?: string | null
          stage?: Database["public"]["Enums"]["case_stage"]
          statute_deadline?: string | null
          team_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cases_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cases_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_members: {
        Row: {
          chat_id: string
          created_at: string
          id: string
          last_read_at: string
          team_id: string
          user_id: string
        }
        Insert: {
          chat_id: string
          created_at?: string
          id?: string
          last_read_at?: string
          team_id?: string
          user_id: string
        }
        Update: {
          chat_id?: string
          created_at?: string
          id?: string
          last_read_at?: string
          team_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_members_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "chats"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          author_id: string | null
          body: string | null
          chat_id: string
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["chat_message_kind"]
          meta: Json
          team_id: string
        }
        Insert: {
          author_id?: string | null
          body?: string | null
          chat_id: string
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["chat_message_kind"]
          meta?: Json
          team_id?: string
        }
        Update: {
          author_id?: string | null
          body?: string | null
          chat_id?: string
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["chat_message_kind"]
          meta?: Json
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "chats"
            referencedColumns: ["id"]
          },
        ]
      }
      chats: {
        Row: {
          created_at: string
          created_by: string | null
          entity_id: string | null
          entity_type: string | null
          id: string
          kind: Database["public"]["Enums"]["chat_kind"]
          team_id: string
          title: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          kind: Database["public"]["Enums"]["chat_kind"]
          team_id?: string
          title?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["chat_kind"]
          team_id?: string
          title?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      client_communications: {
        Row: {
          body: string | null
          channel: string
          client_id: string
          created_at: string
          created_by: string | null
          direction: string | null
          id: string
          occurred_at: string
          subject: string | null
          team_id: string
        }
        Insert: {
          body?: string | null
          channel?: string
          client_id: string
          created_at?: string
          created_by?: string | null
          direction?: string | null
          id?: string
          occurred_at?: string
          subject?: string | null
          team_id?: string
        }
        Update: {
          body?: string | null
          channel?: string
          client_id?: string
          created_at?: string
          created_by?: string | null
          direction?: string | null
          id?: string
          occurred_at?: string
          subject?: string | null
          team_id?: string
        }
        Relationships: []
      }
      client_custom_fields: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          field_key: string
          field_value: string | null
          id: string
          team_id: string
        }
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          field_key: string
          field_value?: string | null
          id?: string
          team_id?: string
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          field_key?: string
          field_value?: string | null
          id?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_custom_fields_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_custom_fields_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          address: string | null
          company_id: string | null
          created_at: string
          created_by: string | null
          email: string | null
          id: string
          inn: string | null
          name: string
          notes: string | null
          phone: string | null
          position: string | null
          responsible_id: string | null
          team_id: string
          type: Database["public"]["Enums"]["client_type"]
          updated_at: string
        }
        Insert: {
          address?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          inn?: string | null
          name: string
          notes?: string | null
          phone?: string | null
          position?: string | null
          responsible_id?: string | null
          team_id?: string
          type?: Database["public"]["Enums"]["client_type"]
          updated_at?: string
        }
        Update: {
          address?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          inn?: string | null
          name?: string
          notes?: string | null
          phone?: string | null
          position?: string | null
          responsible_id?: string | null
          team_id?: string
          type?: Database["public"]["Enums"]["client_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "clients_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_comments: {
        Row: {
          author_id: string
          body: string
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          team_id: string
        }
        Insert: {
          author_id: string
          body: string
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          team_id?: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_comments_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_history: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity_id: string
          entity_type: string
          field: string | null
          id: string
          new_value: string | null
          old_value: string | null
          team_id: string
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity_id: string
          entity_type: string
          field?: string | null
          id?: string
          new_value?: string | null
          old_value?: string | null
          team_id?: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          field?: string | null
          id?: string
          new_value?: string | null
          old_value?: string | null
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_history_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_pipelines: {
        Row: {
          created_at: string
          entity_type: string
          id: string
          name: string
          position: number
          team_id: string
        }
        Insert: {
          created_at?: string
          entity_type: string
          id?: string
          name: string
          position?: number
          team_id?: string
        }
        Update: {
          created_at?: string
          entity_type?: string
          id?: string
          name?: string
          position?: number
          team_id?: string
        }
        Relationships: []
      }
      crm_stages: {
        Row: {
          archived: boolean
          color: string | null
          created_at: string
          entity_type: string
          id: string
          is_lost: boolean
          is_won: boolean
          key: string
          name: string
          pipeline_id: string
          position: number
          team_id: string
        }
        Insert: {
          archived?: boolean
          color?: string | null
          created_at?: string
          entity_type: string
          id?: string
          is_lost?: boolean
          is_won?: boolean
          key: string
          name: string
          pipeline_id: string
          position?: number
          team_id?: string
        }
        Update: {
          archived?: boolean
          color?: string | null
          created_at?: string
          entity_type?: string
          id?: string
          is_lost?: boolean
          is_won?: boolean
          key?: string
          name?: string
          pipeline_id?: string
          position?: number
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_stages_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "crm_pipelines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_stages_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_attachments: {
        Row: {
          created_at: string
          created_by: string | null
          deal_id: string
          id: string
          kind: string
          storage_path: string | null
          team_id: string
          title: string | null
          url: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          deal_id: string
          id?: string
          kind: string
          storage_path?: string | null
          team_id?: string
          title?: string | null
          url: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deal_id?: string
          id?: string
          kind?: string
          storage_path?: string | null
          team_id?: string
          title?: string | null
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_attachments_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      deals: {
        Row: {
          amount: number | null
          case_number: string | null
          client_id: string | null
          close_date: string | null
          court_name: string | null
          court_url: string | null
          created_at: string
          created_by: string | null
          defendant: string | null
          id: string
          instances: Json
          judge: string | null
          notes: string | null
          pipeline_id: string | null
          plaintiff: string | null
          responsible_id: string | null
          stage: string
          team_id: string
          title: string
          updated_at: string
        }
        Insert: {
          amount?: number | null
          case_number?: string | null
          client_id?: string | null
          close_date?: string | null
          court_name?: string | null
          court_url?: string | null
          created_at?: string
          created_by?: string | null
          defendant?: string | null
          id?: string
          instances?: Json
          judge?: string | null
          notes?: string | null
          pipeline_id?: string | null
          plaintiff?: string | null
          responsible_id?: string | null
          stage?: string
          team_id?: string
          title: string
          updated_at?: string
        }
        Update: {
          amount?: number | null
          case_number?: string | null
          client_id?: string | null
          close_date?: string | null
          court_name?: string | null
          court_url?: string | null
          created_at?: string
          created_by?: string | null
          defendant?: string | null
          id?: string
          instances?: Json
          judge?: string | null
          notes?: string | null
          pipeline_id?: string | null
          plaintiff?: string | null
          responsible_id?: string | null
          stage?: string
          team_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "deals_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "crm_pipelines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      document_templates: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          doc_type: string | null
          id: string
          team_id: string
          title: string
        }
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          doc_type?: string | null
          id?: string
          team_id?: string
          title: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          doc_type?: string | null
          id?: string
          team_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_templates_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          case_id: string | null
          client_id: string | null
          content: string | null
          created_at: string
          created_by: string | null
          doc_type: string | null
          file_url: string | null
          id: string
          team_id: string
          title: string
          updated_at: string
        }
        Insert: {
          case_id?: string | null
          client_id?: string | null
          content?: string | null
          created_at?: string
          created_by?: string | null
          doc_type?: string | null
          file_url?: string | null
          id?: string
          team_id?: string
          title: string
          updated_at?: string
        }
        Update: {
          case_id?: string | null
          client_id?: string | null
          content?: string | null
          created_at?: string
          created_by?: string | null
          doc_type?: string | null
          file_url?: string | null
          id?: string
          team_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          amount: number
          case_id: string | null
          client_id: string | null
          created_at: string
          created_by: string | null
          due_date: string | null
          id: string
          issue_date: string
          notes: string | null
          number: string | null
          paid_date: string | null
          status: Database["public"]["Enums"]["invoice_status"]
          team_id: string
          transaction_type: string
          updated_at: string
        }
        Insert: {
          amount?: number
          case_id?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          id?: string
          issue_date?: string
          notes?: string | null
          number?: string | null
          paid_date?: string | null
          status?: Database["public"]["Enums"]["invoice_status"]
          team_id?: string
          transaction_type?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          case_id?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          id?: string
          issue_date?: string
          notes?: string | null
          number?: string | null
          paid_date?: string | null
          status?: Database["public"]["Enums"]["invoice_status"]
          team_id?: string
          transaction_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          amount: number | null
          client_id: string | null
          created_at: string
          created_by: string | null
          id: string
          name: string
          notes: string | null
          pipeline_id: string | null
          responsible_id: string | null
          source: string | null
          stage: string
          team_id: string
          updated_at: string
        }
        Insert: {
          amount?: number | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          notes?: string | null
          pipeline_id?: string | null
          responsible_id?: string | null
          source?: string | null
          stage?: string
          team_id?: string
          updated_at?: string
        }
        Update: {
          amount?: number | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          notes?: string | null
          pipeline_id?: string | null
          responsible_id?: string | null
          source?: string | null
          stage?: string
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leads_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "crm_pipelines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          phone: string | null
          position: string | null
          team_id: string | null
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          phone?: string | null
          position?: string | null
          team_id?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          phone?: string | null
          position?: string | null
          team_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      task_boards: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          position: number
          team_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          position?: number
          team_id?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          position?: number
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_boards_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      task_comments: {
        Row: {
          author_id: string | null
          body: string
          created_at: string
          id: string
          task_id: string
          team_id: string
        }
        Insert: {
          author_id?: string | null
          body: string
          created_at?: string
          id?: string
          task_id: string
          team_id?: string
        }
        Update: {
          author_id?: string | null
          body?: string
          created_at?: string
          id?: string
          task_id?: string
          team_id?: string
        }
        Relationships: []
      }
      task_statuses: {
        Row: {
          board_id: string
          color: string | null
          created_at: string
          created_by: string | null
          id: string
          key: string
          name: string
          position: number
          team_id: string
        }
        Insert: {
          board_id: string
          color?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          key: string
          name: string
          position?: number
          team_id?: string
        }
        Update: {
          board_id?: string
          color?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          key?: string
          name?: string
          position?: number
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_statuses_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "task_boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_statuses_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          assignee_id: string | null
          board_id: string | null
          case_id: string | null
          client_id: string | null
          created_at: string
          created_by: string | null
          deal_id: string | null
          description: string | null
          due_date: string | null
          id: string
          lead_id: string | null
          priority: string
          status: string
          team_id: string
          title: string
          updated_at: string
        }
        Insert: {
          assignee_id?: string | null
          board_id?: string | null
          case_id?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          lead_id?: string | null
          priority?: string
          status?: string
          team_id?: string
          title: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          board_id?: string | null
          case_id?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          deal_id?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          lead_id?: string | null
          priority?: string
          status?: string
          team_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "task_boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      team_invitations: {
        Row: {
          accepted: boolean
          created_at: string
          email: string
          id: string
          invited_by: string | null
          role: Database["public"]["Enums"]["app_role"]
          team_id: string
        }
        Insert: {
          accepted?: boolean
          created_at?: string
          email: string
          id?: string
          invited_by?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          team_id?: string
        }
        Update: {
          accepted?: boolean
          created_at?: string
          email?: string
          id?: string
          invited_by?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_invitations_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      time_entries: {
        Row: {
          case_id: string | null
          created_at: string
          description: string | null
          entry_date: string
          hours: number
          id: string
          rate: number
          team_id: string
          user_id: string
        }
        Insert: {
          case_id?: string | null
          created_at?: string
          description?: string | null
          entry_date?: string
          hours?: number
          id?: string
          rate?: number
          team_id?: string
          user_id: string
        }
        Update: {
          case_id?: string | null
          created_at?: string
          description?: string | null
          entry_date?: string
          hours?: number
          id?: string
          rate?: number
          team_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "time_entries_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      user_hidden_pages: {
        Row: {
          created_at: string
          id: string
          page_key: string
          team_id: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          page_key: string
          team_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          page_key?: string
          team_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_hidden_pages_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          team_id: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          team_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          team_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      create_team_for_current_user: { Args: { _name: string }; Returns: string }
      current_team_id: { Args: never; Returns: string }
      ensure_entity_chat: {
        Args: {
          _entity_id: string
          _entity_type: string
          _kind: Database["public"]["Enums"]["chat_kind"]
          _members: string[]
          _team_id: string
          _title: string
        }
        Returns: string
      }
      ensure_profile_for_current_user: { Args: never; Returns: string }
      ensure_team_general_chat: { Args: { _team_id: string }; Returns: string }
      get_or_create_direct_chat: {
        Args: { _other_user_id: string }
        Returns: string
      }
      get_user_team_id: { Args: { _uid: string }; Returns: string }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      is_chat_member: {
        Args: { _chat_id: string; _user_id: string }
        Returns: boolean
      }
      join_chat: { Args: { _chat_id: string }; Returns: undefined }
      list_chats_overview: {
        Args: never
        Returns: {
          created_at: string
          created_by: string
          entity_id: string
          entity_type: string
          id: string
          kind: Database["public"]["Enums"]["chat_kind"]
          last_message_author_id: string
          last_message_body: string
          last_message_created_at: string
          last_message_id: string
          last_message_kind: Database["public"]["Enums"]["chat_message_kind"]
          last_message_meta: Json
          member_ids: string[]
          other_avatar_url: string
          other_email: string
          other_full_name: string
          other_user_id: string
          team_id: string
          title: string
          unread_count: number
          updated_at: string
        }[]
      }
      mark_all_chats_read: { Args: never; Returns: number }
      mark_chat_read: { Args: { _chat_id: string }; Returns: undefined }
      notify_overdue_tasks: { Args: { _team_id: string }; Returns: number }
      post_system_message: {
        Args: { _body: string; _chat_id: string; _meta: Json; _team_id: string }
        Returns: undefined
      }
      seed_default_crm_stages: {
        Args: { _team_id: string }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "admin" | "lawyer" | "assistant" | "receptionist" | "it"
      case_stage:
        | "intake"
        | "preparation"
        | "filed"
        | "hearing"
        | "judgment"
        | "appeal"
        | "closed"
      case_type:
        | "civil"
        | "criminal"
        | "administrative"
        | "arbitration"
        | "family"
        | "labor"
        | "other"
      chat_kind: "task" | "deal" | "lead" | "direct" | "group"
      chat_message_kind: "text" | "system" | "file"
      client_type: "individual" | "company"
      deal_stage:
        | "consultation"
        | "contract"
        | "in_progress"
        | "payment"
        | "closed_won"
        | "closed_lost"
      event_type: "hearing" | "meeting" | "deadline" | "call" | "other"
      invoice_status: "draft" | "sent" | "paid" | "overdue" | "cancelled"
      lead_stage: "new" | "contacted" | "qualified" | "converted" | "lost"
      task_status: "todo" | "in_progress" | "done" | "cancelled"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "lawyer", "assistant", "receptionist", "it"],
      case_stage: [
        "intake",
        "preparation",
        "filed",
        "hearing",
        "judgment",
        "appeal",
        "closed",
      ],
      case_type: [
        "civil",
        "criminal",
        "administrative",
        "arbitration",
        "family",
        "labor",
        "other",
      ],
      chat_kind: ["task", "deal", "lead", "direct", "group"],
      chat_message_kind: ["text", "system", "file"],
      client_type: ["individual", "company"],
      deal_stage: [
        "consultation",
        "contract",
        "in_progress",
        "payment",
        "closed_won",
        "closed_lost",
      ],
      event_type: ["hearing", "meeting", "deadline", "call", "other"],
      invoice_status: ["draft", "sent", "paid", "overdue", "cancelled"],
      lead_stage: ["new", "contacted", "qualified", "converted", "lost"],
      task_status: ["todo", "in_progress", "done", "cancelled"],
    },
  },
} as const
