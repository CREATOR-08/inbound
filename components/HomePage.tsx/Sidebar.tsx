"use client";

import { useState } from "react";
import {
  Archive,
  CalendarDays,
  Inbox,
  Layers3,
  LogOut,
  Mail,
  MailCheck,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Star,
} from "lucide-react";
import type { EmailFilter } from "@/Types/email";
export type { EmailFilter } from "@/Types/email";

interface SidebarProps {
  user: { name?: string; email: string };
  currentFilter: EmailFilter;
  counts: Record<EmailFilter, number>;
  onSelectFilter: (filter: EmailFilter) => void;
  onReconnectGoogle: () => void;
  onSignOut: () => void;
  signOutError?: string;
}

const navItems: {
  id: EmailFilter;
  label: string;
  icon: typeof Inbox;
}[] = [
  { id: "ALL", label: "All", icon: Inbox },
  { id: "UNREAD", label: "Unread", icon: Mail },
  { id: "READ", label: "Read", icon: MailCheck },
  { id: "TRIAGED", label: "Triaged", icon: Layers3 },
  { id: "URGENT", label: "Urgent", icon: ShieldAlert },
  { id: "HIGH_PRIORITY", label: "High Priority", icon: Star },
  { id: "SCHEDULED", label: "Scheduled", icon: CalendarDays },
  { id: "ARCHIVE", label: "Archive", icon: Archive },
];

export default function Sidebar({
  user,
  currentFilter,
  counts,
  onSelectFilter,
  onReconnectGoogle,
  onSignOut,
  signOutError,
}: SidebarProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const initials = (user.name || user.email || "U")
    .split(/[\s@]/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="relative z-30 h-full w-[88px] shrink-0">
      <aside
        onMouseEnter={() => {
          if (window.matchMedia("(min-width: 768px)").matches) setIsExpanded(true);
        }}
        onMouseLeave={() => setIsExpanded(false)}
        className={`absolute inset-y-0 left-0 flex h-full w-[88px] flex-col items-center overflow-hidden border-r border-white/[0.07] bg-[#090a10] py-4 transition-[width,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isExpanded ? "md:w-60 md:shadow-[12px_0_32px_rgba(0,0,0,0.38)]" : ""
        }`}
      >
        <div
          className={`flex min-h-10 w-full items-center justify-center gap-3 overflow-hidden px-2 ${
            isExpanded ? "md:justify-start md:px-5" : ""
          }`}
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-600">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          <span
            className={`overflow-hidden whitespace-nowrap text-sm font-semibold tracking-tight text-white transition-[max-width,opacity] duration-200 ${
              isExpanded ? "max-w-40 opacity-100" : "max-w-0 opacity-0"
            }`}
          >
            Inbound AI
          </span>
        </div>

        <nav
          aria-label="Email folders"
          className="mt-5 flex w-full flex-1 flex-col items-center gap-2 px-2"
        >
          <div
            className={`mb-1 h-px w-8 bg-white/[0.07] transition-[width] md:transition-[width,margin] ${
              isExpanded ? "md:w-[calc(100%-1.25rem)]" : ""
            }`}
          />
          {navItems.map(({ id, label, icon: Icon }) => {
            const selected = currentFilter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectFilter(id)}
                aria-current={selected ? "page" : undefined}
                title={label}
                className={`relative mx-auto flex h-11 w-11 shrink-0 items-center justify-center gap-3 overflow-hidden rounded-xl px-0 transition-colors md:transition-[width,background-color,color] ${
                  isExpanded ? "md:h-11 md:w-full md:justify-start md:px-3" : ""
                } ${
                  selected
                    ? "bg-violet-500/[0.12] text-violet-200 before:absolute before:inset-y-2 before:left-1.5 before:w-0.5 before:rounded-full before:bg-violet-400"
                    : "text-slate-400 hover:bg-white/[0.045] hover:text-slate-100"
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" strokeWidth={1.8} />
                <span
                  className={`overflow-hidden whitespace-nowrap text-left text-[13px] font-medium transition-[max-width,opacity] duration-200 ${
                    isExpanded ? "max-w-36 flex-1 opacity-100" : "max-w-0 opacity-0"
                  }`}
                >
                  {label}
                </span>
                <span
                  className={`min-w-0 overflow-hidden whitespace-nowrap text-right text-[11px] tabular-nums text-slate-500 transition-[max-width,opacity] duration-200 ${
                    isExpanded ? "max-w-12 opacity-100" : "max-w-0 opacity-0"
                  }`}
                >
                  {counts[id] > 0 ? counts[id] : ""}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="mt-auto flex w-full flex-col items-center gap-3 px-2 pb-4">
          {signOutError && (
            <p
              role="alert"
              className={`w-full overflow-hidden whitespace-nowrap px-2 text-center text-[11px] text-rose-300 transition-[max-height,opacity] duration-200 ${
                isExpanded ? "max-h-12 opacity-100" : "max-h-0 opacity-0"
              }`}
            >
              {signOutError}
            </p>
          )}
          <div
            className={`flex w-full items-center justify-center gap-3 ${
              isExpanded ? "md:justify-start md:px-2" : ""
            }`}
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-violet-400/20 bg-violet-500/10 text-[11px] font-semibold text-violet-200">
              {initials}
            </div>
            <div
              className={`hidden min-w-0 overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-200 md:block ${
                isExpanded ? "max-w-32 flex-1 opacity-100" : "max-w-0 opacity-0"
              }`}
            >
              <p className="overflow-hidden whitespace-nowrap text-ellipsis text-xs font-medium text-slate-200">
                {user.name || "Account"}
              </p>
              <p className="overflow-hidden whitespace-nowrap text-ellipsis text-[10px] text-slate-500">
                {user.email}
              </p>
            </div>
          </div>
          <div
            className={`flex flex-col items-center gap-2 ${
              isExpanded ? "md:flex-row md:gap-3" : ""
            }`}
          >
            <button
              type="button"
              onClick={onReconnectGoogle}
              aria-label="Reconnect Google"
              title="Reconnect Google"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-white/5 hover:text-violet-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
            >
              <RefreshCw className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-white/5 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              <LogOut className="h-5 w-5" />
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
