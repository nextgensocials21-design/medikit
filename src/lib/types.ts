export type PlanType = "free" | "premium";

export interface Child {
  id: string;
  primary_user_id: string;
  name: string;
  date_of_birth: string | null;
  photo_url: string | null;
  medical_notes: string | null;
  created_at: string;
}

export interface Medication {
  id: string;
  child_id: string;
  name: string;
  dosage: string;
  instructions: string | null;
  frequency_label: string | null;
  scheduled_times: string[];
  is_active: boolean;
  created_at: string;
}

export interface DoseLog {
  id: string;
  medication_id: string;
  child_id: string;
  administered_by_user_id: string | null;
  administered_by_name: string;
  administered_at: string;
  notes: string | null;
  created_at: string;
  medications?: {
    name: string;
    dosage: string;
  };
}

export interface CaregiverInvite {
  id: string;
  child_id: string;
  invited_by_user_id: string;
  invite_token: string;
  caregiver_name: string;
  is_active: boolean;
  expires_at: string | null;
  created_at: string;
}

export interface Subscription {
  id: string;
  user_id: string;
  plan: PlanType;
  started_at: string;
  expires_at: string | null;
}

export interface InviteAccessPayload {
  child: Pick<Child, "id" | "name" | "photo_url" | "medical_notes">;
  medications: Medication[];
  recentDoseLogs: DoseLog[];
}
