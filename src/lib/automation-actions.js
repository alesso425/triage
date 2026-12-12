export async function executeMailboxActions(actions, execute) {
  const completed = [];
  const failed = [];

  for (const action of actions) {
    try {
      completed.push({ action, result: await execute(action) });
    } catch (error) {
      failed.push({
        id: action.record.id,
        subject: action.record.subject || "(no subject)",
        action: action.type === "restore" ? "restore-to-inbox" : "file",
        ...(action.target_folder ? { target_folder: action.target_folder } : {}),
        error: error?.message || "Provider rejected the mailbox action.",
      });
    }
  }

  return { completed, failed };
}
