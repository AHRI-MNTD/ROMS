import React, { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { apiClient } from "../api/client";
import { useAuth } from "./useAuth";
import { isApprovedUser } from "./permissions";
import { useTheme } from "../theme/useTheme";
import logoAhri from "../assets/logo_ahri.png";
import "./LoginPage.css";

interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: { id: string; email: string; displayName: string; roles: string[]; permissions: string[] };
}

// ── Bespoke SVG Icons ────────────────────────────────────────────────────────
const LogInPortalIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
    <polyline points="10 17 15 12 10 7" />
    <line x1="15" y1="12" x2="3" y2="12" />
  </svg>
);

const MapPinIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
    <circle cx="12" cy="10" r="3" />
  </svg>
);

const CloseIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

const MailIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
    <polyline points="22,6 12,13 2,6" />
  </svg>
);

const LockIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);

const UserIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </svg>
);

const EyeIcon = ({ show }: { show: boolean }) =>
  show ? (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  ) : (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );

const CheckCircleIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
    <polyline points="22 4 12 14.01 9 11.01" />
  </svg>
);

const ShieldCheckIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);

const ArrowRightIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <line x1="5" y1="12" x2="19" y2="12" />
    <polyline points="12 5 19 12 12 19" />
  </svg>
);

const DnaIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 15c6.667-6 13.333 0 20-6" />
    <path d="M9 22c1.798-1.998 2.518-3.995 2.807-5.993" />
    <path d="M15 2c-1.798 1.998-2.518 3.995-2.807 5.993" />
    <path d="M17 6l-2.5-2.5" />
    <path d="M14 8l-1-1" />
    <path d="M7 18l2.5 2.5" />
    <path d="M3.5 14.5l.5.5" />
    <path d="M20 9l.5.5" />
    <path d="M6.5 12.5l1 1" />
    <path d="M16.5 10.5l1 1" />
    <path d="M10 16l1.5 1.5" />
  </svg>
);

const MicroscopeIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 18h8" />
    <path d="M3 22h18" />
    <path d="M14 22a7 7 0 1 0 0-14h-1" />
    <path d="M9 14h2" />
    <path d="M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2Z" />
    <path d="M12 6V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3" />
  </svg>
);

const ActivityPulseIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
  </svg>
);

const GraduationIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
    <path d="M6 12v5c3 3 9 3 12 0v-5" />
  </svg>
);

const BoxIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
    <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
    <line x1="12" y1="22.08" x2="12" y2="12" />
  </svg>
);

const UsersIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);

const FlaskIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 3h6" />
    <path d="M10 3v6l-4 9a2 2 0 0 0 1.8 3h8.4a2 2 0 0 0 1.8-3l-4-9V3" />
    <path d="M8.5 14h7" />
  </svg>
);

const ClipboardCheckIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
    <path d="m9 14 2 2 4-4" />
  </svg>
);

const DatabaseIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <ellipse cx="12" cy="5" rx="9" ry="3" />
    <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
    <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
  </svg>
);

const ServerIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="2" width="20" height="8" rx="2" ry="2" />
    <rect x="2" y="14" width="20" height="8" rx="2" ry="2" />
    <line x1="6" y1="6" x2="6.01" y2="6" />
    <line x1="6" y1="18" x2="6.01" y2="18" />
  </svg>
);

const WalletIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" />
    <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" />
    <path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
  </svg>
);

const ScaleIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
    <path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
    <path d="M7 21h10" />
    <path d="M12 3v18" />
    <path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2" />
  </svg>
);

