import { HomePage } from "@/components/demo/HomePage";
import { Pitch } from "@/components/Pitch";
import { ServiceDemo } from "@/components/service/ServiceDemo";
import { answeringModelFromEnv } from "@/lib/chat-model";
import { isDemoMode } from "@/lib/demo-mode";

// Read the settings on each visit, as the chat route does, so the page can't name an old model.
export const dynamic = "force-dynamic";

export default function Page() {
  if (!isDemoMode()) return <HomePage model={answeringModelFromEnv()} />;
  return (
    <>
      <ServiceDemo />
      <Pitch />
    </>
  );
}
