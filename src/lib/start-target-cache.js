// The setup guard in the app's page frame runs on every in-app navigation, and
// each answer costs entity reads out of the app's per-minute allowance. Its
// answer only changes when setup is saved or a mailbox is connected, so it is
// asked once per page load and forgotten whenever setup changes.
let cached = null;

export async function resolveStartTarget(load) {
  if (!cached) cached = await load();
  return cached;
}

export function forgetStartTarget() {
  cached = null;
}