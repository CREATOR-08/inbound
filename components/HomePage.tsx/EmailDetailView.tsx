"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Archive,
  ArrowLeft,
  CalendarDays,
  Check,
  Copy,
  Info,
  LoaderCircle,
  Mail,
  Send,
  Trash2,
  X,
} from "lucide-react";
import type {
  EmailThread,
  ExtractedCalendarEventItem,
  ReplyDraft,
} from "@/Types/email";
import { sanitizeEmailHtml } from "@/lib/email-html";

type CalendarEventListItem = ExtractedCalendarEventItem & {
  timezone?: string | null;
  start_time?: string;
  end_time?: string;
};

interface EmailDetailViewProps {
  thread: EmailThread;
  isRead: boolean;
  isLoadingBody: boolean;
  bodyError: string;
  onRetryBody: () => void;
  onBack: () => void;
  onArchive: () => void;
  onMarkRead: () => void;
  onDelete: () => void;
  onSchedule: (thread: EmailThread) => void;
  isScheduling: boolean;
  isScheduled: boolean;
  replyDraft: ReplyDraft | null;
  isDraftingReply: boolean;
  isSendingReply: boolean;
  onOpenReply: (thread: EmailThread) => void;
  onDraftReply: (thread: EmailThread) => void;
  onReplyDraftChange: (replyText: string) => void;
  onCloseReply: () => void;
  onCopyReply: () => void;
  onSendReply: () => void;
  onReplyPriorityChange: (priority: "URGENT" | "MED" | "LOW" | null) => void;
  onReplyActionChange: (actionType: "reply" | "forward") => void;
  onReplyRecipientChange: (recipientEmail: string) => void;
  calendarEvents: CalendarEventListItem[] | null;
  schedulingEventKeys: Set<string>;
  scheduledEventKeys: Set<string>;
  onScheduleCalendarEvent: (item: CalendarEventListItem) => void;
}

const displayDate = (value?: string | null) => {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleString([], {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
};

const getSenderDetails = (sender: string) => {
  const markdownAddress = sender.match(/^(.*?)\s*\[([^\]]+)\]\(mailto:[^)]+\)\s*$/i);
  if (markdownAddress) {
    return { name: markdownAddress[1].trim(), email: markdownAddress[2].trim() };
  }
  const address = sender.match(/^(.*?)\s*<([^<>]+)>\s*$/);
  if (address) return { name: address[1].trim(), email: address[2].trim() };
  return { name: sender.trim(), email: "" };
};

const getInitials = (value: string) =>
  value
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("") || "?";