// ── AHRI MNTD Directorate Scientific Focus Pillars (Grounded in ahri.gov.et) ──
const MNTD_RESEARCH_PILLARS = [
  {
    id: "malaria",
    icon: <DnaIcon />,
    accent: "#34d399",
    title: "Malaria Genomics, Vectors & Vaccines",
    desc: "Spearheading the Horn of Africa Malaria Molecular Surveillance (HAMMS) network to track antimalarial drug resistance, P. falciparum hrp2/3 gene deletions, invasive urban Anopheles stephensi vectors, and R21/Matrix-M vaccine implementation.",
    tags: ["HAMMS", "pfhrp2/3 Deletions", "An. stephensi", "R21 / MAVILDE"],
  },
  {
    id: "leishmaniasis",
    icon: <MicroscopeIcon />,
    accent: "#38bdf8",
    title: "Leishmaniasis & Therapeutic Innovation",
    desc: "Leading multi-arm, multi-stage clinical trials (such as MAMS4CL with global EDCTP3 consortia) alongside diagnostic and pharmacokinetic research to optimize safe, accessible treatments for cutaneous and visceral leishmaniasis.",
    tags: ["MAMS4CL", "Cutaneous & Visceral", "GCP Phase I–IV"],
  },
  {
    id: "ntds",
    icon: <ActivityPulseIcon />,
    accent: "#a78bfa",
    title: "Podoconiosis, Schistosomiasis & Helminths",
    desc: "Generating operational and epidemiological evidence for high-burden neglected tropical diseases, advancing disease mapping, integrated diagnostics, morbidity management, and community-level prevention across rural regions.",
    tags: ["Podoconiosis", "Schistosomiasis", "STH Mapping"],
  },
  {
    id: "capacity",
    icon: <GraduationIcon />,
    accent: "#fbbf24",
    title: "Capacity Building & Policy Translation",
    desc: "Training Ethiopia’s next generation of MSc and PhD biomedical researchers, strengthening regional molecular laboratories, and translating evidence into Federal Ministry of Health & WHO elimination strategies.",
    tags: ["MSc / PhD Mentorship", "ISO 15189 Labs", "MOH Policy"],
  },
];

// ── Complete 10 ROMS Operational Domains (Aligned with DOMAIN_CATALOG) ────────
const ROMS_DOMAINS = [
  {
    icon: <DnaIcon />,
    category: "Biobank",
    title: "Biospecimen & Biorepository",
    desc: "Sample collection intake, dried blood spots (DBS), mosquito tissue archives, cryo-repository cold chain, and full donor-to-aliquot chain of custody.",
    badge: "GCLP Biobank",
    accent: "#8b5cf6",
  },
  {
    icon: <BoxIcon />,
    category: "Supply Chain",
    title: "Lab Inventory & Supply Chain",
    desc: "Master stock catalog, central store check-in/check-out, equipment & instrument tracking, procurement workflows, and departmental allocations.",
    badge: "Core Stock",
    accent: "#10b981",
  },
  {
    icon: <FlaskIcon />,
    category: "Cold-Chain",
    title: "Reagent Inventory",
    desc: "Concentration-based tracking for PCR primers, master mixes, and enzymes, reconstitutions, -80°C / -20°C / 4°C storage checks, and lot traceability.",
    badge: "Assay Grade",
    accent: "#3b82f6",
  },
  {
    icon: <ClipboardCheckIcon />,
    category: "Quality",
    title: "SOPs & Quality Management",
    desc: "Standard Operating Procedure (SOP) authoring & control, personnel training acknowledgment, internal audits, CAPA tracking, and ISO 15189 readiness.",
    badge: "ISO 15189",
    accent: "#f59e0b",
  },
  {
    icon: <MicroscopeIcon />,
    category: "Laboratory",
    title: "Lab Workflow & Experiments",
    desc: "Protocol design & tracking, instrument scheduling, batch run management, assay validation, and structured experimental QC capture.",
    badge: "Assay Ops",
    accent: "#ec4899",
  },
  {
    icon: <DatabaseIcon />,
    category: "Informatics",
    title: "Research Data Management",
    desc: "Electronic data capture (EDC), validation & cleaning pipelines, metadata standards compliance, statistical workflows, and controlled data archiving.",
    badge: "FAIR Data",
    accent: "#06b6d4",
  },
  {
    icon: <ServerIcon />,
    category: "Platform",
    title: "Infrastructure & IT Services",
    desc: "Platform administration, security governance, HPC & bioinformatics integrations, environmental monitoring, and continuity management.",
    badge: "HPC & Security",
    accent: "#64748b",
  },
  {
    icon: <UsersIcon />,
    category: "Workforce",
    title: "HR & Staff Operations",
    desc: "Recruitment & onboarding across Addis Ababa headquarters and field duty stations, training & competency records, scheduling, and staff clearance.",
    badge: "Staff Governance",
    accent: "#14b8a6",
  },
  {
    icon: <WalletIcon />,
    category: "Grants",
    title: "Finance & Grant Management",
    desc: "Pre-award & post-award grant monitoring across 25 historical and ongoing study portfolios, budgets, funder reporting, and sub-award controls.",
    badge: "25 Study Grants",
    accent: "#22c55e",
  },
  {
    icon: <ScaleIcon />,
    category: "Ethics",
    title: "Regulatory, Ethics & Compliance",
    desc: "Ethics board submissions, regulatory affairs approvals, GCP compliance registers, adverse event reporting, and inspection-ready trial master files.",
    badge: "GCP Compliant",
    accent: "#eab308",
  },
];

type ProjectCategory = "all" | "malaria-vectors" | "clinical-trials" | "genomics-policy";

