import { useEffect, useState } from "react";
import { Loader2, RotateCcw, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import CalendarContactCreateDialog from "@/components/calendar/CalendarContactCreateDialog";
import {
  createCalendarContact,
  getCalendarContactGroups,
  getCalendarContacts,
} from "@/lib/server-fns";

export default function CalendarContactPicker({ provider, connectionStatus, candidateEmails = [], selectedContacts = [], onChange, disabled = false }) {
  const [groups, setGroups] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [groupId, setGroupId] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [createEmail, setCreateEmail] = useState("");
  const [createName, setCreateName] = useState("");
  const [createError, setCreateError] = useState("");
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const [requestStatus, setRequestStatus] = useState("");

  const statusFromProblem = (problem) => {
    if (["reconnect_required", "permissions_required", "temporarily_unavailable"].includes(problem?.connectionStatus)) {
      return problem.connectionStatus;
    }
    if (Number(problem?.status) === 401) return "reconnect_required";
    // A refused contact read means the calendar connection does not carry the
    // contacts permission, which the reconnect link below can fix.
    if (Number(problem?.status) === 403 || /\(403\)/.test(problem?.message || "")) {
      return "permissions_required";
    }
    if (Number(problem?.status) === 429 || Number(problem?.status) >= 500) return "temporarily_unavailable";
    return "";
  };

  const contactErrorMessage = (problem, fallback = "Couldn’t load calendar contacts.") =>
    statusFromProblem(problem) === "permissions_required"
      ? "Your calendar connection doesn’t include contacts. Update the permissions to browse invitees."
      : problem?.message || fallback;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setRequestStatus("");
    Promise.all([getCalendarContactGroups(), getCalendarContacts({ data: {} })])
      .then(([groupItems, contactItems]) => {
        if (!active) return;
        setGroups(groupItems);
        setContacts(contactItems);
        setGroupId((current) => groupItems.some((group) => group.id === current)
          ? current
          : groupItems.find((group) => group.isDefault)?.id || groupItems[0]?.id || "");
      })
      .catch((problem) => {
        if (active) {
          setRequestStatus(statusFromProblem(problem));
          setError(contactErrorMessage(problem));
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loadAttempt]);

  const selectedGroup = groups.find((group) => group.id === groupId);
  const visibleContacts = contacts
    .filter((contact) => !groupId || contact.groupIds.includes(groupId))
    .filter((contact) => `${contact.name} ${contact.email}`.toLowerCase().includes(search.trim().toLowerCase()));
  const matchingContact = (email) => contacts.find((contact) => contact.email.toLowerCase() === email.toLowerCase());
  const isSelected = (email) => selectedContacts.some((contact) => contact.email.toLowerCase() === email.toLowerCase());

  const toggleContact = (contact) => {
    onChange(isSelected(contact.email)
      ? selectedContacts.filter((selected) => selected.email.toLowerCase() !== contact.email.toLowerCase())
      : [...selectedContacts, contact]);
  };

  const confirmCreate = async () => {
    if (!createEmail || !selectedGroup?.canCreate) return;
    setCreating(true);
    setCreateError("");
    try {
      const result = await createCalendarContact({
        data: { email: createEmail, name: createName, groupId, confirmed: true },
      });
      setContacts((current) => [
        ...current.filter((contact) => contact.email.toLowerCase() !== result.contact.email.toLowerCase()),
        result.contact,
      ]);
      onChange((current) => [
        ...current.filter((contact) => contact.email.toLowerCase() !== result.contact.email.toLowerCase()),
        result.contact,
      ]);
      setNotice(result.created ? `Created ${result.contact.email} in ${selectedGroup.name}.` : `${result.contact.email} already exists in this address book.`);
      setRequestStatus("");
      setCreateEmail("");
      setCreateName("");
    } catch (problem) {
      setRequestStatus(statusFromProblem(problem));
      setCreateError(contactErrorMessage(problem, "Couldn’t create this contact."));
    } finally {
      setCreating(false);
    }
  };

  const currentStatus = requestStatus || connectionStatus;
  const authorizationUrl = provider && ["reconnect_required", "permissions_required"].includes(currentStatus)
    ? `/api/calendar/oauth/${provider}/start${currentStatus === "reconnect_required" ? "?reauthorize=1" : ""}`
    : "";
  const authorizationLabel = currentStatus === "permissions_required"
    ? "Update calendar permissions in a new tab"
    : "Reconnect calendar in a new tab to preserve this draft";

  return (
    <section className="space-y-3 rounded-xl border border-border/70 bg-background/70 p-3">
      <div>
        <h3 className="text-sm font-medium">Invitees</h3>
        <p className="mt-1 text-xs text-muted-foreground">Browse contacts saved to your connected calendar account.</p>
      </div>
      {loading ? <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />Loading contacts…</p> : null}
      {error ? <div className="space-y-2"><p role="alert" className="text-xs text-destructive">{error}</p>{authorizationUrl ? <a href={authorizationUrl} target="_blank" rel="noreferrer" className="text-xs underline">{authorizationLabel}</a> : null}<Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => setLoadAttempt((value) => value + 1)}><RotateCcw className="mr-1.5 h-3 w-3" />Try again</Button></div> : null}
      {!loading && !error ? <>
        <label className="block text-xs font-medium">Contact group or folder
          <select value={groupId} disabled={disabled || groups.length === 0} onChange={(event) => { setGroupId(event.target.value); setNotice(""); }} className="mt-1.5 h-9 w-full rounded-lg border border-border/70 bg-background px-2 text-xs">
            {groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
          </select>
        </label>
        <label className="block text-xs font-medium">Search contacts
          <input type="search" value={search} disabled={disabled} onChange={(event) => setSearch(event.target.value)} placeholder="Name or email" className="mt-1.5 h-9 w-full rounded-lg border border-border/70 bg-background px-3 text-xs" />
        </label>
      </> : null}
      {candidateEmails.length ? <div className="space-y-2"><p className="text-xs font-medium">Suggested from this email</p>{candidateEmails.map((email) => {
        const contact = matchingContact(email);
        return <div key={email} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/40 px-3 py-2">
          <span className="min-w-0 text-xs">{contact?.name ? `${contact.name} · ` : ""}{email}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => toggleContact(contact || { id: email, name: "", email, groupIds: [] })}>{isSelected(email) ? "Remove" : "Add guest"}</Button>
            {!contact && selectedGroup?.canCreate ? <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => { setCreateEmail(email); setCreateName(""); setCreateError(""); }}><UserPlus className="mr-1.5 h-3 w-3" />Create contact</Button> : null}
            {!contact && selectedGroup && !selectedGroup.canCreate ? <span className="text-[11px] text-muted-foreground">Choose a writable group to create a contact.</span> : null}
          </div>
        </div>;
      })}</div> : null}
      {selectedContacts.length ? <div className="space-y-1.5"><p className="text-xs font-medium">Selected guests</p>{selectedContacts.map((contact) => <div key={contact.email} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-xs"><span className="truncate">{contact.name ? `${contact.name} · ` : ""}{contact.email}</span><button type="button" disabled={disabled} onClick={() => toggleContact(contact)} className="shrink-0 text-muted-foreground underline">Remove</button></div>)}</div> : null}
      {!loading && !error ? <>
        <div className="max-h-48 space-y-1 overflow-y-auto">
          {visibleContacts.slice(0, 50).map((contact) => <label key={`${contact.id}:${contact.email}`} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-secondary/40">
            <input type="checkbox" disabled={disabled} checked={isSelected(contact.email)} onChange={() => toggleContact(contact)} />
            <span className="min-w-0 truncate">{contact.name || contact.email}</span>
            {contact.name ? <span className="ml-auto truncate text-muted-foreground">{contact.email}</span> : null}
          </label>)}
          {visibleContacts.length === 0 ? <p className="py-2 text-xs text-muted-foreground">No contacts match this group and search.</p> : null}
          {visibleContacts.length > 50 ? <p className="py-2 text-xs text-muted-foreground">Search to narrow the list; showing the first 50 matches.</p> : null}
        </div>
        {notice ? <p role="status" className="text-xs text-muted-foreground">{notice}</p> : null}
        <p className="text-[11px] text-muted-foreground">Contact creation always requires confirmation; event invitations are sent only when you save the event.</p>
      </> : null}
      <CalendarContactCreateDialog
        email={createEmail}
        groupName={selectedGroup?.name}
        name={createName}
        onNameChange={setCreateName}
        busy={creating}
        error={createError}
        reconnectUrl={authorizationUrl}
        authorizationLabel={authorizationLabel}
        onClose={() => { setCreateEmail(""); setCreateError(""); }}
        onConfirm={confirmCreate}
      />
    </section>
  );
}