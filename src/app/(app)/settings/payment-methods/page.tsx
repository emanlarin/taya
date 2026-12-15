import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/user";
import { getPaymentMethods } from "@/lib/payment-data";
import { BackLink, PageHeader } from "@/components/ui";
import { PaymentMethodsManager } from "./manager";

export const metadata = { title: "Payment methods" };
export const dynamic = "force-dynamic";

export default async function PaymentMethodsPage() {
  const sb = createClient();
  const user = await getAuthUser();
  const methods = await getPaymentMethods(sb, [user!.id]);
  return (
    <div className="mx-auto max-w-xl">
      <BackLink href="/settings">Account</BackLink>
      <PageHeader title="Payment methods" subtitle="Add your GCash, Maya or bank QR so friends can pay you in one tap." />
      <PaymentMethodsManager methods={methods} />
    </div>
  );
}
