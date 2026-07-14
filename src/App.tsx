import { useEffect, useMemo, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays, differenceInMinutes, format, formatDistanceToNowStrict } from "date-fns";
import toast from "react-hot-toast";
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { useAuth } from "./context/AuthContext";
import {
  createInvite,
  fetchCaregiverInvites,
  fetchChild,
  fetchChildren,
  fetchDoseLogs,
  fetchInviteAccess,
  fetchMedication,
  fetchMedicationsByChild,
  fetchSubscription,
  getPlan,
  logDose,
  revokeInvite,
  saveMedication,
  upsertChild,
} from "./lib/api";
import { isSupabaseConfigured, supabase } from "./lib/supabase";
import { getNextScheduledAt } from "./lib/utils";
import type { DoseLog, Medication } from "./lib/types";
import { setupBilling, getOfferings } from "./lib/billing";
import type { PurchasesOffering, PurchasesPackage } from "@revenuecat/purchases-capacitor";

// Global Audio Engine to bypass iOS/Android mobile browser restrictions
const alarmAudio = new Audio("https://actions.google.com/sounds/v1/alarms/digital_watch_alarm_long.ogg");
const unlockAudio = () => {
  alarmAudio.play().then(() => {
    alarmAudio.pause();
    alarmAudio.currentTime = 0;
  }).catch(() => {});
  document.removeEventListener('touchstart', unlockAudio);
  document.removeEventListener('click', unlockAudio);
};
if (typeof document !== 'undefined') {
  document.addEventListener('touchstart', unlockAudio, { once: true });
  document.addEventListener('click', unlockAudio, { once: true });
}

function useCurrentTime() {
  const [time, setTime] = useState(Date.now());
  useEffect(() => {
    const interval = setInterval(() => setTime(Date.now()), 1000); // 1s for accurate countdown
    return () => clearInterval(interval);
  }, []);
  return time;
}

