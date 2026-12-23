export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      attachments: {
        Row: {
          byte_size: number;
          created_at: string;
          document_id: string | null;
          id: string;
          message_id: string | null;
          mime: string;
          name: string;
          state: string;
          storage_path: string;
          task_id: string | null;
          uploader_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          byte_size: number;
          created_at?: string;
          document_id?: string | null;
          id: string;
          message_id?: string | null;
          mime: string;
          name: string;
          state?: string;
          storage_path: string;
          task_id?: string | null;
          uploader_id?: string | null;
          workspace_id: string;
        };
        Update: {
          byte_size?: number;
          created_at?: string;
          document_id?: string | null;
          id?: string;
          message_id?: string | null;
          mime?: string;
          name?: string;
          state?: string;
          storage_path?: string;
          task_id?: string | null;
          uploader_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "attachments_workspace_id_document_id_fkey";
            columns: ["workspace_id", "document_id"];
            isOneToOne: false;
            referencedRelation: "documents";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "attachments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attachments_workspace_id_message_id_fkey";
            columns: ["workspace_id", "message_id"];
            isOneToOne: false;
            referencedRelation: "messages";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "attachments_workspace_id_task_id_fkey";
            columns: ["workspace_id", "task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      channel_pins: {
        Row: {
          channel_id: string;
          created_at: string;
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          channel_id: string;
          created_at?: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          channel_id?: string;
          created_at?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "channel_pins_workspace_id_channel_id_fkey";
            columns: ["workspace_id", "channel_id"];
            isOneToOne: false;
            referencedRelation: "channels";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "channel_pins_workspace_id_user_id_fkey";
            columns: ["workspace_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "workspace_members";
            referencedColumns: ["workspace_id", "user_id"];
          },
        ];
      };
      channel_reads: {
        Row: {
          channel_id: string;
          last_read_at: string;
          last_read_id: string;
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          channel_id: string;
          last_read_at: string;
          last_read_id: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          channel_id?: string;
          last_read_at?: string;
          last_read_id?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "channel_reads_workspace_id_channel_id_fkey";
            columns: ["workspace_id", "channel_id"];
            isOneToOne: false;
            referencedRelation: "channels";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "channel_reads_workspace_id_user_id_fkey";
            columns: ["workspace_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "workspace_members";
            referencedColumns: ["workspace_id", "user_id"];
          },
        ];
      };
      channels: {
        Row: {
          archived_at: string | null;
          created_at: string;
          created_by: string | null;
          direct_high: string | null;
          direct_low: string | null;
          id: string;
          kind: string;
          name: string;
          project_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          direct_high?: string | null;
          direct_low?: string | null;
          id?: string;
          kind: string;
          name: string;
          project_id?: string | null;
          workspace_id: string;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          direct_high?: string | null;
          direct_low?: string | null;
          id?: string;
          kind?: string;
          name?: string;
          project_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "channels_project_fkey";
            columns: ["workspace_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "channels_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      checklist_items: {
        Row: {
          created_at: string;
          done: boolean;
          id: string;
          position: number;
          task_id: string;
          title: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          done?: boolean;
          id?: string;
          position: number;
          task_id: string;
          title: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          done?: boolean;
          id?: string;
          position?: number;
          task_id?: string;
          title?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "checklist_items_task_fkey";
            columns: ["workspace_id", "task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "checklist_items_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      document_versions: {
        Row: {
          author_id: string | null;
          content_json: NonNullable<Json>;
          created_at: string;
          document_id: string;
          id: string;
          revision: number;
          title: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_id?: string | null;
          content_json: NonNullable<Json>;
          created_at?: string;
          document_id: string;
          id?: string;
          revision: number;
          title: string;
          workspace_id: string;
        };
        Update: {
          author_id?: string | null;
          content_json?: NonNullable<Json>;
          created_at?: string;
          document_id?: string;
          id?: string;
          revision?: number;
          title?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "document_versions_workspace_id_document_id_fkey";
            columns: ["workspace_id", "document_id"];
            isOneToOne: false;
            referencedRelation: "documents";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      document_visits: {
        Row: {
          document_id: string;
          user_id: string;
          visited_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          document_id: string;
          user_id: string;
          visited_at?: string;
          workspace_id: string;
        };
        Update: {
          document_id?: string;
          user_id?: string;
          visited_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "document_visits_workspace_id_document_id_fkey";
            columns: ["workspace_id", "document_id"];
            isOneToOne: false;
            referencedRelation: "documents";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "document_visits_workspace_id_user_id_fkey";
            columns: ["workspace_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "workspace_members";
            referencedColumns: ["workspace_id", "user_id"];
          },
        ];
      };
      documents: {
        Row: {
          archived_at: string | null;
          content_json: NonNullable<Json>;
          created_at: string;
          created_by: string | null;
          id: string;
          parent_id: string | null;
          plain_text: string;
          project_id: string | null;
          revision: number;
          title: string;
          updated_at: string;
          updated_by: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          content_json: NonNullable<Json>;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          parent_id?: string | null;
          plain_text?: string;
          project_id?: string | null;
          revision?: number;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id: string;
        };
        Update: {
          archived_at?: string | null;
          content_json?: NonNullable<Json>;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          parent_id?: string | null;
          plain_text?: string;
          project_id?: string | null;
          revision?: number;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "documents_parent_fkey";
            columns: ["workspace_id", "parent_id"];
            isOneToOne: false;
            referencedRelation: "documents";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "documents_project_fkey";
            columns: ["workspace_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "documents_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      labels: {
        Row: {
          color: string;
          created_at: string;
          id: string;
          name: string;
          project_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          color: string;
          created_at?: string;
          id?: string;
          name: string;
          project_id: string;
          workspace_id: string;
        };
        Update: {
          color?: string;
          created_at?: string;
          id?: string;
          name?: string;
          project_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "labels_project_fkey";
            columns: ["workspace_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "labels_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      message_mentions: {
        Row: {
          message_id: string;
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          message_id: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          message_id?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "message_mentions_workspace_id_message_id_fkey";
            columns: ["workspace_id", "message_id"];
            isOneToOne: false;
            referencedRelation: "messages";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "message_mentions_workspace_id_user_id_fkey";
            columns: ["workspace_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "workspace_members";
            referencedColumns: ["workspace_id", "user_id"];
          },
        ];
      };
      message_tasks: {
        Row: {
          created_at: string;
          created_by: string | null;
          message_id: string;
          task_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          message_id: string;
          task_id: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          message_id?: string;
          task_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "message_tasks_workspace_id_message_id_fkey";
            columns: ["workspace_id", "message_id"];
            isOneToOne: false;
            referencedRelation: "messages";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "message_tasks_workspace_id_task_id_fkey";
            columns: ["workspace_id", "task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      messages: {
        Row: {
          author_id: string | null;
          body: string;
          channel_id: string;
          client_id: string;
          created_at: string;
          deleted_at: string | null;
          edited_at: string | null;
          id: string;
          last_reply_at: string | null;
          moderated: boolean;
          parent_id: string | null;
          pinned_at: string | null;
          pinned_by: string | null;
          quote_id: string | null;
          reply_count: number;
          reply_to_user_id: string | null;
          revision: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_id?: string | null;
          body?: string;
          channel_id: string;
          client_id: string;
          created_at?: string;
          deleted_at?: string | null;
          edited_at?: string | null;
          id?: string;
          last_reply_at?: string | null;
          moderated?: boolean;
          parent_id?: string | null;
          pinned_at?: string | null;
          pinned_by?: string | null;
          quote_id?: string | null;
          reply_count?: number;
          reply_to_user_id?: string | null;
          revision?: number;
          workspace_id: string;
        };
        Update: {
          author_id?: string | null;
          body?: string;
          channel_id?: string;
          client_id?: string;
          created_at?: string;
          deleted_at?: string | null;
          edited_at?: string | null;
          id?: string;
          last_reply_at?: string | null;
          moderated?: boolean;
          parent_id?: string | null;
          pinned_at?: string | null;
          pinned_by?: string | null;
          quote_id?: string | null;
          reply_count?: number;
          reply_to_user_id?: string | null;
          revision?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "messages_channel_fkey";
            columns: ["workspace_id", "channel_id"];
            isOneToOne: false;
            referencedRelation: "channels";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "messages_parent_fkey";
            columns: ["channel_id", "parent_id"];
            isOneToOne: false;
            referencedRelation: "messages";
            referencedColumns: ["channel_id", "id"];
          },
          {
            foreignKeyName: "messages_quote_id_fkey";
            columns: ["quote_id"];
            isOneToOne: false;
            referencedRelation: "messages";
            referencedColumns: ["id"];
          },
        ];
      };
      notification_preferences: {
        Row: {
          enabled: boolean;
          kind: string;
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          enabled: boolean;
          kind: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          enabled?: boolean;
          kind?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notification_preferences_workspace_id_user_id_fkey";
            columns: ["workspace_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "workspace_members";
            referencedColumns: ["workspace_id", "user_id"];
          },
        ];
      };
      notifications: {
        Row: {
          actor_id: string | null;
          amount: number | null;
          created_at: string;
          event_key: string;
          id: string;
          kind: string;
          message_id: string | null;
          read_at: string | null;
          recipient_id: string;
          task_id: string | null;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          amount?: number | null;
          created_at?: string;
          event_key: string;
          id?: string;
          kind: string;
          message_id?: string | null;
          read_at?: string | null;
          recipient_id: string;
          task_id?: string | null;
          workspace_id: string;
        };
        Update: {
          actor_id?: string | null;
          amount?: number | null;
          created_at?: string;
          event_key?: string;
          id?: string;
          kind?: string;
          message_id?: string | null;
          read_at?: string | null;
          recipient_id?: string;
          task_id?: string | null;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_workspace_id_message_id_fkey";
            columns: ["workspace_id", "message_id"];
            isOneToOne: false;
            referencedRelation: "messages";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "notifications_workspace_id_recipient_id_fkey";
            columns: ["workspace_id", "recipient_id"];
            isOneToOne: false;
            referencedRelation: "workspace_members";
            referencedColumns: ["workspace_id", "user_id"];
          },
          {
            foreignKeyName: "notifications_workspace_id_task_id_fkey";
            columns: ["workspace_id", "task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      profiles: {
        Row: {
          avatar_path: string | null;
          created_at: string;
          display_name: string;
          theme: string;
          timezone: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          avatar_path?: string | null;
          created_at?: string;
          display_name: string;
          theme?: string;
          timezone?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          avatar_path?: string | null;
          created_at?: string;
          display_name?: string;
          theme?: string;
          timezone?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      project_favorites: {
        Row: {
          created_at: string;
          project_id: string;
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          project_id: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          project_id?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_favorites_workspace_id_project_id_fkey";
            columns: ["workspace_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "project_favorites_workspace_id_user_id_fkey";
            columns: ["workspace_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "workspace_members";
            referencedColumns: ["workspace_id", "user_id"];
          },
        ];
      };
      projects: {
        Row: {
          archived_at: string | null;
          color: string;
          created_at: string;
          created_by: string | null;
          description: string;
          id: string;
          key: string;
          lead_id: string | null;
          name: string;
          next_task_number: number;
          revision: number;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          color: string;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          id?: string;
          key: string;
          lead_id?: string | null;
          name: string;
          next_task_number?: number;
          revision?: number;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          archived_at?: string | null;
          color?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          id?: string;
          key?: string;
          lead_id?: string | null;
          name?: string;
          next_task_number?: number;
          revision?: number;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "projects_lead_fkey";
            columns: ["workspace_id", "lead_id"];
            isOneToOne: false;
            referencedRelation: "workspace_members";
            referencedColumns: ["workspace_id", "user_id"];
          },
          {
            foreignKeyName: "projects_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      reactions: {
        Row: {
          active: boolean;
          emoji: string;
          message_id: string;
          updated_at: string;
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          emoji: string;
          message_id: string;
          updated_at?: string;
          user_id: string;
          workspace_id: string;
        };
        Update: {
          active?: boolean;
          emoji?: string;
          message_id?: string;
          updated_at?: string;
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reactions_workspace_id_message_id_fkey";
            columns: ["workspace_id", "message_id"];
            isOneToOne: false;
            referencedRelation: "messages";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      task_comments: {
        Row: {
          author_id: string | null;
          body: string;
          client_id: string;
          created_at: string;
          deleted_at: string | null;
          edited_at: string | null;
          id: string;
          task_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_id?: string | null;
          body: string;
          client_id: string;
          created_at?: string;
          deleted_at?: string | null;
          edited_at?: string | null;
          id?: string;
          task_id: string;
          workspace_id: string;
        };
        Update: {
          author_id?: string | null;
          body?: string;
          client_id?: string;
          created_at?: string;
          deleted_at?: string | null;
          edited_at?: string | null;
          id?: string;
          task_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_comments_workspace_id_task_id_fkey";
            columns: ["workspace_id", "task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      task_documents: {
        Row: {
          created_at: string;
          created_by: string | null;
          document_id: string;
          task_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          document_id: string;
          task_id: string;
          workspace_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          document_id?: string;
          task_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_documents_workspace_id_document_id_fkey";
            columns: ["workspace_id", "document_id"];
            isOneToOne: false;
            referencedRelation: "documents";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "task_documents_workspace_id_task_id_fkey";
            columns: ["workspace_id", "task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["workspace_id", "id"];
          },
        ];
      };
      task_events: {
        Row: {
          actor_id: string | null;
          created_at: string;
          event_type: string;
          id: string;
          next_value: Json | null;
          previous_value: Json | null;
          task_id: string;
          task_revision: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          event_type: string;
          id?: string;
          next_value?: Json | null;
          previous_value?: Json | null;
          task_id: string;
          task_revision: number;
          workspace_id: string;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          event_type?: string;
          id?: string;
          next_value?: Json | null;
          previous_value?: Json | null;
          task_id?: string;
          task_revision?: number;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_events_task_fkey";
            columns: ["workspace_id", "task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "task_events_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      task_labels: {
        Row: {
          label_id: string;
          task_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          label_id: string;
          task_id: string;
          workspace_id: string;
        };
        Update: {
          label_id?: string;
          task_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_labels_label_fkey";
            columns: ["workspace_id", "label_id"];
            isOneToOne: false;
            referencedRelation: "labels";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "task_labels_task_fkey";
            columns: ["workspace_id", "task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "task_labels_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      tasks: {
        Row: {
          assignee_id: string | null;
          completed_at: string | null;
          completed_by: string | null;
          created_at: string;
          created_by: string | null;
          description: string;
          due_date: string | null;
          id: string;
          number: number;
          position: number;
          priority: Database["public"]["Enums"]["task_priority"];
          project_id: string;
          revision: number;
          status: Database["public"]["Enums"]["task_status"];
          title: string;
          updated_at: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          assignee_id?: string | null;
          completed_at?: string | null;
          completed_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          due_date?: string | null;
          id?: string;
          number: number;
          position: number;
          priority?: Database["public"]["Enums"]["task_priority"];
          project_id: string;
          revision?: number;
          status?: Database["public"]["Enums"]["task_status"];
          title: string;
          updated_at?: string;
          workspace_id: string;
        };
        Update: {
          assignee_id?: string | null;
          completed_at?: string | null;
          completed_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          due_date?: string | null;
          id?: string;
          number?: number;
          position?: number;
          priority?: Database["public"]["Enums"]["task_priority"];
          project_id?: string;
          revision?: number;
          status?: Database["public"]["Enums"]["task_status"];
          title?: string;
          updated_at?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tasks_assignee_fkey";
            columns: ["workspace_id", "assignee_id"];
            isOneToOne: false;
            referencedRelation: "workspace_members";
            referencedColumns: ["workspace_id", "user_id"];
          },
          {
            foreignKeyName: "tasks_project_fkey";
            columns: ["workspace_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "tasks_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_members: {
        Row: {
          joined_at: string;
          role: Database["public"]["Enums"]["workspace_role"];
          user_id: string;
          workspace_id: string;
        };
        ComputedFields: never;
        Insert: {
          joined_at?: string;
          role: Database["public"]["Enums"]["workspace_role"];
          user_id: string;
          workspace_id: string;
        };
        Update: {
          joined_at?: string;
          role?: Database["public"]["Enums"]["workspace_role"];
          user_id?: string;
          workspace_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspaces: {
        Row: {
          archived_at: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          presence_topic: string;
          slug: string;
          timezone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          presence_topic?: string;
          slug: string;
          timezone?: string;
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          presence_topic?: string;
          slug?: string;
          timezone?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      project_progress: {
        Row: {
          done_count: number;
          project_id: string;
          total_count: number;
          workspace_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "tasks_project_fkey";
            columns: ["workspace_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["workspace_id", "id"];
          },
          {
            foreignKeyName: "tasks_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      accept_invite: { Args: { p_token: string }; Returns: string };
      add_checklist_item: { Args: { p_task: string; p_title: string }; Returns: string };
      add_task_comment: {
        Args: { p_body: string; p_client_id: string; p_task: string };
        Returns: string;
      };
      attachment_access: {
        Args: { p_attachment: string; p_user: string };
        Returns: {
          mime: string;
          name: string;
          storage_path: string;
        }[];
      };
      change_member_role: {
        Args: {
          p_role: Database["public"]["Enums"]["workspace_role"];
          p_user: string;
          p_workspace: string;
        };
        Returns: undefined;
      };
      configure_maintenance: { Args: { p_key: string; p_url: string }; Returns: undefined };
      confirm_storage_garbage: { Args: { p_paths: string[] }; Returns: undefined };
      create_channel: {
        Args: { p_command_key: string; p_name: string; p_workspace: string };
        Returns: string;
      };
      create_document: {
        Args: {
          p_command_key: string;
          p_content: Json;
          p_parent: string;
          p_project: string;
          p_title: string;
          p_workspace: string;
        };
        Returns: string;
      };
      create_invite: {
        Args: {
          p_days?: number;
          p_role: Database["public"]["Enums"]["workspace_role"];
          p_workspace: string;
        };
        Returns: {
          expires_at: string;
          invite_id: string;
          token: string;
        }[];
      };
      create_label: {
        Args: { p_color: string; p_name: string; p_project: string };
        Returns: string;
      };
      create_project: {
        Args: {
          p_color: string;
          p_command_key: string;
          p_description: string;
          p_key: string;
          p_lead: string;
          p_name: string;
          p_workspace: string;
        };
        Returns: string;
      };
      create_sample_project: {
        Args: { p_command_key: string; p_workspace: string };
        Returns: string;
      };
      create_task: {
        Args: {
          p_assignee: string;
          p_command_key: string;
          p_description: string;
          p_due_date: string;
          p_priority: string;
          p_project: string;
          p_status: string;
          p_title: string;
        };
        Returns: {
          task_id: string;
          task_number: number;
        }[];
      };
      create_task_from_message: {
        Args: {
          p_assignee: string;
          p_command_key: string;
          p_due_date: string;
          p_message: string;
          p_project: string;
          p_title: string;
        };
        Returns: {
          already_existed: boolean;
          task_id: string;
          task_number: number;
        }[];
      };
      create_workspace: {
        Args: { p_command_key: string; p_name: string; p_slug: string; p_timezone: string };
        Returns: string;
      };
      delete_checklist_item: { Args: { p_item: string }; Returns: undefined };
      delete_task_comment: { Args: { p_comment: string }; Returns: undefined };
      edit_message: {
        Args: { p_body: string; p_expected_revision: number; p_message: string };
        Returns: number;
      };
      finish_upload: { Args: { p_upload: string }; Returns: undefined };
      hide_message: { Args: { p_message: string; p_reason?: string }; Returns: undefined };
      leave_workspace: { Args: { p_workspace: string }; Returns: undefined };
      link_task_document: { Args: { p_document: string; p_task: string }; Returns: undefined };
      list_channels: {
        Args: { p_workspace: string };
        Returns: {
          archived: boolean;
          dormant: boolean;
          id: string;
          kind: string;
          last_author_id: string;
          last_body: string;
          last_deleted: boolean;
          last_file: string;
          last_message_at: string;
          last_message_id: string;
          last_read_at: string;
          name: string;
          peer_id: string;
          peer_read_at: string;
          peer_read_id: string;
          pinned_at: string;
          project_color: string;
          project_key: string;
          unread: number;
        }[];
      };
      list_invites: {
        Args: { p_workspace: string };
        Returns: {
          created_at: string;
          expires_at: string;
          id: string;
          revoked_at: string;
          role: Database["public"]["Enums"]["workspace_role"];
          used_at: string;
        }[];
      };
      list_members: {
        Args: { p_workspace: string };
        Returns: {
          avatar_path: string;
          display_name: string;
          joined_at: string;
          role: Database["public"]["Enums"]["workspace_role"];
          user_id: string;
        }[];
      };
      mark_channel_read: { Args: { p_channel: string; p_message: string }; Returns: undefined };
      mark_notifications: {
        Args: { p_ids?: string[]; p_read?: boolean; p_workspace: string };
        Returns: number;
      };
      move_document: {
        Args: { p_document: string; p_parent: string; p_project: string };
        Returns: undefined;
      };
      move_task: {
        Args: { p_before: string; p_expected_revision: number; p_status: string; p_task: string };
        Returns: {
          new_position: number;
          new_revision: number;
          new_status: string;
        }[];
      };
      open_direct: { Args: { p_user: string; p_workspace: string }; Returns: string };
      operator_status: {
        Args: { p_workspace: string };
        Returns: {
          maintenance_at: string;
          maintenance_late: boolean;
          reminders_at: string;
          reminders_late: boolean;
          stuck_uploads: number;
        }[];
      };
      preview_invite: {
        Args: { p_token: string };
        Returns: {
          is_valid: boolean;
          member_slug: string;
          role: Database["public"]["Enums"]["workspace_role"];
          workspace_name: string;
        }[];
      };
      register_object_upload: {
        Args: {
          p_byte_size: number;
          p_document: string;
          p_mime: string;
          p_name: string;
          p_task: string;
          p_user: string;
        };
        Returns: {
          storage_path: string;
          upload_id: string;
        }[];
      };
      register_upload: {
        Args: {
          p_byte_size: number;
          p_channel: string;
          p_mime: string;
          p_name: string;
          p_user: string;
        };
        Returns: {
          storage_path: string;
          upload_id: string;
        }[];
      };
      remove_member: { Args: { p_user: string; p_workspace: string }; Returns: undefined };
      remove_task_attachment: { Args: { p_attachment: string }; Returns: undefined };
      restore_document: {
        Args: { p_document: string; p_expected_revision: number; p_version: string };
        Returns: number;
      };
      revoke_invite: { Args: { p_invite: string }; Returns: undefined };
      save_document: {
        Args: {
          p_content: Json;
          p_document: string;
          p_expected_revision: number;
          p_explicit: boolean;
          p_title: string;
        };
        Returns: {
          revision: number;
          saved_at: string;
        }[];
      };
      search_workspace: {
        Args: {
          p_author?: string;
          p_channel?: string;
          p_cursor?: Json;
          p_limit?: number;
          p_project?: string;
          p_query: string;
          p_types?: string[];
          p_workspace: string;
        };
        Returns: {
          archived: boolean;
          author_id: string;
          channel_id: string;
          channel_name: string;
          cursor: Json;
          kind: string;
          number: number;
          object_id: string;
          parent_id: string;
          peer_id: string;
          project_key: string;
          snippet: string;
          status: string;
          title: string;
          updated_at: string;
        }[];
      };
      send_message: {
        Args: {
          p_body: string;
          p_channel: string;
          p_client_id: string;
          p_parent: string;
          p_quote?: string;
          p_uploads?: string[];
        };
        Returns: string;
      };
      set_avatar: { Args: { p_path: string; p_user: string }; Returns: undefined };
      set_channel_archived: {
        Args: { p_archived: boolean; p_channel: string };
        Returns: undefined;
      };
      set_channel_pin: { Args: { p_channel: string; p_pinned: boolean }; Returns: undefined };
      set_checklist_item_done: { Args: { p_done: boolean; p_item: string }; Returns: undefined };
      set_document_archived: {
        Args: { p_archived: boolean; p_document: string };
        Returns: undefined;
      };
      set_message_pin: { Args: { p_message: string; p_pinned: boolean }; Returns: undefined };
      set_notification_preference: {
        Args: { p_enabled: boolean; p_kind: string; p_workspace: string };
        Returns: undefined;
      };
      set_project_archived: {
        Args: { p_archived: boolean; p_project: string };
        Returns: undefined;
      };
      set_project_favorite: {
        Args: { p_favorite: boolean; p_project: string };
        Returns: undefined;
      };
      set_reaction: {
        Args: { p_active: boolean; p_emoji: string; p_message: string };
        Returns: undefined;
      };
      set_task_labels: { Args: { p_labels: string[]; p_task: string }; Returns: undefined };
      set_workspace_archived: {
        Args: { p_archived: boolean; p_workspace: string };
        Returns: undefined;
      };
      start_guest: {
        Args: Record<PropertyKey, never>;
        Returns: {
          channel_id: string;
          slug: string;
        }[];
      };
      take_storage_garbage: {
        Args: { p_limit?: number };
        Returns: {
          bucket: string;
          storage_path: string;
        }[];
      };
      transfer_ownership: {
        Args: { p_new_owner: string; p_workspace: string };
        Returns: undefined;
      };
      unlink_task_document: { Args: { p_document: string; p_task: string }; Returns: undefined };
      update_project: {
        Args: {
          p_color: string;
          p_description: string;
          p_expected_revision: number;
          p_lead: string;
          p_name: string;
          p_project: string;
        };
        Returns: number;
      };
      update_task: {
        Args: { p_expected_revision: number; p_patch: Json; p_task: string };
        Returns: number;
      };
      update_workspace: {
        Args: { p_name: string; p_timezone: string; p_workspace: string };
        Returns: undefined;
      };
      visit_document: { Args: { p_document: string }; Returns: undefined };
    };
    Enums: {
      task_priority: "low" | "normal" | "high" | "urgent";
      task_status: "todo" | "in_progress" | "review" | "done";
      workspace_role: "owner" | "admin" | "member" | "viewer";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      task_priority: ["low", "normal", "high", "urgent"],
      task_status: ["todo", "in_progress", "review", "done"],
      workspace_role: ["owner", "admin", "member", "viewer"],
    },
  },
} as const;
