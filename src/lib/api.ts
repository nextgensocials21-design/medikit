import { startOfDay, subDays } from "date-fns";
import { requireSupabase } from "./supabase";
import type { CaregiverInvite, Child, DoseLog, InviteAccessPayload, Medication, PlanType, Subscription } from "./types";
import { checkPremiumStatus } from "./billing";

export const fetchSubscription = async (userId: string): Promise<Subscription | null> => {
  const rc = await checkPremiumStatus();
  if (rc.isPremium) {
    return { plan: 'premium', id: 'rc', user_id: userId, started_at: new Date().toISOString(), expires_at: null, created_at: new Date().toISOString() } as Subscription;
  }

  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("subscriptions")
    .select("*")
    .eq("user_id", userId)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as Subscription | null) ?? null;
};

export const getPlan = (sub: Subscription | null): PlanType => (sub?.plan === "premium" ? "premium" : "free");

export const fetchChildren = async (userId: string): Promise<Child[]> => {
  const supabase = requireSupabase();
  const { data, error } = await supabase.from("children").select("*").eq("primary_user_id", userId).order("created_at");
  if (error) throw error;
  return (data as Child[]) ?? [];
};

export const fetchChild = async (childId: string): Promise<Child | null> => {
  const supabase = requireSupabase();
  const { data, error } = await supabase.from("children").select("*").eq("id", childId).maybeSingle();
  if (error) throw error;
  return (data as Child | null) ?? null;
};

export const upsertChild = async (payload: Partial<Child> & Pick<Child, "name" | "primary_user_id">): Promise<Child> => {
  const supabase = requireSupabase();
  let query;
  if (payload.id) {
    query = supabase.from("children").update(payload).eq("id", payload.id).select("*").single();
  } else {
    query = supabase.from("children").insert(payload).select("*").single();
  }
  const { data, error } = await query;
  if (error) {
    console.error("Supabase error:", error);
    throw new Error(error.message || "Failed to save child to database.");
  }
  return data as Child;
};

export const fetchMedicationsByChild = async (childId: string): Promise<Medication[]> => {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("medications")
    .select("*")
    .eq("child_id", childId)
    .eq("is_active", true)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data as Medication[]) ?? [];
};

export const fetchMedication = async (medicationId: string): Promise<Medication | null> => {
  const supabase = requireSupabase();
  const { data, error } = await supabase.from("medications").select("*").eq("id", medicationId).maybeSingle();
  if (error) throw error;
  return (data as Medication | null) ?? null;
};

export const saveMedication = async (
  payload: Partial<Medication> &
    Pick<Medication, "child_id" | "name" | "dosage" | "scheduled_times" | "is_active">,
): Promise<Medication> => {
  const supabase = requireSupabase();
  const { data, error } = await supabase.from("medications").upsert(payload).select("*").single();
  if (error) throw error;
  return data as Medication;
};

export const fetchDoseLogs = async (childId: string, daysLimit?: number): Promise<DoseLog[]> => {
  const supabase = requireSupabase();
  const query = supabase.from("dose_logs").select("*, medications(name, dosage)").eq("child_id", childId).order("administered_at", { ascending: false });
  if (daysLimit) {
    const fromDate = startOfDay(subDays(new Date(), daysLimit));
    query.gte("administered_at", fromDate.toISOString());
  }
  const { data, error } = await query;
  if (error) throw error;
  return (data as DoseLog[]) ?? [];
};

export const logDose = async (payload: {
  medication_id: string;
  child_id: string;
  administered_by_user_id?: string;
  administered_by_name: string;
  administered_at?: string;
  notes?: string;
  invite_token?: string;
}): Promise<DoseLog> => {
  const supabase = requireSupabase();

  if (payload.invite_token) {
    const { data, error } = await supabase.rpc("log_dose_as_guest", {
      p_token: payload.invite_token,
      p_medication_id: payload.medication_id,
      p_child_id: payload.child_id,
      p_administered_by_name: payload.administered_by_name,
      p_administered_at: payload.administered_at ?? new Date().toISOString(),
      p_notes: payload.notes ?? null,
    });
    if (error) throw error;
    return data as DoseLog;
  }

  const { data, error } = await supabase
    .from("dose_logs")
    .insert({
      medication_id: payload.medication_id,
      child_id: payload.child_id,
      administered_by_user_id: payload.administered_by_user_id ?? null,
      administered_by_name: payload.administered_by_name,
      administered_at: payload.administered_at ?? new Date().toISOString(),
      notes: payload.notes ?? null,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as DoseLog;
};

export const fetchCaregiverInvites = async (childId: string): Promise<CaregiverInvite[]> => {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("caregiver_invites")
    .select("*")
    .eq("child_id", childId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data as CaregiverInvite[]) ?? [];
};

export const createInvite = async (payload: {
  child_id: string;
  invited_by_user_id: string;
  caregiver_name: string;
  expires_at?: string | null;
}): Promise<CaregiverInvite> => {
  const supabase = requireSupabase();
  const token = crypto.randomUUID();
  const { data, error } = await supabase
    .from("caregiver_invites")
    .insert({
      child_id: payload.child_id,
      invited_by_user_id: payload.invited_by_user_id,
      caregiver_name: payload.caregiver_name,
      invite_token: token,
      expires_at: payload.expires_at ?? null,
      is_active: true,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as CaregiverInvite;
};

export const revokeInvite = async (inviteId: string): Promise<void> => {
  const supabase = requireSupabase();
  const { error } = await supabase.from("caregiver_invites").update({ is_active: false }).eq("id", inviteId);
  if (error) throw error;
};

export const fetchInviteAccess = async (token: string): Promise<InviteAccessPayload> => {
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc("get_invite_access_data", { token });
  
  if (error || !data) {
    throw new Error(error?.message || "Invalid invite token.");
  }
  
  return data as InviteAccessPayload;
};
