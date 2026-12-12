import { getFocus, getSources, loadFolders, loadSetup } from "@/lib/mail-core.server";
import { rulesForSource } from "@/lib/mailbox-rules";
import { visitorClient } from "@/lib/visitor.server";
import { isAllowedPushEndpoint } from "@/lib/web-push.server";

export const getMailNotificationSettings = async ({ context }) => {
    const base44 = visitorClient(context.getBase44());
    const { focused, sources } = await getFocus(base44);
    const [allFolders, rulePage] = await Promise.all([
      loadFolders(base44),
      base44.asServiceRole.entities.FolderRule.filter({}, { limit: 200 }),
    ]);
    const rawRules = rulePage?.items ?? [];
    return {
      accounts: sources.map((entry) => {
        const sourceFolders = allFolders.filter(
          (folder) => (folder.source || "outlook") === entry.source
        );
        const folderNames = new Set(sourceFolders.map((folder) => folder.name));
        const rules = rulesForSource(rawRules, entry.source).filter(
          (rule) =>
            folderNames.has(rule.target_folder) && (rule.source || entry.source === focused)
        );
        return {
          source: entry.source,
          label: entry.label || "Mailbox",
          email: entry.account?.email || "",
          folders: sourceFolders.map((folder) => ({
            id: folder.id,
            name: folder.name,
            notify_enabled: Boolean(folder.notify_enabled),
            rules: rules
              .filter((rule) => rule.target_folder === folder.name)
              .map((rule) => ({
                id: rule.id,
                match_value: rule.match_value,
                enabled: Boolean(rule.enabled),
                notify_enabled: Boolean(rule.notify_enabled),
              })),
          })),
          primary: entry.source === focused,
        };
      }),
    };
  };

export const setFolderEmailAlerts = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const folder = await base44.asServiceRole.entities.MailFolder.get(data.id);
    const source = folder.source || "outlook";
    if (!(await getSources(base44)).some((entry) => entry.source === source)) {
      throw new Error("That folder’s mailbox is no longer connected.");
    }
    return base44.asServiceRole.entities.MailFolder.update(data.id, {
      notify_enabled: data.enabled,
      notify_since: new Date().toISOString(),
    });
  };

export const setRuleEmailAlerts = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const rule = await base44.asServiceRole.entities.FolderRule.get(data.id);
    if (!rule.enabled) throw new Error("Turn this rule on before enabling its email alerts.");
    const { focused, sources } = await getFocus(base44);
    const source = rule.source || focused;
    if (!sources.some((entry) => entry.source === source)) {
      throw new Error("That rule’s mailbox is no longer connected.");
    }
    const folders = await loadFolders(base44);
    if (
      !folders.some(
        (folder) =>
          (folder.source || "outlook") === source && folder.name === rule.target_folder
      )
    ) {
      throw new Error("Choose an available destination folder before enabling its alerts.");
    }
    return base44.asServiceRole.entities.FolderRule.update(data.id, {
      notify_enabled: data.enabled,
      notify_since: new Date().toISOString(),
    });
  };

// The evening run, kept to the hours the Bedtime Triage dropdown offers.
const BEDTIME_START = 18 * 60;
const BEDTIME_END = 23 * 60 + 55;

function minutesOf(value) {
  const [hour, minute] = String(value).split(":").map(Number);
  return hour * 60 + minute;
}

function reminderTimezone(value, fallback = "America/New_York") {
  const timezone = value || fallback;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
  } catch {
    throw new Error("Choose a valid device timezone.");
  }
  return timezone;
}

export const getBedtime = async ({ context }) => {
    const setup = await loadSetup(visitorClient(context.getBase44()));
    return {
      enabled: Boolean(setup?.bedtime_enabled),
      time: setup?.bedtime_time || "21:00",
      lastRun: setup?.bedtime_last_run || "",
    };
  };

