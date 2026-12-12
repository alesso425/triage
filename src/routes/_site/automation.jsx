import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_site/automation")({
  beforeLoad: () => {
    throw redirect({ to: "/rules" });
  },
});
