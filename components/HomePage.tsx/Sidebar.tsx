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
    <div className="relative z-30 h-full w-16 shrink-0">
    <aside
      onMouseEnter={() => {
        if (window.matchMedia("(min-width: 768px)").matches) setIsExpanded(true);
      }}
      onMouseLeave={() => setIsExpanded(false)}
      className={`absolute inset-y-0 left-0 flex h-full w-16 flex-col overflow-hidden border-r border-white/[0.07] bg-[#090a10] transition-[width,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isExpanded ? "md:w-60 md:shadow-[12px_0_32px_rgba(0,0,0,0.38)]" : ""
      }`}
    >
      <div
        className={`flex min-h-16 items-center gap-3 overflow-hidden border-b border-white/[0.07] px-3 ${
          isExpanded ? "justify-start md:px-5" : "justify-center"
        }`}
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-600">
          <Sparkles className="h-4 w-4 text-white" />
        </div>
        <span
          className={`overflow-hidden whitespace-nowrap text-sm font-semibold tracking-tight text-white transition-[max-width,opacity] duration-200 ${
            isExpanded ? "max-w-40 opacity-100" : "max-w-0 opacity-0"
          }`}
        >
          Inbound AI
        </span>
      </div>

      <nav aria-label="Email folders" className="mt-5 flex-1 space-y-2 px-2">
        {navItems.map(({ id, label, icon: Icon }) => {
          const selected = currentFilter === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectFilter(id)}
              aria-current={selected ? "page" : undefined}
              title={label}
              className={`relative flex h-11 w-full items-center gap-3 overflow-hidden rounded-lg px-2 transition-colors ${
                isExpanded ? "justify-start md:px-3" : "justify-center"
              } ${
                selected
                  ? "bg-violet-500/[0.12] text-violet-200 before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-violet-400"
                  : "text-slate-400 hover:bg-white/[0.045] hover:text-slate-100"
              }`}
            >
              <Icon className="h-[17px] w-[17px] shrink-0" strokeWidth={1.8} />
              <span
                className={`overflow-hidden whitespace-nowrap text-left text-[13px] font-medium transition-[max-width,opacity] duration-200 ${
                  isExpanded
                    ? "max-w-36 flex-1 opacity-100"
                    : "max-w-0 opacity-0"
                }`}
              >
                {label}
              </span>
              <span
                className={`min-w-0 overflow-hidden whitespace-nowrap text-right text-[11px] tabular-nums text-slate-500 transition-[max-width,opacity] duration-200 ${
                  isExpanded
                    ? "max-w-12 opacity-100"
                    : "max-w-0 opacity-0"
                }`}
              >
                {counts[id] > 0 ? counts[id] : ""}
              </span>
            </button>
          );
        })}
      </nav>

      <div className="overflow-hidden border-t border-white/[0.07] p-2">
        {signOutError && (
          <p
            role="alert"
            className={`mb-2 overflow-hidden whitespace-nowrap px-2 text-[11px] text-rose-300 transition-[max-height,opacity] duration-200 ${
              isExpanded ? "max-h-12 opacity-100" : "max-h-0 opacity-0"
            }`}
          >
            {signOutError}
          </p>
        )}
        <div
          className={`flex flex-col items-center gap-2 overflow-hidden rounded-xl px-0 py-1 ${
            isExpanded
              ? "md:h-12 md:flex-row md:gap-3 md:px-2 md:py-0"
              : "md:h-auto md:flex-col md:gap-2 md:py-1"
          }`}
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-violet-400/20 bg-violet-500/10 text-[11px] font-semibold text-violet-200">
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
          <div
            className={`flex items-center justify-center ${
              isExpanded ? "ml-auto gap-1" : "gap-0"
            }`}
          >
            <button
              type="button"
              onClick={onReconnectGoogle}
              aria-label="Reconnect Google"
              title="Reconnect Google"
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-white/5 hover:text-violet-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
                isExpanded ? "md:h-8 md:w-8" : ""
              }`}
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              title="Sign out"
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-white/5 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 ${
                isExpanded ? "md:h-8 md:w-8" : ""
              }`}
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </aside>
    </div>
  );
}
