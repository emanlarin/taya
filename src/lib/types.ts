export interface Profile {
  id: string;
  full_name: string;
  nickname: string | null;
  avatar_url: string | null;
}

export interface Category {
  id: number;
  slug: string;
  label: string;
  emoji: string;
}

export interface Group {
  id: string;
  name: string;
  description: string | null;
  /** Missing until migration 0005 is applied. */
  photo_url?: string | null;
  category_id: number | null;
  invite_code: string;
  created_by: string;
  created_at: string;
  archived_at?: string | null;
}

export interface Member {
  user_id: string;
  role: "owner" | "admin" | "member";
  profile: Profile;
}

export interface Expense {
  id: string;
  group_id: string;
  name: string;
  amount_centavos: number;
  category_id: number | null;
  expense_date: string;
  /** Largest payer (kept for compatibility). null while a bill is pending. */
  paid_by: string | null;
  /** "pending" = logged, but nobody has paid the bill yet. */
  status: "pending" | "paid";
  /** Who fronted the money. Several people can pay parts of one bill. */
  payments: { user_id: string; amount_centavos: number }[];
  split_method: string;
  split_meta: Record<string, unknown>;
  notes: string | null;
  receipt_path: string | null;
  created_by: string;
  created_at: string;
  splits: { user_id: string; share_centavos: number; covered_by?: string | null }[];
}

export interface Settlement {
  id: string;
  group_id: string;
  from_user: string;
  to_user: string;
  amount_centavos: number;
  status: "pending" | "confirmed" | "rejected";
  method: string | null;
  note: string | null;
  created_by: string;
  created_at: string;
  responded_at: string | null;
  payment_method_id?: string | null;
  receipt_path?: string | null;
}

export interface Notification {
  id: string;
  group_id: string | null;
  type: string;
  title: string;
  body: string | null;
  data: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

export interface NotificationPrefs {
  expense_added: boolean;
  expense_changes: boolean;
  settlements: boolean;
  reminders: boolean;
  only_involved: boolean;
}

export interface QuickAddData {
  me: string;
  categories: Category[];
  groups: { id: string; name: string; members: Member[] }[];
}

export const displayName = (p?: Profile | null) => p?.nickname || p?.full_name || "Kasama";
