'use client'

import React from 'react'
import { EmailThread } from '@/Types/email'
import { CalendarDays, FileText, Sparkles, X, Mail, Tag, Flag, WandSparkles } from 'lucide-react'

interface RightPaneProps {
  setAiSidebarOpen: React.Dispatch<React.SetStateAction<boolean>>
  activeThread: EmailThread | null
}

export default function RightPane({ setAiSidebarOpen, activeThread }: RightPaneProps) {
  return (
    <div className="flex h-full w-[min(380px,100vw)] flex-col overflow-y-auto border-l border-white/10 bg-[#0d0e15] shadow-2xl">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-md border border-violet-500/30 bg-violet-600/30 text-violet-400">
            <Sparkles size={14} />
          </div>
          <span className="text-sm font-semibold tracking-tight text-white">
            AI Assistant Insights
          </span>
        </div>
        <button
          onClick={() => setAiSidebarOpen(false)}
          aria-label="Close AI insights"
          className="rounded-lg p-1.5 text-gray-400 transition hover:bg-white/5 hover:text-white"
        >
          <X size={16} />
        </button>
      </div>

      {!activeThread ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-xs text-gray-500">
          <Sparkles size={24} className="opacity-30" />
          <span>Select an email thread to inspect its triage details.</span>
        </div>
      ) : (
        <div className="flex-1 space-y-5 p-5">
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <div className="mb-4 flex items-center gap-2 text-violet-300">
              <Mail size={15} />
              <span className="text-xs font-semibold uppercase tracking-wider">Email triage</span>
            </div>
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <Tag size={14} className="mt-0.5 shrink-0 text-gray-500" />
                <div>
                  <span className="block text-[10px] uppercase tracking-wider text-gray-500">
                    Category
                  </span>
                  <span className="text-xs font-medium text-gray-200">
                    {activeThread.category || 'Uncategorized'}
                  </span>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Flag size={14} className="mt-0.5 shrink-0 text-gray-500" />
                <div>
                  <span className="block text-[10px] uppercase tracking-wider text-gray-500">
                    Priority
                  </span>
                  <span className="text-xs font-medium text-gray-200">
                    {activeThread.priority || 'Normal'}
                  </span>
                </div>
              </div>
              {activeThread.is_archived !== undefined && (
                <div className="flex items-start justify-between border-t border-white/5 pt-3 text-xs">
                  <span className="text-gray-400">Archived</span>
                  <span className="text-gray-200">{activeThread.is_archived ? 'Yes' : 'No'}</span>
                </div>
              )}
            </div>
          </div>

          {activeThread.reply_outline && activeThread.reply_outline.length > 0 ? (
            <section className="rounded-xl border border-white/[0.09] bg-[#11131a] p-4 shadow-sm shadow-black/10">
              <div className="mb-3 flex items-center gap-2 text-violet-300">
                <FileText size={15} />
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em]">Reply outline</h3>
              </div>
              <ol className="space-y-2">
                {activeThread.reply_outline.map((item, index) => (
                  <li key={`${index}-${item}`} className="flex gap-3 text-xs leading-relaxed text-slate-300">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-violet-400/15 bg-violet-400/[0.07] text-[10px] font-semibold text-violet-200">
                      {index + 1}
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          {activeThread.suggested_reply ? (
            <section className="rounded-xl border border-violet-400/15 bg-violet-500/[0.045] p-4">
              <div className="mb-3 flex items-center gap-2 text-violet-200">
                <WandSparkles size={15} />
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em]">Suggested reply</h3>
              </div>
              <p className="text-xs leading-6 text-slate-300">{activeThread.suggested_reply}</p>
            </section>
          ) : null}

          {activeThread.calendar_event ? (
            <section className="rounded-xl border border-white/[0.09] bg-white/[0.02] p-4">
              <div className="mb-3 flex items-center gap-2 text-sky-300">
                <CalendarDays size={15} />
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em]">Calendar draft</h3>
              </div>
              <p className="text-xs font-semibold text-slate-200">{activeThread.calendar_event.title}</p>
              <p className="mt-1 text-[11px] text-slate-500">
                {activeThread.calendar_event.start_time} - {activeThread.calendar_event.end_time}
              </p>
              <span className="mt-3 inline-flex rounded-full border border-sky-400/15 bg-sky-400/[0.06] px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-sky-200">
                {activeThread.calendar_event.status}
              </span>
            </section>
          ) : null}
          <p className="text-xs leading-relaxed text-gray-500">
            Email sync stores message metadata for fast browsing. Draft replies and meeting
            proposals are created only when you request them.
          </p>
        </div>
      )}
    </div>
  )
}
