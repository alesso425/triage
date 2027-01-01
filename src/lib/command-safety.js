// IMAP and SMTP are line-based protocols: a CR, LF or NUL inside a value ends
// the current command and starts another one, which would run with the mailbox
// owner's authenticated session. Every value that reaches a command line goes
// through here first, so user-chosen folder, label and address names can never
// introduce a second command.
const LINE_BREAKS = /[\r\n\0]/g;

export function stripCommandLine(value) {
  return String(value ?? "").replace(LINE_BREAKS, "");
}

export function hasCommandBreak(value) {
  return /[\r\n\0]/.test(String(value ?? ""));
}