import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { AiGovernancePage } from "@/features/ai-governance/components/ai-governance-page";

// La pestaña activa vive en `?tab=`: useSearchParams exige un límite de Suspense.
export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="m-4 h-96 rounded-2xl sm:m-6" />}>
      <AiGovernancePage />
    </Suspense>
  );
}
