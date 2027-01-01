import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import * as inboxHandlers from "@/lib/server-fns.inbox.server";
import * as mailboxHandlers from "@/lib/server-fns.mailbox.server";
import * as syncHandlers from "@/lib/server-fns.sync.server";
import * as rulesHandlers from "@/lib/server-fns.rules.server";
import * as notificationHandlers from "@/lib/server-fns.notifications.server";
import * as unsubscribeHandlers from "@/lib/server-fns.unsubscribe.server";
import * as calendarHandlers from "@/lib/server-fns.calendar.server";
import * as calendarEventExtractionHandlers from "@/lib/calendar-event-extraction.server";
import { isAllowedPushEndpoint } from "@/lib/web-push.server";
import { CALENDAR_PROVIDER_VALUES } from "@/lib/calendar-provider";
import { calendarEventExtractionInput } from "@/lib/calendar-event-extraction";
import { calendarEventAttendeesSchema } from "@/lib/calendar-validation";
import { hasCommandBreak } from "@/lib/command-safety";

export const getMailboxes = createServerFn({ method: "GET" })
  .handler((...args) => inboxHandlers.getMailboxes(...args));

export const getDashboard = createServerFn({ method: "GET" })
  .handler((...args) => inboxHandlers.getDashboard(...args));

export const listMessages = createServerFn({ method: "GET" })
  .validator(
    z.object({
      filter: z.enum(["all", "reply", "important", "filed"]).optional(),
      source: z.string().min(1).max(60).optional(),
      query: z.string().max(120).optional(),
    })
  )
  .handler((...args) => inboxHandlers.listMessages(...args));

export const fileMessage = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string(), folder: z.string().min(1).max(60) }))
  .handler((...args) => inboxHandlers.fileMessage(...args));

export const deleteMessage = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler((...args) => inboxHandlers.deleteMessage(...args));

export const archiveMessage = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().min(1) }))
  .handler((...args) => inboxHandlers.archiveMessage(...args));

export const bulkInboxAction = createServerFn({ method: "POST" })
  .validator(
    z.object({
      ids: z.array(z.string().min(1)).min(1).max(100),
      action: z.enum(["read", "unread", "archive", "delete", "move"]),
      folder: z.string().min(1).max(60).optional(),
    })
  )
  .handler((...args) => inboxHandlers.bulkInboxAction(...args));

export const getTrash = createServerFn({ method: "GET" })
  .handler((...args) => inboxHandlers.getTrash(...args));

export const restoreTrashedMessage = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler((...args) => inboxHandlers.restoreTrashedMessage(...args));

export const getMailDrafts = createServerFn({ method: "GET" }).handler(
  (...args) => inboxHandlers.getMailDrafts(...args));

export const saveMailDraft = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().optional(),
      source: z.string().min(1).max(60),
      draft_type: z.enum(["compose", "reply"]),
      reply_to_id: z.string().optional(),
      to: z.string().max(600).optional(),
      cc: z.string().max(600).optional(),
      bcc: z.string().max(600).optional(),
      subject: z.string().max(200).optional(),
      body: z.string().max(20000).optional(),
      attachments: z
        .array(z.object({ file_uri: z.string().max(600), name: z.string().max(200) }))
        .max(5)
        .optional(),
    })
  )
  .handler((...args) => inboxHandlers.saveMailDraft(...args));

export const deleteMailDraft = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().min(1) }))
  .handler((...args) => inboxHandlers.deleteMailDraft(...args));

export const getMessageDetail = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string() }))
  .handler((...args) => inboxHandlers.getMessageDetail(...args));

export const extractCalendarEventDraft = createServerFn({ method: "POST" })
  .validator(calendarEventExtractionInput)
  .handler(({ data, context }) =>
    calendarEventExtractionHandlers.extractCalendarEventDraft(
      context.getBase44(),
      data,
      context.visitorId
    )
  );

export const sendReply = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string(),
      body: z.string().min(1).max(20000),
      cc: z.string().max(600).optional(),
      bcc: z.string().max(600).optional(),
      attachments: z
        .array(z.object({ file_uri: z.string().max(600), name: z.string().max(200) }))
        .max(5)
        .optional(),
      draft_id: z.string().optional(),
    })
  )
  .handler((...args) => inboxHandlers.sendReply(...args));

export const sendNewMessage = createServerFn({ method: "POST" })
  .validator(
    z.object({
      source: z.string().min(1).max(60),
      to: z.string().min(3).max(600),
      cc: z.string().max(600).optional(),
      bcc: z.string().max(600).optional(),
      subject: z.string().max(200).optional(),
      body: z.string().min(1).max(20000),
      attachments: z
        .array(z.object({ file_uri: z.string().max(600), name: z.string().max(200) }))
        .max(5)
        .optional(),
      draft_id: z.string().optional(),
    })
  )
  .handler((...args) => inboxHandlers.sendNewMessage(...args));

export const markHandled = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler((...args) => inboxHandlers.markHandled(...args));

export const setReadState = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().min(1), is_read: z.boolean() }))
  .handler((...args) => inboxHandlers.setReadState(...args));

