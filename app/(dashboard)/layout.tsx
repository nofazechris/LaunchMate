import { redirect } from "next/navigation";
import Shell from "@/components/Shell";
import { requireSession } from "@/lib/session";
import { getBusinessForUser } from "@/server/business";
import { getSetup } from "@/server/setup";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireSession();
  const business = await getBusinessForUser(user.id);
  if (!business) redirect("/onboarding"); // no business yet: finish onboarding first
  // Which pages are still locked. Each locked page also checks for itself: a layout can't protect a page.
  const setup = await getSetup(business);
  const locked = setup.complete ? [] : ["overview", "domain", ...(setup.ordersOpen ? [] : ["orders"])];
  return (
    <Shell userName={user.name} business={{ name: business.name, status: business.status }} locked={locked}>
      {children}
    </Shell>
  );
}
