"use client";

import { useCallback, useState } from "react";
import {
  draftReply as requestReplyDraft,
  extractSchedule,
  scheduleExtractedCalendarEvent,
  sendReply,
  updateEmailReadStatus,
} from "@/lib/api";
import {
  isDraftStreamEvent,
  isScheduleExtractionResponse,
} from "@/lib/email-utils";
import type {
  CalendarEventConfirmationPayload,
  CalendarEventConfirmationResponse,
  ExtractedCalendarEventItem,
  EmailThread,
  ReplyDraft,
  ScheduleProposal,
} from "@/Types/email";

type Notify = (message: string, type: "success" | "error") => void;

interface UseEmailActionsOptions {
  apiBaseUrl: string;
  getAccessToken: () => Promise<string>;
  loadEmailBody: (emailId: string) => Promise<{ body: string; body_html: string }>;
  setEmails: React.Dispatch<React.SetStateAction<EmailThread[]>>;
  notify: Notify;
}

const getErrorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

export function useEmailActions({
  apiBaseUrl,
  getAccessToken,
  loadEmailBody,
  setEmails,
  notify,
}: UseEmailActionsOptions) {
  const [replyDraft, setReplyDraft] = useState<ReplyDraft | null>(null);
  const [draftingEmailId, setDraftingEmailId] = useState<string | null>(null);
  const [sendingEmailId, setSendingEmailId] = useState<string | null>(null);
  const [scheduleProposal, setScheduleProposal] = useState<ScheduleProposal | null>(null);
  const [calendarEvents, setCalendarEvents] = useState<ExtractedCalendarEventItem[] | null>(null);
  const [calendarEventsEmailId, setCalendarEventsEmailId] = useState<string | null>(null);
  const [schedulingEventKeys, setSchedulingEventKeys] = useState<Set<string>>(new Set());
  const [scheduledEventKeys, setScheduledEventKeys] = useState<Set<string>>(new Set());
  const [schedulingEmailId, setSchedulingEmailId] = useState<string | null>(null);
  const [scheduledEmailIds, setScheduledEmailIds] = useState<Set<string>>(new Set());

  const openReply = useCallback((email: EmailThread) => {
    setReplyDraft((current) =>
      current?.email_id === email.id
        ? current
        : {
            email_id: email.id,
            sender: email.sender,
            subject: email.subject,
            reply_text: "",
            priority: null,
            action_type: "reply",
            recipient_email: "",
          },
    );
  }, []);

  const draftReply = useCallback(
    async (email: EmailThread) => {
      if (!replyDraft || replyDraft.email_id !== email.id) {
        setReplyDraft({
          email_id: email.id,
          sender: email.sender,
          subject: email.subject,
          reply_text: "",
          priority: null,
          action_type: "reply",
          recipient_email: "",
        });
      }
      setDraftingEmailId(email.id);
      try {
        if (email.body === undefined && email.body_html === undefined) {
          await loadEmailBody(email.id);
        }
        const token = await getAccessToken();
        const response = await requestReplyDraft(apiBaseUrl, token, email.id);
        if (!response.body) throw new Error("The draft response did not include a stream.");

        setReplyDraft((current) =>
          current?.email_id === email.id
            ? { ...current, reply_text: "" }
            : current,
        );

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let completed = false;
        const handleFrame = (frame: string) => {
          const data = frame
            .split(/\r?\n/)
            .filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).trim())
            .join("\n");
          if (!data) return;
          let event: unknown;
          try {
            event = JSON.parse(data) as unknown;
          } catch {
            throw new Error("The draft stream contained invalid data.");
          }
          if (!isDraftStreamEvent(event)) {
            throw new Error("The draft stream contained an invalid event.");
          }
          if (event.type === "token") {
            setReplyDraft((current) =>
              current?.email_id === email.id
                ? { ...current, reply_text: current.reply_text + event.content }
                : current,
            );
          } else if (event.type === "done") {
            completed = true;
          } else {
            throw new Error(event.message);
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          buffer += decoder.decode(value, { stream: !done });
          const frames = buffer.split(/\r?\n\r?\n/);
          buffer = frames.pop() || "";
          frames.forEach(handleFrame);
          if (done) break;
        }
        if (buffer.trim()) handleFrame(buffer);
        if (!completed) throw new Error("Reply generation ended before completion.");
      } catch (error: unknown) {
        notify(getErrorMessage(error, "Unable to draft a reply."), "error");
      } finally {
        setDraftingEmailId(null);
      }
    },
    [apiBaseUrl, getAccessToken, loadEmailBody, notify, replyDraft],
  );

  const sendCurrentReply = useCallback(async () => {
    if (!replyDraft) return;
    setSendingEmailId(replyDraft.email_id);
    try {
      const token = await getAccessToken();
      const result = await sendReply(
        apiBaseUrl,
        token,
        replyDraft.email_id,
        replyDraft.reply_text,
        replyDraft.priority,
        replyDraft.action_type || "reply",
        replyDraft.recipient_email,
      );
      setEmails((current) =>
        current.map((email) =>
          email.id === replyDraft.email_id
            ? {
                ...email,
                replies: [
                  ...(email.replies || []).filter(
                    (reply) => reply.reply_id !== result.reply.reply_id,
                  ),
                  result.reply,
                ].sort((a, b) =>
                  new Date(a.sent_at).getTime() - new Date(b.sent_at).getTime(),
                ),
              }
            : email,
        ),
      );
      setReplyDraft(null);
      notify(
        result.status === "forwarded" ? "Email forwarded." : "Reply sent.",
        "success",
      );
    } catch (error: unknown) {
      notify(getErrorMessage(error, "Unable to send reply."), "error");
    } finally {
      setSendingEmailId(null);
    }
  }, [apiBaseUrl, getAccessToken, notify, replyDraft, setEmails]);

  const copyReply = useCallback(async () => {
    if (!replyDraft) return;
    try {
      await navigator.clipboard.writeText(replyDraft.reply_text);
      notify("Reply copied to clipboard.", "success");
    } catch {
      notify("Unable to copy the reply. Please select and copy the text manually.", "error");
    }
  }, [notify, replyDraft]);

  const extractMeeting = useCallback(
    async (email: EmailThread) => {
      setSchedulingEmailId(email.id);
      setCalendarEvents(null);

      try {
        const token = await getAccessToken();
        const receivedAt =
          email.received_at && Number.isFinite(Date.parse(email.received_at))
            ? new Date(email.received_at).toISOString()
            : new Date().toISOString();

        const response = await extractSchedule(
          apiBaseUrl,
          token,
          email.id,
          receivedAt,
        );

        const result: unknown = await response.json();
        if (!response.ok) {
          const detail =
            typeof result === "object" &&
            result !== null &&
            "detail" in result &&
            typeof result.detail === "string"
              ? result.detail
              : "Unable to extract a meeting.";
          throw new Error(detail);
        }

        if (!isScheduleExtractionResponse(result)) {
          if (
            typeof result === "object" &&
            result !== null &&
            "calendar_events" in result &&
            Array.isArray(result.calendar_events) &&
            result.calendar_events.length >= 2
          ) {
            const extracted = result.calendar_events.filter(
              (item): item is ExtractedCalendarEventItem =>
                typeof item === "object" &&
                item !== null &&
                "date" in item &&
                typeof item.date === "string" &&
                "time" in item &&
                typeof item.time === "string" &&
                "topic" in item &&
                typeof item.topic === "string" &&
                "has_conflict" in item &&
                typeof item.has_conflict === "boolean",
            );
            if (extracted.length >= 2) {
              setCalendarEvents(extracted);
              setCalendarEventsEmailId(email.id);
              setScheduleProposal(null);
              return;
            }
          }
          throw new Error("The schedule response did not include a calendar proposal.");
        }

        const event = result.calendar_event;
        const needsManualSchedule =
          event.confidence === 0 &&
          event.start_time === "" &&
          event.end_time === "";

        if (
          !needsManualSchedule &&
          (!Number.isFinite(new Date(event.start_time).getTime()) ||
            !Number.isFinite(new Date(event.end_time).getTime()))
        ) {
          throw new Error(
            "The calendar proposal contained an invalid date or time.",
          );
        }

        setScheduleProposal({
          ...event,
          email_id: email.id,
        });
      } catch (error: unknown) {
        notify(
          getErrorMessage(error, "Unable to extract a meeting."),
          "error",
        );
      } finally {
        setSchedulingEmailId(null);
      }
    },
    [apiBaseUrl, getAccessToken, notify],
  );

  const archiveEmail = useCallback(
    (emailId: string) => {
      setEmails((current) =>
        current.map((email) => (email.id === emailId ? { ...email, is_archived: true } : email)),
      );
      notify("Email archived.", "success");
    },
    [notify, setEmails],
  );

  const deleteEmail = useCallback(
    (emailId: string) => {
      setEmails((current) => current.filter((email) => email.id !== emailId));
      notify("Email deleted from this inbox.", "success");
    },
    [notify, setEmails],
  );

  const markEmailAsRead = useCallback(
    async (emailId: string) => {
      setEmails((current) =>
        current.map((email) =>
          email.id === emailId ? { ...email, is_read: true } : email,
        ),
      );

      try {
        const token = await getAccessToken();
        await updateEmailReadStatus(apiBaseUrl, token, emailId, true);
      } catch (error: unknown) {
        setEmails((current) =>
          current.map((email) =>
            email.id === emailId ? { ...email, is_read: false } : email,
          ),
        );
        notify(getErrorMessage(error, "Unable to mark email as read."), "error");
      }
    },
    [apiBaseUrl, getAccessToken, notify, setEmails],
  );

  const markEmailAsUnread = useCallback(
    async (emailId: string) => {
      setEmails((current) =>
        current.map((email) =>
          email.id === emailId ? { ...email, is_read: false } : email,
        ),
      );

      try {
        const token = await getAccessToken();
        await updateEmailReadStatus(apiBaseUrl, token, emailId, false);
        notify("Marked as unread.", "success");
      } catch (error: unknown) {
        setEmails((current) =>
          current.map((email) =>
            email.id === emailId ? { ...email, is_read: true } : email,
          ),
        );
        notify(getErrorMessage(error, "Unable to mark email as unread."), "error");
      }
    },
    [apiBaseUrl, getAccessToken, notify, setEmails],
  );

  const toggleEmailRead = useCallback(
    async (emailId: string) => {
      let targetRead = false;
      setEmails((current) => {
        const existing = current.find((email) => email.id === emailId);
        targetRead = existing ? !existing.is_read : false;
        return current.map((email) =>
          email.id === emailId ? { ...email, is_read: targetRead } : email,
        );
      });

      try {
        const token = await getAccessToken();
        await updateEmailReadStatus(apiBaseUrl, token, emailId, targetRead);
        notify(targetRead ? "Marked as read." : "Marked as unread.", "success");
      } catch (error: unknown) {
        setEmails((current) =>
          current.map((email) =>
            email.id === emailId ? { ...email, is_read: !targetRead } : email,
          ),
        );
        notify(
          getErrorMessage(
            error,
            targetRead ? "Unable to mark as read." : "Unable to mark as unread.",
          ),
          "error",
        );
      }
    },
    [apiBaseUrl, getAccessToken, notify, setEmails],
  );

  const confirmScheduledEmail = useCallback(
    (
      result: CalendarEventConfirmationResponse,
      payload: CalendarEventConfirmationPayload,
    ) => {
      if (!scheduleProposal) return;
      setScheduledEmailIds((previous) => new Set(previous).add(scheduleProposal.email_id));
      setEmails((current) =>
        current.map((email) =>
          email.id === scheduleProposal.email_id
            ? {
                ...email,
                calendar_event: {
                  draft_id: scheduleProposal.draft_id,
                  title: payload.title,
                  start_time: payload.start_time,
                  end_time: payload.end_time,
                  attendees: payload.attendees,
                  status: "APPROVED",
                  confidence: scheduleProposal.confidence,
                },
              }
            : email,
        ),
      );
      notify(
        result.status === "already_approved"
          ? `This meeting was already added to Google Calendar (${result.google_event_id}).`
          : `Meeting added to Google Calendar (${result.google_event_id}).`,
        "success",
      );
    },
    [notify, scheduleProposal, setEmails],
  );

  const scheduleCalendarEvent = useCallback(
    async (item: ExtractedCalendarEventItem) => {
      const key = `${item.date}|${item.time}|${item.topic}`;
      setSchedulingEventKeys((current) => new Set(current).add(key));
      try {
        const token = await getAccessToken();
        const response = await scheduleExtractedCalendarEvent(apiBaseUrl, token, item);
        const result: unknown = await response.json();
        if (
          typeof result !== "object" ||
          result === null ||
          !("status" in result) ||
          result.status !== "success"
        ) {
          throw new Error("Unable to schedule the selected event.");
        }
        setScheduledEventKeys((current) => new Set(current).add(key));
        notify("Event added to Google Calendar.", "success");
      } catch (error: unknown) {
        notify(getErrorMessage(error, "Unable to schedule the selected event."), "error");
      } finally {
        setSchedulingEventKeys((current) => {
          const next = new Set(current);
          next.delete(key);
          return next;
        });
      }
    },
    [apiBaseUrl, getAccessToken, notify],
  );

  return {
    replyDraft,
    draftingEmailId,
    sendingEmailId,
    scheduleProposal,
    schedulingEmailId,
    scheduledEmailIds,
    calendarEvents,
    calendarEventsEmailId,
    schedulingEventKeys,
    scheduledEventKeys,
    openReply,
    draftReply,
    setReplyText: (replyText: string) =>
      setReplyDraft((draft) => (draft ? { ...draft, reply_text: replyText } : draft)),
    setReplyPriority: (priority: "URGENT" | "MED" | "LOW" | null) =>
      setReplyDraft((draft) => (draft ? { ...draft, priority } : draft)),
    setReplyAction: (actionType: "reply" | "forward") =>
      setReplyDraft((draft) =>
        draft
          ? {
              ...draft,
              action_type: actionType,
              recipient_email: actionType === "reply" ? "" : draft.recipient_email,
            }
          : draft,
      ),
    setReplyRecipient: (recipientEmail: string) =>
      setReplyDraft((draft) => (draft ? { ...draft, recipient_email: recipientEmail } : draft)),
    closeReply: () => setReplyDraft(null),
    sendCurrentReply,
    copyReply,
    extractMeeting,
    openScheduleProposal: (proposal: ScheduleProposal) => setScheduleProposal(proposal),
    closeScheduleProposal: () => setScheduleProposal(null),
    confirmScheduledEmail,
    scheduleCalendarEvent,
    archiveEmail,
    deleteEmail,
    markEmailAsRead,
    markEmailAsUnread,
    toggleEmailRead,
  };
}