export const dismissTracking = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler((...args) => inboxHandlers.dismissTracking(...args));

export const getFolderInbox = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string() }))
  .handler((...args) => inboxHandlers.getFolderInbox(...args));

export const getInboxView = createServerFn({ method: "GET" })
  .validator(
    z.object({
      query: z.string().max(120).optional(),
      focusId: z.string().optional(),
      source: z.string().min(1).max(60).optional(),
      page: z.number().int().min(1).max(5000).optional(),
      pageSize: z.number().int().optional(),
      segment: z.enum(["all", "reply", "important", "unsorted"]).optional(),
      quickFilter: z.enum(["all", "unread", "past_week", "past_month"]).optional(),
      skipCounts: z.boolean().optional(),
    })
  )
  .handler((...args) => inboxHandlers.getInboxView(...args));

export const setFocusedMailbox = createServerFn({ method: "POST" })
  .validator(z.object({ source: z.string().min(1).max(60) }))
  .handler((...args) => mailboxHandlers.setFocusedMailbox(...args));

export const checkMailbox = createServerFn({ method: "POST" })
  .validator(z.object({ source: z.string().min(1).max(60) }))
  .handler((...args) => mailboxHandlers.checkMailbox(...args));

export const getOAuthSetup = createServerFn({ method: "GET" }).handler((...args) => mailboxHandlers.getOAuthSetup(...args));

// A folder name is written into IMAP/SMTP command lines, so a line break in it
// is refused up front rather than silently stripped later.
const folderName = (max) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !hasCommandBreak(value), "Folder names can’t contain line breaks.");

export const renameFolder = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string(), name: folderName(40) }))
  .handler((...args) => mailboxHandlers.renameFolder(...args));

export const getStartTarget = createServerFn({ method: "GET" })
  .handler((...args) => mailboxHandlers.getStartTarget(...args));

export const getSetupState = createServerFn({ method: "GET" })
  .handler((...args) => mailboxHandlers.getSetupState(...args));

export const saveCalendarProvider = createServerFn({ method: "POST" })
  .validator(z.object({ provider: z.enum(CALENDAR_PROVIDER_VALUES) }))
  .handler((...args) => mailboxHandlers.saveCalendarProvider(...args));

export const getCalendarState = createServerFn({ method: "GET" })
  .handler((...args) => calendarHandlers.getCalendarState(...args));

export const getCalendars = createServerFn({ method: "GET" })
  .handler((...args) => calendarHandlers.getCalendars(...args));

export const getCalendarContactGroups = createServerFn({ method: "GET" })
  .handler((...args) => calendarHandlers.getCalendarContactGroups(...args));

export const getCalendarContacts = createServerFn({ method: "GET" })
  .validator(z.object({ groupId: z.string().max(512).optional() }))
  .handler((...args) => calendarHandlers.getCalendarContacts(...args));

export const createCalendarContact = createServerFn({ method: "POST" })
  .validator(z.object({
    email: z.string().trim().email().max(254),
    name: z.string().max(200).default(""),
    groupId: z.string().min(1).max(512),
    confirmed: z.literal(true),
  }))
  .handler((...args) => calendarHandlers.createCalendarContact(...args));

export const getCalendarEvents = createServerFn({ method: "GET" })
  .validator(z.object({
    calendarId: z.string().min(1).max(512),
    start: z.string().min(1).max(40),
    end: z.string().min(1).max(40),
  }))
  .handler((...args) => calendarHandlers.getCalendarEvents(...args));

const calendarEventInput = z.object({
  calendarId: z.string().min(1).max(512),
  title: z.string().trim().min(1).max(180),
  allDay: z.boolean(),
  start: z.string().min(1).max(40),
  end: z.string().min(1).max(40),
  description: z.string().max(8000).optional(),
  location: z.string().max(500).optional(),
  attendees: calendarEventAttendeesSchema,
  notifyAttendees: z.boolean().optional(),
});

export const createCalendarEvent = createServerFn({ method: "POST" })
  .validator(calendarEventInput)
  .handler((...args) => calendarHandlers.createCalendarEvent(...args));

export const updateCalendarEvent = createServerFn({ method: "POST" })
  .validator(calendarEventInput.extend({ eventId: z.string().min(1).max(512) }))
  .handler((...args) => calendarHandlers.updateCalendarEvent(...args));

export const deleteCalendarEvent = createServerFn({ method: "POST" })
  .validator(z.object({
    calendarId: z.string().min(1).max(512),
    eventId: z.string().min(1).max(512),
  }))
  .handler((...args) => calendarHandlers.deleteCalendarEvent(...args));

export const completeSetup = createServerFn({ method: "POST" })
  .validator(
    z.object({
      accounts: z
        .array(
          z.object({
            source: z.string().min(1).max(60),
            existing: z.array(z.string()).max(80),
            newFolders: z.array(folderName(40)).max(30),
          })
        )
        .max(5),
    })
  )
  .handler((...args) => mailboxHandlers.completeSetup(...args));

