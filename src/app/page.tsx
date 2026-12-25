import { HomePage } from "@/components/demo/HomePage";
import { answeringModelFromEnv } from "@/lib/chat-model";

// Read the settings on each visit, as the chat route does, so the page can't name an old model.
export const dynamic = "force-dynamic";

export default function Page() {
  return <HomePage model={answeringModelFromEnv()} />;
}
