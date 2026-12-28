import { ReactNode, useEffect, useRef, useState } from 'react';
import { Bell, ChevronRight, LogOut, Menu, X } from 'lucide-react';
import { api, apiUrl, formatDate, getAuthHeaders, User } from '../lib/api';

export function GGILogo({ light = false, size = 38 }: { light?: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" className="shrink-0">
      <path
        d="M8 10H56V32C56 46.5 42.5 55.5 32 59C21.5 55.5 8 46.5 8 32V10Z"
        fill={light ? '#0b1f4b' : '#0b1f4b'}
        stroke="#c9a227"
        strokeWidth="3"
      />
      <path d="M18 22L32 27L46 22V41L32 46L18 41V22Z" stroke="#c9a227" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M32 27V46" stroke="#c9a227" strokeWidth="2.2" />
      <path d="M23 17H41" stroke="#c9a227" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function StatusText({ status }: { status?: string }) {
  const s = String(status || 'Unknown');
  const lower = s.toLowerCase();
  const color = ['approved', 'active', 'paid', 'verified', 'graduated', 'valid', 'issued', 'completed', 'enrolled', 'present'].some((k) =>
    lower.includes(k)
  )
    ? 'text-emerald-700'
    : ['rejected', 'revoked', 'failed', 'suspended', 'withdrawn', 'unpaid', 'invalid', 'absent', 'overdue'].some((k) =>
          lower.includes(k)
        )
      ? 'text-red-700'
      : 'text-amber-700';
  return <span className={`font-medium text-xs uppercase tracking-wide ${color}`}>{s}</span>;
}

export function StatCard({
  label,
  value,
  sub,
  icon,
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon?: ReactNode;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">{label}</p>
        <p className="mt-2 text-2xl font-semibold text-[#0b1f4b] tabular-nums">{value}</p>
        {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
      </div>
      {icon && <div className="p-2.5 rounded-md bg-[#fbf8ef] border border-[#e6dcc0] text-[#0b1f4b] shrink-0">{icon}</div>}
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-8 text-center">
      <h3 className="text-base font-semibold text-[#0b1f4b]">{title}</h3>
      <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h3 className="text-lg font-semibold text-[#0b1f4b]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded focus-visible:outline-2 focus-visible:outline-[#c9a227]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function AvatarPhoto({
  url,
  name,
  className = 'w-8 h-8 rounded object-cover border border-slate-200',
  fallbackClassName = 'w-8 h-8 rounded bg-[#0b1f4b] text-white text-xs font-semibold flex items-center justify-center',
}: {
  url?: string;
  name: string;
  className?: string;
  fallbackClassName?: string;
}) {
  const [src, setSrc] = useState<string>('');

  useEffect(() => {
    let active = true;
    let revokeUrl = '';
    if (!url) {
      setSrc('');
      return;
    }
    if (!url.startsWith('/api/uploads/')) {
      setSrc(url);
      return;
    }
    fetch(apiUrl(url), { credentials: 'include', headers: getAuthHeaders() })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('load failed'))))
      .then((blob) => {
        if (!active) return;
        revokeUrl = URL.createObjectURL(blob);
        setSrc(revokeUrl);
      })
      .catch(() => {
        if (active) setSrc('');
      });
    return () => {
      active = false;
      if (revokeUrl) URL.revokeObjectURL(revokeUrl);
    };
  }, [url]);

  if (src) {
    return <img src={src} alt={name} referrerPolicy="no-referrer" className={className} />;
  }
  const initials = String(name || 'GG')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
  return <div className={fallbackClassName}>{initials || 'GG'}</div>;
}

export interface NavItem {
  id: string;
  label: string;
  icon: ReactNode;
  group?: string;
}