// All 25 Authoritative Research Projects (Historical & Ongoing)
const ALL_25_PROJECTS: { name: string; focus: string; group: Exclude<ProjectCategory, "all"> }[] = [
  { name: "ACHIDES", focus: "Diagnostics", group: "genomics-policy" },
  { name: "AnoSTEP", focus: "Invasive Vector", group: "malaria-vectors" },
  { name: "CDC", focus: "Public Health", group: "genomics-policy" },
  { name: "ColGo", focus: "Entomology", group: "malaria-vectors" },
  { name: "Dessicate", focus: "Ecology", group: "malaria-vectors" },
  { name: "DRIVAX", focus: "Immunology", group: "clinical-trials" },
  { name: "EMAGEN", focus: "Genomics", group: "genomics-policy" },
  { name: "Gov't", focus: "National Policy", group: "genomics-policy" },
  { name: "HAMMS", focus: "Molecular Surv.", group: "genomics-policy" },
  { name: "INDIE", focus: "Clinical Trials", group: "clinical-trials" },
  { name: "INDIE2", focus: "Phase II", group: "clinical-trials" },
  { name: "MNTD", focus: "Directorate Core", group: "genomics-policy" },
  { name: "OptiVivax", focus: "P. vivax", group: "clinical-trials" },
  { name: "Preg", focus: "Maternal Health", group: "clinical-trials" },
  { name: "PvGam", focus: "Gametocytes", group: "malaria-vectors" },
  { name: "PvSTATEM", focus: "Transmission", group: "clinical-trials" },
  { name: "PvTBI", focus: "Immunity", group: "clinical-trials" },
  { name: "PvTrans", focus: "Dynamics", group: "malaria-vectors" },
  { name: "StephBio", focus: "An. stephensi", group: "malaria-vectors" },
  { name: "StephColonoy", focus: "Insectary", group: "malaria-vectors" },
  { name: "TES2021", focus: "Drug Efficacy", group: "clinical-trials" },
  { name: "TES2023", focus: "Drug Efficacy", group: "clinical-trials" },
  { name: "TMDA", focus: "Surveillance", group: "genomics-policy" },
  { name: "UrbanMalaria", focus: "Urban Ecology", group: "malaria-vectors" },
  { name: "VISPA", focus: "Spatial Mapping", group: "genomics-policy" },
];

const PROJECT_FILTERS: { key: ProjectCategory; label: string }[] = [
  { key: "all", label: "All (25)" },
  { key: "malaria-vectors", label: "Vectors & Ecology" },
  { key: "clinical-trials", label: "Trials & Efficacy" },
  { key: "genomics-policy", label: "Genomics & Policy" },
];

function evaluatePasswordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: "", color: "transparent" };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) score += 1;

  if (score <= 1) return { score: 1, label: "Weak", color: "#ef4444" };
  if (score === 2) return { score: 2, label: "Fair", color: "#f59e0b" };
  if (score === 3) return { score: 3, label: "Good", color: "#06b6d4" };
  return { score: 4, label: "Strong", color: "#10b981" };
}

// ── Reusable Input Field ─────────────────────────────────────────────────────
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
  onKeyUp?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  autoFocus?: boolean;
  clearable?: boolean;
}

const InputField: React.FC<InputFieldProps> = ({
  id,
  type,
  value,
  onChange,
  placeholder,
  required,
  icon,
  rightSlot,
  autoComplete,
  onKeyUp,
  onKeyDown,
  autoFocus,
  clearable,
}) => (
  <div className="roms-input-wrap">
    <span className="roms-input-icon">{icon}</span>
    <input
      id={id}
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      required={required}
      autoComplete={autoComplete}
      onKeyUp={onKeyUp}
      onKeyDown={onKeyDown}
      autoFocus={autoFocus}
      className="roms-input-control"
    />
    {(rightSlot || (clearable && value)) && (
      <span className="roms-input-right">
        {clearable && value && (
          <button
            type="button"
            className="roms-clear-btn"
            onClick={() => onChange("")}
            aria-label={`Clear ${id}`}
            tabIndex={-1}
          >
            <CloseIcon />
          </button>
        )}
        {rightSlot}
      </span>
    )}
  </div>
);

// ── Error Banner ─────────────────────────────────────────────────────────────
const ErrorBanner: React.FC<{ message: string }> = ({ message }) => (
  <div className="roms-error-banner" role="alert" aria-live="polite">
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0, marginTop: 1 }}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <line x1="15" y1="9" x2="9" y2="15" />
      <line x1="9" y1="9" x2="15" y2="15" />
    </svg>
    <span>{message}</span>
  </div>
);