function RemoteImagesInfo() {
  const [open, setOpen] = useState(false);
  const [renderTooltip, setRenderTooltip] = useState(false);
  const [positioned, setPositioned] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 12, above: false });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unmountTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTooltip = useCallback(() => {
    setOpen(false);
    setPositioned(false);
    if (unmountTimerRef.current) clearTimeout(unmountTimerRef.current);
    unmountTimerRef.current = setTimeout(() => setRenderTooltip(false), 160);
  }, []);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      if (unmountTimerRef.current) clearTimeout(unmountTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const trigger = triggerRef.current;
      const tooltip = tooltipRef.current;
      if (!trigger || !tooltip) return;

      const triggerRect = trigger.getBoundingClientRect();
      const tooltipRect = tooltip.getBoundingClientRect();
      const left = Math.min(
        Math.max(12, triggerRect.left),
        window.innerWidth - tooltipRect.width - 12,
      );
      const below = triggerRect.bottom + 8;
      const above = triggerRect.top - tooltipRect.height - 8;
      const placeAbove =
        below + tooltipRect.height > window.innerHeight - 12 &&
        above >= 12;
      const top = placeAbove
        ? above
        : Math.min(below, window.innerHeight - tooltipRect.height - 12);

      setPosition({ top, left, above: placeAbove });
      setPositioned(true);
    };

    const animationFrame = window.requestAnimationFrame(updatePosition);
    const handleOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        !triggerRef.current?.contains(target) &&
        !tooltipRef.current?.contains(target)
      ) {
        closeTooltip();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeTooltip();
    };

    document.addEventListener("pointerdown", handleOutsidePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.cancelAnimationFrame(animationFrame);
      document.removeEventListener("pointerdown", handleOutsidePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [closeTooltip, open]);

  const cancelScheduledClose = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const closeAfterPointerLeaves = () => {
    cancelScheduledClose();
    closeTimerRef.current = setTimeout(closeTooltip, 160);
  };

  const openTooltip = () => {
    cancelScheduledClose();
    if (unmountTimerRef.current) {
      clearTimeout(unmountTimerRef.current);
      unmountTimerRef.current = null;
    }
    setRenderTooltip(true);
    setPositioned(false);
    setOpen(true);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label="Why are remote images handled this way?"
        aria-expanded={open}
        aria-describedby={open ? "remote-images-info-tooltip" : undefined}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") openTooltip();
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") closeAfterPointerLeaves();
        }}
        onFocus={openTooltip}
        onBlur={closeTooltip}
        onClick={openTooltip}
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
      >
        <Info aria-hidden="true" className="h-3.5 w-3.5" />
      </button>
      {renderTooltip
        ? createPortal(
            <div
              ref={tooltipRef}
              id="remote-images-info-tooltip"
              role="tooltip"
              aria-hidden={!open}
              onPointerEnter={cancelScheduledClose}
              onPointerLeave={closeAfterPointerLeaves}
              style={{ top: position.top, left: position.left }}
              className={`fixed z-[100] w-[min(18rem,calc(100vw-1.5rem))] rounded-xl border border-white/10 bg-[#171821] p-3.5 text-left shadow-xl shadow-black/40 transition duration-150 ease-out motion-reduce:transition-none ${
                open && positioned
                  ? "translate-y-0 scale-100 opacity-100"
                  : "pointer-events-none translate-y-1 scale-[0.98] opacity-0"
              }`}
            >
              <span
                className={`absolute left-3 h-2 w-2 rotate-45 border-white/10 bg-[#171821] ${
                  position.above
                    ? "-bottom-1 border-b border-r"
                    : "-top-1 border-l border-t"
                }`}
              />
              <p className="relative text-xs font-semibold text-slate-100">
                Why are remote images handled this way?
              </p>
              <p className="relative mt-1.5 text-xs leading-relaxed text-slate-300">
                Some emails contain tracking pixels or externally hosted images.
                Loading them can reveal your IP address, approximate location,
                and when you opened an email.
              </p>
              <p className="relative mt-2 text-xs leading-relaxed text-slate-300">
                Inbound gives you control over when external images are loaded to
                help protect your privacy.
              </p>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

export default function EmailDetailView({
  thread,
  isRead,
  isLoadingBody,
  bodyError,
  onRetryBody,
  onBack,
  onArchive,
  onMarkRead,
  onDelete,
  onSchedule,
  isScheduling,
  isScheduled,
  replyDraft,
  isDraftingReply,
  isSendingReply,
  onOpenReply,
  onDraftReply,
  onReplyDraftChange,
  onCloseReply,
  onCopyReply,
  onSendReply,
  onReplyPriorityChange,
  onReplyActionChange,
  onReplyRecipientChange,
  calendarEvents,
  schedulingEventKeys,
  scheduledEventKeys,
  onScheduleCalendarEvent,
}: EmailDetailViewProps) {
  const [sanitizedHtml, setSanitizedHtml] = useState<{
    emailId: string;
    html: string;
    remoteImageCount: number;
  } | null>(null);
  const [remoteImagesEnabledForId, setRemoteImagesEnabledForId] = useState<string | null>(null);
  const [replyOpenForId, setReplyOpenForId] = useState<string | null>(null);
  const [dismissedCalendarEvents, setDismissedCalendarEvents] = useState<{
    threadId: string;
    events: CalendarEventListItem[];
  } | null>(null);
  const currentSanitizedHtml = sanitizedHtml?.emailId === thread.id ? sanitizedHtml : null;
  const safeHtml = currentSanitizedHtml?.html || "";
  const remoteImagesEnabled = remoteImagesEnabledForId === thread.id;
  const showReply =
    replyOpenForId === thread.id || replyDraft?.email_id === thread.id;
  const activeReply = replyDraft?.email_id === thread.id ? replyDraft : null;
  const sender = getSenderDetails(thread.sender || "");
  const senderLabel = sender.name || sender.email || "Unknown sender";
  const bodyText = thread.body?.trim() || "";
  const categoryLabel = thread.category?.replaceAll("_", " ");
  const priorityLabel = thread.priority?.replaceAll("_", " ");
  const highPriority = ["HIGH", "URGENT"].includes(thread.priority?.toUpperCase() || "");
  const showCalendarEvents =
    calendarEvents !== null &&
    calendarEvents.length >= 2 &&
    !(
      dismissedCalendarEvents?.threadId === thread.id &&
      dismissedCalendarEvents.events === calendarEvents
    );

  const resizeEmailFrame = (frame: HTMLIFrameElement) => {
    const frameDocument = frame.contentDocument;
    if (!frameDocument) return;
    const contentHeight = Math.max(
      frameDocument.documentElement.scrollHeight,
      frameDocument.body.scrollHeight,
    );
    frame.style.height = `${contentHeight}px`;
  };

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const result = thread.body_html
        ? sanitizeEmailHtml(thread.body_html, remoteImagesEnabled)
        : { html: "", remoteImageCount: 0 };
      setSanitizedHtml({
        emailId: thread.id,
        ...result,
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [remoteImagesEnabled, thread.body_html, thread.id]);

  const handleEmailFrameLoad = (frame: HTMLIFrameElement) => {
    const frameDocument = frame.contentDocument;
    if (!frameDocument) return;
    frameDocument.querySelectorAll("img").forEach((image) => {
      image.addEventListener(
        "load",
        () => resizeEmailFrame(frame),
        { once: true },
      );
      image.addEventListener(
        "error",
        () => {
          const fallback = frameDocument.createElement("span");
          fallback.className = "email-image-fallback";
          fallback.textContent = image.getAttribute("alt")?.trim() || "Image unavailable";
          image.replaceWith(fallback);
          resizeEmailFrame(frame);
        },
        { once: true },
      );
      if (image.complete && image.naturalWidth === 0) {
        const fallback = frameDocument.createElement("span");
        fallback.className = "email-image-fallback";
        fallback.textContent = image.getAttribute("alt")?.trim() || "Image unavailable";
        image.replaceWith(fallback);
      }
    });
    resizeEmailFrame(frame);
  };

  const handleReply = () => {
    onOpenReply(thread);
    setReplyOpenForId(thread.id);
  };

  return (
    <article className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-[#0b0c12]">
      <header className="sticky top-0 z-20 flex min-h-16 flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-[#0d0e14]/95 px-3 py-3 backdrop-blur sm:px-6">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-400 transition-colors hover:bg-white/[0.05] hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to inbox</span>
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1">
          <button
            type="button"
            onClick={onArchive}
            title="Archive"
            aria-label="Archive email"
            className="rounded-lg p-2.5 text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <Archive className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onMarkRead}
            title={isRead ? "Mark as unread" : "Mark as read"}
            aria-label={isRead ? "Mark as unread" : "Mark as read"}
            className="rounded-lg p-2.5 text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <Mail className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            title="Delete"
            aria-label="Delete email"
            className="rounded-lg p-2.5 text-slate-400 transition-colors hover:bg-rose-500/10 hover:text-rose-300"
          >
            <Trash2 className="h-4 w-4" />
          </button>
          <span className="mx-1 h-6 w-px bg-white/[0.08]" />
          {isScheduled ? (
            <span className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/15 bg-emerald-400/[0.07] px-3 py-2 text-xs font-medium text-emerald-300">
              <Check className="h-4 w-4" />
              Scheduled
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onSchedule(thread)}
              disabled={isScheduling}
              title="Schedule meeting"
              className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-500 disabled:cursor-wait disabled:opacity-60"
            >
              {isScheduling ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <CalendarDays className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">{isScheduling ? "Extracting…" : "Schedule meeting"}</span>
              <span className="sm:hidden">{isScheduling ? "…" : "Schedule"}</span>
            </button>
          )}
        </div>
      </header>

      {showCalendarEvents && calendarEvents ? (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="calendar-events-title"
            className="flex max-h-[min(85%,48rem)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#101117] shadow-2xl shadow-black/50"
          >
            <header className="flex items-start justify-between gap-4 border-b border-white/[0.07] px-5 py-4">
              <div>
                <h2 id="calendar-events-title" className="text-base font-semibold text-white">
                  Calendar events
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Review the events extracted from this email.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDismissedCalendarEvents({ threadId: thread.id, events: calendarEvents })
                }
                aria-label="Close calendar events"
                className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </header>
            <div className="inbox-scrollbar space-y-2 overflow-y-auto p-4 sm:p-5">
              {calendarEvents.map((item) => {
                const key = `${item.date}|${item.time}|${item.topic}`;
                const isLoading = schedulingEventKeys.has(key);
                const isScheduled = scheduledEventKeys.has(key);
                return (
                  <div
                    key={key}
                    className={`rounded-xl border px-4 py-3 ${
                      item.has_conflict
                        ? "border-red-500/70 bg-red-500/[0.08]"
                        : "border-white/[0.09] bg-white/[0.02]"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="grid min-w-0 flex-1 grid-cols-1 gap-1 text-sm sm:grid-cols-[1fr_1fr_2fr] sm:gap-4">
                        <span className={item.has_conflict ? "text-red-200" : "text-slate-300"}>
                          <span className="block text-[10px] uppercase tracking-wide text-slate-500">Date</span>
                          {item.date}
                        </span>
                        <span className={item.has_conflict ? "text-red-200" : "text-slate-300"}>
                          <span className="block text-[10px] uppercase tracking-wide text-slate-500">Time</span>
                          {item.time}{item.timezone ? ` ${item.timezone}` : ""}
                        </span>
                        <span className={item.has_conflict ? "text-red-200" : "text-slate-300"}>
                          <span className="block text-[10px] uppercase tracking-wide text-slate-500">Topic</span>
                          {item.topic}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onScheduleCalendarEvent({ ...item })}
                        disabled={isLoading || isScheduled}
                        aria-label={`Schedule ${item.topic}`}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-violet-400/20 bg-violet-500/[0.08] text-lg text-violet-200 transition hover:bg-violet-500/[0.16] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {isLoading ? (
                          <LoaderCircle className="h-4 w-4 animate-spin" />
                        ) : isScheduled ? (
                          <Check className="h-4 w-4" />
                        ) : (
                          "→"
                        )}
                      </button>
                    </div>
                    {item.has_conflict ? (
                      <p className="mt-2 text-xs font-medium text-red-300">
                        This event is colliding with some other, please check the calendar for scheduling.
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      ) : null}

      <div className="inbox-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
        <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-8 sm:py-9">
          <section className="mb-7 border-b border-white/[0.07] pb-7">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${
                highPriority
                  ? "border-rose-400/25 bg-rose-400/[0.08] text-rose-300"
                  : "border-white/[0.09] bg-white/[0.035] text-slate-400"
              }`}>
                {priorityLabel ? `${priorityLabel} priority` : "Priority unavailable"}
              </span>
              <span className="rounded-full border border-white/[0.09] bg-white/[0.035] px-2.5 py-1 text-[10px] font-medium uppercase tracking-wide text-slate-300">
                {categoryLabel || "Uncategorized"}
              </span>
            </div>

            <h1 className="break-words text-2xl font-semibold leading-tight tracking-[-0.025em] text-slate-50 sm:text-[30px]">
              {thread.subject || "(no subject)"}
            </h1>

            <div className="mt-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
              <div className="flex min-w-0 items-center gap-3">
                <div
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-violet-300/15 bg-violet-400/[0.08] text-xs font-semibold text-violet-200"
                >
                  {getInitials(sender.name || sender.email || thread.sender || "")}
                </div>
                <div className="min-w-0">
                  <p className="break-words text-[13px] font-semibold text-slate-100">{senderLabel}</p>
                  {sender.email && <p className="mt-0.5 break-all text-xs text-slate-500">{sender.email}</p>}
                </div>
              </div>
              <time
                dateTime={thread.received_at || thread.date || undefined}
                className="pt-1 text-xs text-slate-400"
              >
                {displayDate(thread.received_at || thread.date)}
              </time>
            </div>

            <details className="mt-4 text-xs text-slate-400">
              <summary className="w-fit cursor-pointer select-none rounded-md py-1 text-slate-500 outline-none transition hover:text-slate-300 focus-visible:ring-2 focus-visible:ring-violet-400">
                Message details
              </summary>
              <dl className="mt-3 grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 sm:max-w-2xl">
                <dt className="text-slate-500">From</dt>
                <dd className="break-all text-slate-300">{thread.sender || "Sender unavailable"}</dd>
                <dt className="text-slate-500">To</dt>
                <dd className="break-all text-slate-300">{thread.recipient || thread.to || "Recipient unavailable"}</dd>
                <dt className="text-slate-500">Date</dt>
                <dd className="text-slate-300">{displayDate(thread.received_at || thread.date)}</dd>
              </dl>
            </details>
          </section>

          <section aria-label="Email message" className="min-w-0">
            {isLoadingBody ? (
              <div role="status" aria-label="Loading email message" className="space-y-4 py-4">
                <div className="h-3 w-4/5 animate-pulse rounded bg-white/[0.07]" />
                <div className="h-3 w-full animate-pulse rounded bg-white/[0.06]" />
                <div className="h-3 w-11/12 animate-pulse rounded bg-white/[0.06]" />
                <div className="h-3 w-3/5 animate-pulse rounded bg-white/[0.05]" />
                <div className="pt-4">
                  <div className="h-3 w-full animate-pulse rounded bg-white/[0.05]" />
                  <div className="mt-3 h-3 w-5/6 animate-pulse rounded bg-white/[0.05]" />
                </div>
                <span className="sr-only">Loading email message</span>
              </div>
            ) : bodyError ? (
              <div role="alert" className="rounded-xl border border-rose-500/20 bg-rose-500/[0.06] p-4">
                <p className="text-sm text-rose-200">{bodyError}</p>
                <button
                  type="button"
                  onClick={onRetryBody}
                  className="mt-3 text-xs font-semibold text-rose-200 underline underline-offset-4"
                >
                  Try again
                </button>
              </div>
            ) : safeHtml ? (
              <>
                {currentSanitizedHtml?.remoteImageCount ? (
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-xs text-slate-400">
                    <span className="inline-flex min-w-0 items-center gap-1">
                      {remoteImagesEnabled
                        ? "Remote images are enabled for this email."
                        : "Remote images are blocked to protect your privacy."}
                      <RemoteImagesInfo />
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setRemoteImagesEnabledForId(
                          remoteImagesEnabled ? null : thread.id,
                        )
                      }
                      className="rounded-md px-2 py-1 font-medium text-violet-300 transition hover:bg-violet-400/10 hover:text-violet-200"
                    >
                      {remoteImagesEnabled
                        ? "Hide remote images"
                        : `Load ${currentSanitizedHtml.remoteImageCount} remote image${currentSanitizedHtml.remoteImageCount === 1 ? "" : "s"}`}
                    </button>
                  </div>
                ) : null}
                <iframe
                  title="Email message"
                  sandbox="allow-same-origin allow-popups"
                  referrerPolicy="no-referrer"
                  onLoad={(event) => handleEmailFrameLoad(event.currentTarget)}
                  srcDoc={`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https:; style-src 'unsafe-inline'; font-src 'none'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"><style>*{box-sizing:border-box;max-width:100%}html,body{width:100%;min-height:100%;margin:0}body{padding:24px clamp(16px,4vw,40px);font:15px/1.75 ui-sans-serif,system-ui,sans-serif;color:#1f2937;background:#f8fafc;overflow-wrap:anywhere;word-break:normal}a{color:#4f46e5;text-decoration:underline;text-underline-offset:2px;overflow-wrap:anywhere}img{display:inline-block;max-width:100%;height:auto;object-fit:contain}table{display:block;width:100%;overflow-x:auto;border-collapse:collapse}pre{max-width:100%;white-space:pre-wrap;overflow-wrap:anywhere}blockquote{margin-left:0;padding-left:16px;border-left:3px solid #cbd5e1;color:#475569}.email-image-fallback{display:inline-block;max-width:100%;padding:8px 12px;border:1px dashed #94a3b8;border-radius:8px;background:#f1f5f9;color:#64748b;font:13px/1.5 ui-sans-serif,system-ui,sans-serif;overflow-wrap:anywhere}</style></head><body>${safeHtml}</body></html>`}
                  className="block w-full border-0 bg-slate-50"
                  style={{ height: "1px" }}
                />
              </>
            ) : (
              bodyText ? (
                <div className="rounded-xl border border-white/[0.07] bg-[#101117] px-5 py-6 text-sm leading-7 text-slate-200 sm:px-8">
                  <pre className="whitespace-pre-wrap break-words font-sans">{bodyText}</pre>
                </div>
              ) : (
                <p className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-5 py-8 text-center text-sm text-slate-500">
                  This email has no displayable body.
                </p>
              )
            )}
          </section>

          {thread.replies && thread.replies.length > 0 ? (
            <section aria-label="Sent conversation" className="mt-7 space-y-3 border-t border-white/[0.07] pt-6">
              {thread.replies
                .slice()
                .sort((a, b) => new Date(a.sent_at).getTime() - new Date(b.sent_at).getTime())
                .map((reply) => {
                  const forwarded = reply.status === "forwarded";
                  return (
                    <article
                      key={reply.id || reply.reply_id}
                      className="ml-auto max-w-[92%] rounded-2xl border border-violet-400/15 bg-violet-500/[0.055] px-4 py-4 shadow-sm shadow-violet-950/10 sm:max-w-[85%]"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-violet-100">
                            {forwarded ? "Forwarded" : "You"}
                          </p>
                          <p className="mt-0.5 break-all text-xs text-slate-500">
                            To: {reply.recipient_email}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full border border-violet-300/15 bg-violet-300/[0.07] px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-violet-200">
                            {forwarded ? "Forwarded" : "Sent"}
                          </span>
                          <time dateTime={reply.sent_at} className="text-[11px] text-slate-500">
                            {displayDate(reply.sent_at)}
                          </time>
                        </div>
                      </div>
                      {reply.subject ? (
                        <p className="mt-3 break-words text-xs font-medium text-slate-300">{reply.subject}</p>
                      ) : null}
                      <pre className="mt-3 whitespace-pre-wrap break-words font-sans text-sm leading-7 text-slate-200">
                        {reply.body}
                      </pre>
                    </article>
                  );
                })}
            </section>
          ) : null}

          <div className="mt-8 border-t border-white/[0.07] pt-6">
            {!showReply ? (
              <button
                type="button"
                onClick={handleReply}
                className="inline-flex items-center gap-2 rounded-xl border border-white/[0.09] bg-white/[0.025] px-4 py-3 text-sm font-medium text-slate-300 transition-colors hover:border-violet-400/25 hover:bg-violet-500/[0.04] hover:text-white"
              >
                <Mail className="h-4 w-4" />
                Reply to {thread.sender}
              </button>
            ) : (
              <section className="overflow-hidden rounded-2xl border border-white/[0.09] bg-[#101117] shadow-xl shadow-black/10">
                <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Message action"
                      value={activeReply?.action_type || "reply"}
                      onChange={(event) =>
                        onReplyActionChange(event.target.value as "reply" | "forward")
                      }
                      className="rounded-lg border border-white/[0.09] bg-[#171821] px-2.5 py-1.5 text-xs font-medium text-slate-300 outline-none"
                    >
                      <option value="reply">Reply</option>
                      <option value="forward">Forward</option>
                    </select>
                    {activeReply?.action_type === "forward" ? (
                      <input
                        aria-label="Forward recipient"
                        type="email"
                        value={activeReply.recipient_email || ""}
                        onChange={(event) => onReplyRecipientChange(event.target.value)}
                        placeholder="recipient@example.com"
                        className="min-w-0 rounded-lg border border-white/[0.09] bg-[#171821] px-2.5 py-1.5 text-xs text-slate-200 outline-none placeholder:text-slate-600 focus:border-violet-400/40"
                      />
                    ) : (
                      <span className="text-xs text-slate-500">{thread.sender}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => { onCloseReply(); setReplyOpenForId(null); }}
                    disabled={isSendingReply}
                    aria-label="Discard reply"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-white/5 hover:text-white disabled:opacity-50"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <textarea
                  aria-label="Reply message"
                  rows={7}
                  value={activeReply?.reply_text || ""}
                  onChange={(event) => onReplyDraftChange(event.target.value)}
                  placeholder="Write your reply…"
                  className="w-full resize-y bg-transparent px-4 py-4 text-sm leading-relaxed text-slate-200 outline-none placeholder:text-slate-600"
                />
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] px-4 py-3">
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Reply priority"
                      value={activeReply?.priority || ""}
                      onChange={(event) =>
                        onReplyPriorityChange(
                          event.target.value
                            ? (event.target.value as "URGENT" | "MED" | "LOW")
                            : null,
                        )
                      }
                      className="rounded-lg border border-white/[0.09] bg-[#171821] px-2.5 py-2 text-xs text-slate-300 outline-none"
                    >
                      <option value="">None</option>
                      <option value="URGENT">Urgent</option>
                      <option value="MED">Med</option>
                      <option value="LOW">Low</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => onDraftReply(thread)}
                      disabled={isDraftingReply}
                      className="rounded-lg border border-violet-400/20 bg-violet-400/[0.07] px-3 py-2 text-xs font-semibold text-violet-200 transition-colors hover:bg-violet-400/[0.12] disabled:opacity-50"
                    >
                      {isDraftingReply ? "Drafting…" : "Draft with AI"}
                    </button>
                    <button
                      type="button"
                      onClick={onCopyReply}
                      disabled={!activeReply?.reply_text}
                      aria-label="Copy reply"
                      className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-white/5 hover:text-white disabled:opacity-40"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={onSendReply}
                    disabled={
                      isSendingReply ||
                      !activeReply?.reply_text.trim() ||
                      (activeReply.action_type === "forward" &&
                        !activeReply.recipient_email?.trim())
                    }
                    className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isSendingReply ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    {isSendingReply
                      ? "Sending…"
                      : activeReply?.action_type === "forward"
                        ? "Forward"
                        : "Send"}
                  </button>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
