import { useState, useEffect } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  AudioLines,
  Music2,
  ListMusic,
  LayoutGrid,
  Moon,
  Sun,
  Lightbulb,
  Wifi,
  WifiOff,
  Menu as MenuIcon,
  X,
  CloudOff,
  LogIn,
  LogOut,
  User,
  ExternalLink,
  ArrowUp,
  Guitar,
  BarChart3,
} from "lucide-react";
import {
  useOnlineStatus,
  useTheme,
  useDisplaySettings,
  useLocalStorage,
  STAGE_COLORS,
  DARK_THEMES,
} from "../../lib/hooks";
import { useAuth } from "../../lib/AuthContext";
import { usePerformActive } from "../../lib/stageChrome";
import { supabase } from "../../lib/supabase";
import { Button } from "../ui";
import { Menu, MenuGroup, MenuItem, Popover, Segmented } from "../ui/Menu";
import AuthModal from "../auth/AuthModal";
import { OPEN_AUTH_EVENT } from "../../lib/AuthContext";
import { WelcomeModal } from "../onboarding/Onboarding";
import {
  motion,
  AnimatePresence,
  useMotionEnabled,
  spring,
  ease,
} from "../../lib/motion";

// Adding and importing songs live on the Library page, Stats in the account menu.
const NAV_ITEMS = [
  { to: "/", label: "Library", icon: LayoutGrid, exact: true },
  { to: "/setlists", label: "Setlists", icon: ListMusic },
  { to: "/voicings", label: "Guitar shapes", icon: Guitar },
  { to: "/transpose", label: "Transpose", icon: AudioLines },
];

const ROLE_LABEL = { superuser: "Superuser", leader: "Leader" };

