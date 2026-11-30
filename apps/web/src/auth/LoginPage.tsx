import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { apiClient } from "../api/client";
import { useAuth } from "./useAuth";
import { isApprovedUser } from "./permissions";
import logoAhri from "../assets/logo_ahri.png";

interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: { id: string; email: string; displayName: string; roles: string[]; permissions: string[] };
}

// ── SVG Icons ────────────────────────────────────────────────────────────────
const MailIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
    <polyline points="22,6 12,13 2,6" />
  </svg>
);

const LockIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);

const UserIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </svg>
);

const EyeIcon = ({ show }: { show: boolean }) =>
  show ? (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  ) : (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );

const CheckCircleIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
    <polyline points="22 4 12 14.01 9 11.01" />
  </svg>
);

const ShieldCheckIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);

// ── Complete 6 ROMS MNTD Domains ─────────────────────────────────────────────
const MNTD_DOMAINS = [
  {
    icon: "📦",
    category: "Operations",
    title: "General & Laboratory Inventory",
    desc: "Master stock items catalog, central store walk-in disbursements, low-threshold alarms, automated unit reconciliations, and departmental material allocations.",
    badge: "Core Operations",
    accent: "#10b981",
  },
  {
    icon: "👥",
    category: "Workforce",
    title: "Human Resources & Duty Stations",
    desc: "Staff duty station tracking (HQ Alert Campus, Adama Training Center, field posts), researcher onboarding, personnel qualifications, and role-based clearance.",
    badge: "Staff Governance",
    accent: "#06b6d4",
  },
  {
    icon: "🧪",
    category: "Cold-Chain",
    title: "Reagents & Molecular Assays",
    desc: "Concentration-based tracking (PCR primers, master mixes, enzymes), reconstitutions, -80°C/-20°C/4°C cold chain verification, and batch lot traceability.",
    badge: "Precision Cold-Chain",
    accent: "#3b82f6",
  },
  {
    icon: "🧬",
    category: "Biobank",
    title: "Biospecimens & Cryo-Repository",
    desc: "Deep-freeze cryovials, dried blood spots (DBS), mosquito tissue banks, genomic DNA/RNA extracts, and full donor-to-aliquot chain of custody.",
    badge: "GCLP Biobank",
    accent: "#8b5cf6",
  },
  {
    icon: "📋",
    category: "Compliance",
    title: "Quality Management & SOP Control",
    desc: "Standard Operating Procedures (SOP) lifecycles, CAPA non-conformance tracking, equipment maintenance schedules, and ISO 15189 accreditation readiness.",
    badge: "ISO 15189 Ready",
    accent: "#f59e0b",
  },
  {
    icon: "🔬",
    category: "Research",
    title: "Field Trials & Project Portfolios",
    desc: "Integrated logistical governance across 25 active clinical cohorts, therapeutic efficacy studies (TES), and regional vector surveillance programs.",
    badge: "25 Active Grants",
    accent: "#ec4899",
  },
];

// All 25 Authoritative Research Projects
const ALL_25_PROJECTS = [
  { name: "ACHIDES", focus: "Diagnostics" },
  { name: "AnoSTEP", focus: "Invasive Vector" },
  { name: "CDC", focus: "Public Health" },
  { name: "ColGo", focus: "Entomology" },
  { name: "Dessicate", focus: "Ecology" },
  { name: "DRIVAX", focus: "Immunology" },
  { name: "EMAGEN", focus: "Genomics" },
  { name: "Gov't", focus: "National Policy" },
  { name: "HAMMS", focus: "Molecular Surv." },
  { name: "INDIE", focus: "Clinical Trials" },
  { name: "INDIE2", focus: "Phase II" },
  { name: "MNTD", focus: "Directorate Core" },
  { name: "OptiVivax", focus: "P. vivax" },
  { name: "Preg", focus: "Maternal Health" },
  { name: "PvGam", focus: "Gametocytes" },
  { name: "PvSTATEM", focus: "Transmission" },
  { name: "PvTBI", focus: "Immunity" },
  { name: "PvTrans", focus: "Dynamics" },
  { name: "StephBio", focus: "An. stephensi" },
  { name: "StephColonoy", focus: "Insectary" },
  { name: "TES2021", focus: "Drug Efficacy" },
  { name: "TES2023", focus: "Drug Efficacy" },
  { name: "TMDA", focus: "Surveillance" },
  { name: "UrbanMalaria", focus: "Urban Ecology" },
  { name: "VISPA", focus: "Spatial Mapping" },
];

// ── Reusable input with interactive hover & glow ─────────────────────────────
interface InputFieldProps {
  id: string;
  type: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  required?: boolean;
  icon: React.ReactNode;
  rightSlot?: React.ReactNode;
  autoComplete?: string;
}

