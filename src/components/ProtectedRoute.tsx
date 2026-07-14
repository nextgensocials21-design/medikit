import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export function ProtectedRoute() {
  const { loading, user } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="app-shell" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div className="animate-spin" style={{ width: 32, height: 32, border: '3px solid #f1f5f9', borderTopColor: '#10b981', borderRadius: '50%', margin: '0 auto 16px' }} />
          <p style={{ fontSize: 14, color: '#64748b', fontWeight: 500 }}>Verifying your account...</p>
        </div>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}
