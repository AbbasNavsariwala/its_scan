import { isValidElement, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Capacitor } from "@capacitor/core";
import {
  BarChart3,
  Camera,
  Database,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  History,
  LogOut,
  Clock,
  Menu,
  Search,
  ShieldCheck,
  Upload,
  UserPlus
} from "lucide-react";
import { ApiError, apiFetch, downloadCsv, loadSession, saveSession } from "./api";
import { cacheOcrScannerSetting, getCachedOcrScannerSetting, refreshOcrScannerSetting, type OcrScannerSetting } from "./featureSettings";
import { ItsOcrScanner } from "./ocrScanner";
import { hasOfflineProfile, removeOfflineProfile, saveOfflineProfile, verifyOfflineLogin } from "./offlineAuth";
import {
  cacheNamedSubmission,
  type DirectoryRecord,
  getPendingSubmissions,
  queueSubmission,
  refreshDirectory,
  searchDirectory,
  syncPendingSubmissions,
  type PendingSubmission
} from "./offline";
import type { Dashboard, Session } from "./types";
import { waazValues } from "./types";

type Notice = { type: "success" | "error"; text: string } | null;
const shouldRedirectTeamWeb = import.meta.env.VITE_REDIRECT_TEAM_WEB_TO_ANDROID === "true" && !Capacitor.isNativePlatform();

const routes = {
  login: "/login",
  changePassword: "/account/password",
  teamSubmit: "/team/submit",
  dashboard: "/admin/dashboard",
  users: "/admin/users",
  importCsv: "/admin/import-csv",
  importGoogle: "/admin/import-google-sheet",
  sourceRecords: "/admin/source-records",
  submissions: "/admin/submissions",
  notAttended: "/admin/not-attended",
  importBatches: "/admin/import-batches",
  appSettings: "/admin/app-settings"
};

const adminApi = {
  dashboard: "/manage/dashboard",
  users: "/manage/users",
  importCsv: "/manage/import/csv",
  importGoogle: "/manage/import/google-sheet",
  sourceRecords: "/manage/source-records",
  sourceRecordsExport: "/manage/source-records/export",
  submissions: "/manage/submissions",
  submissionsExport: "/manage/submissions/export",
  notAttended: "/manage/not-attended",
  notAttendedSubmit: "/manage/not-attended/submit",
  importBatches: "/manage/import-batches",
  importBatchesExport: "/manage/import-batches/export",
  lateCutoff: "/manage/settings/late-cutoff",
  ocrScanner: "/manage/settings/ocr-scanner"
};

