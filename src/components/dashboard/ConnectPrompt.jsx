export default function ConnectPrompt({ label = "Gmail" }) {
  return (
    <div className="mt-8 rounded-2xl border border-[#B4512F]/25 bg-[#B4512F]/[0.04] px-6 py-5">
      <p className="font-display text-[22px] leading-tight">{label} isn’t linked yet</p>
      <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
        Ask in your Base44 chat to connect {label}, approve the provider screen, then press Sync
        inbox. Triage reads your mail, files it into folders and never sends anything on your
        behalf.
      </p>
    </div>
  );
}