const InputField: React.FC<InputFieldProps> = ({ id, type, value, onChange, placeholder, required, icon, rightSlot, autoComplete }) => {
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        display: "flex",
        alignItems: "center",
        borderRadius: "10px",
        background: "var(--color-surface)",
        border: `1.5px solid ${focused ? "var(--color-primary)" : hovered ? "rgba(16, 185, 129, 0.45)" : "var(--color-border)"}`,
        boxShadow: focused
          ? "0 0 0 3px rgba(16, 185, 129, 0.2), 0 2px 6px rgba(16, 185, 129, 0.1)"
          : hovered
          ? "0 2px 8px rgba(0, 0, 0, 0.04)"
          : "none",
        transition: "all 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
        overflow: "hidden",
      }}
    >
      <span
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 40,
          flexShrink: 0,
          color: focused ? "var(--color-primary)" : hovered ? "#34d399" : "var(--color-text-muted)",
          transition: "color 0.2s",
        }}
      >
        {icon}
      </span>
      <input
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        autoComplete={autoComplete}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          flex: 1,
          padding: "11px 12px 11px 0",
          background: "none",
          border: "none",
          outline: "none",
          color: "var(--color-text)",
          fontSize: "13px",
          fontFamily: "inherit",
          minWidth: 0,
        }}
      />
      {rightSlot && (
        <span style={{ display: "flex", alignItems: "center", paddingRight: 10 }}>
          {rightSlot}
        </span>
      )}
    </div>
  );
};

// ── Primary Button with Shimmer & Hover Lift ──────────────────────────────────
const PrimaryButton: React.FC<{
  type?: "submit" | "button";
  disabled?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
  fullWidth?: boolean;
}> = ({ type = "button", disabled, onClick, children, fullWidth = true }) => {
  const [hovered, setHovered] = useState(false);

  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        width: fullWidth ? "100%" : undefined,
        padding: "11px 20px",
        background: disabled
          ? "var(--color-border)"
          : hovered
          ? "linear-gradient(135deg, #059669 0%, #047857 100%)"
          : "linear-gradient(135deg, var(--color-primary) 0%, #059669 100%)",
        color: "#ffffff",
        border: "none",
        borderRadius: "10px",
        fontSize: "13.5px",
        fontWeight: 700,
        cursor: disabled ? "not-allowed" : "pointer",
        boxShadow: disabled
          ? "none"
          : hovered
          ? "0 8px 24px rgba(16, 185, 129, 0.4), 0 2px 6px rgba(16, 185, 129, 0.2)"
          : "0 4px 14px rgba(16, 185, 129, 0.26)",
        transform: !disabled && hovered ? "translateY(-1.5px)" : "translateY(0)",
        transition: "all 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        letterSpacing: "0.01em",
      }}
    >
      {children}
    </button>
  );
};

// ── Error Banner ──────────────────────────────────────────────────────────────
const ErrorBanner: React.FC<{ message: string }> = ({ message }) => (
  <div
    style={{
      display: "flex",
      alignItems: "flex-start",
      gap: 10,
      padding: "10px 14px",
      background: "rgba(239, 68, 68, 0.08)",
      border: "1px solid rgba(239, 68, 68, 0.25)",
      borderRadius: "8px",
      fontSize: "12px",
      color: "#dc2626",
      lineHeight: 1.5,
    }}
  >
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#dc2626"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0, marginTop: 1 }}
    >
      <circle cx="12" cy="12" r="10" />
      <line x1="15" y1="9" x2="9" y2="15" />
      <line x1="9" y1="9" x2="15" y2="15" />
    </svg>
    <span>{message}</span>
  </div>
);

// ── Tab Switcher with interactive hover states ─────────────────────────────
const TabSwitcher: React.FC<{ isSignUp: boolean; onSwitch: (v: boolean) => void }> = ({ isSignUp, onSwitch }) => {
  const [hoveredTab, setHoveredTab] = useState<boolean | null>(null);

  return (
    <div
      style={{
        display: "flex",
        background: "var(--color-surface-offset, rgba(0, 0, 0, 0.04))",
        borderRadius: "10px",
        padding: 3,
        border: "1px solid var(--color-border)",
      }}
    >
      {[false, true].map((val) => {
        const isActive = isSignUp === val;
        const isHovered = hoveredTab === val && !isActive;
        return (
          <button
            key={String(val)}
            type="button"
            onClick={() => onSwitch(val)}
            onMouseEnter={() => setHoveredTab(val)}
            onMouseLeave={() => setHoveredTab(null)}
            style={{
              flex: 1,
              padding: "8px 14px",
              borderRadius: "8px",
              border: "none",
              background: isActive
                ? "var(--color-surface)"
                : isHovered
                ? "rgba(16, 185, 129, 0.14)"
                : "transparent",
              color: isActive
                ? "var(--color-text)"
                : isHovered
                ? "var(--color-primary)"
                : "var(--color-text-muted)",
              fontWeight: isActive ? 700 : isHovered ? 600 : 500,
              fontSize: "12px",
              cursor: "pointer",
              boxShadow: isActive
                ? "0 2px 6px rgba(0,0,0,0.08)"
                : isHovered
                ? "0 1px 4px rgba(16, 185, 129, 0.18)"
                : "none",
              transition: "all 0.18s cubic-bezier(0.16, 1, 0.3, 1)",
              letterSpacing: "0.01em",
            }}
          >
            {val ? "Create Account" : "Sign In"}
          </button>
        );
      })}
    </div>
  );
};