export default function AppShell({ children }) {
  const isOnline = useOnlineStatus();
  const {
    isDark,
    isStage,
    toggleDark,
    toggleStage,
    stageColorId,
    setStageColorId,
    darkThemeId,
    setDarkThemeId,
  } = useTheme();
  useDisplaySettings();
  const { isLoggedIn, email, role } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  // While the Perform bar / setlist performer is up, the floating back-to-top
  // button would sit on the bar and could yank the chart to the top mid-song.
  const performActive = usePerformActive();
  const scrollTopVisible = showScrollTop && !performActive;
  const [welcomeSeen, setWelcomeSeen] = useLocalStorage(
    "cv-welcome-seen",
    false,
  );

  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 400);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Views (e.g. the signed-out library) can ask for the sign-in dialog.
  useEffect(() => {
    const open = () => setAuthOpen(true);
    window.addEventListener(OPEN_AUTH_EVENT, open);
    return () => window.removeEventListener(OPEN_AUTH_EVENT, open);
  }, []);

  // Public share pages render their own minimal chrome, no app nav/footer.
  if (location.pathname.startsWith("/share/")) {
    return <>{children}</>;
  }

  const setAppearance = (next) => {
    if (next === "stage") {
      if (!isStage) toggleStage();
    } else if (isStage) {
      // Leaving stage keeps dark on; toggleDark also turns stage off.
      if (next === "light") toggleDark();
      else toggleStage();
    } else if ((next === "dark") !== isDark) toggleDark();
  };

  const handleLogout = async () => {
    await supabase?.auth.signOut();
  };

  return (
    <div className='min-h-screen bg-[var(--color-bg)] flex flex-col'>
      {/* ── Offline Banner ────────────────────────────────────────── */}
      {!isOnline && (
        <div className='flex items-center justify-center gap-2 py-1.5 px-4 bg-amber-50 border-b border-amber-200 text-amber-700 text-xs font-medium dark:bg-amber-950 dark:border-amber-800 dark:text-amber-300'>
          <WifiOff size={12} />
          Offline, showing cached data
        </div>
      )}

      {/* ── Top Bar ───────────────────────────────────────────────── */}
      <header className='sticky top-0 z-40 bg-[var(--color-bg)] border-b border-[var(--color-border)] no-print safe-top safe-x'>
        <div className='max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-4'>
          {/* Wordmark */}
          <NavLink to='/' className='flex items-center gap-2 shrink-0'>
            <div className='w-7 h-7 bg-[var(--color-ink)] rounded flex items-center justify-center'>
              <Music2 size={14} className='text-[var(--color-bg)]' />
            </div>
            <span className='shiny-text font-display text-base font-normal tracking-tight hidden sm:block'>
              ChordVault
            </span>
          </NavLink>

          {/* Desktop Nav */}
          <nav className='hidden md:flex items-center gap-1'>
            {NAV_ITEMS.map((item) => (
              <NavItem key={item.to} {...item} />
            ))}
          </nav>

          {/* Right controls */}
          <div className='flex items-center gap-1'>
            <Popover
              label='Appearance'
              className='w-64 p-3'
              trigger={(props) => (
                <Button
                  variant='ghost'
                  size='icon'
                  hitArea
                  aria-label='Appearance'
                  title='Appearance'
                  {...props}
                >
                  {isStage ? (
                    <Lightbulb size={16} className='text-[var(--color-accent-text)]' />
                  ) : isDark ? (
                    <Moon size={16} />
                  ) : (
                    <Sun size={16} />
                  )}
                </Button>
              )}
            >
              <Segmented
                label='Appearance'
                className='w-full [&>button]:flex-1'
                options={[
                  { id: "light", label: "Light" },
                  { id: "dark", label: "Dark" },
                  { id: "stage", label: "Stage" },
                ]}
                value={isStage ? "stage" : isDark ? "dark" : "light"}
                onChange={setAppearance}
              />
              {isStage && (
                <Swatches
                  label='Chord colour'
                  hint='High contrast, for a dark stage.'
                  options={STAGE_COLORS.map((c) => ({ ...c, swatch: c.chord }))}
                  value={stageColorId}
                  onChange={setStageColorId}
                />
              )}
              {isDark && !isStage && (
                <Swatches
                  label='Dark theme'
                  options={DARK_THEMES}
                  value={darkThemeId}
                  onChange={setDarkThemeId}
                />
              )}
            </Popover>

            {/* Auth (desktop) */}
            <div className='hidden sm:flex items-center ml-1'>
              {isLoggedIn ? (
                <Menu
                  label='Account'
                  trigger={(props) => (
                    <button
                      type='button'
                      aria-label='Account'
                      title={email}
                      className='hit-area-sm w-8 h-8 rounded-full bg-[var(--color-ink)] text-[var(--color-bg)] flex items-center justify-center text-xs font-semibold hover:opacity-85 transition-opacity'
                      {...props}
                    >
                      {(email || "?").charAt(0).toUpperCase()}
                    </button>
                  )}
                >
                  <div className='px-2.5 pt-1 pb-2 text-xs text-[var(--color-ink-soft)]'>
                    <span className='block truncate'>{email}</span>
                    {ROLE_LABEL[role]}
                  </div>
                  <MenuGroup label='Account'>
                    <MenuItem icon={User} onSelect={() => navigate("/profile")}>
                      Profile and settings
                    </MenuItem>
                    <MenuItem icon={BarChart3} onSelect={() => navigate("/stats")}>
                      Stats
                    </MenuItem>
                    <MenuItem icon={LogOut} onSelect={handleLogout}>
                      Sign out
                    </MenuItem>
                  </MenuGroup>
                </Menu>
              ) : (
                <Button
                  variant='primary'
                  size='sm'
                  onClick={() => setAuthOpen(true)}
                  className='btn-shimmer'
                >
                  <LogIn size={13} /> Sign in
                </Button>
              )}
            </div>

            {/* Mobile menu */}
            <Button
              variant='ghost'
              size='icon-sm'
              className='md:hidden'
              hitArea
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
              aria-controls='mobile-nav'
              onClick={() => setMobileMenuOpen((o) => !o)}
            >
              {mobileMenuOpen ? <X size={16} /> : <MenuIcon size={16} />}
            </Button>
          </div>
        </div>

        {/* Mobile Nav Dropdown */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              id='mobile-nav'
              className='md:hidden border-t border-[var(--color-border)] bg-[var(--color-bg)] overflow-hidden'
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={ease}
            >
              <nav className='flex flex-col p-2 gap-1'>
                {NAV_ITEMS.map((item) => (
                  <NavItem
                    key={item.to}
                    {...item}
                    mobile
                    onClick={() => setMobileMenuOpen(false)}
                  />
                ))}
                <div className='border-t border-[var(--color-border)] mt-1 pt-1'>
                  {isLoggedIn ? (
                    <>
                      <NavItem
                        to='/profile'
                        label='Profile'
                        icon={User}
                        mobile
                        onClick={() => setMobileMenuOpen(false)}
                      />
                      <NavItem
                        to='/stats'
                        label='Stats'
                        icon={BarChart3}
                        mobile
                        onClick={() => setMobileMenuOpen(false)}
                      />
                      <button
                        onClick={() => {
                          handleLogout();
                          setMobileMenuOpen(false);
                        }}
                        className='flex items-center gap-2 w-full h-10 px-3 rounded text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950 transition-colors'
                      >
                        <LogOut size={14} /> Sign out
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => {
                        setAuthOpen(true);
                        setMobileMenuOpen(false);
                      }}
                      className='flex items-center gap-2 w-full h-10 px-3 rounded text-sm font-medium text-[var(--color-bg)] bg-[var(--color-ink)] hover:opacity-80 transition-opacity'
                    >
                      <LogIn size={14} /> Sign in to sync
                    </button>
                  )}
                </div>
              </nav>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* ── Main Content ──────────────────────────────────────────── */}
      <main className='flex-1 max-w-6xl mx-auto w-full px-4 py-6 animate-fade-in'>
        {children}
      </main>

      {/* ── Footer ────────────────────────────────────────────────── */}
      <footer className='border-t border-[var(--color-border)] py-3 px-4 no-print'>
        <div className='max-w-6xl mx-auto flex items-center justify-between'>
          <div className='flex items-center gap-3'>
            <span className='text-xs text-[var(--color-ink-muted)] font-mono'>
              ChordVault
            </span>
            <div className='hidden sm:flex items-center gap-3'>
              <span className='text-[var(--color-border)] text-xs'>·</span>
              {[
                {
                  label: "Workout Tracker",
                  href: "https://workouttracker-xi.vercel.app",
                },
                {
                  label: "Transpose Me",
                  href: "https://transposeme.vercel.app/",
                },
              ].map(({ label, href }) => (
                <a
                  key={href}
                  href={href}
                  target='_blank'
                  rel='noopener noreferrer'
                  className='flex items-center gap-1 text-xs text-[var(--color-ink-muted)] hover:text-[var(--color-ink)] transition-colors'
                >
                  {label}
                  <ExternalLink size={9} className='opacity-50' />
                </a>
              ))}
              <span className='text-[var(--color-border)] text-xs'>·</span>
              <span className='text-xs text-[var(--color-ink-muted)]'>
                © {new Date().getFullYear()} Shern Ning
              </span>
            </div>
          </div>
          <span
            className={`flex items-center gap-1 text-xs ${
              !isLoggedIn
                ? "text-[var(--color-ink-muted)]"
                : isOnline
                  ? "text-green-600 dark:text-green-400"
                  : "text-amber-600 dark:text-amber-400"
            }`}
          >
            {!isLoggedIn ? (
              <>
                <CloudOff size={10} /> Local only
              </>
            ) : isOnline ? (
              <>
                <Wifi size={10} /> Synced
              </>
            ) : (
              <>
                <WifiOff size={10} /> Offline
              </>
            )}
          </span>
        </div>
      </footer>

      {/* ── Auth Modal ────────────────────────────────────────────── */}
      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />

      {/* ── First-run welcome ─────────────────────────────────────── */}
      <WelcomeModal
        isOpen={!welcomeSeen}
        onClose={() => setWelcomeSeen(true)}
      />

      {/* ── Scroll To Top ─────────────────────────────────────────── */}
      <button
        type='button'
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        title='Back to top'
        aria-label='Back to top'
        style={{
          bottom: "calc(1.5rem + env(safe-area-inset-bottom, 0px) + var(--practice-bar-h, 0px))",
          right: "calc(1.5rem + env(safe-area-inset-right, 0px))",
        }}
        className={`
          fixed z-50 no-print hit-area
          h-9 w-9 rounded-full
          bg-[var(--color-ink)] text-[var(--color-bg)]
          border border-[var(--color-border)]
          flex items-center justify-center
          shadow-md hover:opacity-80 active:scale-95
          transition-all duration-200
          ${scrollTopVisible ? "opacity-100 translate-y-0 pointer-events-auto" : "opacity-0 translate-y-4 pointer-events-none"}
        `}
        aria-hidden={!scrollTopVisible}
        tabIndex={scrollTopVisible ? 0 : -1}
        inert={scrollTopVisible ? undefined : ""}
      >
        <ArrowUp size={15} />
      </button>
    </div>
  );
}