function App() {
  const { user, loading } = useAuth();
  const nav = useNavigate();
  const location = useLocation();
  const isProcessingAuth = window.location.hash.includes("access_token=") || window.location.hash.includes("id_token=");

  useEffect(() => {
    // Initialize RevenueCat for native billing
    if (user) {
      setupBilling(user.id);
    } else {
      setupBilling();
    }
  }, [user]);

  useEffect(() => {
    // Aggressive global redirect: if logged in and on a public page, go to dashboard
    if (!loading && user && (location.pathname === "/" || location.pathname === "/login" || location.pathname === "/signup")) {
      nav("/dashboard", { replace: true });
    }
  }, [user, loading, nav, location.pathname]);

  if (loading || isProcessingAuth) {
    return (
      <div className="app-shell" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div className="animate-spin" style={{ width: 32, height: 32, border: '3px solid #f1f5f9', borderTopColor: '#10b981', borderRadius: '50%', margin: '0 auto 16px' }} />
          <p style={{ fontSize: 14, color: '#64748b', fontWeight: 500 }}>Finalizing your login...</p>
        </div>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/signup" element={<AuthPage mode="signup" />} />
      <Route path="/invite/:token" element={<InvitePage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/children/new" element={<ChildFormPage />} />
          <Route path="/children/:id" element={<ChildDetailPage />} />
          <Route path="/children/:id/medications/new" element={<MedicationFormPage />} />
          <Route path="/medications/:id" element={<MedicationDetailPage />} />
          <Route path="/caregivers/:childId" element={<CaregiversPage />} />
          <Route path="/join" element={<JoinCarePage />} />
          <Route path="/children/:id/edit" element={<ChildFormPage />} />
          <Route path="/history/:childId" element={<HistoryPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/upgrade" element={<UpgradePage />} />
          <Route path="/faq" element={<FaqPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function LandingPage() {
  return (
    <div className="app-shell" style={{ background: 'linear-gradient(160deg, #10b981 0%, #059669 40%, #047857 100%)' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', padding: '40px 24px', textAlign: 'center' }}>
        <div style={{ width: 72, height: 72, borderRadius: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 24 }}>
          <img src="/logo.jpg" alt="Medi Track Logo" style={{ width: 72, height: 72, borderRadius: 20, objectFit: 'cover' }} />
        </div>
        <h1 style={{ color: 'white', fontSize: 28, fontWeight: 800, lineHeight: 1.2, letterSpacing: '-0.5px' }}>
          Never wonder<br />"did they get their medicine?" again.
        </h1>
        <p style={{ color: 'rgba(255,255,255,0.8)', fontSize: 15, marginTop: 12, maxWidth: 300, lineHeight: 1.5 }}>
          One shared log for every caregiver, always up to date in real time.
        </p>
      </div>
      <div style={{ padding: '0 24px 48px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Link to="/signup" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 52, borderRadius: 14, background: 'white', color: '#059669', fontSize: 16, fontWeight: 700, textDecoration: 'none', letterSpacing: '-0.2px' }}>Get Started Free</Link>
        <Link to="/login" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 52, borderRadius: 14, background: 'rgba(255,255,255,0.15)', color: 'white', fontSize: 16, fontWeight: 600, textDecoration: 'none', border: '1.5px solid rgba(255,255,255,0.3)' }}>Log In</Link>
        {!isSupabaseConfigured && (
          <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12, textAlign: 'center', marginTop: 8 }}>Preview mode: add Supabase keys in .env to enable auth/data.</p>
        )}
      </div>
    </div>
  );
}

function AuthPage({ mode }: { mode: "login" | "signup" }) {
  const nav = useNavigate();
  const location = useLocation();
  const { loading: authLoading } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const redirectTo = (location.state as { from?: string } | null)?.from ?? "/dashboard";
  
  if (authLoading) {
    return (
      <div className="app-shell" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div className="animate-spin" style={{ width: 32, height: 32, border: '3px solid #f1f5f9', borderTopColor: '#10b981', borderRadius: '50%', margin: '0 auto 16px' }} />
          <p style={{ fontSize: 14, color: '#64748b', fontWeight: 500 }}>Authenticating...</p>
        </div>
      </div>
    );
  }
  const submit = async () => {
    if (!supabase) {
      toast.error("Add Supabase env vars in .env first.");
      return;
    }
    if (!email || !password || (mode === "signup" && !name.trim())) {
      toast.error("Please complete all required fields.");
      return;
    }
    setLoading(true);
    try {
      if (mode === "signup") {
        const result = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: name.trim() } },
        });
        if (result.error) throw result.error;
        if (!result.data.session) {
          toast.success("Account created. Check your email to confirm, then sign in.");
          nav("/login", { replace: true });
          return;
        }
        localStorage.setItem("medikids_onboarding", "1");
        toast.success("Account created.");
        
        if ("Notification" in window && Notification.permission === "default") {
          await Notification.requestPermission().catch(() => undefined);
        }
        
        nav(redirectTo, { replace: true });
        return;
      }
      const result = await supabase.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      toast.success("Welcome back.");
      
      if ("Notification" in window && Notification.permission === "default") {
        await Notification.requestPermission().catch(() => undefined);
      }
      
      nav(redirectTo, { replace: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Authentication failed.";
      if (message.toLowerCase().includes("email not confirmed")) {
        toast.error("Please confirm your email first, then try signing in.");
      } else if (message.toLowerCase().includes("invalid login credentials")) {
        toast.error("Incorrect email or password.");
      } else {
        toast.error(message);
      }
    } finally {
      setLoading(false);
    }
  };
  return (
    <div className="app-shell" style={{ background: '#f8fafc' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '32px 24px' }}>
        <div style={{ width: 48, height: 48, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}>
          <img src="/logo.jpg" alt="Medi Track Logo" style={{ width: 48, height: 48, borderRadius: 14, objectFit: 'cover' }} />
        </div>
        <h1 style={{ fontSize: 26, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.5px' }}>
          {mode === "signup" ? "Create your account" : "Welcome back"}
        </h1>
        <p style={{ fontSize: 14, color: '#64748b', marginTop: 6 }}>
          {mode === "signup" ? "Start tracking medications for your family." : "Sign in to continue."}
        </p>
        <div style={{ marginTop: 28, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {mode === "signup" && (
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full name"
              autoComplete="name"
            />
          )}
          <input
            className="input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            type="email"
            autoComplete="email"
          />
          <input
            className="input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            type="password"
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
          />
          <button className="btn-primary w-full" onClick={submit} disabled={loading} style={{ marginTop: 4 }}>
            {loading ? "Please wait..." : mode === "signup" ? "Sign up" : "Login"}
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '12px 0' }}>
            <div style={{ flex: 1, height: 1, background: '#e2e8f0' }} />
            <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>OR</span>
            <div style={{ flex: 1, height: 1, background: '#e2e8f0' }} />
          </div>

          <button
            className="btn-secondary w-full"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, background: 'white' }}
            onClick={async () => {
              // Request permission before redirecting away
              if ("Notification" in window && Notification.permission === "default") {
                Notification.requestPermission().catch(() => undefined);
              }
              const { error } = await supabase!.auth.signInWithOAuth({
                provider: 'google',
                options: { 
                  redirectTo: window.location.origin,
                  queryParams: { access_type: 'offline', prompt: 'consent' }
                }
              });
              if (error) toast.error(error.message);
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24">
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05" />
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
            </svg>
            Continue with Google
          </button>
        </div>
        {mode === "login" ? (
          <p style={{ marginTop: 20, fontSize: 14, color: '#64748b', textAlign: 'center' }}>
            No account? <Link to="/signup" style={{ color: '#10b981', fontWeight: 600, textDecoration: 'none' }}>Create one</Link>
          </p>
        ) : (
          <p style={{ marginTop: 20, fontSize: 14, color: '#64748b', textAlign: 'center' }}>
            Already have an account? <Link to="/login" style={{ color: '#10b981', fontWeight: 600, textDecoration: 'none' }}>Log in</Link>
          </p>
        )}
      </div>
    </div>
  );
}

function DashboardPage() {
  const { user } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const children = useQuery({ queryKey: ["children", user?.id], queryFn: () => fetchChildren(user!.id), enabled: !!user && isSupabaseConfigured });
  // const sub = useQuery({ queryKey: ["subscription", user?.id], queryFn: () => fetchSubscription(user!.id), enabled: !!user && isSupabaseConfigured });
  const [overdueMap, setOverdueMap] = useState<Record<string, boolean>>({});
  const [showChildUpsell, setShowChildUpsell] = useState(false);
  const [onboardingStep, setOnboardingStep] = useState<number>(Number(localStorage.getItem("medikids_onboarding") ?? "0"));
  // const plan = getPlan(sub.data ?? null);
  const anyOverdue = Object.values(overdueMap).some(Boolean);
  const [notificationStatus, setNotificationStatus] = useState<NotificationPermission | "unsupported">("default");
  const [showPermissionModal, setShowPermissionModal] = useState(false);

  let effectiveStep = onboardingStep;
  if (children.data && children.data.length > 0) effectiveStep = Math.max(effectiveStep, 1);

  useEffect(() => {
    if (!("Notification" in window)) {
      setNotificationStatus("unsupported");
      return;
    }
    setNotificationStatus(Notification.permission);
    if (Notification.permission === "default") {
      setShowPermissionModal(true);
    }
  }, []);

  const requestPermission = () => {
    if ("Notification" in window) {
      Notification.requestPermission().then((status) => {
        setNotificationStatus(status);
        setShowPermissionModal(false);
      });
    }
  };

  useEffect(() => {
    if (!supabase || !children.data?.length) return;
    const client = supabase;
    const channel = client.channel("dose-logs-dashboard").on("postgres_changes", { event: "INSERT", schema: "public", table: "dose_logs" }, (payload) => {
      const row = payload.new as { child_id?: string; administered_by_name?: string };
      if (row.child_id && children.data.some((c) => c.id === row.child_id)) {
        qc.invalidateQueries({ queryKey: ["logs", row.child_id] });
        toast(`Updated by ${row.administered_by_name ?? "caregiver"} just now`);
      }
    }).subscribe();
    return () => { client.removeChannel(channel).catch(() => undefined); };
  }, [children.data, qc]);
  const handleAddChild = () => {
    if ((children.data?.length ?? 0) >= 1) {
      // Temporarily disabled for demo - no popup, button does nothing
      return;
    }
    nav("/children/new");
  };
  const completeStep = (step: number) => {
    const next = Math.max(onboardingStep, step);
    setOnboardingStep(next);
    localStorage.setItem("medikids_onboarding", String(next));
  };

  return (
    <div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* Greeting */}
        <div style={{ marginBottom: 4 }}>
          <p style={{ fontSize: 14, color: '#64748b' }}>Hello, {user?.user_metadata?.full_name ?? 'there'} 👋</p>
          <h2 style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.5px', marginTop: 2 }}>Dashboard</h2>
        </div>
        
        {/* Permission banner */}
        {notificationStatus === "default" && (
          <div style={{ borderRadius: 14, background: '#fef08a', padding: '12px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div>
              <p style={{ fontWeight: 700, fontSize: 13, color: '#854d0e', margin: 0 }}>Alarms are off</p>
              <p style={{ fontSize: 12, color: '#a16207', margin: '2px 0 0 0' }}>Tap to allow alarms to ring.</p>
            </div>
            <div 
              onClick={requestPermission}
              style={{
                width: 44, height: 24, borderRadius: 12, background: '#d97706',
                position: 'relative', cursor: 'pointer', flexShrink: 0,
                transition: 'background 0.3s', display: 'flex', alignItems: 'center'
              }}
            >
              <div style={{
                width: 20, height: 20, borderRadius: '50%', background: 'white',
                position: 'absolute', left: 2, transition: 'transform 0.3s',
                boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
              }} />
            </div>
          </div>
        )}
        {notificationStatus === "denied" && (
          <div style={{ borderRadius: 14, background: '#fee2e2', padding: '12px 14px' }}>
            <p style={{ fontWeight: 700, fontSize: 13, color: '#991b1b', margin: 0 }}>Alarms are blocked</p>
            <p style={{ fontSize: 12, color: '#b91c1c', margin: '2px 0 0 0' }}>Please allow notifications in your device settings to hear alarms.</p>
          </div>
        )}

        {/* Overdue alert */}
        {anyOverdue && (
          <div style={{ borderRadius: 14, background: '#fef2f2', border: '1.5px solid #fecaca', padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444', flexShrink: 0, animation: 'overduePulse 2s infinite' }} />
            <p style={{ fontSize: 13, fontWeight: 600, color: '#dc2626', margin: 0 }}>Overdue: at least one medication is late.</p>
          </div>
        )}

        {/* Onboarding guide */}
        {effectiveStep < 3 && (
          <div className="card">
            <p style={{ fontSize: 11, fontWeight: 700, color: '#10b981', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Setup guide</p>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginTop: 4 }}>Get started in 3 easy steps</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginTop: 12 }}>
              {[{ n: 1, l: 'Add person' }, { n: 2, l: 'Add med' }, { n: 3, l: 'Dose Given' }].map((s) => (
                <div key={s.n} style={{
                  borderRadius: 10, padding: '8px 6px', textAlign: 'center', fontSize: 12, fontWeight: 600,
                  background: effectiveStep >= s.n ? '#ecfdf5' : '#f8fafc',
                  color: effectiveStep >= s.n ? '#059669' : '#94a3b8',
                  border: `1px solid ${effectiveStep >= s.n ? '#d1fae5' : '#f1f5f9'}`
                }}>
                  {effectiveStep >= s.n ? '✓' : s.n} {s.l}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Loading skeleton */}
        {children.isLoading && <CardSkeleton />}

        {/* Child cards */}
        {children.data?.map((child) => (
          <ChildCard
            key={child.id}
            childId={child.id}
            caregiverName={user?.user_metadata?.full_name ?? "Parent"}
            userId={user?.id}
            onOverdueChange={(value) => setOverdueMap((prev) => ({ ...prev, [child.id]: value }))}
            onOnboardingProgress={(step) => completeStep(step)}
          />
        ))}

        {/* Empty state */}
        {!children.isLoading && !children.data?.length && (
          <div style={{ textAlign: 'center', padding: '40px 20px' }}>
            <div style={{ width: 64, height: 64, borderRadius: 20, background: '#ecfdf5', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2" strokeLinecap="round">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
            </div>
            <p style={{ fontSize: 16, fontWeight: 700, color: '#0f172a' }}>No people yet</p>
            <p style={{ fontSize: 13, color: '#64748b', marginTop: 6, lineHeight: 1.5 }}>Tap the + button to add the first person and start tracking medications.</p>
          </div>
        )}

        {/* Free plan hint temporarily disabled */}
      </div>

      {/* FAB - positioned sticky at bottom-right of scroll area */}
      <button
        type="button"
        onClick={handleAddChild}
        style={{
          position: 'sticky', bottom: 16, float: 'right', marginTop: 16, marginRight: 0,
          width: 56, height: 56, borderRadius: 16,
          background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', color: 'white',
          fontSize: 24, border: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 6px 20px rgba(16,185,129,0.35)', cursor: 'pointer', zIndex: 10
        }}
      >
        +
      </button>

      {/* Upsell modal */}
      {showChildUpsell && (
        <Modal title="Unlimited people with Premium" onClose={() => setShowChildUpsell(false)}>
          <p style={{ fontSize: 14, color: '#64748b', lineHeight: 1.5 }}>Your free plan includes 1 person profile. Upgrade to Premium to add your entire family.</p>
          <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
            <button className="btn-secondary" style={{ flex: 1 }} onClick={() => setShowChildUpsell(false)}>Not now</button>
            <Link className="btn-primary" style={{ flex: 1, textDecoration: 'none' }} to="/upgrade">Try Premium</Link>
          </div>
        </Modal>
      )}

      {/* System-like Permission Modal */}
      {showPermissionModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div style={{
            background: 'white',
            width: '100%',
            maxWidth: 340,
            borderRadius: 20,
            padding: '32px 28px 28px',
            boxShadow: '0 25px 60px -12px rgba(0, 0, 0, 0.15), 0 8px 24px -8px rgba(0, 0, 0, 0.1)',
          }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 16 }}>
              <div style={{
                width: 56, height: 56, borderRadius: '50%',
                background: 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexShrink: 0,
              }}>
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
              </div>
              <div>
                <p style={{ fontSize: 18, fontWeight: 700, color: '#0f172a', margin: 0, lineHeight: 1.4 }}>
                  Allow Alarm Notifications
                </p>
                <p style={{ fontSize: 14, color: '#64748b', margin: '8px 0 0 0', lineHeight: 1.6 }}>
                  <strong style={{ color: '#0f172a', fontWeight: 600 }}>Medi Track</strong> needs permission to send you medication alarm notifications so you never miss a dose.
                </p>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 12, marginTop: 28 }}>
              <button
                onClick={() => setShowPermissionModal(false)}
                style={{
                  flex: 1,
                  minHeight: 48,
                  borderRadius: 14,
                  background: 'transparent',
                  border: '1.5px solid #e2e8f0',
                  color: '#64748b',
                  fontWeight: 600,
                  fontSize: 14,
                  letterSpacing: '0.3px',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                }}
              >
                Deny
              </button>
              <button
                onClick={requestPermission}
                style={{
                  flex: 1,
                  minHeight: 48,
                  borderRadius: 14,
                  background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                  border: 'none',
                  color: 'white',
                  fontWeight: 700,
                  fontSize: 14,
                  letterSpacing: '0.3px',
                  cursor: 'pointer',
                  boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)',
                  transition: 'all 0.2s ease',
                }}
              >
                Allow
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ChildFormPage() {
  const { user } = useAuth();
  const nav = useNavigate();
  const { id } = useParams();

  const childQuery = useQuery({
    queryKey: ["child", id],
    queryFn: () => fetchChild(id!),
    enabled: !!id
  });

  const [name, setName] = useState("");
  const [dob, setDob] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (childQuery.data) {
      setName(childQuery.data.name || "");
      setDob(childQuery.data.date_of_birth || "");
      setNotes(childQuery.data.medical_notes || "");
    }
  }, [childQuery.data]);

  const save = useMutation({
    mutationFn: () => upsertChild({
      id: id || undefined,
      name,
      date_of_birth: dob || null,
      medical_notes: notes || null,
      primary_user_id: user!.id
    }),
    onSuccess: (c) => {
      toast.success(id ? "Profile updated." : "Child saved.");
      nav(`/children/${c.id}`);
    },
    onError: (error: any) => toast.error(error.message || "Could not save profile."),
  });

  if (childQuery.isLoading) return <div className="p-4" style={{ color: '#64748b' }}>Loading...</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <h2 style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.3px' }}>{id ? 'Edit Person' : 'Add Person'}</h2>
        <p style={{ fontSize: 13, color: '#64748b', marginTop: 4 }}>{id ? 'Update profile, date of birth, and allergies.' : 'Add the person\'s profile to start tracking medications.'}</p>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>
          <label style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6, display: 'block' }}>Person's name *</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Emma" />
        </div>
        <div>
          <label style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6, display: 'block' }}>Date of birth</label>
          <input className="input" value={dob} onChange={(e) => setDob(e.target.value)} type="date" />
        </div>
        <div>
          <label style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6, display: 'block' }}>Medical notes</label>
          <textarea className="input" style={{ minHeight: 100 }} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Allergies, conditions, weight, etc." />
        </div>
      </div>
      <button className="btn-primary w-full" onClick={() => save.mutate()} disabled={!name || save.isPending}>
        {save.isPending ? 'Saving...' : 'Save person'}
      </button>
    </div>
  );
}

function ChildDetailPage() {
  const { id } = useParams();
  const child = useQuery({ queryKey: ["child", id], queryFn: () => fetchChild(id!), enabled: !!id });
  const meds = useQuery({ queryKey: ["meds", id], queryFn: () => fetchMedicationsByChild(id!), enabled: !!id });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Profile header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div style={{ width: 56, height: 56, borderRadius: 16, background: '#ecfdf5', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 700, color: '#059669', flexShrink: 0 }}>
          {child.data?.name?.[0]?.toUpperCase() ?? 'C'}
        </div>
        <div style={{ flex: 1 }}>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: '#0f172a' }}>{child.data?.name}</h2>
          <p style={{ fontSize: 13, color: '#64748b', marginTop: 2 }}>{child.data?.medical_notes ?? 'No medical notes.'}</p>
        </div>
        <div>
          <Link className="pill-link flex items-center gap-1" to={`/children/${id}/medications/new`}>
            Add Medication
          </Link>
        </div>
      </div>
      {/* Medications list */}
      <div>
        <h3 style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginBottom: 10 }}>Active Medications</h3>
        {!meds.data?.length && <p style={{ fontSize: 13, color: '#94a3b8' }}>No medications yet. Add one above.</p>}
        {meds.data?.map((m) => (
          <Link key={m.id} to={`/medications/${m.id}`} className="card" style={{ display: 'flex', alignItems: 'center', gap: 12, textDecoration: 'none', marginBottom: 8 }}>
            <div style={{ width: 40, height: 40, borderRadius: 12, background: '#f0fdf4', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, flexShrink: 0 }}>💊</div>
            <div>
              <p style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>{m.name}</p>
              <p style={{ fontSize: 12, color: '#64748b' }}>{m.dosage}{m.instructions ? ` · ${m.instructions}` : ''}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

function MedicationFormPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [dosage, setDosage] = useState("");
  const [instructions, setInstructions] = useState("");
  const [frequency, setFrequency] = useState("");
  const [times, setTimes] = useState<string[]>(["08:00", "20:00"]);
  const save = useMutation({
    mutationFn: () => saveMedication({ child_id: id!, name, dosage, instructions, frequency_label: frequency, scheduled_times: times, is_active: true }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["meds", id] });
      toast.success("Medication saved.");
      nav('/dashboard');
    },
  });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <h2 style={{ fontSize: 22, fontWeight: 800, color: '#0f172a' }}>Add Medication</h2>
        <p style={{ fontSize: 13, color: '#64748b', marginTop: 4 }}>Set up the medication schedule.</p>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>
          <label style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6, display: 'block' }}>Medication name *</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Amoxicillin" />
        </div>
        <div>
          <label style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6, display: 'block' }}>Dosage *</label>
          <input className="input" value={dosage} onChange={(e) => setDosage(e.target.value)} placeholder="e.g. 5ml or 1 tablet" />
        </div>
        <div>
          <label style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6, display: 'block' }}>Instructions</label>
          <input className="input" value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="e.g. Give with food" />
        </div>
        <div>
          <label style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6, display: 'block' }}>Frequency</label>
          <input className="input" value={frequency} onChange={(e) => setFrequency(e.target.value)} placeholder="e.g. Twice daily" />
        </div>
        <div>
          <label style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6, display: 'block' }}>Scheduled times</label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {times.map((t, i) => (
              <input key={i} className="input" type="time" value={t} onChange={(e) => setTimes((prev) => prev.map((v, idx) => idx === i ? e.target.value : v))} />
            ))}
          </div>
          <button className="btn-secondary w-full" style={{ marginTop: 8, minHeight: 40 }} onClick={() => setTimes((prev) => [...prev, "12:00"])}>+ Add another time</button>
        </div>
      </div>
      <button className="btn-primary w-full" onClick={() => save.mutate()} disabled={!name || !dosage}>Save medication</button>
    </div>
  );
}

function MedicationDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const med = useQuery({ queryKey: ["med", id], queryFn: () => fetchMedication(id!), enabled: !!id });

  const [name, setName] = useState("");
  const [dosage, setDosage] = useState("");
  const [instructions, setInstructions] = useState("");
  const [frequency, setFrequency] = useState("");
  const [times, setTimes] = useState<string[]>([]);

  useEffect(() => {
    if (med.data) {
      setName(med.data.name || "");
      setDosage(med.data.dosage || "");
      setInstructions(med.data.instructions || "");
      setFrequency(med.data.frequency_label || "");
      setTimes(med.data.scheduled_times || []);
    }
  }, [med.data]);

  const save = useMutation({
    mutationFn: () => saveMedication({
      id: med.data!.id,
      child_id: med.data!.child_id,
      name,
      dosage,
      instructions,
      frequency_label: frequency,
      scheduled_times: times,
      is_active: med.data!.is_active
    }),
    onSuccess: async () => {
      // Invalidate ALL caches that reference this medication's data so timers
      // recalculate from the new scheduled_times immediately.
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["meds", med.data?.child_id] }),
        qc.invalidateQueries({ queryKey: ["med", med.data?.id] }),
        qc.invalidateQueries({ queryKey: ["logs", med.data?.child_id] }),
      ]);
      toast.success("Medication updated.");
      nav('/dashboard');
    },
  });

  const deactivate = useMutation({
    mutationFn: () => saveMedication({ ...med.data!, is_active: false }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["meds", med.data?.child_id] });
      toast.success("Medication deactivated.");
      nav('/dashboard');
    },
  });

  if (med.isLoading) return <div className="p-4" style={{ color: '#64748b' }}>Loading...</div>;
  if (!med.data) return <div className="p-4" style={{ color: '#ef4444' }}>Medication not found.</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <h2 style={{ fontSize: 22, fontWeight: 800, color: '#0f172a' }}>Edit Medication</h2>
        <p style={{ fontSize: 13, color: '#64748b', marginTop: 4 }}>Update the details or schedule below.</p>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>
          <label style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6, display: 'block' }}>Medication name *</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Amoxicillin" />
        </div>
        <div>
          <label style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6, display: 'block' }}>Dosage *</label>
          <input className="input" value={dosage} onChange={(e) => setDosage(e.target.value)} placeholder="e.g. 5ml or 1 tablet" />
        </div>
        <div>
          <label style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6, display: 'block' }}>Instructions</label>
          <input className="input" value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="e.g. Give with food" />
        </div>
        <div>
          <label style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6, display: 'block' }}>Frequency</label>
          <input className="input" value={frequency} onChange={(e) => setFrequency(e.target.value)} placeholder="e.g. Twice daily" />
        </div>
        <div>
          <label style={{ fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 6, display: 'block' }}>Scheduled times</label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {times.map((t, i) => (
              <div key={i} style={{ display: 'flex', gap: 8 }}>
                <input className="input" type="time" value={t} onChange={(e) => setTimes((prev) => prev.map((v, idx) => idx === i ? e.target.value : v))} style={{ flex: 1 }} />
                <button className="btn-secondary" style={{ padding: '0 12px' }} onClick={() => setTimes((prev) => prev.filter((_, idx) => idx !== i))}>X</button>
              </div>
            ))}
          </div>
          <button className="btn-secondary w-full" style={{ marginTop: 8, minHeight: 40 }} onClick={() => setTimes((prev) => [...prev, "12:00"])}>+ Add another time</button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
        <button className="btn-secondary" style={{ flex: 1 }} onClick={() => nav(-1)}>Cancel</button>
        <button className="btn-primary" style={{ flex: 2 }} onClick={() => save.mutate()} disabled={!name || !dosage || save.isPending}>Save changes</button>
      </div>

      <button style={{ marginTop: 24, fontSize: 13, fontWeight: 600, color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer', padding: '12px 0' }} onClick={() => { if (window.confirm('Are you sure you want to deactivate this medication?')) deactivate.mutate() }}>
        {deactivate.isPending ? 'Deactivating...' : 'Deactivate Medication'}
      </button>
    </div>
  );
}