// ── Main LoginPage Component ──────────────────────────────────────────────────
export default function LoginPage() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [showVerification, setShowVerification] = useState(false);
  const [verificationEmail, setVerificationEmail] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [devCode, setDevCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [cardHovered, setCardHovered] = useState(false);

  useEffect(() => {
    let interval: any;
    const initGoogle = () => {
      const google = (window as any).google;
      if (google && google.accounts) {
        clearInterval(interval);
        google.accounts.id.initialize({
          client_id:
            import.meta.env.VITE_GOOGLE_CLIENT_ID ||
            "575925483255-v7vbqh1umjliu65kebqb7n5o60opob30.apps.googleusercontent.com",
          callback: handleGoogleCredentialResponse,
        });
        const btnContainer = document.getElementById("google-signin-btn");
        if (btnContainer) {
          google.accounts.id.renderButton(btnContainer, {
            theme: "outline",
            size: "large",
            width: 290,
          });
        }
      }
    };
    if (!showVerification) {
      initGoogle();
      interval = setInterval(initGoogle, 1000);
    }
    return () => clearInterval(interval);
  }, [showVerification]);

  const handleGoogleLoginResponse = async (credential: string) => {
    setError("");
    setLoading(true);
    try {
      const resp = await apiClient.post<LoginResponse>("/auth/google", { credential });
      const { accessToken, refreshToken, user } = resp.data;
      login(user, accessToken, refreshToken);
      navigate(isApprovedUser(user.roles, user.permissions) ? "/" : "/domains/hr/recruitment-onboarding/personnel-registration");
    } catch (err: any) {
      setError(err.response?.data?.message || "Google authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleCredentialResponse = (response: any) => {
    if (response.credential) handleGoogleLoginResponse(response.credential);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (isSignUp) {
        const resp = await apiClient.post<any>("/auth/register", { email, password, displayName });
        if (resp.data.status === "VERIFICATION_REQUIRED") {
          setVerificationEmail(email);
          if (resp.data.devVerificationCode) {
            setDevCode(resp.data.devVerificationCode);
            setVerificationCode(resp.data.devVerificationCode);
          }
          setShowVerification(true);
        } else {
          const { accessToken, refreshToken, user } = resp.data;
          login(user, accessToken, refreshToken);
          navigate("/domains/hr/recruitment-onboarding/personnel-registration");
        }
      } else {
        const resp = await apiClient.post<LoginResponse>("/auth/login", { email, password });
        const { accessToken, refreshToken, user } = resp.data;
        login(user, accessToken, refreshToken);
        navigate(isApprovedUser(user.roles, user.permissions) ? "/" : "/domains/hr/recruitment-onboarding/personnel-registration");
      }
    } catch (err: any) {
      const d = err.response?.data;
      if (d?.code === "EMAIL_UNVERIFIED") {
        setVerificationEmail(d.email || email);
        if (d.devVerificationCode) {
          setDevCode(d.devVerificationCode);
          setVerificationCode(d.devVerificationCode);
        }
        setShowVerification(true);
      } else {
        setError(d?.message || "Authentication failed. Please check your credentials.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerificationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const resp = await apiClient.post<LoginResponse>("/auth/verify-email", {
        email: verificationEmail,
        code: verificationCode,
      });
      const { accessToken, refreshToken, user } = resp.data;
      login(user, accessToken, refreshToken);
      navigate(isApprovedUser(user.roles, user.permissions) ? "/" : "/domains/hr/recruitment-onboarding/personnel-registration");
    } catch (err: any) {
      setError(err.response?.data?.message || "Verification failed. Please check your code.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        height: "100vh",
        width: "100vw",
        display: "flex",
        background: "var(--color-bg)",
        color: "var(--color-text)",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <style>{`
        /* Custom scrollbar for Left Showcase Panel */
        .showcase-scroll-pane::-webkit-scrollbar {
          width: 6px;
        }
        .showcase-scroll-pane::-webkit-scrollbar-track {
          background: rgba(0, 0, 0, 0.2);
        }
        .showcase-scroll-pane::-webkit-scrollbar-thumb {
          background: rgba(16, 185, 129, 0.35);
          border-radius: 4px;
        }
        .showcase-scroll-pane::-webkit-scrollbar-thumb:hover {
          background: rgba(52, 211, 153, 0.6);
        }

        /* Malaria parasite & vector animated pulse */
        @keyframes floatCell {
          0%, 100% { transform: translateY(0px) rotate(0deg); }
          50% { transform: translateY(-8px) rotate(2deg); }
        }
        @keyframes radarSweep {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }

        .login-grid-wrapper {
          display: flex;
          width: 100%;
          height: 100vh;
          overflow: hidden;
        }

        /* Left Showcase: Scrollable & Rich (approx 72-75% screen width on desktop) */
        .showcase-scroll-pane {
          flex: 1;
          height: 100vh;
          overflow-y: auto;
          overflow-x: hidden;
          background: radial-gradient(circle at 10% 15%, #082438 0%, #051824 55%, #020c13 100%);
          color: #ffffff;
          padding: 44px 52px 60px;
          position: relative;
        }

        /* Right Auth Panel: Static 28% screen width (min 380px), centered card with aura glow */
        .static-auth-pane {
          flex: 0 0 28%;
          min-width: 380px;
          max-width: 440px;
          height: 100vh;
          overflow: hidden;
          position: relative;
          background: var(--color-bg);
          border-left: 1px solid var(--color-border);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 24px;
        }

        /* Domain card interactive hover */
        .mntd-domain-card {
          transition: transform 0.22s ease, border-color 0.22s ease, background 0.22s ease, box-shadow 0.22s ease;
        }
        .mntd-domain-card:hover {
          transform: translateY(-3px);
          border-color: rgba(52, 211, 153, 0.5) !important;
          background: rgba(255, 255, 255, 0.055) !important;
          box-shadow: 0 10px 25px rgba(0, 0, 0, 0.3), 0 0 15px rgba(16, 185, 129, 0.12) !important;
        }

        /* Project badge hover */
        .project-pill {
          transition: all 0.15s ease;
        }
        .project-pill:hover {
          transform: translateY(-1.5px);
          background: rgba(52, 211, 153, 0.18) !important;
          border-color: rgba(52, 211, 153, 0.5) !important;
          color: #6ee7b7 !important;
        }

        @media (max-width: 1080px) {
          .login-grid-wrapper {
            flex-direction: column;
            overflow-y: auto;
          }
          .showcase-scroll-pane {
            display: none;
          }
          .static-auth-pane {
            flex: 1;
            min-width: 100%;
            max-width: 100%;
            height: auto;
            min-height: 100vh;
            border-left: none;
            overflow: visible;
          }
        }
      `}</style>

      <div className="login-grid-wrapper">
        {/* ══════════════════════════════════════════════════════════════════════
            LEFT PANE: SCROLLABLE AHRI - MNTD MALARIA & RESEARCH SHOWCASE
           ══════════════════════════════════════════════════════════════════════ */}
        <div className="showcase-scroll-pane">
          {/* Malaria Parasite & Vector Cellular SVG Background Motif */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              overflow: "hidden",
              zIndex: 0,
            }}
          >
            {/* Ambient biological aura gradients */}
            <div
              style={{
                position: "absolute",
                top: "-10%",
                right: "5%",
                width: 650,
                height: 650,
                borderRadius: "50%",
                background: "radial-gradient(circle, rgba(16, 185, 129, 0.16) 0%, transparent 68%)",
                filter: "blur(30px)",
              }}
            />
            <div
              style={{
                position: "absolute",
                bottom: "10%",
                left: "-5%",
                width: 550,
                height: 550,
                borderRadius: "50%",
                background: "radial-gradient(circle, rgba(6, 182, 212, 0.14) 0%, transparent 70%)",
                filter: "blur(30px)",
              }}
            />

            {/* Subtle Malaria Erythrocyte & Molecular Mesh Pattern */}
            <svg
              width="100%"
              height="100%"
              style={{ opacity: 0.18, position: "absolute", inset: 0 }}
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                <pattern id="malariaGrid" width="60" height="60" patternUnits="userSpaceOnUse">
                  <circle cx="30" cy="30" r="1.5" fill="#34d399" />
                  <path d="M 60 0 L 0 0 0 60" fill="none" stroke="rgba(52, 211, 153, 0.12)" strokeWidth="0.8" />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#malariaGrid)" />
              {/* Decorative Plasmodium Ring-Stage / Red Blood Cell Silhouette */}
              <g transform="translate(680, 120)" stroke="rgba(52, 211, 153, 0.3)" fill="none" strokeWidth="1.5">
                <circle cx="80" cy="80" r="60" strokeDasharray="6 4" />
                <circle cx="65" cy="65" r="14" fill="rgba(16, 185, 129, 0.25)" stroke="#34d399" strokeWidth="2" />
                <circle cx="62" cy="62" r="3" fill="#ffffff" />
                <text x="35" y="160" fill="rgba(52, 211, 153, 0.6)" fontSize="10" fontFamily="monospace">
                  P. falciparum ring stage (hrp2/3)
                </text>
              </g>
              {/* Decorative Vector Anopheles stephensi Wing-Venation Geometry */}
              <g transform="translate(740, 520)" stroke="rgba(6, 182, 212, 0.25)" fill="none" strokeWidth="1.2">
                <path d="M0,0 Q60,40 140,20 T260,10" />
                <path d="M20,10 Q80,70 180,60" />
                <path d="M50,30 Q120,100 220,90" />
                <circle cx="260" cy="10" r="3" fill="#06b6d4" />
                <text x="70" y="120" fill="rgba(6, 182, 212, 0.6)" fontSize="10" fontFamily="monospace">
                  An. stephensi genomic vector marker
                </text>
              </g>
            </svg>
          </div>

          {/* Foreground Scrollable Content */}
          <div style={{ position: "relative", zIndex: 1, maxWidth: "860px" }}>
            {/* Top Brand & Institutional Identity */}
            <div style={{ display: "flex", alignItems: "center", gap: 18, marginBottom: 20 }}>
              <div
                style={{
                  width: 62,
                  height: 62,
                  borderRadius: "50%",
                  border: "2px solid #34d399",
                  background: "#ffffff",
                  padding: 3,
                  boxShadow: "0 0 25px rgba(16, 185, 129, 0.35)",
                  flexShrink: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <img
                  src={logoAhri}
                  alt="AHRI Emblem"
                  style={{ width: "100%", height: "100%", objectFit: "contain", borderRadius: "50%" }}
                />
              </div>

              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <span
                    style={{
                      fontSize: "11px",
                      fontWeight: 800,
                      letterSpacing: "0.08em",
                      textTransform: "uppercase",
                      color: "#34d399",
                      background: "rgba(16, 185, 129, 0.15)",
                      border: "1px solid rgba(52, 211, 153, 0.4)",
                      padding: "2px 9px",
                      borderRadius: "999px",
                    }}
                  >
                    AHRI • MNTD DIRECTORATE
                  </span>
                  <span style={{ fontSize: "12px", color: "rgba(255,255,255,0.65)" }}>
                    Armauer Hansen Research Institute • Addis Ababa, Ethiopia
                  </span>
                </div>
                <div
                  style={{
                    fontSize: "24px",
                    fontWeight: 800,
                    letterSpacing: "-0.02em",
                    marginTop: 4,
                    color: "#ffffff",
                    fontFamily: "var(--font-display, inherit)",
                  }}
                >
                  Malaria & Neglected Tropical Diseases Division
                </div>
              </div>
            </div>

            {/* Scientific Mission Banner (HAMMS & Invasive Vector Focus) */}
            <div
              style={{
                padding: "18px 22px",
                background: "linear-gradient(135deg, rgba(255, 255, 255, 0.05) 0%, rgba(16, 185, 129, 0.06) 100%)",
                backdropFilter: "blur(14px)",
                border: "1px solid rgba(52, 211, 153, 0.25)",
                borderRadius: "14px",
                marginBottom: 28,
              }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                <span style={{ fontSize: "24px", lineHeight: 1 }}>🔬</span>
                <div>
                  <div style={{ fontSize: "13.5px", fontWeight: 700, color: "#6ee7b7", marginBottom: 4 }}>
                    Operational Backbone for National Malaria Elimination & NTD Research
                  </div>
                  <div style={{ fontSize: "12.5px", lineHeight: 1.6, color: "rgba(255, 255, 255, 0.85)" }}>
                    ROMS delivers authoritative operational custody for the <strong>MNTD Directorate</strong>:
                    orchestrating the <strong>Horn of Africa Malaria Molecular Surveillance (HAMMS)</strong>,
                    monitoring <em>P. falciparum hrp2/3</em> gene deletions, tracking invasive <em>Anopheles stephensi</em>
                    vectors, and managing therapeutic efficacy studies (TES) across national field duty stations and the
                    Nazareth (Adama) Malaria Training Center.
                  </div>
                </div>
              </div>
            </div>

            {/* 6 Core ROMS Operational Domains (Including Inventory & HR) */}
            <div style={{ marginBottom: 30 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 14,
                }}
              >
                <div
                  style={{
                    fontSize: "12px",
                    fontWeight: 800,
                    letterSpacing: "0.06em",
                    textTransform: "uppercase",
                    color: "rgba(255, 255, 255, 0.6)",
                  }}
                >
                  6 Core ROMS Operational Domains
                </div>
                <span style={{ fontSize: "11px", color: "#34d399", fontWeight: 600 }}>
                  Unified MNTD Workspace
                </span>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2, 1fr)",
                  gap: 14,
                }}
              >
                {MNTD_DOMAINS.map((dom, i) => (
                  <div
                    key={i}
                    className="mntd-domain-card"
                    style={{
                      padding: "16px 18px",
                      background: "rgba(255, 255, 255, 0.03)",
                      border: "1px solid rgba(255, 255, 255, 0.08)",
                      borderRadius: "12px",
                      backdropFilter: "blur(10px)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                        <span style={{ fontSize: "20px" }}>{dom.icon}</span>
                        <span style={{ fontSize: "10.5px", fontWeight: 700, color: dom.accent, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                          {dom.category}
                        </span>
                      </div>
                      <span
                        style={{
                          fontSize: "10px",
                          fontWeight: 700,
                          padding: "2px 7px",
                          borderRadius: "999px",
                          background: `${dom.accent}18`,
                          color: dom.accent,
                          border: `1px solid ${dom.accent}35`,
                        }}
                      >
                        {dom.badge}
                      </span>
                    </div>

                    <div style={{ fontSize: "13.5px", fontWeight: 700, color: "#ffffff", marginBottom: 5 }}>
                      {dom.title}
                    </div>
                    <div style={{ fontSize: "12px", color: "rgba(255, 255, 255, 0.7)", lineHeight: 1.48 }}>
                      {dom.desc}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Authoritative 25 Research Projects Grid */}
            <div style={{ marginBottom: 28 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 12,
                }}
              >
                <div
                  style={{
                    fontSize: "11.5px",
                    fontWeight: 800,
                    letterSpacing: "0.05em",
                    textTransform: "uppercase",
                    color: "rgba(255, 255, 255, 0.55)",
                  }}
                >
                  Authorized MNTD Grant & Research Portfolios (25 Projects)
                </div>
                <span style={{ fontSize: "11px", color: "rgba(255,255,255,0.4)" }}>
                  Cross-Domain Grant Governance
                </span>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                {ALL_25_PROJECTS.map((proj) => (
                  <div
                    key={proj.name}
                    className="project-pill"
                    style={{
                      fontSize: "11.5px",
                      fontWeight: 600,
                      padding: "4px 10px",
                      borderRadius: "7px",
                      background: "rgba(255, 255, 255, 0.045)",
                      border: "1px solid rgba(255, 255, 255, 0.09)",
                      color: "rgba(255, 255, 255, 0.85)",
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      cursor: "default",
                    }}
                  >
                    <strong>{proj.name}</strong>
                    <span style={{ fontSize: "9.5px", color: "rgba(255, 255, 255, 0.45)" }}>
                      • {proj.focus}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Institutional Duty Stations & Standards Footer */}
            <div
              style={{
                paddingTop: 18,
                borderTop: "1px solid rgba(255, 255, 255, 0.09)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 12,
                fontSize: "11.5px",
                color: "rgba(255, 255, 255, 0.55)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <ShieldCheckIcon />
                <span>ISO 15189 • GCLP Compliant • Adama WHO-Alumni Center</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: "50%",
                    background: "#34d399",
                    boxShadow: "0 0 10px #34d399",
                    display: "inline-block",
                  }}
                />
                <span style={{ color: "#6ee7b7", fontWeight: 600 }}>AHRI Secure High-Assurance Intranet</span>
              </div>
            </div>
          </div>
        </div>

        {/* ══════════════════════════════════════════════════════════════════════
            RIGHT PANE: STATIC 28% COLUMN WITH CENTERED, GLOWING AUTH CARD
           ══════════════════════════════════════════════════════════════════════ */}
        <div className="static-auth-pane">
          {/* Subtle Ambient Radial Glow behind the Auth Card */}
          <div
            style={{
              position: "absolute",
              width: 380,
              height: 380,
              borderRadius: "50%",
              background: "radial-gradient(circle, rgba(16, 185, 129, 0.12) 0%, transparent 70%)",
              pointerEvents: "none",
              zIndex: 0,
            }}
          />

          {/* Interactive Glowing Authentication Card (Permanent Glow + Hover Aura) */}
          <div
            onMouseEnter={() => setCardHovered(true)}
            onMouseLeave={() => setCardHovered(false)}
            style={{
              width: "100%",
              maxWidth: 370,
              position: "relative",
              zIndex: 1,
              background: "var(--color-surface-2)",
              border: `1px solid ${cardHovered ? "rgba(16, 185, 129, 0.55)" : "rgba(16, 185, 129, 0.35)"}`,
              borderRadius: "18px",
              boxShadow: cardHovered
                ? "0 0 55px rgba(16, 185, 129, 0.30), 0 0 110px rgba(5, 150, 105, 0.18), 0 24px 55px rgba(0, 0, 0, 0.18)"
                : "0 0 45px rgba(16, 185, 129, 0.22), 0 0 90px rgba(5, 150, 105, 0.10), 0 20px 50px rgba(0, 0, 0, 0.15)",
              overflow: "hidden",
              transition: "all 0.3s cubic-bezier(0.16, 1, 0.3, 1)",
            }}
          >
            {/* Top Glowing Perimeter Accent Bar */}
            <div
              style={{
                height: 3,
                width: "100%",
                background: "linear-gradient(90deg, #10b981 0%, #06b6d4 50%, #3b82f6 100%)",
              }}
            />

            {/* ── Verification Screen ────────────────────────────────────────── */}
            {showVerification ? (
              <div style={{ padding: "26px 22px" }}>
                <div style={{ textAlign: "center", marginBottom: 18 }}>
                  <div
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: "50%",
                      background: "var(--color-primary-highlight, rgba(16, 185, 129, 0.12))",
                      color: "var(--color-primary)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      margin: "0 auto 10px",
                      border: "1px solid var(--color-primary)",
                    }}
                  >
                    <MailIcon />
                  </div>
                  <div style={{ fontSize: "16px", fontWeight: 800, color: "var(--color-text)" }}>
                    Email Verification
                  </div>
                  <div style={{ fontSize: "12px", color: "var(--color-text-muted)", marginTop: 2 }}>
                    Code dispatched to:
                  </div>
                  <div style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--color-text)", marginTop: 2 }}>
                    {verificationEmail}
                  </div>
                </div>

                {devCode && (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 7,
                      padding: "8px 12px",
                      marginBottom: 16,
                      background: "rgba(16, 185, 129, 0.08)",
                      border: "1px dashed var(--color-primary)",
                      borderRadius: "8px",
                      fontSize: "11.5px",
                      color: "var(--color-primary)",
                      fontWeight: 600,
                    }}
                  >
                    <CheckCircleIcon />
                    Demo Code: <strong style={{ letterSpacing: "0.15em", fontSize: "12.5px" }}>{devCode}</strong>
                  </div>
                )}

                <form onSubmit={handleVerificationSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div>
                    <label
                      htmlFor="verificationCode"
                      style={{
                        display: "block",
                        fontSize: "11.5px",
                        fontWeight: 600,
                        marginBottom: 5,
                        color: "var(--color-text-muted)",
                        textAlign: "center",
                      }}
                    >
                      Enter 6-Digit Code
                    </label>
                    <input
                      id="verificationCode"
                      type="text"
                      maxLength={6}
                      value={verificationCode}
                      onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ""))}
                      required
                      placeholder="· · · · · ·"
                      style={{
                        width: "100%",
                        padding: "10px",
                        border: "1.5px solid var(--color-border)",
                        borderRadius: "8px",
                        background: "var(--color-surface)",
                        color: "var(--color-text)",
                        fontSize: "20px",
                        fontWeight: 800,
                        letterSpacing: "0.25em",
                        textAlign: "center",
                        fontFamily: "inherit",
                        outline: "none",
                        boxSizing: "border-box",
                        transition: "border-color 0.15s",
                      }}
                      onFocus={(e) => (e.target.style.borderColor = "var(--color-primary)")}
                      onBlur={(e) => (e.target.style.borderColor = "var(--color-border)")}
                    />
                  </div>

                  {error && <ErrorBanner message={error} />}

                  <PrimaryButton type="submit" disabled={loading || verificationCode.length < 6}>
                    {loading ? "Verifying…" : "Confirm & Access Workspace"}
                  </PrimaryButton>

                  <button
                    type="button"
                    onClick={() => {
                      setShowVerification(false);
                      setError("");
                      setVerificationCode("");
                    }}
                    style={{
                      padding: "8px",
                      background: "none",
                      border: "1px solid var(--color-border)",
                      borderRadius: "8px",
                      color: "var(--color-text-muted)",
                      fontSize: "11.5px",
                      fontWeight: 600,
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = "var(--color-surface-offset)";
                      e.currentTarget.style.color = "var(--color-text)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = "none";
                      e.currentTarget.style.color = "var(--color-text-muted)";
                    }}
                  >
                    ← Back to Sign In
                  </button>
                </form>
              </div>
            ) : (
              /* ── Sign In / Register Screen ─────────────────────────────────── */
              <div style={{ padding: "24px 22px", display: "flex", flexDirection: "column", gap: 16, minHeight: 512, boxSizing: "border-box", justifyContent: "space-between" }}>
                {/* Header Welcome text with AHRI compact seal */}
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: "50%",
                      border: "1.5px solid var(--color-primary)",
                      background: "#ffffff",
                      padding: 2,
                      flexShrink: 0,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <img
                      src={logoAhri}
                      alt="AHRI"
                      style={{ width: "100%", height: "100%", objectFit: "contain", borderRadius: "50%" }}
                    />
                  </div>
                  <div>
                    <h2 style={{ margin: 0, fontSize: "17px", fontWeight: 800, color: "var(--color-text)", letterSpacing: "-0.01em" }}>
                      {isSignUp ? "Register Researcher" : "Sign In to ROMS"}
                    </h2>
                    <p style={{ margin: "2px 0 0", fontSize: "11.5px", color: "var(--color-text-muted)" }}>
                      AHRI • Malaria & NTDs Directorate
                    </p>
                  </div>
                </div>

                {/* Tab Switcher */}
                <TabSwitcher isSignUp={isSignUp} onSwitch={(v) => { setIsSignUp(v); setError(""); }} />

                <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {isSignUp && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <label
                        htmlFor="displayName"
                        style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--color-text-muted)" }}
                      >
                        Full Name (Staff / Researcher)
                      </label>
                      <InputField
                        id="displayName"
                        type="text"
                        value={displayName}
                        onChange={setDisplayName}
                        placeholder="e.g. Dr. Abebe Balcha"
                        required
                        icon={<UserIcon />}
                        autoComplete="name"
                      />
                    </div>
                  )}

                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <label
                      htmlFor="email"
                      style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--color-text-muted)" }}
                    >
                      Email Address
                    </label>
                    <InputField
                      id="email"
                      type="email"
                      value={email}
                      onChange={setEmail}
                      placeholder="user@ahri.gov.et or email"
                      required
                      icon={<MailIcon />}
                      autoComplete="email"
                    />
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <label
                      htmlFor="password"
                      style={{ fontSize: "11.5px", fontWeight: 600, color: "var(--color-text-muted)" }}
                    >
                      Password
                    </label>
                    <InputField
                      id="password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={setPassword}
                      placeholder={isSignUp ? "Minimum 8 characters" : "Enter your password"}
                      required
                      icon={<LockIcon />}
                      autoComplete={isSignUp ? "new-password" : "current-password"}
                      rightSlot={
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          style={{
                            background: "none",
                            border: "none",
                            cursor: "pointer",
                            color: "var(--color-text-muted)",
                            display: "flex",
                            padding: 2,
                          }}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                        >
                          <EyeIcon show={showPassword} />
                        </button>
                      }
                    />
                  </div>

                  {/* Balanced vertical spacer in Sign In mode to preserve identical card height */}
                  {!isSignUp && <div style={{ height: 68 }} aria-hidden="true" />}

                  {error && <ErrorBanner message={error} />}

                  <div style={{ marginTop: 4 }}>
                    <PrimaryButton type="submit" disabled={loading}>
                      {loading ? (
                        <>
                          <svg
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="#fff"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                          >
                            <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83">
                              <animateTransform
                                attributeName="transform"
                                type="rotate"
                                from="0 12 12"
                                to="360 12 12"
                                dur="0.8s"
                                repeatCount="indefinite"
                              />
                            </path>
                          </svg>
                          {isSignUp ? "Registering…" : "Signing in…"}
                        </>
                      ) : isSignUp ? (
                        "Create Account"
                      ) : (
                        "Sign In"
                      )}
                    </PrimaryButton>
                  </div>
                </form>

                {/* Divider */}
                <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "1px 0" }}>
                  <div style={{ flex: 1, height: 1, background: "var(--color-border)" }} />
                  <span
                    style={{
                      fontSize: "10.5px",
                      color: "var(--color-text-muted)",
                      fontWeight: 700,
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                    }}
                  >
                    or continue with
                  </span>
                  <div style={{ flex: 1, height: 1, background: "var(--color-border)" }} />
                </div>

                {/* Google Sign In Container (Kept exactly with id="google-signin-btn") */}
                <div style={{ display: "flex", justifyContent: "center", minHeight: 40 }}>
                  <div id="google-signin-btn" />
                </div>

                {/* Security Compliance badge */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 5,
                    fontSize: "11px",
                    color: "var(--color-text-faint, var(--color-text-muted))",
                    textAlign: "center",
                  }}
                >
                  <ShieldCheckIcon />
                  <span>AHRI RBAC Clearance Required</span>
                </div>
              </div>
            )}
          </div>

          {/* Quick Footer Badge pinned at bottom */}
          <div
            style={{
              position: "absolute",
              bottom: 14,
              fontSize: "10.5px",
              color: "var(--color-text-muted)",
              textAlign: "center",
              width: "100%",
            }}
          >
            ROMS v2.4 • AHRI Malaria & Neglected Tropical Diseases
          </div>
        </div>
      </div>
    </div>
  );
}
