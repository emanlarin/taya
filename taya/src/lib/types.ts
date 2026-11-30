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
  category_id: number | null;
  invite_code: string;
  created_by: string;
  created_at: string;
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
  paid_by: string;
  split_method: string;
  split_meta: Record<string, unknown>;
  notes: string | null;
  receipt_path: string | null;
  created_by: string;
  created_at: string;
  splits: { user_id: string; share_centavos: number }[];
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

export const displayName = (p?: Profile | null) => p?.nickname || p?.full_name || "Kasama";
