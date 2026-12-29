import { AdminDashboard } from "@/components/AdminDashboard";
import { getLocalAssetStatus } from "@/lib/assets";

export const dynamic = "force-dynamic";

export default function AdminPage() {
  const { hasLogo } = getLocalAssetStatus();
  return <AdminDashboard hasLogo={hasLogo} />;
}