export const saveBedtime = async ({ data, context }) => {
    const minutes = minutesOf(data.time);
    if (!Number.isFinite(minutes) || minutes < BEDTIME_START || minutes > BEDTIME_END) {
      throw new Error("Choose a time between 6:00 PM and 11:55 PM.");
    }

    const base44 = visitorClient(context.getBase44());
    const setup = await loadSetup(base44);
    if (setup) {
      await base44.asServiceRole.entities.TriageSetup.update(setup.id, {
        bedtime_enabled: data.enabled,
        bedtime_time: data.time,
        timezone: reminderTimezone(data.timezone, setup.timezone),
      });
    } else {
      await base44.asServiceRole.entities.TriageSetup.create({
        setup_complete: false,
        folder_count: 0,
        focused_source: "gmail",
        bedtime_enabled: data.enabled,
        bedtime_time: data.time,
        timezone: reminderTimezone(data.timezone),
      });
    }

    return { enabled: data.enabled, time: data.time };
  };

// The morning run, kept to the hours the morning dropdown offers. There is no
// switch for it: its notification is turned off in the phone's app settings.
const MORNING_START = 4 * 60;
const MORNING_END = 12 * 60;

export const getMorning = async ({ context }) => {
    const setup = await loadSetup(visitorClient(context.getBase44()));
    return { time: setup?.morning_time || "07:00", lastRun: setup?.morning_last_run || "" };
  };

export const saveMorning = async ({ data, context }) => {
    const minutes = minutesOf(data.time);
    if (!Number.isFinite(minutes) || minutes < MORNING_START || minutes > MORNING_END) {
      throw new Error("Choose a time between 4:00 AM and 12:00 PM.");
    }

    const base44 = visitorClient(context.getBase44());
    const setup = await loadSetup(base44);
    if (setup) {
      await base44.asServiceRole.entities.TriageSetup.update(setup.id, {
        morning_time: data.time,
        timezone: reminderTimezone(data.timezone, setup.timezone),
      });
    } else {
      await base44.asServiceRole.entities.TriageSetup.create({
        setup_complete: false,
        folder_count: 0,
        focused_source: "gmail",
        morning_time: data.time,
        timezone: reminderTimezone(data.timezone),
      });
    }

    return { time: data.time };
  };

export const getReminderPreferences = async ({ context }) => {
    const setup = await loadSetup(visitorClient(context.getBase44()));
    return { suppressEmptyReminders: Boolean(setup?.suppress_empty_reminders) };
  };

export const saveReminderPreferences = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const setup = await loadSetup(base44);
    if (setup) {
      await base44.asServiceRole.entities.TriageSetup.update(setup.id, {
        suppress_empty_reminders: data.suppressEmptyReminders,
      });
    } else {
      await base44.asServiceRole.entities.TriageSetup.create({
        setup_complete: false,
        focused_source: "gmail",
        suppress_empty_reminders: data.suppressEmptyReminders,
      });
    }
    return { suppressEmptyReminders: data.suppressEmptyReminders };
  };

export const getPushNotificationStatus = async ({ context }) => {
    const base44 = visitorClient(context.getBase44());
    const page = await base44.asServiceRole.entities.PushSubscription.filter(
      { enabled: true },
      { limit: 500 }
    );
    const subscriptions = Array.isArray(page) ? page : page?.items || [];
    return { enabled: subscriptions.length > 0, count: subscriptions.length };
  };

export const savePushSubscription = async ({ data, context }) => {
    const timezone = reminderTimezone(data.timezone);
    const base44 = visitorClient(context.getBase44());
    const setup = await loadSetup(base44);
    if (!setup?.setup_complete) throw new Error("Complete mailbox setup before enabling notifications.");

    await base44.asServiceRole.entities.TriageSetup.update(setup.id, { timezone });
    const page = await base44.asServiceRole.entities.PushSubscription.filter(
      { endpoint: data.endpoint },
      { limit: 1 }
    );
    const current = Array.isArray(page) ? page[0] : page?.items?.[0];
    const subscriptionData = {
      endpoint: data.endpoint,
      p256dh: data.keys.p256dh,
      auth: data.keys.auth,
      enabled: true,
      mail_alerts_since: current?.mail_alerts_since || new Date().toISOString(),
    };
    if (current) {
      await base44.asServiceRole.entities.PushSubscription.update(current.id, subscriptionData);
    } else {
      await base44.asServiceRole.entities.PushSubscription.create(subscriptionData);
    }
    return { enabled: true };
  };

export const removePushSubscription = async ({ data, context }) => {
    const base44 = visitorClient(context.getBase44());
    const result = await base44.asServiceRole.entities.PushSubscription.deleteMany({
      endpoint: data.endpoint,
    });
    return { removed: result.deleted || 0 };
  };