// ── Main LoginPage Component ─────────────────────────────────────────────────
export default function LoginPage() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const { theme } = useTheme();

  // Modal state: triggered from Top-Right Login Icon (or Hero CTA)
  const [isLoginOpen, setIsLoginOpen] = useState(false);

  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [showVerification, setShowVerification] = useState(false);
  const [verificationEmail, setVerificationEmail] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [devCode, setDevCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Interactive Showcase Frontend State
  const [activePillar, setActivePillar] = useState<string>("malaria");
  const [projectCategory, setProjectCategory] = useState<ProjectCategory>("all");
  const [projectSearch, setProjectSearch] = useState("");

  const isEmailValid = useMemo(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()), [email]);
  const passwordStrength = useMemo(() => evaluatePasswordStrength(password), [password]);

  const openLoginModal = (signUpTab = false) => {
    setIsSignUp(signUpTab);
    setError("");
    setIsLoginOpen(true);
  };

  const closeLoginModal = () => {
    if (loading) return;
    setIsLoginOpen(false);
  };

  // Close modal with Escape key
  useEffect(() => {
    if (!isLoginOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) {
        setIsLoginOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isLoginOpen, loading]);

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

  const googleCallbackRef = useRef<(response: any) => void>(() => undefined);
  googleCallbackRef.current = (response: any) => {
    if (response.credential) handleGoogleLoginResponse(response.credential);
  };

  useEffect(() => {
    if (!isLoginOpen || showVerification) return;
    let interval: ReturnType<typeof setInterval> | undefined;

    const renderGoogleBtn = () => {
      const google = (window as any).google;
      if (google && google.accounts) {
        if (interval) clearInterval(interval);
        google.accounts.id.initialize({
          client_id:
            import.meta.env.VITE_GOOGLE_CLIENT_ID ||
            "575925483255-v7vbqh1umjliu65kebqb7n5o60opob30.apps.googleusercontent.com",
          callback: (resp: any) => googleCallbackRef.current(resp),
        });
        const btnContainer = document.getElementById("google-signin-btn");
        if (btnContainer) {
          const parentWidth = btnContainer.parentElement?.clientWidth || 290;
          const responsiveWidth = Math.max(220, Math.min(340, parentWidth));
          btnContainer.innerHTML = "";
          google.accounts.id.renderButton(btnContainer, {
            theme: theme === "dark" ? "filled_black" : "outline",
            size: "large",
            width: responsiveWidth,
          });
        }
      }
    };

    renderGoogleBtn();
    interval = setInterval(renderGoogleBtn, 500);
    window.addEventListener("resize", renderGoogleBtn);

    return () => {
      if (interval) clearInterval(interval);
      window.removeEventListener("resize", renderGoogleBtn);
    };
  }, [isLoginOpen, showVerification, theme]);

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

  const filteredProjects = useMemo(() => {
    const q = projectSearch.trim().toLowerCase();
    return ALL_25_PROJECTS.filter((p) => {
      const matchesGroup = projectCategory === "all" || p.group === projectCategory;
      const matchesQuery = !q || p.name.toLowerCase().includes(q) || p.focus.toLowerCase().includes(q);
      return matchesGroup && matchesQuery;
    });
  }, [projectCategory, projectSearch]);

  const checkCapsLock = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === "function") {
      setCapsLockOn(e.getModifierState("CapsLock"));
    }
  };

  return (
    <div className="roms-login-root">
      {/* Subtle Biomedical Cellular & Grid Backdrop */}
      <div className="roms-page-backdrop" aria-hidden="true">
        <div className="roms-glow-orb-1" />
        <div className="roms-glow-orb-2" />
        <svg width="100%" height="100%" style={{ opacity: 0.14, position: "absolute", inset: 0 }} xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="ahriMicroGrid" width="56" height="56" patternUnits="userSpaceOnUse">
              <circle cx="28" cy="28" r="1.2" fill="#34d399" />
              <path d="M 56 0 L 0 0 0 56" fill="none" stroke="rgba(52, 211, 153, 0.12)" strokeWidth="0.75" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#ahriMicroGrid)" />
          <g transform="translate(920, 120)" stroke="rgba(52, 211, 153, 0.25)" fill="none" strokeWidth="1.4">
            <circle cx="80" cy="80" r="64" strokeDasharray="5 4" />
            <circle cx="80" cy="80" r="38" stroke="rgba(6, 182, 212, 0.25)" />
            <circle cx="64" cy="64" r="10" fill="rgba(16, 185, 129, 0.22)" stroke="#34d399" />
            <circle cx="61" cy="61" r="2.5" fill="#ffffff" />
          </g>
        </svg>
      </div>

      {/* ══════════════════════════════════════════════════════════════════════
          UNIFIED TOP BAR: INSTITUTIONAL BRAND (TOP-LEFT) & LOGIN ICON (TOP-RIGHT)
         ══════════════════════════════════════════════════════════════════════ */}
      <header className="roms-topbar">
        <div className="roms-topbar-inner">
          <div className="roms-topbar-left">
            <div className="roms-brand-wrap">
              <div className="roms-brand-logo">
                <img src={logoAhri} alt="AHRI Emblem" />
              </div>
              <div className="roms-brand-text">
                <div className="roms-brand-title">AHRI • MNTD Directorate</div>
                <div className="roms-brand-sub">Armauer Hansen Research Institute • ROMS</div>
              </div>
            </div>
          </div>

          <div className="roms-topbar-right">
            <span className="roms-location-pill">
              <MapPinIcon />
              <span>Addis Ababa, Ethiopia</span>
            </span>

            {/* Top-Right Login Icon Trigger */}
            <button
              type="button"
              className="roms-login-icon-btn"
              onClick={() => openLoginModal(false)}
              aria-label="Open ROMS Sign In form"
              aria-haspopup="dialog"
              aria-expanded={isLoginOpen}
              title="Sign In to ROMS"
            >
              <span className="roms-login-icon-badge">
                <LogInPortalIcon />
              </span>
              <span className="roms-login-icon-label">Sign In</span>
            </button>
          </div>
        </div>
      </header>

      {/* ══════════════════════════════════════════════════════════════════════
          UNIFIED FULL-WIDTH CONTENT CANVAS
         ══════════════════════════════════════════════════════════════════════ */}
      <main className="roms-main-container">
        {/* ── AHRI MNTD Editorial Hero ──────────────────────────────────────── */}
        <section className="roms-hero-card" aria-labelledby="ahri-mntd-hero-title">
          <div className="roms-hero-grid">
            <div>
              <div className="roms-hero-eyebrow-row">
                <span className="roms-live-pill">
                  <span className="roms-live-dot" />
                  AHRI Flagship Directorate
                </span>
                <span className="roms-hero-meta-chip">Est. 1970 • Ministry of Health, Ethiopia</span>
                <span className="roms-hero-meta-chip">Horn of Africa Research Hub</span>
              </div>

              <h1 id="ahri-mntd-hero-title" className="roms-hero-title">
                Advancing Biomedical &amp; Operational Science for{" "}
                <span className="roms-hero-serif">Malaria Elimination</span> &amp;{" "}
                <span className="roms-hero-serif">NTD Control</span>
              </h1>

              <p className="roms-hero-lead">
                Established in Addis Ababa in 1970, the{" "}
                <strong>Armauer Hansen Research Institute (AHRI)</strong> drives evidence-based tropical medicine
                through its <strong>Malaria &amp; Neglected Tropical Diseases (MNTD) Directorate</strong>, uniting
                molecular genomics, clinical trials, vector ecology, and MSc/PhD capacity building to guide national
                and regional public health policy.
              </p>

              <div className="roms-hero-actions">
                <button
                  type="button"
                  className="roms-hero-cta"
                  onClick={() => openLoginModal(false)}
                >
                  <LogInPortalIcon />
                  <span>Access ROMS Portal</span>
                </button>
                <a href="#roms-domains-heading" className="roms-hero-secondary-link">
                  <span>Explore 10 Domains &amp; 25 Studies</span>
                </a>
              </div>
            </div>

            {/* Right Hero 2x2 Metrics Panel */}
            <div className="roms-metrics-grid">
              <div className="roms-metric-item">
                <div className="roms-metric-val">1970</div>
                <div className="roms-metric-lbl">Founded in Addis Ababa, Ethiopia</div>
              </div>
              <div className="roms-metric-item">
                <div className="roms-metric-val">4 Pillars</div>
                <div className="roms-metric-lbl">Malaria, Leishmania, NTDs &amp; Training</div>
              </div>
              <div className="roms-metric-item">
                <div className="roms-metric-val">10 Domains</div>
                <div className="roms-metric-lbl">Integrated ROMS Operational Modules</div>
              </div>
              <div className="roms-metric-item">
                <div className="roms-metric-val">25 Projects</div>
                <div className="roms-metric-lbl">MNTD Grant &amp; Study Portfolios</div>
              </div>
            </div>
          </div>
        </section>

        {/* ── AHRI MNTD Core Scientific Focus Areas ─────────────────────────── */}
        <section className="roms-section" aria-labelledby="mntd-focus-heading">
          <div className="roms-section-head">
            <span id="mntd-focus-heading" className="roms-section-kicker">
              AHRI MNTD Core Scientific Focus
            </span>
            <span className="roms-section-tag">Biomedical • Clinical • Implementation</span>
          </div>

          <div className="roms-pillars-grid">
            {MNTD_RESEARCH_PILLARS.map((pillar) => {
              const isSelected = activePillar === pillar.id;
              return (
                <button
                  key={pillar.id}
                  type="button"
                  onClick={() => setActivePillar(pillar.id)}
                  className={`roms-pillar-card${isSelected ? " selected" : ""}`}
                  aria-pressed={isSelected}
                >
                  <div className="roms-pillar-top">
                    <span
                      className="roms-pillar-icon-box"
                      style={{
                        background: `${pillar.accent}20`,
                        border: `1px solid ${pillar.accent}45`,
                        color: pillar.accent,
                      }}
                    >
                      {pillar.icon}
                    </span>
                    <span className="roms-pillar-title">{pillar.title}</span>
                  </div>
                  <p className="roms-pillar-desc">{pillar.desc}</p>
                  <div className="roms-pillar-tags">
                    {pillar.tags.map((tag) => (
                      <span key={tag} className="roms-pillar-tag">
                        {tag}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* ── Complete 10 ROMS Operational Domains ──────────────────────────── */}
        <section className="roms-section" aria-labelledby="roms-domains-heading">
          <div className="roms-section-head">
            <span id="roms-domains-heading" className="roms-section-kicker">
              10 ROMS Operational Domains
            </span>
            <span className="roms-section-tag">Unified MNTD Research Workspace</span>
          </div>

          <div className="roms-domains-grid">
            {ROMS_DOMAINS.map((dom) => (
              <div key={dom.title} className="roms-domain-card">
                <div className="roms-domain-top">
                  <div className="roms-domain-cat">
                    <span
                      className="roms-domain-icon"
                      style={{
                        background: `${dom.accent}1c`,
                        border: `1px solid ${dom.accent}40`,
                        color: dom.accent,
                      }}
                    >
                      {dom.icon}
                    </span>
                    <span className="roms-domain-cat-label" style={{ color: dom.accent }}>
                      {dom.category}
                    </span>
                  </div>
                  <span
                    className="roms-domain-badge"
                    style={{
                      background: `${dom.accent}1a`,
                      color: dom.accent,
                      border: `1px solid ${dom.accent}35`,
                    }}
                  >
                    {dom.badge}
                  </span>
                </div>
                <div className="roms-domain-title">{dom.title}</div>
                <div className="roms-domain-desc">{dom.desc}</div>
              </div>
            ))}
          </div>
        </section>

        {/* ── Authoritative 25 Research Projects Explorer ───────────────────── */}
        <section className="roms-section" aria-labelledby="roms-projects-heading">
          <div className="roms-section-head">
            <span id="roms-projects-heading" className="roms-section-kicker">
              MNTD Grant &amp; Research Portfolios (25 Projects)
            </span>
            <span className="roms-section-tag">Historical &amp; Ongoing Study Governance</span>
          </div>

          <div className="roms-project-controls">
            <div className="roms-filter-pills" role="tablist" aria-label="Filter research projects">
              {PROJECT_FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  role="tab"
                  aria-selected={projectCategory === f.key}
                  onClick={() => setProjectCategory(f.key)}
                  className={`roms-filter-pill${projectCategory === f.key ? " active" : ""}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <input
              type="search"
              value={projectSearch}
              onChange={(e) => setProjectSearch(e.target.value)}
              placeholder="Filter 25 projects…"
              aria-label="Filter research projects by name or focus"
              className="roms-project-search"
            />
          </div>

          <div className="roms-projects-grid">
            {filteredProjects.map((proj) => (
              <div key={proj.name} className="roms-project-pill">
                <strong>{proj.name}</strong>
                <span className="roms-project-focus">• {proj.focus}</span>
              </div>
            ))}
            {filteredProjects.length === 0 && (
              <span style={{ fontSize: "12px", color: "rgba(226, 232, 240, 0.6)" }}>
                No projects match “{projectSearch}”.
              </span>
            )}
          </div>
        </section>

        {/* ── Institutional Standards Footer ────────────────────────────────── */}
        <footer className="roms-page-footer">
          <div className="roms-footer-item">
            <ShieldCheckIcon />
            <span>ISO 15189 • GCLP Compliant • Addis Ababa &amp; Adama Training Center</span>
          </div>
          <div className="roms-footer-item">
            <span className="roms-live-dot" style={{ width: 6, height: 6 }} />
            <span style={{ color: "#6ee7b7", fontWeight: 600 }}>
              ROMS v2.4 • AHRI Secure High-Assurance Intranet
            </span>
          </div>
        </footer>
      </main>

      {/* ══════════════════════════════════════════════════════════════════════
          ELEVATED LOGIN / REGISTRATION / VERIFICATION MODAL
         ══════════════════════════════════════════════════════════════════════ */}
      {isLoginOpen && (
        <div
          className="roms-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="roms-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeLoginModal();
          }}
        >
          <div className="roms-auth-card">
            <div className="roms-card-accent-bar" />
            <button
              type="button"
              className="roms-modal-close"
              onClick={closeLoginModal}
              aria-label="Close sign in dialog"
              disabled={loading}
            >
              <CloseIcon />
            </button>

            {showVerification ? (
              /* ── Verification Screen ──────────────────────────────────────── */
              <div className="roms-auth-card-body">
                <div style={{ textAlign: "center" }}>
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: "50%",
                      background: "var(--color-primary-soft, rgba(1, 105, 111, 0.12))",
                      color: "var(--color-primary)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      margin: "0 auto 10px",
                      border: "1.5px solid var(--color-primary)",
                      boxShadow: "0 4px 14px rgba(1, 105, 111, 0.16)",
                    }}
                  >
                    <MailIcon />
                  </div>
                  <div className="roms-auth-kicker" style={{ justifyContent: "center" }}>
                    <ShieldCheckIcon />
                    <span>Identity Verification</span>
                  </div>
                  <h2 id="roms-modal-title" className="roms-auth-heading" style={{ fontSize: "18px" }}>
                    Verify Your Email
                  </h2>
                  <p className="roms-auth-subheading" style={{ marginTop: 4 }}>
                    6-digit verification code dispatched to:
                  </p>
                  <div style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--color-text)", marginTop: 3, wordBreak: "break-all" }}>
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
                      background: "rgba(16, 185, 129, 0.09)",
                      border: "1px dashed var(--color-primary)",
                      borderRadius: "10px",
                      fontSize: "11.5px",
                      color: "var(--color-primary)",
                      fontWeight: 600,
                    }}
                  >
                    <CheckCircleIcon />
                    <span>
                      Demo Code: <strong style={{ letterSpacing: "0.15em", fontSize: "12.5px" }}>{devCode}</strong>
                    </span>
                  </div>
                )}

                <form onSubmit={handleVerificationSubmit} className="roms-auth-form">
                  <div className="roms-field-group">
                    <label htmlFor="verificationCode" className="roms-field-label" style={{ textAlign: "center" }}>
                      Enter 6-Digit Code
                    </label>
                    <input
                      id="verificationCode"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={verificationCode}
                      onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ""))}
                      required
                      autoFocus
                      placeholder="· · · · · ·"
                      className="roms-verify-input"
                    />
                    <div className="roms-otp-dots" aria-hidden="true">
                      {[0, 1, 2, 3, 4, 5].map((idx) => (
                        <span
                          key={idx}
                          className={`roms-otp-dot${idx < verificationCode.length ? " filled" : ""}`}
                        />
                      ))}
                    </div>
                  </div>

                  {error && <ErrorBanner message={error} />}

                  <button
                    type="submit"
                    disabled={loading || verificationCode.length < 6}
                    className="roms-primary-btn"
                  >
                    {loading ? "Verifying…" : "Confirm & Access Workspace"}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowVerification(false);
                      setError("");
                      setVerificationCode("");
                    }}
                    style={{
                      padding: "9px",
                      background: "transparent",
                      border: "1px solid var(--color-border)",
                      borderRadius: "10px",
                      color: "var(--color-text-muted)",
                      fontSize: "12px",
                      fontWeight: 600,
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                    }}
                  >
                    ← Back to Sign In
                  </button>
                </form>
              </div>
            ) : (
              /* ── Sign In / Register Screen ────────────────────────────────── */
              <div className="roms-auth-card-body">
                {/* Header with Larger AHRI Seal */}
                <div className="roms-auth-header">
                  <div className="roms-auth-seal">
                    <img src={logoAhri} alt="AHRI" />
                  </div>
                  <div>
                    <div className="roms-auth-kicker">
                      <span>ROMS Access Portal</span>
                    </div>
                    <h2 id="roms-modal-title" className="roms-auth-heading">
                      {isSignUp ? "Register Researcher" : "Sign In to ROMS"}
                    </h2>
                    <p className="roms-auth-subheading">
                      AHRI • Malaria &amp; NTDs Directorate
                    </p>
                  </div>
                </div>

                {/* Segmented Tab Switcher */}
                <div className="roms-tab-switcher" role="tablist" aria-label="Authentication mode">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={!isSignUp}
                    onClick={() => {
                      setIsSignUp(false);
                      setError("");
                    }}
                    className={`roms-tab-btn${!isSignUp ? " active" : ""}`}
                  >
                    <LogInPortalIcon />
                    <span>Sign In</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isSignUp}
                    onClick={() => {
                      setIsSignUp(true);
                      setError("");
                    }}
                    className={`roms-tab-btn${isSignUp ? " active" : ""}`}
                  >
                    <UserIcon />
                    <span>Create Account</span>
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="roms-auth-form">
                  {isSignUp && (
                    <div className="roms-field-group roms-field-animate">
                      <label htmlFor="displayName" className="roms-field-label">
                        Full Name (Staff / Researcher)
                      </label>
                      <InputField
                        id="displayName"
                        type="text"
                        value={displayName}
                        onChange={setDisplayName}
                        placeholder="e.g. Dr. Abebe Balcha"
                        required
                        autoFocus
                        clearable
                        icon={<UserIcon />}
                        autoComplete="name"
                      />
                    </div>
                  )}

                  <div className="roms-field-group">
                    <label htmlFor="email" className="roms-field-label">
                      Email Address
                    </label>
                    <InputField
                      id="email"
                      type="email"
                      value={email}
                      onChange={setEmail}
                      placeholder="name@ahri.gov.et or email"
                      required
                      autoFocus={!isSignUp}
                      clearable
                      icon={<MailIcon />}
                      autoComplete="email"
                      rightSlot={
                        isEmailValid ? (
                          <span className="roms-valid-dot" title="Valid email format" aria-label="Valid email format">
                            <CheckCircleIcon />
                          </span>
                        ) : undefined
                      }
                    />
                  </div>

                  <div className="roms-field-group">
                    <div className="roms-field-label-row">
                      <label htmlFor="password" className="roms-field-label">
                        Password
                      </label>
                      {capsLockOn && <span className="roms-capslock-hint">CAPS LOCK ON</span>}
                    </div>
                    <InputField
                      id="password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={setPassword}
                      placeholder={isSignUp ? "Minimum 8 characters" : "Enter your password"}
                      required
                      icon={<LockIcon />}
                      autoComplete={isSignUp ? "new-password" : "current-password"}
                      onKeyUp={checkCapsLock}
                      onKeyDown={checkCapsLock}
                      rightSlot={
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="roms-eye-btn"
                          aria-label={showPassword ? "Hide password" : "Show password"}
                        >
                          <EyeIcon show={showPassword} />
                        </button>
                      }
                    />
                    {isSignUp && password.length > 0 && (
                      <div className="roms-strength-wrap" aria-live="polite">
                        <div className="roms-strength-bars">
                          {[1, 2, 3, 4].map((step) => (
                            <span
                              key={step}
                              className="roms-strength-bar"
                              style={{
                                background:
                                  step <= passwordStrength.score
                                    ? passwordStrength.color
                                    : undefined,
                              }}
                            />
                          ))}
                        </div>
                        <span className="roms-strength-label" style={{ color: passwordStrength.color }}>
                          {passwordStrength.label}
                        </span>
                      </div>
                    )}
                  </div>

                  {error && <ErrorBanner message={error} />}

                  <button type="submit" disabled={loading} className="roms-primary-btn" style={{ marginTop: 2 }}>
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
                          aria-hidden="true"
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
                        <span>{isSignUp ? "Registering…" : "Signing in…"}</span>
                      </>
                    ) : (
                      <>
                        <span>{isSignUp ? "Create Account" : "Sign In"}</span>
                        <ArrowRightIcon />
                      </>
                    )}
                  </button>
                </form>

                {/* Divider */}
                <div className="roms-divider">
                  <span className="roms-divider-line" />
                  <span className="roms-divider-text">or continue with</span>
                  <span className="roms-divider-line" />
                </div>

                {/* Google Sign In Container (Kept with exact id="google-signin-btn") */}
                <div className="roms-google-frame">
                  <div className="roms-google-wrap">
                    <div id="google-signin-btn" />
                  </div>
                </div>

                {/* Security Compliance Footer */}
                <div className="roms-clearance-row">
                  <span className="roms-clearance-note">
                    <ShieldCheckIcon />
                    <span>AHRI RBAC Clearance Required</span>
                  </span>
                  <span className="roms-tls-badge">TLS • SSO Ready</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