export function PortalLayout({
  portalName,
  user,
  navItems,
  activeId,
  onSelect,
  onSignOut,
  onGoPublic,
  children,
}: {
  portalName: string;
  user: User;
  navItems: NavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  onSignOut: () => void;
  onGoPublic?: () => void;
  children: ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const notifWrapRef = useRef<HTMLDivElement>(null);

  const loadNotifs = () => {
    api<any[]>('/notifications')
      .then(setNotifications)
      .catch(() => {});
  };

  useEffect(() => {
    setNotifOpen(false);
    loadNotifs();
  }, [activeId]);

  useEffect(() => {
    if (!notifOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    const onDown = (e: MouseEvent) => {
      if (notifWrapRef.current && !notifWrapRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [notifOpen]);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const activeItem = navItems.find((i) => i.id === activeId) || navItems[0];

  const markAllRead = async () => {
    await api('/notifications/read', {}).catch(() => {});
    loadNotifs();
  };

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#0b1f4b] text-slate-100">
      <div className="px-5 py-4 border-b border-white/10 flex items-center gap-3">
        <GGILogo light size={34} />
        <div className="min-w-0">
          <div className="font-serif text-lg font-bold tracking-wide text-white leading-none">GGI</div>
          <div className="text-[11px] text-[#e7cf82] truncate mt-1">{portalName}</div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5" aria-label={`${portalName} navigation`}>
        {navItems.map((item) => {
          const active = item.id === activeId;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm transition-colors text-left whitespace-nowrap ${
                active ? 'bg-[#c9a227] text-[#0b1f4b] font-semibold' : 'text-slate-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="shrink-0 w-4 h-4 flex items-center justify-center">{item.icon}</span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10 space-y-1">
        {onGoPublic && (
          <button
            type="button"
            onClick={onGoPublic}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors"
          >
            University Website
          </button>
        )}
        <button
          type="button"
          onClick={onSignOut}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md text-xs font-medium bg-white/10 hover:bg-white/20 text-white transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f6f5f0]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-[#071535] sticky top-0 h-screen">{SidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] h-full shadow-2xl">{SidebarContent}</div>
          <div className="flex-1 bg-slate-950/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-md text-slate-700 hover:bg-slate-100"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav className="flex items-center gap-1.5 text-sm text-slate-500 min-w-0" aria-label="Breadcrumb">
              <span className="hidden sm:inline truncate">{portalName}</span>
              <ChevronRight className="hidden sm:inline w-4 h-4 shrink-0 text-slate-400" />
              <span className="font-semibold text-[#0b1f4b] truncate">{activeItem?.label}</span>
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0 relative" ref={notifWrapRef}>
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              aria-label="Notifications"
              aria-expanded={notifOpen}
              className="relative p-2 rounded-md text-slate-600 hover:bg-slate-100 hover:text-[#0b1f4b]"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded bg-[#c9a227] text-[#0b1f4b] text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 max-w-[90vw] bg-white border border-slate-200 rounded-lg shadow-lg z-40">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#0b1f4b]">Notifications</span>
                  <button type="button" onClick={markAllRead} className="text-xs text-[#2447a8] hover:underline">
                    Mark all read
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {notifications.slice(0, 6).map((n) => (
                    <div key={n._id} className={`p-3 text-xs ${n.read ? 'bg-white' : 'bg-[#fbf8ef]'}`}>
                      <div className="font-semibold text-[#0b1f4b]">{n.title}</div>
                      <p className="text-slate-600 mt-0.5 line-clamp-2">{n.message}</p>
                      <div className="text-[11px] text-slate-400 mt-1 tabular-nums">{formatDate(n.createdAt)}</div>
                    </div>
                  ))}
                  {!notifications.length && <p className="p-4 text-xs text-slate-500 text-center">No notifications yet.</p>}
                </div>
              </div>
            )}

            <div className="hidden sm:flex items-center gap-2.5 pl-3 border-l border-slate-200">
              <AvatarPhoto url={user.avatarUrl} name={user.name} />
              <div className="text-left leading-tight">
                <div className="text-xs font-semibold text-[#0b1f4b] whitespace-nowrap">{user.name}</div>
                <div className="text-[11px] text-slate-500 whitespace-nowrap">{user.role}</div>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
