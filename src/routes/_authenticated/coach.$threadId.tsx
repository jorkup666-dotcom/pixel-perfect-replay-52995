import { createFileRoute } from "@tanstack/react-router";
import { CoachChat } from "@/components/app/CoachChat";

export const Route = createFileRoute("/_authenticated/coach/$threadId")({ component: ThreadPage });

function ThreadPage() {
  const { threadId } = Route.useParams();
  return <CoachChat threadId={threadId} className="surface h-[70vh]" />;
}