function CaregiversPage() {
  const { childId } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const sub = useQuery({ queryKey: ["subscription", user?.id], queryFn: () => fetchSubscription(user!.id), enabled: !!user });
  const childrenList = useQuery({ queryKey: ["children", user?.id], queryFn: () => fetchChildren(user!.id), enabled: !!user && childId === "all" && isSupabaseConfigured });
  const child = useQuery({ queryKey: ["child", childId], queryFn: () => fetchChild(childId!), enabled: !!childId && childId !== "all" });
  const invites = useQuery({ queryKey: ["invites", childId], queryFn: () => fetchCaregiverInvites(childId!), enabled: !!childId && childId !== "all" });
  const qc = useQueryClient();
  const [caregiverName, setCaregiverName] = useState("");
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [qrName, setQrName] = useState("");
  const plan = getPlan(sub.data ?? null);
  const activeInvites = invites.data?.filter((invite) => invite.is_active) ?? [];
  const isOverLimit = plan === "free" && activeInvites.length >= 2;

  useEffect(() => {
    if (childId === "all" && childrenList.data?.length) {
      nav(`/caregivers/${childrenList.data[0].id}`, { replace: true });
    }
  }, [childId, childrenList.data, nav]);

  const create = useMutation({
    mutationFn: () =>
      createInvite({
        child_id: childId!,
        caregiver_name: caregiverName,
        invited_by_user_id: user!.id,
        expires_at: addDays(new Date(), 30).toISOString(),
      }),
    onSuccess: (invite) => {
      const url = `${window.location.origin}/invite/${invite.invite_token}`;
      setQrUrl(url);
      setQrName(caregiverName);
      setCaregiverName("");
      qc.invalidateQueries({ queryKey: ["invites", childId] });
      toast.success("Invite created!");
    },
    onError: (err: any) => toast.error(err.message || "Failed to create invite."),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => revokeInvite(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["invites", childId] }); toast.success("Invite revoked."); },
  });

  const handleShare = async (url: string, name: string) => {
    if (navigator.share) {
      try {
        await navigator.share({ title: `Medi Track - ${child.data?.name ?? 'Person'}`, text: `${name}, use this link to view ${child.data?.name ?? 'the person'}'s medications and log doses:`, url });
      } catch { /* user cancelled */ }
    } else {
      navigator.clipboard.writeText(url);
      toast.success("Link copied to clipboard!");
    }
  };

  if (childId === "all") return (
    <div style={{ textAlign: 'center', padding: '60px 20px' }}>
      {childrenList.isLoading ? <p style={{ fontSize: 13, color: '#94a3b8' }}>Loading...</p> : !childrenList.data?.length ? (
        <><div style={{ fontSize: 36, marginBottom: 12 }}>👥</div><p style={{ fontSize: 16, fontWeight: 700, color: '#0f172a' }}>No people yet</p><p style={{ fontSize: 13, color: '#94a3b8', marginTop: 4 }}>Add a person first to manage caregivers.</p></>
      ) : <p style={{ fontSize: 13, color: '#94a3b8' }}>Redirecting...</p>}
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header */}
      <div>
        <h2 style={{ fontSize: 22, fontWeight: 800, color: '#0f172a' }}>Caregivers</h2>
        <p style={{ fontSize: 13, color: '#64748b', marginTop: 4 }}>Invite caregivers to view {child.data?.name ?? 'the person'}'s medications and log doses. They don't need an account.</p>
      </div>

      {/* Add new caregiver */}
      <div className="card" style={{ background: '#f0fdf4', border: '1.5px solid #d1fae5' }}>
        <p style={{ fontSize: 13, fontWeight: 700, color: '#059669', marginBottom: 10 }}>➕ Add a Caregiver</p>
        <div>
          <label style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 4, display: 'block' }}>Caregiver's name</label>
          <input className="input" placeholder="e.g. Grandma, Nanny Maria, Babysitter" value={caregiverName} onChange={(e) => setCaregiverName(e.target.value)} />
        </div>
        <button className="btn-primary w-full" style={{ marginTop: 12 }} onClick={() => create.mutate()} disabled={!caregiverName.trim() || isOverLimit || create.isPending}>
          {create.isPending ? 'Creating...' : '🔗 Generate Share Link'}
        </button>
        {/* Free plan max limit hint temporarily disabled */}
      </div>

      {/* How it works */}
      <div className="card">
        <p style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginBottom: 8 }}>How it works</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {[
            { n: '1', t: 'Enter the caregiver\'s name and tap "Generate Share Link"' },
            { n: '2', t: 'Share the link or QR code with them (via WhatsApp, SMS, email, etc.)' },
            { n: '3', t: 'They open the link on their phone — no account needed!' },
            { n: '4', t: 'They can see medications and tap "Dose Given" to log doses' },
          ].map((s) => (
            <div key={s.n} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <div style={{ width: 24, height: 24, borderRadius: 8, background: '#ecfdf5', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, color: '#059669', flexShrink: 0 }}>{s.n}</div>
              <p style={{ fontSize: 12, color: '#64748b', lineHeight: 1.4 }}>{s.t}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Active caregivers list */}
      {activeInvites.length > 0 && (
        <div>
          <h3 style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginBottom: 10 }}>Active Caregivers ({activeInvites.length})</h3>
          {activeInvites.map((invite) => {
            const url = `${window.location.origin}/invite/${invite.invite_token}`;
            return (
              <div key={invite.id} className="card" style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
                  <div style={{ width: 40, height: 40, borderRadius: 12, background: '#ecfdf5', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 700, color: '#059669', flexShrink: 0 }}>
                    {invite.caregiver_name[0]?.toUpperCase() ?? 'C'}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>{invite.caregiver_name}</p>
                    <p style={{ fontSize: 11, color: '#94a3b8' }}>Expires {invite.expires_at ? format(new Date(invite.expires_at), 'MMM d, yyyy') : 'Never'}</p>
                  </div>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981' }} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
                  <button className="btn-secondary" style={{ minHeight: 38, fontSize: 12 }} onClick={() => { navigator.clipboard.writeText(url); toast.success("Link copied!"); }}>📋 Copy</button>
                  <button className="btn-secondary" style={{ minHeight: 38, fontSize: 12 }} onClick={() => { setQrUrl(url); setQrName(invite.caregiver_name); }}>📱 QR Code</button>
                  <button className="btn-secondary" style={{ minHeight: 38, fontSize: 12 }} onClick={() => handleShare(url, invite.caregiver_name)}>↗️ Share</button>
                </div>
                <button style={{ width: '100%', marginTop: 8, padding: '6px 0', fontSize: 12, color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer' }} onClick={() => revoke.mutate(invite.id)}>Revoke access</button>
              </div>
            );
          })}
        </div>
      )}

      {/* QR Code Modal */}
      {qrUrl && (
        <div className="modal-overlay" onClick={() => setQrUrl(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ textAlign: 'center' }}>
            <h3 style={{ fontSize: 18, fontWeight: 800, color: '#0f172a', marginBottom: 4 }}>Share with {qrName}</h3>
            <p style={{ fontSize: 13, color: '#64748b', marginBottom: 16 }}>Scan this QR code or share the link below</p>
            <div style={{ background: 'white', borderRadius: 16, padding: 20, display: 'inline-block', border: '1px solid #e2e8f0' }}>
              <QRCodeSVG value={qrUrl} size={200} level="M" fgColor="#0f172a" />
            </div>
            <div style={{ marginTop: 16, padding: '10px 14px', background: '#f8fafc', borderRadius: 10, wordBreak: 'break-all', fontSize: 11, color: '#64748b' }}>
              {qrUrl}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              <button className="btn-secondary" style={{ flex: 1 }} onClick={() => { navigator.clipboard.writeText(qrUrl); toast.success("Copied!"); }}>📋 Copy Link</button>
              <button className="btn-primary" style={{ flex: 1 }} onClick={() => handleShare(qrUrl, qrName)}>↗️ Share</button>
            </div>
            <button style={{ marginTop: 12, fontSize: 14, color: '#64748b', background: 'none', border: 'none', cursor: 'pointer' }} onClick={() => setQrUrl(null)}>Done</button>
          </div>
        </div>
      )}
    </div>
  );
}
function HistoryPage() {
  const { childId } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const sub = useQuery({ queryKey: ["subscription", user?.id], queryFn: () => fetchSubscription(user!.id), enabled: !!user });
  const children = useQuery({ queryKey: ["children", user?.id], queryFn: () => fetchChildren(user!.id), enabled: !!user && childId === "all" && isSupabaseConfigured });
  const currentPlan = getPlan(sub.data ?? null);
  const logs = useQuery({ queryKey: ["history", childId, sub.data?.plan], queryFn: () => fetchDoseLogs(childId!, currentPlan === "free" ? 7 : undefined), enabled: !!childId && childId !== "all" });

  // Auto-redirect to first child's history
  useEffect(() => {
    if (childId === "all" && children.data?.length) {
      nav(`/history/${children.data[0].id}`, { replace: true });
    }
  }, [childId, children.data, nav]);

  if (childId === "all") return (
    <div style={{ textAlign: 'center', padding: '60px 20px' }}>
      {children.isLoading ? (
        <p style={{ fontSize: 13, color: '#94a3b8' }}>Loading...</p>
      ) : !children.data?.length ? (
        <>
          <div style={{ fontSize: 36, marginBottom: 12 }}>📋</div>
          <p style={{ fontSize: 16, fontWeight: 700, color: '#0f172a' }}>No people yet</p>
          <p style={{ fontSize: 13, color: '#94a3b8', marginTop: 4 }}>Add a person from the Dashboard to start logging doses.</p>
        </>
      ) : (
        <p style={{ fontSize: 13, color: '#94a3b8' }}>Redirecting...</p>
      )}
    </div>
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h2 style={{ fontSize: 22, fontWeight: 800, color: '#0f172a' }}>Dose History</h2>
      {!logs.data?.length && <p style={{ fontSize: 13, color: '#94a3b8' }}>No doses logged yet.</p>}
      {logs.data?.map((l) => (
        <div className="card" key={l.id} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <p style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', letterSpacing: '-0.3px' }}>
                {l.medications?.name ?? "Unknown Medication"}
              </p>
              <p style={{ fontSize: 13, color: '#059669', fontWeight: 600, marginTop: 2 }}>
                {l.medications?.dosage ?? "Dosage not specified"}
              </p>
            </div>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981', flexShrink: 0, marginTop: 4 }} />
          </div>
          
          <div style={{ height: 1, background: '#f1f5f9', width: '100%' }} />
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <p style={{ fontSize: 13, color: '#475569', display: 'flex', alignItems: 'center', gap: 6 }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
              Given by <span style={{ fontWeight: 600, color: '#0f172a' }}>{l.administered_by_name}</span>
            </p>
            <p style={{ fontSize: 12, color: '#94a3b8', display: 'flex', alignItems: 'center', gap: 6 }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
              {format(new Date(l.administered_at), "MMM d, yyyy 'at' h:mm a")}
            </p>
            {l.notes && (
              <div style={{ marginTop: 4, padding: '8px 12px', background: '#f8fafc', borderRadius: 8, borderLeft: '3px solid #cbd5e1' }}>
                <p style={{ fontSize: 12, color: '#64748b', fontStyle: 'italic', margin: 0 }}>"{l.notes}"</p>
              </div>
            )}
          </div>
        </div>
      ))}
      {/* Free plan history limit hint temporarily disabled */}
    </div>
  );
}

function SettingsPage() {
  const { signOut, user } = useAuth();
  const plan = useQuery({ queryKey: ["subscription", user?.id], queryFn: () => fetchSubscription(user!.id), enabled: !!user });
  const currentPlan = useMemo(() => getPlan(plan.data ?? null), [plan.data]);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h2 style={{ fontSize: 22, fontWeight: 800, color: '#0f172a' }}>Settings</h2>
      {/* Profile card */}
      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div style={{ width: 48, height: 48, borderRadius: 14, background: '#ecfdf5', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 700, color: '#059669' }}>
          {(user?.user_metadata?.full_name?.[0] ?? user?.email?.[0] ?? 'U').toUpperCase()}
        </div>
        <div>
          <p style={{ fontSize: 15, fontWeight: 700, color: '#0f172a' }}>{user?.user_metadata?.full_name ?? 'User'}</p>
          <p style={{ fontSize: 12, color: '#94a3b8' }}>{user?.email}</p>
        </div>
      </div>
      {/* Plan info */}
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <p style={{ fontSize: 13, fontWeight: 600, color: '#374151' }}>Current plan</p>
          <p style={{ fontSize: 15, fontWeight: 800, color: currentPlan === 'premium' ? '#10b981' : '#64748b', textTransform: 'capitalize', marginTop: 2 }}>{currentPlan}</p>
        </div>
        {/* Upgrade link temporarily disabled */}
      </div>
      {/* Links */}
      <Link to="/faq" className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', textDecoration: 'none' }}>
        <span style={{ fontSize: 14, fontWeight: 600, color: '#0f172a' }}>Help & FAQ</span>
        <span style={{ fontSize: 16, color: '#94a3b8' }}>›</span>
      </Link>
      {/* Sign out */}
      <button className="btn-secondary w-full" onClick={() => signOut()} style={{ color: '#ef4444', borderColor: '#fecaca' }}>Sign out</button>
    </div>
  );
}

function UpgradePage() {
  const [offering, setOffering] = useState<PurchasesOffering | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const offers = await getOfferings();
        setOffering(offers);
      } catch (e) {
        // Ignored for disabled state
      }
      setLoading(false);
    }
    load();
  }, []);

  const packages: { pkg?: PurchasesPackage, title: string, price: string, note: string, highlight: boolean }[] = [];
  if (offering?.monthly) packages.push({ pkg: offering.monthly, title: 'Monthly', price: offering.monthly.product.priceString, note: 'Billed monthly', highlight: false });
  if (offering?.annual) packages.push({ pkg: offering.annual, title: 'Yearly', price: offering.annual.product.priceString, note: 'Save 33% — best value', highlight: true });
  if (offering?.lifetime) packages.push({ pkg: offering.lifetime, title: 'Lifetime', price: offering.lifetime.product.priceString, note: 'Lifetime access — one-time payment', highlight: false });

  // Fallback to static if no offerings load (or on web)
  if (!loading && packages.length === 0) {
    packages.push(
      { title: 'Monthly', price: '$4.99', note: 'Billed monthly', highlight: false },
      { title: 'Yearly', price: '$39.99', note: 'Save 33% — best value', highlight: true },
      { title: 'Lifetime', price: '$99.99', note: 'Lifetime access — one-time payment', highlight: false }
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <h2 style={{ fontSize: 22, fontWeight: 800, color: '#0f172a' }}>Upgrade to Premium</h2>
        <p style={{ fontSize: 13, color: '#64748b', marginTop: 4 }}>Unlock the full power of Medi Track for your family.</p>
      </div>

      <div style={{ borderRadius: 14, background: '#fef2f2', border: '1.5px solid #fecaca', padding: '12px 14px', textAlign: 'center' }}>
        <p style={{ fontSize: 14, fontWeight: 700, color: '#dc2626' }}>Temporarily Unavailable</p>
        <p style={{ fontSize: 13, color: '#991b1b', marginTop: 4 }}>Premium upgrades are currently disabled for demo purposes. You can only manage one person profile right now.</p>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '40px 0' }}>
          <div className="animate-spin" style={{ width: 24, height: 24, border: '2px solid #e2e8f0', borderTopColor: '#10b981', borderRadius: '50%', margin: '0 auto 12px' }} />
          <p style={{ fontSize: 14, color: '#94a3b8' }}>Loading packages securely...</p>
        </div>
      ) : (
        packages.map(({ title, price, note, highlight }, i) => (
          <div key={i} className="card" style={{ border: highlight ? '2px solid #10b981' : undefined, position: 'relative', opacity: 0.7 }}>
            {highlight && (
              <div style={{ position: 'absolute', top: -10, left: 16, background: '#10b981', color: 'white', fontSize: 11, fontWeight: 700, padding: '2px 10px', borderRadius: 6 }}>POPULAR</div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <p style={{ fontSize: 24, fontWeight: 800, color: '#0f172a' }}>
                  {price}
                  <span style={{ fontSize: 14, fontWeight: 500, color: '#64748b' }}>/{title === 'Lifetime' ? 'forever' : title === 'Yearly' ? 'year' : 'month'}</span>
                </p>
                <p style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>{note}</p>
              </div>
              <button 
                className="btn-primary" 
                style={{ padding: '8px 16px', background: '#94a3b8', cursor: 'not-allowed' }} 
                disabled
              >
                Unavailable
              </button>
            </div>
          </div>
        ))
      )}

      <div style={{ fontSize: 12, color: '#64748b', lineHeight: 1.5, marginTop: 8 }}>
        <p>✅ Unlimited people &amp; caregivers</p>
        <p>✅ Full dose history &amp; PDF reports</p>
        <p>✅ Priority notifications</p>
      </div>
      
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 16 }}>
        <button 
          className="btn-secondary w-full" 
          style={{ opacity: 0.5, cursor: 'not-allowed' }}
          disabled
        >
          Restore Purchases
        </button>
        <p style={{ fontSize: 11, color: '#94a3b8', textAlign: 'center', lineHeight: 1.4 }}>
          Payment will be charged to your Apple/Google account at confirmation of purchase. Subscriptions automatically renew unless canceled at least 24h before the end of the current period. <a href="/terms" style={{ color: '#10b981', textDecoration: 'none' }}>Terms</a> &amp; <a href="/privacy" style={{ color: '#10b981', textDecoration: 'none' }}>Privacy</a>
        </p>
      </div>
    </div>
  );
}

