import { SubscriptionDetail } from "@/features/subscriptions/components/subscription-detail";
import { SubscriptionsAccess } from "@/features/subscriptions/components/subscriptions-access";

/** KAN-189 · Detalle de una suscripción. Next 16: `params` es una Promise. */
export default async function Page({ params }: { params: Promise<{ paymentId: string }> }) {
  const { paymentId } = await params;
  return (
    <div className="flex min-w-0 flex-col gap-5 p-4 sm:p-6">
      <SubscriptionsAccess>
        <SubscriptionDetail paymentId={safeDecode(paymentId)} />
      </SubscriptionsAccess>
    </div>
  );
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
