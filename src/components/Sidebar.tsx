import {
  Bike,
  BookOpen,
  Calculator,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  GitCompareArrows,
  LayoutDashboard,
  MessageSquareText,
  SearchCheck,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { PageId } from '../types/motohub';

interface NavItem {
  id: PageId;
  label: string;
  icon: typeof LayoutDashboard;
  group: 'Showroom' | 'Assistance' | 'Operations';
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Showroom' },
  { id: 'motorcycles', label: 'Motorcycles', icon: Bike, group: 'Showroom' },
  { id: 'compare', label: 'Compare Bikes', icon: GitCompareArrows, group: 'Showroom' },
  { id: 'calculator', label: 'Installments', icon: Calculator, group: 'Showroom' },
  { id: 'assistant', label: 'Chat with Meesam', icon: MessageSquareText, group: 'Assistance' },
  { id: 'booking', label: 'Book / Test Ride', icon: CalendarCheck, group: 'Assistance' },
  { id: 'track', label: 'Track Booking', icon: SearchCheck, group: 'Assistance' },
  { id: 'knowledge', label: 'Knowledge Base', icon: BookOpen, group: 'Operations' },
  { id: 'management', label: 'Admin Dashboard', icon: ShieldCheck, group: 'Operations' },
];

interface SidebarProps {
  activePage: PageId;
  onSelectPage: (page: PageId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  compareCount: number;
}

export function Sidebar({
  activePage,
  onSelectPage,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  compareCount,
}: SidebarProps) {
  const groups: Array<NavItem['group']> = ['Showroom', 'Assistance', 'Operations'];

  const renderNavContent = (isMobileDrawer: boolean) => {
    const showLabels = isMobileDrawer || !collapsed;

    return (
      <div className="flex flex-col h-full bg-[#0e0e11] border-r border-zinc-800/80 select-none">
        {/* Brand Header */}
        <div
          className={`flex items-center h-16 px-4 border-b border-zinc-800/70 shrink-0 ${
            showLabels ? 'justify-between' : 'justify-center'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onSelectPage('dashboard');
              onCloseMobile();
            }}
            className="flex items-center gap-3 text-left min-w-0 focus-visible:outline-2 rounded-md"
            title="MotoHub AI"
          >
            <div className="w-8 h-8 rounded-lg bg-red-600 flex items-center justify-center shrink-0">
              <svg
                viewBox="0 0 24 24"
                className="w-4.5 h-4.5 text-white"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4 17V7l8 7 8-7v10" />
                <path d="M12 14v3" />
              </svg>
            </div>
            {showLabels && (
              <div className="min-w-0 leading-tight">
                <div className="font-display font-semibold text-[15px] text-white tracking-tight truncate">
                  MotoHub AI
                </div>
                <div className="text-[11px] text-zinc-400 truncate">by Meesam</div>
              </div>
            )}
          </button>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="p-2 rounded-md text-zinc-400 hover:text-white hover:bg-zinc-800/70 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            showLabels && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="p-1.5 rounded-md text-zinc-400 hover:text-white hover:bg-zinc-800/70 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )
          )}
        </div>

        {/* Navigation Groups */}
        <nav className="flex-1 overflow-y-auto py-4 px-2.5 space-y-5" aria-label="Main navigation">
          {groups.map((group) => {
            const items = NAV_ITEMS.filter((item) => item.group === group);
            return (
              <div key={group}>
                {showLabels && (
                  <div className="px-2.5 pb-1.5 text-[11px] font-medium text-zinc-500">
                    {group}
                  </div>
                )}
                <div className="space-y-0.5">
                  {items.map((item) => {
                    const Icon = item.icon;
                    const isActive = activePage === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onSelectPage(item.id);
                          onCloseMobile();
                        }}
                        title={!showLabels ? item.label : undefined}
                        aria-current={isActive ? 'page' : undefined}
                        className={`w-full flex items-center gap-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap min-h-[40px] ${
                          showLabels ? 'px-2.5 justify-between' : 'justify-center px-0'
                        } ${
                          isActive
                            ? 'bg-red-600/15 text-white border border-red-500/30'
                            : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/55 border border-transparent'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Icon
                            className={`w-[18px] h-[18px] shrink-0 ${
                              isActive ? 'text-red-400' : 'text-zinc-400'
                            }`}
                            strokeWidth={1.8}
                          />
                          {showLabels && <span className="truncate">{item.label}</span>}
                        </span>
                        {showLabels && item.id === 'compare' && compareCount > 0 && (
                          <span className="font-mono text-[11px] text-zinc-300 tabular-nums shrink-0">
                            {compareCount}/3
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        {/* Bottom Area */}
        <div className="border-t border-zinc-800/70 p-3 shrink-0 space-y-2">
          {!isMobileDrawer && collapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="w-full flex items-center justify-center h-9 rounded-md text-zinc-400 hover:text-white hover:bg-zinc-800/70 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
          {showLabels && (
            <div className="px-2 py-2 rounded-lg bg-[#141418] border border-zinc-800/70">
              <p className="text-[11px] font-medium text-zinc-300">Classroom Demo</p>
              <p className="text-[11px] text-zinc-500 leading-snug mt-0.5">
                Initial catalog &amp; analytics use demo data. Live queries route via n8n.
              </p>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[252px]'
        }`}
      >
        {renderNavContent(false)}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[268px] max-w-[85vw] h-full shadow-2xl">
            {renderNavContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