function FaqPage() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h2 style={{ fontSize: 22, fontWeight: 800, color: '#0f172a' }}>Help & FAQ</h2>
      {[
        { q: 'How do I invite caregivers?', a: 'Go to a child\'s profile, tap "Caregivers", and generate a share link. The caregiver does NOT need an account.' },
        { q: 'What does the free plan include?', a: '1 person profile, 2 caregivers, 7-day history, and core dose logging. Upgrade for unlimited access.' },
        { q: 'How do I log a dose?', a: 'Tap the green "Dose Given" button on any medication card. You can add an optional note before confirming.' },
        { q: 'Is my data secure?', a: 'Yes. All data is encrypted and stored securely with Supabase. Row-level security ensures only authorized users can access your family\'s information.' },
      ].map((item) => (
        <div className="card" key={item.q}>
          <p style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>{item.q}</p>
          <p style={{ fontSize: 13, color: '#64748b', marginTop: 6, lineHeight: 1.5 }}>{item.a}</p>
        </div>
      ))}
    </div>
  );
}
function InvitePage() {
  const { token } = useParams();
  const [name, setName] = useState(localStorage.getItem("medikids_guest_name") ?? "");
  const [nameSet, setNameSet] = useState(!!localStorage.getItem("medikids_guest_name"));
  const invite = useQuery({ queryKey: ["invite", token], queryFn: () => fetchInviteAccess(token!), enabled: !!token && isSupabaseConfigured });
  const qc = useQueryClient();
  const [activeMedication, setActiveMedication] = useState<Medication | null>(null);
  const [note, setNote] = useState("");
  const mutation = useMutation({
    mutationFn: (medicationId: string) =>
      logDose({
        medication_id: medicationId,
        child_id: invite.data!.child.id,
        administered_by_name: name || "Guest Caregiver",
        invite_token: token,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["invite", token] });
      toast.success("Dose logged ✓");
      setActiveMedication(null);
      setNote("");
    },
  });

  const [showMedicalNotes, setShowMedicalNotes] = useState(false);

  const handleSetName = () => {
    if (name.trim()) {
      localStorage.setItem("medikids_guest_name", name.trim());
      setNameSet(true);
    }
  };

  if (!isSupabaseConfigured) return (
    <div className="app-shell" style={{ background: '#f8fafc', justifyContent: 'center', alignItems: 'center', padding: 24 }}>
      <p style={{ color: '#64748b' }}>Supabase not configured.</p>
    </div>
  );
  if (invite.isLoading) return (
    <div className="app-shell" style={{ background: '#f8fafc', justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ width: 48, height: 48, borderRadius: 14, background: '#ecfdf5', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px', fontSize: 20 }}>💊</div>
        <p style={{ fontSize: 15, fontWeight: 600, color: '#0f172a' }}>Loading medications...</p>
      </div>
    </div>
  );
  if (invite.error || !invite.data) return (
    <div className="app-shell" style={{ background: '#f8fafc', justifyContent: 'center', alignItems: 'center', padding: 24 }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>🔒</div>
        <h2 style={{ fontSize: 20, fontWeight: 800, color: '#0f172a' }}>Link expired or invalid</h2>
        <p style={{ fontSize: 13, color: '#64748b', marginTop: 8 }}>This caregiver invite link is no longer active. Please ask the parent to send you a new link.</p>
      </div>
    </div>
  );

  const childInitial = invite.data.child.name?.[0]?.toUpperCase() ?? "C";

  // Name entry gate
  if (!nameSet) return (
    <div className="app-shell" style={{ background: 'linear-gradient(160deg, #10b981 0%, #059669 40%, #047857 100%)' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', padding: '32px 24px', textAlign: 'center' }}>
        <div style={{ width: 72, height: 72, borderRadius: 20, background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, fontWeight: 800, color: 'white', marginBottom: 20 }}>
          {childInitial}
        </div>
        <h1 style={{ color: 'white', fontSize: 24, fontWeight: 800, letterSpacing: '-0.5px' }}>{invite.data.child.name}'s Medications</h1>
        <p style={{ color: 'rgba(255,255,255,0.8)', fontSize: 14, marginTop: 8 }}>You've been invited to view and log doses.</p>
      </div>
      <div style={{ padding: '0 24px 48px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input
          className="input"
          placeholder="Enter your name (e.g. Grandma)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={{ textAlign: 'center', fontSize: 16 }}
          autoFocus
        />
        <button
          onClick={handleSetName}
          disabled={!name.trim()}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 52, borderRadius: 14, background: 'white', color: '#059669', fontSize: 16, fontWeight: 700, border: 0, cursor: 'pointer', opacity: name.trim() ? 1 : 0.5 }}
        >
          Continue
        </button>
      </div>
    </div>
  );

  return (
    <div className="app-shell" style={{ background: '#f8fafc' }}>
      {/* Guest header */}
      <div style={{ background: '#10b981', padding: '16px 20px', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 44, height: 44, borderRadius: 14, background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, fontWeight: 700, color: 'white' }}>
            {childInitial}
          </div>
          <div style={{ flex: 1 }}>
            <h1 style={{ fontSize: 18, fontWeight: 800, color: 'white' }}>{invite.data.child.name}</h1>
            <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.8)' }}>Logged in as {name}</p>
          </div>
          {invite.data.child.medical_notes && (
            <button
              onClick={() => setShowMedicalNotes(true)}
              style={{
                background: 'rgba(255,255,255,0.2)',
                border: 0,
                borderRadius: 12,
                padding: '6px 12px',
                color: 'white',
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.5px',
                cursor: 'pointer'
              }}
            >
              Medical Notes
            </button>
          )}
        </div>
      </div>

      {/* Scrollable content */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 16px 24px' }}>
        {/* Medications */}
        <h3 style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginBottom: 10 }}>Medications</h3>
        {invite.data.medications.map((medication) => {
          const medLogs = (invite.data!.recentDoseLogs ?? []).filter((l) => l.medication_id === medication.id).map(l => l.administered_at);
          const next = getNextScheduledAt(medication.scheduled_times, medLogs);
          const overdueMinutes = next ? differenceInMinutes(new Date(), next) : -1;
          const isAvailable = next ? overdueMinutes >= -15 : false;

          return (
          <div key={medication.id} className="dose-card" style={{ marginBottom: 12 }}>
            <p style={{ fontSize: 16, fontWeight: 800, color: '#0f172a' }}>{medication.name}</p>
            <p style={{ fontSize: 13, color: '#64748b', marginTop: 2 }}>{medication.dosage}{medication.instructions ? ` · ${medication.instructions}` : ''}</p>
            <button
              className="btn-primary w-full"
              style={{ marginTop: 12 }}
              onClick={() => {
                setActiveMedication(medication);
                setNote("");
              }}
              disabled={mutation.isPending || !isAvailable}
            >
              {!isAvailable ? "Not yet available" : "✓ Dose Given"}
            </button>
          </div>
        )})}

        {/* Recent doses */}
        {invite.data.recentDoseLogs.length > 0 && (
          <div style={{ marginTop: 8 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginBottom: 10 }}>Recent Doses</h3>
            {invite.data.recentDoseLogs.map((log) => (
              <div className="card" key={log.id} style={{ marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <p style={{ fontSize: 13, fontWeight: 600, color: '#0f172a' }}>{log.administered_by_name}</p>
                  <p style={{ fontSize: 12, color: '#94a3b8' }}>{format(new Date(log.administered_at), "PPp")}</p>
                </div>
                <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981' }} />
              </div>
            ))}
          </div>
        )}
      </div>

      {activeMedication && (
        <Modal title={`Log dose for ${activeMedication.name}?`} onClose={() => setActiveMedication(null)}>
          <label className="text-sm font-medium text-slate-700">Optional note</label>
          <textarea
            className="input mt-2 min-h-20"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ex: child was sleepy, gave after snack"
          />
          <div className="mt-4 flex gap-2">
            <button className="btn-secondary w-full" onClick={() => setActiveMedication(null)}>Cancel</button>
            <button
              className="btn-primary w-full"
              onClick={() => {
                mutation.mutate(activeMedication.id);
              }}
              disabled={mutation.isPending}
            >
              {mutation.isPending ? "Confirming..." : "Confirm"}
            </button>
          </div>
        </Modal>
      )}

      {showMedicalNotes && invite.data && (
        <Modal title="Medical Notes & Allergies" onClose={() => setShowMedicalNotes(false)}>
          <div style={{ background: '#fef2f2', border: '1.5px solid #fecaca', borderRadius: 16, padding: 16, marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444' }} />
              <p style={{ fontSize: 13, fontWeight: 800, color: '#dc2626', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Critical Information</p>
            </div>
            <p style={{ fontSize: 15, color: '#475569', lineHeight: 1.5, fontWeight: 500 }}>
              {invite.data.child.medical_notes}
            </p>
          </div>
          <button className="btn-primary w-full" onClick={() => setShowMedicalNotes(false)}>Understood</button>
        </Modal>
      )}
    </div>
  );
}

function JoinCarePage() {
  const [linkInput, setLinkInput] = useState("");
  const [token, setToken] = useState<string | null>(localStorage.getItem("medikids_caregiver_token"));
  const [showMedicalNotes, setShowMedicalNotes] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanIntervalRef = useRef<number | null>(null);
  
  useCurrentTime(); // Force re-render to keep timer accurate

  const invite = useQuery({
    queryKey: ["invite", token],
    queryFn: () => fetchInviteAccess(token!),
    enabled: !!token && isSupabaseConfigured,
  });

  const extractToken = (input: string): string | null => {
    const trimmed = input.trim();
    // Try to extract token from a full URL like /invite/xxxxx
    const match = trimmed.match(/\/invite\/([a-f0-9-]{36})/i);
    if (match) return match[1];
    // Maybe it's just the raw token
    if (/^[a-f0-9-]{36}$/i.test(trimmed)) return trimmed;
    return null;
  };

  const handlePaste = () => {
    const t = extractToken(linkInput);
    if (t) {
      setToken(t);
      localStorage.setItem("medikids_caregiver_token", t);
    } else {
      toast.error("Invalid link or token. Please paste a valid Medi Track invite link.");
    }
  };

  const stopCamera = () => {
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanning(false);
  };

  const startCamera = async () => {
    setCameraError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setScanning(true);

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => { });

          // Use BarcodeDetector if available (Chrome 83+, Android)
          if ("BarcodeDetector" in window) {
            const detector = new (window as any).BarcodeDetector({ formats: ["qr_code"] });
            scanIntervalRef.current = window.setInterval(async () => {
              if (!videoRef.current || videoRef.current.readyState < 2) return;
              try {
                const barcodes = await detector.detect(videoRef.current);
                if (barcodes.length > 0) {
                  const val = barcodes[0].rawValue;
                  const t = extractToken(val);
                  if (t) {
                    setToken(t);
                    localStorage.setItem("medikids_caregiver_token", t);
                    stopCamera();
                  }
                }
              } catch { /* ignore frame errors */ }
            }, 500);
          } else {
            setCameraError("QR scanning is not supported on this browser. Please paste the link instead.");
            stopCamera();
          }
        }
      }, 300);
    } catch (err: any) {
      setCameraError(err?.message || "Could not access camera. Please check permissions.");
    }
  };

  useEffect(() => {
    return () => stopCamera();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // If we got a valid token and it loaded, show the data
  if (token && invite.data) {
    return (
      <>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div>
            <h2 style={{ fontSize: 22, fontWeight: 800, color: "#0f172a" }}>Linked Successfully!</h2>
            <p style={{ fontSize: 13, color: "#64748b", marginTop: 4 }}>
              You can now view {invite.data.child.name}'s medications.
            </p>
          </div>

          {/* Child info */}
          <div className="card" style={{ background: "#f0fdf4", border: "1.5px solid #d1fae5" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 14,
                  background: "#10b981",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 20,
                  fontWeight: 800,
                  color: "white",
                }}
              >
                {invite.data.child.name?.[0]?.toUpperCase() ?? "C"}
              </div>
              <div style={{ flex: 1 }}>
                <p style={{ fontSize: 17, fontWeight: 700, color: "#0f172a" }}>{invite.data.child.name}</p>
                <p style={{ fontSize: 12, color: "#059669" }}>
                  {invite.data.medications.length} medication{invite.data.medications.length !== 1 ? "s" : ""} active
                </p>
              </div>
              {invite.data.child.medical_notes && (
                <button
                  className="pill-link"
                  style={{ background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}
                  onClick={() => setShowMedicalNotes(true)}
                >
                  Medical Notes
                </button>
              )}
            </div>
          </div>

          {/* Medications */}
          {invite.data.medications.map((med) => (
            <div className="card" key={med.id}>
              <p style={{ fontSize: 15, fontWeight: 700, color: "#0f172a" }}>{med.name}</p>
              <p style={{ fontSize: 13, color: "#64748b" }}>
                {med.dosage} {med.instructions ? `· ${med.instructions}` : ""}
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                {(med.scheduled_times ?? []).map((t, i) => (
                  <span
                    key={i}
                    style={{
                      padding: "4px 10px",
                      borderRadius: 8,
                      background: "#ecfdf5",
                      color: "#059669",
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>
          ))}

          {/* Open full view */}
          <button className="btn-primary w-full" onClick={() => { window.location.href = `/invite/${token}`; }}>
            Open Full Caregiver View
          </button>

          <button
            className="btn-secondary w-full"
            onClick={() => {
              setToken(null);
              localStorage.removeItem("medikids_caregiver_token");
              setLinkInput("");
            }}
          >
            Scan / Paste Another Link
          </button>
        </div>

        {showMedicalNotes && invite.data && (
          <Modal title="Medical Notes & Allergies" onClose={() => setShowMedicalNotes(false)}>
            <div style={{ background: '#fef2f2', border: '1.5px solid #fecaca', borderRadius: 16, padding: 16, marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444' }} />
                <p style={{ fontSize: 13, fontWeight: 800, color: '#dc2626', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Critical Information</p>
              </div>
              <p style={{ fontSize: 15, color: '#475569', lineHeight: 1.5, fontWeight: 500 }}>
                {invite.data.child.medical_notes}
              </p>
            </div>
            <button className="btn-primary w-full" onClick={() => setShowMedicalNotes(false)}>Understood</button>
          </Modal>
        )}
      </>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div>
        <h2 style={{ fontSize: 22, fontWeight: 800, color: "#0f172a" }}>Join as Caregiver</h2>
        <p style={{ fontSize: 13, color: "#64748b", marginTop: 4 }}>
          Paste an invite link or scan a QR code to access a person's medication schedule.
        </p>
      </div>

      {/* Error / Loading state for token */}
      {token && invite.isLoading && (
        <div className="card" style={{ textAlign: "center", padding: 24 }}>
          <p style={{ fontSize: 14, fontWeight: 600, color: "#0f172a" }}>Loading medications...</p>
        </div>
      )}
      {token && invite.error && (
        <div className="card" style={{ background: "#fef2f2", border: "1.5px solid #fecaca", textAlign: "center", padding: 16 }}>
          <p style={{ fontSize: 14, fontWeight: 600, color: "#dc2626" }}>
            {(invite.error as Error)?.message || "Invalid or expired invite link."}
          </p>
          <button className="btn-secondary" style={{ marginTop: 12 }} onClick={() => { setToken(null); localStorage.removeItem("medikids_caregiver_token"); setLinkInput(""); }}>
            Try Again
          </button>
        </div>
      )}

      {/* Paste link */}
      {!token && (
        <>
          <div className="card">
            <p style={{ fontSize: 13, fontWeight: 700, color: "#0f172a", marginBottom: 10 }}>📋 Paste Invite Link</p>
            <input
              className="input"
              placeholder="https://... or paste the token"
              value={linkInput}
              onChange={(e) => setLinkInput(e.target.value)}
            />
            <button
              className="btn-primary w-full"
              style={{ marginTop: 12 }}
              onClick={handlePaste}
              disabled={!linkInput.trim()}
            >
              Join
            </button>
          </div>

          {/* Divider */}
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ flex: 1, height: 1, background: "#e2e8f0" }} />
            <span style={{ fontSize: 12, color: "#94a3b8", fontWeight: 600 }}>OR</span>
            <div style={{ flex: 1, height: 1, background: "#e2e8f0" }} />
          </div>

          {/* QR Scanner */}
          <div className="card">
            <p style={{ fontSize: 13, fontWeight: 700, color: "#0f172a", marginBottom: 10 }}>📷 Scan QR Code</p>
            {!scanning ? (
              <button className="btn-secondary w-full" onClick={startCamera}>
                Open Camera to Scan
              </button>
            ) : (
              <div style={{ position: "relative", borderRadius: 12, overflow: "hidden", background: "#000" }}>
                <video
                  ref={videoRef}
                  style={{ width: "100%", display: "block", borderRadius: 12 }}
                  playsInline
                  muted
                />
                {/* Scan overlay */}
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    border: "3px solid rgba(16, 185, 129, 0.6)",
                    borderRadius: 12,
                    pointerEvents: "none",
                  }}
                />
                <button
                  style={{
                    position: "absolute",
                    top: 8,
                    right: 8,
                    background: "rgba(0,0,0,0.5)",
                    color: "white",
                    border: "none",
                    borderRadius: 8,
                    padding: "4px 10px",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                  onClick={stopCamera}
                >
                  ✕ Close
                </button>
              </div>
            )}
            {cameraError && (
              <p style={{ fontSize: 12, color: "#ef4444", marginTop: 8 }}>{cameraError}</p>
            )}
          </div>

          {/* How it works */}
          <div className="card">
            <p style={{ fontSize: 13, fontWeight: 700, color: "#0f172a", marginBottom: 8 }}>How it works</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {[
                { n: "1", t: "Ask the parent to share an invite link or QR code from the Caregivers tab." },
                { n: "2", t: "Paste the link above or scan the QR code with your camera." },
                { n: "3", t: "View the child's medications, dosages, and schedules instantly." },
              ].map((s) => (
                <div key={s.n} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                  <div
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 8,
                      background: "#ecfdf5",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 12,
                      fontWeight: 700,
                      color: "#059669",
                      flexShrink: 0,
                    }}
                  >
                    {s.n}
                  </div>
                  <p style={{ fontSize: 13, color: "#374151", margin: 0 }}>{s.t}</p>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

const formatDueString = (next: Date, now: number) => {
  const diffMs = next.getTime() - now;
  const totalMinutes = Math.floor(Math.abs(diffMs) / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  
  const timeStr = hours > 0 
    ? `${hours}h ${mins.toString().padStart(2, '0')}m`
    : `${mins}m`;

  if (diffMs < 0) {
    return `OVERDUE by ${timeStr}`;
  }
  return `Due in ${timeStr}`;
};

function ChildCard({
  childId,
  caregiverName,
  userId,
  onOverdueChange,
  onOnboardingProgress,
}: {
  childId: string;
  caregiverName: string;
  userId?: string;
  onOverdueChange: (value: boolean) => void;
  onOnboardingProgress: (step: number) => void;
}) {
  const queryClient = useQueryClient();
  const child = useQuery({ queryKey: ["child", childId], queryFn: () => fetchChild(childId), enabled: isSupabaseConfigured });
  const meds = useQuery({ queryKey: ["meds", childId], queryFn: () => fetchMedicationsByChild(childId), enabled: isSupabaseConfigured });
  const logs = useQuery({ queryKey: ["logs", childId], queryFn: () => fetchDoseLogs(childId, 2), enabled: isSupabaseConfigured });
  const [activeMedication, setActiveMedication] = useState<Medication | null>(null);
  const [note, setNote] = useState("");
  const [justLogged, setJustLogged] = useState<string | null>(null);
  const currentTime = useCurrentTime();

  const hasOverdue = useMemo(() => {
    const items = meds.data ?? [];
    return items.some((med) => {
      const medLogs = (logs.data ?? []).filter((l) => l.medication_id === med.id).map(l => l.administered_at);
      const next = getNextScheduledAt(med.scheduled_times, medLogs);
      return next ? differenceInMinutes(new Date(), next) > 15 : false;
    });
  }, [meds.data, logs.data]);

  useEffect(() => {
    onOverdueChange(hasOverdue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasOverdue]);

  useEffect(() => {
    if ((meds.data?.length ?? 0) > 0) onOnboardingProgress(2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meds.data?.length]);

  useEffect(() => {
    if ((logs.data?.length ?? 0) > 0) onOnboardingProgress(3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logs.data?.length]);

  const doseMutation = useMutation({
    mutationFn: (payload: { medication: Medication; notes?: string }) =>
      logDose({
        medication_id: payload.medication.id,
        child_id: childId,
        administered_by_user_id: userId,
        administered_by_name: caregiverName,
        notes: payload.notes,
      }),
    onMutate: async ({ medication, notes }) => {
      await queryClient.cancelQueries({ queryKey: ["logs", childId] });
      const previous = queryClient.getQueryData<DoseLog[]>(["logs", childId]) ?? [];
      const optimistic: DoseLog = {
        id: `optimistic-${Date.now()}`,
        medication_id: medication.id,
        child_id: childId,
        administered_by_user_id: userId ?? null,
        administered_by_name: caregiverName,
        administered_at: new Date().toISOString(),
        notes: notes ?? null,
        created_at: new Date().toISOString(),
      };
      queryClient.setQueryData<DoseLog[]>(["logs", childId], [optimistic, ...previous]);
      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(["logs", childId], context.previous);
      toast.error("Could not log dose. Please try again.");
    },
    onSuccess: (_data, variables) => {
      setJustLogged(variables.medication.id);
      setTimeout(() => setJustLogged(null), 1600);
      toast.success("Dose logged ✓");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["logs", childId] });
    },
  });

  const rungAlarms = useRef<Set<string>>(new Set());

  useEffect(() => {
    const playAlarm = () => {
      alarmAudio.currentTime = 0;
      alarmAudio.play().catch((err) => console.log("Audio playback requires prior user interaction:", err));
      if ("vibrate" in navigator) {
        navigator.vibrate([200, 100, 200, 100, 500, 200, 100, 200]);
      }
    };

    for (const medication of meds.data ?? []) {
      const medLogs = (logs.data ?? []).filter((l) => l.medication_id === medication.id).map(l => l.administered_at);
      const next = getNextScheduledAt(medication.scheduled_times, medLogs);
      if (!next) continue;
      
      const msUntilDue = next.getTime() - currentTime;
      const alarmKey = `${medication.id}-${next.getTime()}`;

      // Ring ONLY if it just crossed the zero mark (within the last 15 seconds)
      if (msUntilDue <= 0 && msUntilDue > -15000 && !rungAlarms.current.has(alarmKey)) {
        rungAlarms.current.add(alarmKey);
        if ("Notification" in window && Notification.permission === "granted") {
          try {
            new Notification(`${medication.name} is due now`, { body: `${child.data?.name ?? "Child"} · ${medication.dosage}` });
          } catch (e) {
            console.error("Notification error:", e);
            // Fallback for Android Chrome which requires ServiceWorker for notifications
            navigator.serviceWorker?.ready.then(reg => {
              reg.showNotification(`${medication.name} is due now`, { body: `${child.data?.name ?? "Child"} · ${medication.dosage}` }).catch(() => {});
            }).catch(() => {});
          }
        }
        playAlarm();
      }

      // Ring again if 15 minutes overdue
      const overdueMs = msUntilDue + 15 * 60 * 1000;
      const overdueKey = `overdue-${medication.id}-${next.getTime()}`;
      if (overdueMs <= 0 && overdueMs > -15000 && !rungAlarms.current.has(overdueKey)) {
        rungAlarms.current.add(overdueKey);
        if ("Notification" in window && Notification.permission === "granted") {
          try {
            new Notification(`${medication.name} is overdue`, { body: "Dose is 15 minutes late." });
          } catch (e) {
            console.error("Notification error:", e);
            navigator.serviceWorker?.ready.then(reg => {
              reg.showNotification(`${medication.name} is overdue`, { body: "Dose is 15 minutes late." }).catch(() => {});
            }).catch(() => {});
          }
        }
        playAlarm();
      }
    }
  }, [currentTime, meds.data, logs.data, child.data?.name]);

  if (child.isLoading || meds.isLoading) return <CardSkeleton />;

  return (
    <div className="card">
      <div className="mb-2 flex items-center justify-between">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Link to={`/children/${childId}`} className="text-lg font-bold text-slate-900">{child.data?.name ?? "Child"}</Link>
          <Link to={`/children/${childId}/edit`} className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-colors hover:bg-slate-200">
            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /><path d="m15 5 4 4" /></svg>
          </Link>
        </div>
        <div className="flex gap-2 text-xs">
          <Link className="pill-link flex items-center gap-1" to={`/children/${childId}/medications/new`}>
            Add Medication
          </Link>
        </div>
      </div>
      {!meds.data?.length && <p className="text-sm text-slate-500">No medications yet. Add one from the child profile.</p>}
      <div className="space-y-3">
        {(meds.data ?? []).map((medication) => {
          const last = (logs.data ?? []).find((l) => l.medication_id === medication.id);
          const medLogs = (logs.data ?? []).filter((l) => l.medication_id === medication.id).map(l => l.administered_at);
          const next = getNextScheduledAt(medication.scheduled_times, medLogs);
          const overdueMinutes = next ? differenceInMinutes(new Date(currentTime), next) : -1;
          const isOverdue = overdueMinutes > 0;
          const isAvailable = next ? overdueMinutes >= -15 : false;
          
          return (
            <article key={medication.id} className={`dose-card ${isOverdue ? "dose-card-overdue" : ""}`}>
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-lg font-bold text-slate-900">{medication.name}</p>
                  <p className="text-sm text-slate-500">{medication.dosage}{medication.instructions ? ` · ${medication.instructions}` : ""}</p>
                </div>
                <Link to={`/medications/${medication.id}`} className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200">
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /><path d="m15 5 4 4" /></svg>
                </Link>
              </div>
              <p className={`mt-1 text-sm font-medium ${isOverdue ? "text-red-600" : "text-amber-600"}`}>
                {next ? formatDueString(next, currentTime) : "No schedule"}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {last ? `Given ${formatDistanceToNowStrict(new Date(last.administered_at), { addSuffix: true })} by ${last.administered_by_name}` : "No dose logged yet"}
              </p>
              <button
                className={`btn-primary mt-3 w-full ${justLogged === medication.id ? "btn-success-pulse" : ""}`}
                disabled={!isAvailable}
                onClick={() => {
                  setActiveMedication(medication);
                  setNote("");
                }}
              >
                {justLogged === medication.id ? "Logged ✓" : (!isAvailable ? "Not yet available" : "✓ Dose Given")}
              </button>
            </article>
          );
        })}
      </div>
      {activeMedication && (
        <Modal title={`Log dose for ${activeMedication.name}?`} onClose={() => setActiveMedication(null)}>
          <label className="text-sm font-medium text-slate-700">Optional note</label>
          <textarea
            className="input mt-2 min-h-20"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ex: child was sleepy, gave after snack"
          />
          <div className="mt-4 flex gap-2">
            <button className="btn-secondary w-full" onClick={() => setActiveMedication(null)}>Cancel</button>
            <button
              className="btn-primary w-full"
              onClick={() => {
                doseMutation.mutate({ medication: activeMedication, notes: note.trim() || undefined });
                setActiveMedication(null);
              }}
            >
              Confirm
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={(event) => event.stopPropagation()}>
        <h3 className="text-lg font-semibold">{title}</h3>
        <div className="mt-3">{children}</div>
      </div>
    </div>
  );
}

function CardSkeleton() {
  return (
    <div className="card animate-pulse">
      <div className="h-5 w-40 rounded bg-slate-200" />
      <div className="mt-3 h-4 w-full rounded bg-slate-100" />
      <div className="mt-2 h-4 w-3/4 rounded bg-slate-100" />
      <div className="mt-4 h-12 rounded-3xl bg-slate-200" />
    </div>
  );
}

export default App;