function Swatches({ label, hint, options, value, onChange }) {
  return (
    <div className='mt-3'>
      <p className='text-xs text-[var(--color-ink-soft)] mb-1.5'>
        {label}
        {hint && <span className='block'>{hint}</span>}
      </p>
      <div className='flex flex-wrap gap-1'>
        {options.map((o) => (
          <button
            key={o.id}
            type='button'
            onClick={() => onChange(o.id)}
            title={o.label}
            aria-label={`${label}: ${o.label}`}
            aria-pressed={value === o.id}
            className='w-9 h-9 flex items-center justify-center rounded'
          >
            <span
              aria-hidden='true'
              className={`block w-6 h-6 rounded-full border border-[var(--color-ink-muted)] ${
                value === o.id
                  ? "ring-2 ring-[var(--color-ink)] ring-offset-2 ring-offset-[var(--color-bg)]"
                  : ""
              }`}
              style={{ backgroundColor: o.swatch }}
            />
          </button>
        ))}
      </div>
    </div>
  );
}

function NavItem({ to, label, icon: Icon, exact, mobile, onClick }) {
  const enabled = useMotionEnabled();
  return (
    <NavLink
      to={to}
      end={exact}
      onClick={onClick}
      className={({ isActive }) => `
        relative flex items-center px-3 rounded transition-colors duration-100 font-sans text-sm
        ${mobile ? "h-11" : "h-8"}
        ${
          isActive
            ? "text-[var(--color-bg)]"
            : "text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] hover:bg-[var(--color-bg-warm)]"
        }
      `}
    >
      {({ isActive }) => (
        <>
          {isActive &&
            (enabled && !mobile ? (
              <motion.span
                layoutId='navIndicator'
                className='absolute inset-0 rounded bg-[var(--color-ink)]'
                transition={spring}
              />
            ) : (
              <span className='absolute inset-0 rounded bg-[var(--color-ink)]' />
            ))}
          <span className='relative flex items-center gap-2 whitespace-nowrap'>
            {/* Four labels with icons don't fit a tablet's top bar. */}
            <Icon size={14} className={mobile ? "" : "hidden lg:block"} />
            {label}
          </span>
        </>
      )}
    </NavLink>
  );
}