function navigate(path: string) {
  window.history.pushState({}, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

function App() {
  const [path, setPath] = useState(window.location.pathname === "/" ? routes.login : window.location.pathname);
  const [session, setSession] = useState<Session | null>(() => loadSession());

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname === "/" ? routes.login : window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const onExpired = () => {
      if (getPendingSubmissions().length > 0) {
        window.alert("Your online session expired. Pending submissions are still saved on this device. Reconnect and sign in again to sync them.");
      }
      setSession(null);
      navigate(routes.login);
    };
    window.addEventListener("its-session-expired", onExpired);
    return () => window.removeEventListener("its-session-expired", onExpired);
  }, []);

  useEffect(() => {
    if (!session && path !== routes.login) {
      navigate(routes.login);
    }
    if (session && path === routes.login) {
      navigate(session.user.role === "admin" ? routes.dashboard : routes.teamSubmit);
    }
  }, [path, session]);

  useEffect(() => {
    if (!session) {
      return undefined;
    }

    const syncBeforeLeaving = () => {
      if (navigator.onLine && getPendingSubmissions().length > 0) {
        void syncPendingSubmissions();
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        syncBeforeLeaving();
      }
    };

    window.addEventListener("pagehide", syncBeforeLeaving);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", syncBeforeLeaving);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [session]);

  const logout = async () => {
    if (!session) {
      return;
    }
    const currentUser = session.user;
    if (navigator.onLine && getPendingSubmissions().length > 0) {
      try {
        await syncPendingSubmissions();
      } catch {
        window.alert("Pending submissions could not sync. Please use Sync now before signing out.");
        return;
      }
      if (getPendingSubmissions().length > 0) {
        window.alert("Some pending submissions are still not synced. Please use Sync now before signing out.");
        return;
      }
    }
    saveSession(null);
    if (hasOfflineProfile(currentUser.gmailId) && window.confirm("Remove offline login from this device too? Pending submissions will stay saved.")) {
      removeOfflineProfile(currentUser.gmailId);
    }
    setSession(null);
    navigate(routes.login);
  };

  if (!session) {
    return <LoginPage onLogin={setSession} />;
  }

  if (shouldRedirectTeamWeb && session.user.role === "team") {
    return <UseAndroidApp onLogout={logout} />;
  }

  return (
    <Shell session={session} path={path} onLogout={logout}>
      {path === routes.teamSubmit && <TeamSubmit session={session} />}
      {path === routes.changePassword && <ChangePassword />}
      {session.user.role === "admin" && path === routes.dashboard && <AdminDashboard />}
      {session.user.role === "admin" && path === routes.users && <UserManagement />}
      {session.user.role === "admin" && path === routes.importCsv && <CsvImport />}
      {session.user.role === "admin" && path === routes.importGoogle && <GoogleImport />}
      {session.user.role === "admin" && path === routes.sourceRecords && <SourceRecords />}
      {session.user.role === "admin" && path === routes.submissions && <Submissions />}
      {session.user.role === "admin" && path === routes.notAttended && <NotAttended />}
      {session.user.role === "admin" && path === routes.importBatches && <ImportBatches />}
      {session.user.role === "admin" && path === "/admin/late-cutoff" && <LateCutoffSettings />}
      {session.user.role === "admin" && path === routes.appSettings && <AppSettings />}
    </Shell>
  );
}

function LoginPage({ onLogin }: { onLogin: (session: Session) => void }) {
  const [gmailId, setGmailId] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const [warmingUp, setWarmingUp] = useState(true);
  const [showOfflineLogin, setShowOfflineLogin] = useState(false);
  const warmupPromiseRef = useRef<Promise<void> | null>(null);
  const canTryOffline = gmailId.trim().length > 0 && password.length > 0 && hasOfflineProfile(gmailId);

  useEffect(() => {
    const warmup = apiFetch<{ ready: boolean }>("/auth/warmup", {}, null)
      .then(() => undefined)
      .catch(() => undefined)
      .finally(() => setWarmingUp(false));
    warmupPromiseRef.current = warmup;
  }, []);

  function isNetworkLoginError(error: unknown) {
    if (!navigator.onLine) return true;
    const message = String((error as Error)?.message ?? error ?? "").toLowerCase();
    return message.includes("failed to fetch") || message.includes("network") || message.includes("timeout") || message.includes("aborted") || message.includes("load failed");
  }

  async function continueOffline() {
    setBusy(true);
    setNotice(null);
    try {
      const session = await verifyOfflineLogin(gmailId, password);
      saveSession(session);
      onLogin(session);
    } catch (error) {
      setNotice({ type: "error", text: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      if (!navigator.onLine) {
        const session = await verifyOfflineLogin(gmailId, password);
        saveSession(session);
        onLogin(session);
        return;
      }

      await warmupPromiseRef.current;
      const session = await apiFetch<Session>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ gmailId, password })
      }, null);
      await saveOfflineProfile(session, password).catch(() => undefined);
      saveSession(session);
      onLogin(session);
    } catch (error) {
      if (canTryOffline && isNetworkLoginError(error)) {
        setShowOfflineLogin(true);
        setNotice({ type: "error", text: "Online login could not connect. You can continue offline on this device." });
        return;
      }
      setNotice({ type: "error", text: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-screen">
      <form className="login-panel" onSubmit={submit}>
        <div className="brand-mark"><ShieldCheck size={30} /></div>
        <h1>ITS Scan</h1>
        <p>{warmingUp ? "Preparing secure login..." : "Admin and team attendance workflow"}</p>
        <label>
          Gmail ID
          <input value={gmailId} onChange={(event) => setGmailId(event.target.value)} type="email" autoComplete="username" />
        </label>
        <label>
          Temporary password
          <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
        </label>
        <button className="primary" disabled={busy}>{busy ? "Signing in..." : "Sign in"}</button>
        {(showOfflineLogin || (!navigator.onLine && canTryOffline)) && (
          <button className="secondary" type="button" disabled={busy || !canTryOffline} onClick={continueOffline}>
            Continue offline
          </button>
        )}
        <Notice notice={notice} />
      </form>
    </main>
  );
}

function UseAndroidApp({ onLogout }: { onLogout: () => void }) {
  return (
    <main className="login-screen">
      <section className="login-panel">
        <div className="brand-mark"><ShieldCheck size={30} /></div>
        <h1>Use Android App</h1>
        <p>Team submissions are enabled in the Android app. Admin web access remains available.</p>
        <button className="primary" type="button" onClick={onLogout}>Sign out</button>
      </section>
    </main>
  );
}

function PasswordInput({
  value,
  onChange,
  placeholder,
  autoComplete,
  onBlur
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  onBlur?: () => void;
}) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;

  return (
    <div className="password-field">
      <input
        type={visible ? "text" : "password"}
        value={value}
        placeholder={placeholder}
        autoComplete={autoComplete}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
      />
      <button
        type="button"
        className="password-toggle"
        aria-label={visible ? "Hide password" : "Show password"}
        onClick={() => setVisible((next) => !next)}
      >
        <Icon size={20} />
      </button>
    </div>
  );
}

function ResetPasswordInput({ onReset }: { onReset: (temporaryPassword: string) => void }) {
  const [value, setValue] = useState("");

  const submitReset = () => {
    if (!value) {
      return;
    }
    onReset(value);
    setValue("");
  };

  return <PasswordInput value={value} onChange={setValue} placeholder="New temporary password" onBlur={submitReset} />;
}

function ChangePassword() {
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setNotice(null);
    if (form.newPassword !== form.confirmPassword) {
      setNotice({ type: "error", text: "New password and confirm password must match." });
      return;
    }

    setBusy(true);
    try {
      await apiFetch("/auth/password", {
        method: "PUT",
        body: JSON.stringify({ currentPassword: form.currentPassword, newPassword: form.newPassword })
      });
      const session = loadSession();
      if (session) {
        await saveOfflineProfile(session, form.newPassword).catch(() => undefined);
      }
      setForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setNotice({ type: "success", text: "Password changed." });
    } catch (error) {
      setNotice({ type: "error", text: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page narrow">
      <h1>Change Password</h1>
      <form className="form-stack" onSubmit={submit}>
        <label>Current password<PasswordInput value={form.currentPassword} onChange={(currentPassword) => setForm({ ...form, currentPassword })} /></label>
        <label>New password<PasswordInput value={form.newPassword} onChange={(newPassword) => setForm({ ...form, newPassword })} /></label>
        <label>Confirm new password<PasswordInput value={form.confirmPassword} onChange={(confirmPassword) => setForm({ ...form, confirmPassword })} /></label>
        <button className="primary" disabled={busy}>{busy ? "Saving..." : "Change password"}</button>
        <Notice notice={notice} />
      </form>
    </main>
  );
}

function Shell({
  children,
  session,
  path,
  onLogout
}: {
  children: ReactNode;
  session: Session;
  path: string;
  onLogout: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const adminLinks = [
    [routes.dashboard, "Dashboard", BarChart3],
    [routes.users, "Users", UserPlus],
    [routes.importCsv, "CSV Import", Upload],
    [routes.importGoogle, "Sheet Import", FileSpreadsheet],
    [routes.sourceRecords, "Source Records", Database],
    [routes.submissions, "Submissions", History],
    [routes.notAttended, "Not Attended", Database],
    [routes.importBatches, "Import Batches", FileSpreadsheet],
    ["/admin/late-cutoff", "Late Cutoff", Clock],
    [routes.appSettings, "App Settings", ShieldCheck]
  ] as const;

  const teamLinks = [
    [routes.teamSubmit, "Submit", Search],
    [routes.changePassword, "Password", ShieldCheck]
  ] as const;

  const goTo = (href: string) => {
    navigate(href);
    setMenuOpen(false);
  };

  return (
    <div className={`app-shell ${menuOpen ? "nav-open" : ""}`}>
      <aside className="sidebar">
        <div className="sidebar-title">
          <ShieldCheck />
          <span>ITS Scan</span>
        </div>
        <nav>
          {teamLinks.map(([href, label, Icon]) => (
            <button className={path === href ? "active" : ""} key={href} onClick={() => goTo(href)}>
              <Icon size={18} />
              {label}
            </button>
          ))}
          {session.user.role === "admin" && <div className="nav-divider" />}
          {session.user.role === "admin" &&
            adminLinks.map(([href, label, Icon]) => (
              <button className={path === href ? "active" : ""} key={href} onClick={() => goTo(href)}>
                <Icon size={18} />
                {label}
              </button>
            ))}
        </nav>
        <button className="logout" onClick={onLogout}>
          <LogOut size={18} />
          Sign out
        </button>
      </aside>
      <section className="workspace">
        <header className="topbar">
          <button className="menu-toggle" type="button" onClick={() => setMenuOpen((open) => !open)} aria-label="Toggle navigation">
            <Menu size={22} />
          </button>
          <div>
            <strong>{session.user.displayName || session.user.gmailId}</strong>
            <span>{session.user.role}</span>
          </div>
        </header>
        {children}
      </section>
    </div>
  );
}

function tampaDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);

  return {
    year: Number(parts.find((part) => part.type === "year")?.value ?? "2026"),
    month: Number(parts.find((part) => part.type === "month")?.value ?? "6"),
    day: Number(parts.find((part) => part.type === "day")?.value ?? "19")
  };
}

function waazForToday() {
  const { year, month, day } = tampaDateParts();
  if (year !== 2026 || month !== 6) {
    return "10-Waaz";
  }

  const waazNumber = Math.min(10, Math.max(2, day - 14));
  return `${waazNumber}-Waaz`;
}

function TeamSubmit({ session }: { session: Session }) {
  const lockedWaazValue = waazForToday();
  const canChangeWaaz = session.user.role === "admin";
  const [waazValue, setWaazValue] = useState(lockedWaazValue);
  const [itsnumber, setItsnumber] = useState("");
  const [submittedName, setSubmittedName] = useState("");
  const [matches, setMatches] = useState<DirectoryRecord[]>([]);
  const [selectedPerson, setSelectedPerson] = useState<DirectoryRecord | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const [pendingCount, setPendingCount] = useState(() => getPendingSubmissions().length);
  const [syncing, setSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [ocrEnabled, setOcrEnabled] = useState(() => Capacitor.isNativePlatform() && getCachedOcrScannerSetting().enabled);
  const syncInFlightRef = useRef(false);
  const scannerOpenRef = useRef(false);
  const waazValueRef = useRef(waazValue);
  const isOnlineRef = useRef(isOnline);
  const exactMatch =
    (selectedPerson?.itsnumber === itsnumber ? selectedPerson.full_name : null) ||
    matches.find((match) => match.itsnumber === itsnumber)?.full_name ||
    null;
  const visibleMatches = itsnumber.length === 8 ? matches.filter((match) => match.itsnumber === itsnumber) : matches;

  const clearSubmitForm = () => {
    setItsnumber("");
    setSubmittedName("");
    setMatches([]);
    setSelectedPerson(null);
  };

  useEffect(() => {
    waazValueRef.current = waazValue;
  }, [waazValue]);

  useEffect(() => {
    isOnlineRef.current = isOnline;
  }, [isOnline]);

  useEffect(() => {
    if (canChangeWaaz) {
      return undefined;
    }

    const lockWaaz = () => setWaazValue(waazForToday());
    lockWaaz();
    const timer = window.setInterval(lockWaaz, 60000);
    return () => window.clearInterval(timer);
  }, [canChangeWaaz]);

  useEffect(() => {
    const prefix = itsnumber.replace(/\D/g, "").slice(0, 8);
    setItsnumber(prefix);
    if (selectedPerson && selectedPerson.itsnumber !== prefix) {
      setSelectedPerson(null);
    }
    if (prefix.length < 2) {
      setMatches([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      const localMatches = searchDirectory(prefix);
      if (localMatches.length > 0 || !isOnline) {
        setMatches(localMatches);
        return;
      }

      try {
        const payload = await apiFetch<{ results: DirectoryRecord[] }>(`/team/search-its?prefix=${prefix}`);
        setMatches(payload.results);
      } catch {
        setMatches(localMatches);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [isOnline, itsnumber]);

  useEffect(() => {
    refreshDirectory()
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;

    const refreshSetting = async () => {
      try {
        const setting = await refreshOcrScannerSetting();
        setOcrEnabled(setting.enabled);
        if (!setting.enabled && scannerOpenRef.current) {
          await ItsOcrScanner.stop();
        }
      } catch {
        setOcrEnabled(getCachedOcrScannerSetting().enabled);
      }
    };
    const onResume = () => {
      if (document.visibilityState === "visible") void refreshSetting();
    };

    void refreshSetting();
    window.addEventListener("focus", refreshSetting);
    document.addEventListener("visibilitychange", onResume);
    return () => {
      window.removeEventListener("focus", refreshSetting);
      document.removeEventListener("visibilitychange", onResume);
    };
  }, []);

  async function syncQueue() {
    if (syncInFlightRef.current || getPendingSubmissions().length === 0) {
      return;
    }

    syncInFlightRef.current = true;
    setSyncing(true);
    try {
      const result = await syncPendingSubmissions();
      setPendingCount(result.remaining);
      if (result.synced > 0) {
        setNotice({ type: "success", text: `Synced ${result.synced} pending submissions.` });
      }
    } catch {
      setPendingCount(getPendingSubmissions().length);
    } finally {
      syncInFlightRef.current = false;
      setSyncing(false);
    }
  }

  useEffect(() => {
    const tryOnlineSync = () => {
      setIsOnline(navigator.onLine);
      if (!navigator.onLine || getPendingSubmissions().length === 0) {
        return;
      }

      refreshDirectory()
        .catch(() => undefined);
      void syncQueue();
    };

    const onOffline = () => setIsOnline(false);
    const interval = window.setInterval(tryOnlineSync, 10000);

    window.addEventListener("online", tryOnlineSync);
    window.addEventListener("focus", tryOnlineSync);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", tryOnlineSync);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("online", tryOnlineSync);
      window.removeEventListener("focus", tryOnlineSync);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", tryOnlineSync);
    };
  }, []);

  async function persistSubmission(payload: PendingSubmission) {
    const saveOffline = () => {
      queueSubmission(payload);
      cacheNamedSubmission(payload.itsnumber, payload.submittedName);
      setPendingCount(getPendingSubmissions().length);
      return { completed: true, type: "success" as const, message: "Saved offline. It will sync when internet returns." };
    };

    let timeout: number | null = null;
    try {
      if (!isOnlineRef.current) {
        return saveOffline();
      }

      const controller = new AbortController();
      timeout = window.setTimeout(() => controller.abort(), 8000);
      await apiFetch("/team/submit", {
        method: "POST",
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      cacheNamedSubmission(payload.itsnumber, payload.submittedName);
      return { completed: true, type: "success" as const, message: "Submission saved." };
    } catch (error) {
      if (error instanceof ApiError && error.status < 500) {
        return { completed: error.status === 409, type: "error" as const, message: error.message };
      }
      return saveOffline();
    } finally {
      if (timeout !== null) {
        window.clearTimeout(timeout);
      }
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    const result = await persistSubmission({
      waazValue,
      itsnumber,
      submittedName: submittedName.trim() || exactMatch || "",
      clientRequestId: crypto.randomUUID(),
      queuedAt: new Date().toISOString()
    });
    setNotice({ type: result.type, text: result.message });
    if (result.completed) clearSubmitForm();
    setBusy(false);
  }

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    let disposed = false;
    const handles: Array<{ remove: () => Promise<void> }> = [];

    const registerListeners = async () => {
      handles.push(await ItsOcrScanner.addListener("numberConfirmed", async ({ itsnumber: scannedIts }) => {
        let match = searchDirectory(scannedIts, 20).find((record) => record.itsnumber === scannedIts) ?? null;
        if (!match && isOnlineRef.current) {
          try {
            const payload = await apiFetch<{ results: DirectoryRecord[] }>(`/team/search-its?prefix=${scannedIts}`);
            match = payload.results.find((record) => record.itsnumber === scannedIts) ?? null;
          } catch {
            match = null;
          }
        }
        if (disposed) return;
        await ItsOcrScanner.setLookupResult({ itsnumber: scannedIts, name: match?.full_name ?? "" });
      }));

      handles.push(await ItsOcrScanner.addListener("submitRequested", async ({ itsnumber: scannedIts, submittedName: scannedName }) => {
        const result = await persistSubmission({
          waazValue: waazValueRef.current,
          itsnumber: scannedIts,
          submittedName: scannedName,
          clientRequestId: crypto.randomUUID(),
          queuedAt: new Date().toISOString()
        });
        if (disposed) return;
        await ItsOcrScanner.setSubmissionResult({ success: result.completed, message: result.message });
      }));

      handles.push(await ItsOcrScanner.addListener("scannerClosed", () => {
        scannerOpenRef.current = false;
        clearSubmitForm();
        setNotice(null);
      }));
      handles.push(await ItsOcrScanner.addListener("scannerResumed", async () => {
        try {
          const setting = await refreshOcrScannerSetting();
          setOcrEnabled(setting.enabled);
          if (!setting.enabled) await ItsOcrScanner.stop();
        } catch {
          // Keep the cached setting while offline.
        }
      }));
      handles.push(await ItsOcrScanner.addListener("scannerError", ({ message }) => {
        setNotice({ type: "error", text: message });
      }));
    };

    void registerListeners();
    return () => {
      disposed = true;
      for (const handle of handles) void handle.remove();
      if (scannerOpenRef.current) void ItsOcrScanner.stop();
    };
  }, []);

  async function startOcrScanner() {
    setNotice(null);
    clearSubmitForm();
    try {
      await ItsOcrScanner.start();
      scannerOpenRef.current = true;
    } catch (error) {
      setNotice({ type: "error", text: (error as Error).message });
    }
  }

  return (
    <main className="page narrow">
      <h1>Waaz Submission</h1>
      <div className="offline-status">
        <span>{isOnline ? "Online" : "Offline mode"}</span>
        <span>{pendingCount} pending</span>
        <button type="button" className="secondary compact" disabled={syncing || pendingCount === 0} onClick={syncQueue}>
          {syncing ? "Syncing..." : "Sync now"}
        </button>
      </div>
      <form className="form-stack" onSubmit={submit}>
        <label>
          Waaz
          <select value={waazValue} disabled={!canChangeWaaz} onChange={(event) => setWaazValue(event.target.value)}>
            {waazValues.map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
        <label>
          ITS number
          <div className="its-input-row">
            <input inputMode="numeric" value={itsnumber} maxLength={8} onChange={(event) => setItsnumber(event.target.value)} />
            {Capacitor.isNativePlatform() && ocrEnabled && (
              <button className="ocr-button" type="button" aria-label="Open ITS scanner" title="Open ITS scanner" onClick={startOcrScanner}>
                <Camera size={26} />
              </button>
            )}
          </div>
        </label>
        {visibleMatches.length > 0 && (
          <div className="suggestions">
            {visibleMatches.map((match) => (
              <button
                type="button"
                key={match.itsnumber}
                onClick={() => {
                  setItsnumber(match.itsnumber);
                  setSubmittedName(match.full_name ?? "");
                  setSelectedPerson(match);
                  setMatches([]);
                }}
              >
                <strong>{match.itsnumber}</strong>
                <span>{match.full_name}</span>
              </button>
            ))}
          </div>
        )}
        {exactMatch ? (
          <div className="selected-person">Selected: {exactMatch}</div>
        ) : itsnumber.length === 8 ? (
          <label>
            Name if not found
            <input value={submittedName} onChange={(event) => setSubmittedName(event.target.value)} placeholder="Defaults to Mehman" />
          </label>
        ) : null}
        <button className="primary" disabled={busy || itsnumber.length !== 8}>{busy ? "Saving..." : "Submit"}</button>
        <Notice notice={notice} />
      </form>
    </main>
  );
}

const dashboardCachePrefix = "its-scan-dashboard:";

function loadDashboardCache(path: string): Dashboard | null {
  const raw = localStorage.getItem(`${dashboardCachePrefix}${path}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Dashboard;
  } catch {
    localStorage.removeItem(`${dashboardCachePrefix}${path}`);
    return null;
  }
}

function saveDashboardCache(path: string, dashboard: Dashboard) {
  localStorage.setItem(`${dashboardCachePrefix}${path}`, JSON.stringify(dashboard));
}

function dashboardSubmissionPaths(dashboard: Dashboard, selectedWaaz: string) {
  const paths = new Set<string>();
  const addSubmissions = (params: Record<string, string> = {}) => {
    paths.add(withSearchParams(adminApi.submissions, params));
  };

  if (!selectedWaaz) {
    for (const point of dashboard.waazBreakdown) {
      if (Number(point.value) > 0) {
        addSubmissions({ waaz: point.label });
      }
    }
    return Array.from(paths);
  }

  addSubmissions({ waaz: selectedWaaz });
  addSubmissions({ waaz: selectedWaaz, found: "true" });
  addSubmissions({ waaz: selectedWaaz, found: "false" });
  addSubmissions({ waaz: selectedWaaz, late: "true" });
  addSubmissions({ waaz: selectedWaaz, late: "false" });
  for (const point of dashboard.jamaatBreakdown) {
    addSubmissions({ waaz: selectedWaaz, jamaatGroup: point.label });
  }
  for (const point of dashboard.ageBandBreakdown) {
    addSubmissions({ waaz: selectedWaaz, ageBand: point.label });
  }
  for (const point of dashboard.genderBreakdown) {
    addSubmissions({ waaz: selectedWaaz, gender: point.label });
  }

  return Array.from(paths);
}

async function prefetchDataPage(path: string, dataKey: string) {
  if (loadDataPageCache(path, dataKey)) {
    return;
  }

  const payload = await apiFetch<Record<string, Record<string, unknown>[]>>(path);
  saveDataPageCache(path, dataKey, payload[dataKey] ?? []);
}

function AdminDashboard() {
  const [dashboard, setDashboard] = useState<Dashboard | null>(() => loadDashboardCache(adminApi.dashboard));
  const [notice, setNotice] = useState<Notice>(null);
  const [selectedWaaz, setSelectedWaaz] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [readyAt, setReadyAt] = useState<string | null>(dashboard ? new Date().toLocaleTimeString() : null);
  const [drilldownReadyAt, setDrilldownReadyAt] = useState<string | null>(null);
  const [prefetchingDrilldowns, setPrefetchingDrilldowns] = useState(false);
  const dashboardPath = selectedWaaz ? `${adminApi.dashboard}?waaz=${encodeURIComponent(selectedWaaz)}` : adminApi.dashboard;

  async function refreshDashboard(path = dashboardPath, showLoading = true) {
    if (showLoading) {
      setRefreshing(true);
    }
    setNotice(null);
    try {
      const fresh = await apiFetch<Dashboard>(path);
      saveDashboardCache(path, fresh);
      setDashboard(fresh);
      setReadyAt(new Date().toLocaleTimeString());
    } catch (error) {
      setNotice({ type: "error", text: (error as Error).message });
    } finally {
      if (showLoading) {
        setRefreshing(false);
      }
    }
  }

  useEffect(() => {
    const cached = loadDashboardCache(dashboardPath);
    if (cached) {
      setDashboard(cached);
      setReadyAt(new Date().toLocaleTimeString());
    } else {
      setReadyAt(null);
    }
    void refreshDashboard(dashboardPath, false);
  }, [dashboardPath]);

  useEffect(() => {
    if (!dashboard) {
      return undefined;
    }

    let active = true;
    const paths = dashboardSubmissionPaths(dashboard, selectedWaaz);
    setDrilldownReadyAt(null);
    setPrefetchingDrilldowns(paths.length > 0);

    const run = async () => {
      for (let index = 0; index < paths.length; index += 2) {
        if (!active) {
          return;
        }
        await Promise.all(paths.slice(index, index + 2).map((path) => prefetchDataPage(path, "submissions").catch(() => undefined)));
      }
      if (active) {
        setPrefetchingDrilldowns(false);
        setDrilldownReadyAt(new Date().toLocaleTimeString());
      }
    };

    const timer = window.setTimeout(() => {
      void run();
    }, 350);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [dashboard, selectedWaaz]);

  if (!dashboard) {
    return <main className="page"><Notice notice={notice} /><p>Loading dashboard...</p></main>;
  }

  const filteredSubmissions = (params: Record<string, string> = {}) =>
    withSearchParams(routes.submissions, {
      ...(selectedWaaz ? { waaz: selectedWaaz } : {}),
      ...params
    });
  const notAttendedPath = withSearchParams(routes.notAttended, selectedWaaz ? { waaz: selectedWaaz } : {});

  const totalNotAttended = Math.max(0, Number(dashboard.cards.totalSourceRecords ?? 0) - Number(dashboard.cards.totalSubmissions ?? 0));
  const thaalCount = Math.ceil(Number(dashboard.cards.totalSubmissions ?? 0) / 8);
  const allWaazCards = [
    ["Total Registered Mumineen/Mehman", dashboard.cards.totalSourceRecords, routes.sourceRecords]
  ] as const;
  const selectedWaazCards = [
    ...allWaazCards,
    ["Total Attended", dashboard.cards.totalSubmissions, filteredSubmissions()],
    ["Thaal Count", thaalCount, filteredSubmissions()],
    ["Total Not Attended", totalNotAttended, notAttendedPath],
    ["Raza Mumineen", dashboard.cards.foundCount, filteredSubmissions({ found: "true" })],
    ["Non-Raza Mumineen", dashboard.cards.notFoundCount, filteredSubmissions({ found: "false" })],
    ["Late", dashboard.cards.lateCount, filteredSubmissions({ late: "true" })],
    ["On time", dashboard.cards.onTimeCount, filteredSubmissions({ late: "false" })]
  ] as const;
  const cards = selectedWaaz ? selectedWaazCards : allWaazCards;

  return (
    <main className="page">
      <div className="page-heading">
        <div>
          <h1>Admin Dashboard</h1>
          <p className="dashboard-ready">{refreshing ? "Refreshing dashboard records..." : readyAt ? `Dashboard records ready for viewing at ${readyAt}` : "Preparing dashboard records..."}</p>
          <p className="dashboard-ready">{prefetchingDrilldowns ? "Preparing chart drilldown records..." : drilldownReadyAt ? `Chart drilldown records ready at ${drilldownReadyAt}` : "Chart drilldown records will prepare after dashboard loads."}</p>
        </div>
        <div className="dashboard-actions">
          <label className="dashboard-filter">
            Waaz
            <select value={selectedWaaz} onChange={(event) => setSelectedWaaz(event.target.value)}>
              <option value="">All Waaz</option>
              {waazValues.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <button className="secondary" type="button" disabled={refreshing} onClick={() => refreshDashboard()}>
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>
      <div className="metric-grid">
        {cards.map(([label, value, href]) => (
          <button className="metric" key={label} onClick={() => navigate(href)}>
            <span>{label}</span>
            <strong>{value ?? 0}</strong>
          </button>
        ))}
      </div>
      <div className="dashboard-grid">
        {!selectedWaaz && <Chart title="Waaz" points={dashboard.waazBreakdown} param="waaz" />}
        {selectedWaaz && <Chart title="Jamaat" points={dashboard.jamaatBreakdown} param="jamaatGroup" baseParams={{ waaz: selectedWaaz }} />}
        {selectedWaaz && <Chart title="Age Bands" points={dashboard.ageBandBreakdown} param="ageBand" baseParams={{ waaz: selectedWaaz }} />}
        {selectedWaaz && <Chart title="Gender" points={dashboard.genderBreakdown} param="gender" baseParams={{ waaz: selectedWaaz }} />}
      </div>
      {selectedWaaz && (
        <section className="table-section">
          <h2>Recent submissions</h2>
          <Table rows={dashboard.recentSubmissions} />
        </section>
      )}
    </main>
  );
}

function Chart({
  title,
  points,
  param,
  baseParams = {}
}: {
  title: string;
  points: { label: string; value: number }[];
  param?: string;
  baseParams?: Record<string, string>;
}) {
  const max = Math.max(...points.map((point) => Number(point.value)), 1);
  return (
    <section className="chart-panel">
      <h2>{title}</h2>
      {points.length === 0 && <p className="muted">No data yet.</p>}
      {points.map((point) => (
        <button
          className="bar-row"
          key={point.label}
          onClick={() => param && navigate(withSearchParams(routes.submissions, { ...baseParams, [param]: point.label }))}
        >
          <span>{point.label}</span>
          <div><i style={{ width: `${(Number(point.value) / max) * 100}%` }} /></div>
          <strong>{point.value}</strong>
        </button>
      ))}
    </section>
  );
}

function UserManagement() {
  const [notice, setNotice] = useState<Notice>(null);
  const [form, setForm] = useState({ gmailId: "", displayName: "", role: "team", temporaryPassword: "" });
  const [users, setUsers] = useState<Record<string, unknown>[]>([]);

  async function loadUsers() {
    try {
      const payload = await apiFetch<{ users: Record<string, unknown>[] }>(adminApi.users);
      setUsers(payload.users);
    } catch (error) {
      setNotice({ type: "error", text: (error as Error).message });
    }
  }

  useEffect(() => {
    void loadUsers();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      await apiFetch(adminApi.users, { method: "POST", body: JSON.stringify(form) });
      setNotice({ type: "success", text: "User created." });
      setForm({ gmailId: "", displayName: "", role: "team", temporaryPassword: "" });
      await loadUsers();
    } catch (error) {
      setNotice({ type: "error", text: (error as Error).message });
    }
  }

  async function updateUser(row: Record<string, unknown>, temporaryPassword = "") {
    try {
      await apiFetch(`${adminApi.users}/${row.user_id}`, {
        method: "PUT",
        body: JSON.stringify({
          displayName: row.display_name,
          role: row.role,
          active: Boolean(row.active),
          temporaryPassword
        })
      });
      setNotice({ type: "success", text: temporaryPassword ? "User password reset." : "User updated." });
      await loadUsers();
    } catch (error) {
      setNotice({ type: "error", text: (error as Error).message });
    }
  }

  function patchUser(userId: unknown, patch: Record<string, unknown>) {
    setUsers((current) => current.map((row) => row.user_id === userId ? { ...row, ...patch } : row));
  }

  return (
    <main className="page">
      <h1>User Management</h1>
      <form className="form-stack user-form" onSubmit={submit}>
        <label>Gmail ID<input value={form.gmailId} onChange={(event) => setForm({ ...form, gmailId: event.target.value })} /></label>
        <label>Display name<input value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} /></label>
        <label>Role<select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}><option value="team">team</option><option value="admin">admin</option></select></label>
        <label>Temporary password<PasswordInput value={form.temporaryPassword} onChange={(temporaryPassword) => setForm({ ...form, temporaryPassword })} /></label>
        <button className="primary">Create user</button>
        <Notice notice={notice} />
      </form>
      <section className="table-section">
        <h2>Existing users</h2>
        <div className="user-list">
          {users.map((row) => (
            <form className="user-row" key={String(row.user_id)} onSubmit={(event) => { event.preventDefault(); void updateUser(row); }}>
              <strong>{String(row.gmail_id ?? "")}</strong>
              <label>Display name<input value={String(row.display_name ?? "")} onChange={(event) => patchUser(row.user_id, { display_name: event.target.value })} /></label>
              <label>Role<select value={String(row.role ?? "team")} onChange={(event) => patchUser(row.user_id, { role: event.target.value })}><option value="team">team</option><option value="admin">admin</option></select></label>
              <label className="toggle-row"><input type="checkbox" checked={Boolean(row.active)} onChange={(event) => patchUser(row.user_id, { active: event.target.checked })} /> Active</label>
              <label>Reset password<ResetPasswordInput onReset={(temporaryPassword) => void updateUser(row, temporaryPassword)} /></label>
              <button className="secondary" type="submit">Save user</button>
            </form>
          ))}
        </div>
      </section>
    </main>
  );
}

function CsvImport() {
  const [notice, setNotice] = useState<Notice>(null);
  const [summary, setSummary] = useState<Record<string, unknown> | null>(null);

  async function onFile(file: File | null) {
    if (!file) return;
    try {
      const csvText = await file.text();
      const result = await apiFetch<{ summary: Record<string, unknown> }>(adminApi.importCsv, {
        method: "POST",
        body: JSON.stringify({ csvText, fileName: file.name })
      });
      setSummary(result.summary);
      setNotice({ type: "success", text: "CSV import completed." });
    } catch (error) {
      setNotice({ type: "error", text: (error as Error).message });
    }
  }

  return (
    <main className="page narrow">
      <h1>CSV Import</h1>
      <label className="file-drop">
        <Upload />
        <span>Select CSV file</span>
        <input type="file" accept=".csv,text/csv" onChange={(event) => onFile(event.target.files?.[0] ?? null)} />
      </label>
      <Notice notice={notice} />
      {summary && <pre className="summary">{JSON.stringify(summary, null, 2)}</pre>}
    </main>
  );
}

function GoogleImport() {
  const [form, setForm] = useState({ googleSheetId: "", tabName: "", headerRow: 1 });
  const [notice, setNotice] = useState<Notice>(null);
  const [summary, setSummary] = useState<Record<string, unknown> | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const result = await apiFetch<{ summary: Record<string, unknown> }>(adminApi.importGoogle, {
        method: "POST",
        body: JSON.stringify(form)
      });
      setSummary(result.summary);
      setNotice({ type: "success", text: "Google Sheet import completed." });
    } catch (error) {
      setNotice({ type: "error", text: (error as Error).message });
    }
  }

  return (
    <main className="page narrow">
      <h1>Google Sheet Import</h1>
      <form className="form-stack" onSubmit={submit}>
        <label>Sheet ID<input value={form.googleSheetId} onChange={(event) => setForm({ ...form, googleSheetId: event.target.value })} /></label>
        <label>Tab name<input value={form.tabName} onChange={(event) => setForm({ ...form, tabName: event.target.value })} /></label>
        <label>Header row<input type="number" min={1} value={form.headerRow} onChange={(event) => setForm({ ...form, headerRow: Number(event.target.value) })} /></label>
        <button className="primary">Import sheet</button>
      </form>
      <Notice notice={notice} />
      {summary && <pre className="summary">{JSON.stringify(summary, null, 2)}</pre>}
    </main>
  );
}

const timezones = [
  ["Eastern Time", "America/New_York"],
  ["Central Time", "America/Chicago"],
  ["Mountain Time", "America/Denver"],
  ["Pacific Time", "America/Los_Angeles"],
  ["UTC", "UTC"],
  ["India Time", "Asia/Kolkata"]
] as const;

function LateCutoffSettings() {
  const [form, setForm] = useState({ enabled: false, cutoffTime: "10:30", timezone: "America/New_York", effectiveDate: "1970-01-01" });
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiFetch<{ setting: typeof form }>(adminApi.lateCutoff)
      .then((payload) => setForm(payload.setting))
      .catch((error) => setNotice({ type: "error", text: (error as Error).message }));
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const result = await apiFetch<{ rowsRecalculated: number }>(adminApi.lateCutoff, {
        method: "PUT",
        body: JSON.stringify(form)
      });
      const refreshed = await apiFetch<{ setting: typeof form }>(adminApi.lateCutoff);
      setForm(refreshed.setting);
      setNotice({ type: "success", text: `Late cutoff saved. Recalculated ${result.rowsRecalculated} submissions.` });
    } catch (error) {
      setNotice({ type: "error", text: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page narrow">
      <h1>Late Cutoff</h1>
      <form className="form-stack" onSubmit={submit}>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(event) => setForm({ ...form, enabled: event.target.checked })}
          />
          Enable late marking
        </label>
        <label>
          Daily cutoff time
          <input
            type="time"
            value={form.cutoffTime}
            onChange={(event) => setForm({ ...form, cutoffTime: event.target.value })}
          />
        </label>
        <label>
          Timezone
          <select value={form.timezone} onChange={(event) => setForm({ ...form, timezone: event.target.value })}>
            {timezones.map(([label, value]) => (
              <option key={value} value={value}>{`${label} - ${value}`}</option>
            ))}
          </select>
        </label>
        <div className="selected-person">Applies from local date: {form.effectiveDate}</div>
        <button className="primary" disabled={busy}>{busy ? "Saving..." : "Save cutoff"}</button>
        <Notice notice={notice} />
      </form>
    </main>
  );
}

function AppSettings() {
  const [setting, setSetting] = useState<OcrScannerSetting>({ enabled: false });
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiFetch<{ setting: OcrScannerSetting }>(adminApi.ocrScanner)
      .then((payload) => setSetting(payload.setting))
      .catch((error) => setNotice({ type: "error", text: (error as Error).message }));
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const payload = await apiFetch<{ setting: OcrScannerSetting }>(adminApi.ocrScanner, {
        method: "PUT",
        body: JSON.stringify(setting)
      });
      setSetting(payload.setting);
      cacheOcrScannerSetting(payload.setting);
      setNotice({ type: "success", text: payload.setting.enabled ? "Android OCR scanner enabled." : "Android OCR scanner disabled." });
    } catch (error) {
      setNotice({ type: "error", text: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page narrow">
      <h1>App Settings</h1>
      <form className="form-stack" onSubmit={save}>
        <label className="toggle-row">
          <input type="checkbox" checked={setting.enabled} onChange={(event) => setSetting({ enabled: event.target.checked })} />
          Enable Android OCR scanner
        </label>
        <button className="primary" disabled={busy}>{busy ? "Saving..." : "Save settings"}</button>
        <Notice notice={notice} />
      </form>
    </main>
  );
}

function SourceRecords() {
  return <DataPage title="Source Records" path={adminApi.sourceRecords} dataKey="records" exportPath={adminApi.sourceRecordsExport} exportName="source-records.csv" searchable />;
}

function Submissions() {
  const query = window.location.search;
  return <DataPage title="Submissions" path={`${adminApi.submissions}${query}`} dataKey="submissions" exportPath={`${adminApi.submissionsExport}${query}`} exportName="submissions.csv" searchable />;
}

type NotAttendedResponse = {
  records: Record<string, unknown>[];
  waazValue: string;
};

type BulkAttendResponse = {
  requestedCount: number;
  submittedCount: number;
  skippedCount: number;
};

function NotAttended() {
  const queryWaaz = new URL(window.location.href).searchParams.get("waaz") ?? "";
  const initialWaaz = waazValues.includes(queryWaaz as (typeof waazValues)[number]) ? queryWaaz : "";
  const [waazValue, setWaazValue] = useState(initialWaaz);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<Notice>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const activeWaazRequest = useRef("");

  async function loadNotAttended(nextWaaz = waazValue) {
    if (!nextWaaz) {
      setRows([]);
      setSelected(new Set());
      return;
    }

    activeWaazRequest.current = nextWaaz;
    setLoading(true);
    setNotice(null);
    try {
      const payload = await apiFetch<NotAttendedResponse>(`${adminApi.notAttended}?waaz=${encodeURIComponent(nextWaaz)}`);
      if (activeWaazRequest.current !== nextWaaz) {
        return;
      }
      setRows(payload.records);
      setSelected(new Set());
    } catch (error) {
      if (activeWaazRequest.current === nextWaaz) {
        setNotice({ type: "error", text: (error as Error).message });
      }
    } finally {
      if (activeWaazRequest.current === nextWaaz) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    void loadNotAttended(waazValue);
  }, [waazValue]);

  function changeWaaz(nextWaaz: string) {
    setWaazValue(nextWaaz);
    navigate(withSearchParams(routes.notAttended, nextWaaz ? { waaz: nextWaaz } : {}));
  }

  function toggleIts(itsnumber: string, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(itsnumber);
      } else {
        next.delete(itsnumber);
      }
      return next;
    });
  }

  function toggleAll(checked: boolean) {
    setSelected(checked ? new Set(filteredRows.map((row) => String(row["Mumin Id"] ?? ""))) : new Set());
  }

  async function submitSelected() {
    if (!waazValue || selected.size === 0) {
      return;
    }

    setSubmitting(true);
    setNotice(null);
    try {
      const result = await apiFetch<BulkAttendResponse>(adminApi.notAttendedSubmit, {
        method: "POST",
        body: JSON.stringify({ waazValue, itsnumbers: Array.from(selected) })
      });
      setNotice({
        type: "success",
        text: `Submitted ${result.submittedCount} attended records for ${waazValue}. Skipped ${result.skippedCount} already submitted records.`
      });
      await loadNotAttended(waazValue);
    } catch (error) {
      setNotice({ type: "error", text: (error as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  const filteredRows = useMemo(() => {
    return filterRows(rows, search);
  }, [rows, search]);
  const allSelected = filteredRows.length > 0 && filteredRows.every((row) => selected.has(String(row["Mumin Id"] ?? "")));
  const tableRows = filteredRows.map((row) => ({
    Select: (
      <input
        aria-label={`Select ${String(row["Mumin Id"] ?? "")}`}
        checked={selected.has(String(row["Mumin Id"] ?? ""))}
        type="checkbox"
        onChange={(event) => toggleIts(String(row["Mumin Id"] ?? ""), event.target.checked)}
      />
    ),
    ...row
  }));

  return (
    <main className="page">
      <div className="page-heading">
        <div>
          <h1>Not Attended</h1>
          <p className="muted">Waaz day: {waazValue || "Select Waaz"}</p>
        </div>
        <div className="dashboard-actions">
          <label className="dashboard-filter">
            Waaz
            <select value={waazValue} onChange={(event) => changeWaaz(event.target.value)}>
              <option value="">Select Waaz</option>
              {waazValues.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <button className="secondary" type="button" disabled={!waazValue || loading} onClick={() => loadNotAttended()}>
            {loading ? "Loading..." : "Refresh"}
          </button>
        </div>
      </div>
      <Notice notice={notice} />
      {!waazValue && <p className="muted">Select a Waaz day to view only records that have not attended that Waaz.</p>}
      {waazValue && (
        <section className="record-table-panel">
          <div className="record-table-toolbar">
            <label className="table-search">
              Search
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search Mumin Id, name, Jamaat, city" />
            </label>
            <div className="bulk-actions">
              <label className="toggle-row">
                <input type="checkbox" checked={allSelected} disabled={filteredRows.length === 0} onChange={(event) => toggleAll(event.target.checked)} />
                Select all visible
              </label>
              <button className="primary" type="button" disabled={!waazValue || selected.size === 0 || submitting} onClick={submitSelected}>
                {submitting ? "Submitting..." : `Submit ${selected.size} as Attended`}
              </button>
            </div>
          </div>
          <Table rows={tableRows} columnConfigKey="not-attended" pinnedColumn="Select" />
        </section>
      )}
    </main>
  );
}

function ImportBatches() {
  return <DataPage title="Import Batches" path={adminApi.importBatches} dataKey="batches" exportPath={adminApi.importBatchesExport} exportName="import-batches.csv" />;
}

const dataPageCachePrefix = "its-scan-data-page:";

function dataPageCacheKey(path: string, dataKey: string) {
  return `${dataPageCachePrefix}${dataKey}:${path}`;
}

function loadDataPageCache(path: string, dataKey: string) {
  const key = dataPageCacheKey(path, dataKey);
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Record<string, unknown>[];
  } catch {
    localStorage.removeItem(key);
    return null;
  }
}

function pruneDataPageCaches(keepKey: string) {
  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key?.startsWith(dataPageCachePrefix) && key !== keepKey) {
      keys.push(key);
    }
  }

  for (const key of keys) {
    localStorage.removeItem(key);
  }
}

function saveDataPageCache(path: string, dataKey: string, rows: Record<string, unknown>[]) {
  const key = dataPageCacheKey(path, dataKey);
  const payload = JSON.stringify(rows);
  try {
    localStorage.setItem(key, payload);
  } catch (error) {
    pruneDataPageCaches(key);
    try {
      localStorage.setItem(key, payload);
    } catch {
      console.warn("Skipping record cache because browser storage quota is full.", {
        key,
        rows: rows.length,
        message: (error as Error).message
      });
    }
  }
}

function filterRows(rows: Record<string, unknown>[], search: string) {
  const query = search.trim().toLowerCase();
  if (!query) {
    return rows;
  }

  return rows.filter((row) =>
    Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(query))
  );
}

function DataPage({
  title,
  path,
  dataKey,
  exportPath,
  exportName,
  searchable = false
}: {
  title: string;
  path: string;
  dataKey: string;
  exportPath?: string;
  exportName?: string;
  searchable?: boolean;
}) {
  const [rows, setRows] = useState<Record<string, unknown>[]>(() => loadDataPageCache(path, dataKey) ?? []);
  const [notice, setNotice] = useState<Notice>(null);
  const [search, setSearch] = useState("");
  const queryPath = useMemo(() => withSearchParam(path, search), [path, search]);
  const exportQueryPath = useMemo(() => exportPath ? withSearchParam(exportPath, search) : undefined, [exportPath, search]);
  const filteredRows = useMemo(() => filterRows(rows, search), [rows, search]);

  useEffect(() => {
    const cached = loadDataPageCache(queryPath, dataKey);
    if (cached) {
      setRows(cached);
    }

    const timer = window.setTimeout(() => {
      apiFetch<Record<string, Record<string, unknown>[]>>(queryPath)
      .then((payload) => {
        const nextRows = payload[dataKey] ?? [];
        saveDataPageCache(queryPath, dataKey, nextRows);
        setRows(nextRows);
      })
      .catch((error) => setNotice({ type: "error", text: (error as Error).message }));
    }, 250);

    return () => window.clearTimeout(timer);
  }, [dataKey, queryPath]);

  return (
    <main className="page">
      <div className="page-heading">
        <h1>{title}</h1>
        {exportQueryPath && exportName && (
          <button className="secondary" onClick={() => downloadCsv(exportQueryPath, exportName)}>
            <Download size={18} />
            Export CSV
          </button>
        )}
      </div>
      <Notice notice={notice} />
      <section className="record-table-panel">
        {searchable && (
          <div className="record-table-toolbar">
            <label className="table-search">
              Search
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search any table value" />
            </label>
            {search.trim() && <p className="muted">Showing {filteredRows.length} of {rows.length}</p>}
          </div>
        )}
        <Table rows={searchable ? filteredRows : rows} columnConfigKey={dataKey} />
      </section>
    </main>
  );
}

function withSearchParam(path: string, search: string) {
  const trimmed = search.trim();
  if (!trimmed) {
    return path;
  }

  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}q=${encodeURIComponent(trimmed)}`;
}

function withSearchParams(path: string, params: Record<string, string>) {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) {
      searchParams.set(key, value);
    }
  }

  const query = searchParams.toString();
  if (!query) {
    return path;
  }

  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}${query}`;
}

const tableColumnConfigPrefix = "its-scan-table-columns:";

function loadTableColumnOrder(key: string, availableColumns: string[]) {
  const raw = localStorage.getItem(`${tableColumnConfigPrefix}${key}`);
  if (!raw) return availableColumns;
  try {
    const saved = JSON.parse(raw) as unknown;
    if (!Array.isArray(saved)) return availableColumns;
    return saved.filter((column): column is string => typeof column === "string" && availableColumns.includes(column));
  } catch {
    localStorage.removeItem(`${tableColumnConfigPrefix}${key}`);
    return availableColumns;
  }
}

function Table({
  rows,
  columnConfigKey = "default",
  pinnedColumn
}: {
  rows: Record<string, unknown>[];
  columnConfigKey?: string;
  pinnedColumn?: string;
}) {
  const availableColumns = useMemo(() => Object.keys(rows[0] ?? {}), [rows]);
  const [columns, setColumns] = useState<string[]>([]);
  const initializedColumnConfig = useRef("");
  const skipColumnConfigSave = useRef(false);
  const columnPickerRef = useRef<HTMLDetailsElement>(null);
  const defaultColumnWidth = 220;
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>({});
  const [resize, setResize] = useState<{ column: string; startX: number; startWidth: number } | null>(null);

  useEffect(() => {
    if (availableColumns.length === 0 || initializedColumnConfig.current === columnConfigKey) return;
    skipColumnConfigSave.current = true;
    const savedColumns = loadTableColumnOrder(columnConfigKey, availableColumns);
    setColumns(pinnedColumn && availableColumns.includes(pinnedColumn)
      ? [pinnedColumn, ...savedColumns.filter((column) => column !== pinnedColumn)]
      : savedColumns);
    initializedColumnConfig.current = columnConfigKey;
  }, [availableColumns, columnConfigKey, pinnedColumn]);

  useEffect(() => {
    if (initializedColumnConfig.current !== columnConfigKey) return;
    if (skipColumnConfigSave.current) {
      skipColumnConfigSave.current = false;
      return;
    }
    localStorage.setItem(`${tableColumnConfigPrefix}${columnConfigKey}`, JSON.stringify(columns));
  }, [columnConfigKey, columns]);

  useEffect(() => {
    const closeColumnPicker = (event: PointerEvent) => {
      const picker = columnPickerRef.current;
      if (picker?.open && event.target instanceof Node && !picker.contains(event.target)) {
        picker.open = false;
      }
    };

    document.addEventListener("pointerdown", closeColumnPicker);
    return () => document.removeEventListener("pointerdown", closeColumnPicker);
  }, []);

  useEffect(() => {
    if (!resize) {
      return undefined;
    }

    const onPointerMove = (event: PointerEvent) => {
      const nextWidth = Math.min(760, Math.max(120, resize.startWidth + event.clientX - resize.startX));
      setColumnWidths((current) => ({ ...current, [resize.column]: nextWidth }));
    };
    const onPointerUp = () => setResize(null);

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [resize]);

  if (rows.length === 0) {
    return <p className="muted">No rows yet.</p>;
  }

  function columnStyle(column: string): CSSProperties {
    const width = columnWidths[column] ?? (column === pinnedColumn ? 120 : defaultColumnWidth);
    return { width, minWidth: width, maxWidth: width };
  }

  function startColumnResize(column: string, event: ReactPointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setResize({
      column,
      startX: event.clientX,
      startWidth: columnWidths[column] ?? (column === pinnedColumn ? 120 : defaultColumnWidth)
    });
  }

  function toggleColumn(column: string, checked: boolean) {
    if (column === pinnedColumn) return;
    setColumns((current) => checked
      ? [...current.filter((value) => value !== column), column]
      : current.filter((value) => value !== column));
  }

  return (
    <div className={`table-block ${resize ? "is-resizing" : ""} ${pinnedColumn ? "has-pinned-column" : ""}`}>
      <div className="column-picker-row">
        <details className="column-picker" ref={columnPickerRef}>
          <summary>Columns ({columns.length}/{availableColumns.length})</summary>
          <div className="column-picker-menu">
            <div className="column-picker-actions">
              <button type="button" onClick={() => setColumns(pinnedColumn ? [pinnedColumn] : [])}>Clear all</button>
              <button type="button" onClick={() => setColumns(pinnedColumn
                ? [pinnedColumn, ...availableColumns.filter((column) => column !== pinnedColumn)]
                : availableColumns)}>Reset</button>
            </div>
            {availableColumns.map((column) => {
              const order = columns.indexOf(column);
              return (
                <label key={column} className="column-picker-option">
                  <input
                    type="checkbox"
                    checked={order >= 0}
                    disabled={column === pinnedColumn}
                    onChange={(event) => toggleColumn(column, event.target.checked)}
                  />
                  <span className="column-order">{order >= 0 ? order + 1 : ""}</span>
                  <span>{column}</span>
                </label>
              );
            })}
          </div>
        </details>
      </div>
      {columns.length === 0 ? <p className="muted table-empty-columns">Select columns to display.</p> : (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column} style={columnStyle(column)}>
                  <span>{column}</span>
                  <button
                    aria-label={`Resize ${column}`}
                    className="column-resize-handle"
                    type="button"
                    onPointerDown={(event) => startColumnResize(column, event)}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={String(row.id ?? row.submission_id ?? row.itsnumber ?? index)}>
                {columns.map((column) => <td key={column} style={columnStyle(column)}>{formatCell(row[column])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}

function formatCell(value: unknown) {
  if (value === null || value === undefined) return "";
  if (isValidElement(value)) return value;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    return new Date(value).toLocaleString();
  }
  return String(value);
}

function Notice({ notice }: { notice: Notice }) {
  if (!notice) return null;
  return <div className={`notice ${notice.type}`}>{notice.text}</div>;
}

export default App;