export const connectImapMailbox = createServerFn({ method: "POST" })
  .validator(
    z.object({
      label: z.string().min(1).max(40),
      email: z.string().min(3).max(120),
      host: z.string().min(3).max(120),
      port: z.number().int().refine((port) => port === 993, "Only secure IMAP port 993 is supported."),
      username: z.string().min(1).max(120),
      password: z.string().min(1).max(200),
      source: z.string().min(1).max(80).optional(),
    })
  )
  .handler((...args) => mailboxHandlers.connectImapMailbox(...args));

export const syncInbox = createServerFn({ method: "POST" })
  .handler((...args) => syncHandlers.syncInbox(...args));

export const rerunAutomation = createServerFn({ method: "POST" })
  .handler((...args) => syncHandlers.rerunAutomation(...args));

export const getBackfillState = createServerFn({ method: "GET" })
  .handler((...args) => syncHandlers.getBackfillState(...args));

export const runBackfill = createServerFn({ method: "POST" })
  .handler((...args) => syncHandlers.runBackfill(...args));

export const disconnectMailbox = createServerFn({ method: "POST" })
  .validator(z.object({ source: z.string().min(1).max(60) }))
  .handler((...args) => rulesHandlers.disconnectMailbox(...args));

export const getFolders = createServerFn({ method: "GET" })
  .handler((...args) => rulesHandlers.getFolders(...args));

export const saveRule = createServerFn({ method: "POST" })
  .validator(
    z.object({
    match_value: z.string().trim().min(2).max(80),
    target_folder: folderName(60),
    })
  )
  .handler((...args) => rulesHandlers.saveRule(...args));

export const dismissRuleSuggestion = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().min(1).max(200) }))
  .handler((...args) => rulesHandlers.dismissRuleSuggestion(...args));

export const acceptRuleSuggestion = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().min(1).max(200) }))
  .handler((...args) => rulesHandlers.acceptRuleSuggestion(...args));

export const unsubscribeSender = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().min(1) }))
  .handler((...args) => unsubscribeHandlers.unsubscribeSender(...args));

export const dismissUnsubscribeSuggestion = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().min(1) }))
  .handler((...args) => unsubscribeHandlers.dismissUnsubscribeSuggestion(...args));

export const installNativeRule = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler((...args) => rulesHandlers.installNativeRule(...args));

export const toggleRule = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string(), enabled: z.boolean() }))
  .handler((...args) => rulesHandlers.toggleRule(...args));

export const deleteRule = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler((...args) => rulesHandlers.deleteRule(...args));

export const getMailNotificationSettings = createServerFn({ method: "GET" })
  .handler((...args) => notificationHandlers.getMailNotificationSettings(...args));

export const setFolderEmailAlerts = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().min(1), enabled: z.boolean() }))
  .handler((...args) => notificationHandlers.setFolderEmailAlerts(...args));

export const setRuleEmailAlerts = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().min(1), enabled: z.boolean() }))
  .handler((...args) => notificationHandlers.setRuleEmailAlerts(...args));

export const getBedtime = createServerFn({ method: "GET" })
  .handler((...args) => notificationHandlers.getBedtime(...args));

export const saveBedtime = createServerFn({ method: "POST" })
  .validator(
    z.object({
      enabled: z.boolean(),
      time: z.string().min(4).max(5),
      timezone: z.string().min(1).max(80).optional(),
    })
  )
  .handler((...args) => notificationHandlers.saveBedtime(...args));

export const getMorning = createServerFn({ method: "GET" })
  .handler((...args) => notificationHandlers.getMorning(...args));

export const saveMorning = createServerFn({ method: "POST" })
  .validator(
    z.object({
      time: z.string().min(4).max(5),
      timezone: z.string().min(1).max(80).optional(),
    })
  )
  .handler((...args) => notificationHandlers.saveMorning(...args));

export const getReminderPreferences = createServerFn({ method: "GET" }).handler(
  (...args) => notificationHandlers.getReminderPreferences(...args));

export const saveReminderPreferences = createServerFn({ method: "POST" })
  .validator(z.object({ suppressEmptyReminders: z.boolean() }))
  .handler((...args) => notificationHandlers.saveReminderPreferences(...args));

export const getPushNotificationStatus = createServerFn({ method: "GET" })
  .handler((...args) => notificationHandlers.getPushNotificationStatus(...args));

export const savePushSubscription = createServerFn({ method: "POST" })
  .validator(
    z.object({
      endpoint: z.string().url().max(2048).refine(isAllowedPushEndpoint, "Unsupported push service."),
      keys: z.object({
        p256dh: z.string().min(80).max(120),
        auth: z.string().min(20).max(40),
      }),
      timezone: z.string().min(1).max(80),
    })
  )
  .handler((...args) => notificationHandlers.savePushSubscription(...args));

export const removePushSubscription = createServerFn({ method: "POST" })
  .validator(
    z.object({
      endpoint: z.string().url().max(2048).refine(isAllowedPushEndpoint, "Unsupported push service."),
    })
  )
  .handler((...args) => notificationHandlers.removePushSubscription(...args));

export const PAGE_SIZES = [20, 50, 100];