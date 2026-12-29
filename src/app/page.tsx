import { BookingStudio } from "@/components/BookingStudio";
import { PortfolioStrip } from "@/components/PortfolioStrip";
import { ShopHeader } from "@/components/ShopHeader";
import { getLocalAssetStatus } from "@/lib/assets";
import { SHOP_CONFIG } from "@/lib/config";
import { getISTNow } from "@/lib/time";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const nowIST = getISTNow();
  const todayIST = nowIST.dateStr;
  const pastClosingIST = nowIST.minutesFromMidnight >= SHOP_CONFIG.closeHour * 60;
  const { hasLogo, availableWorks } = getLocalAssetStatus();

  return (
    <div className="min-h-screen bg-transparent text-[var(--text-primary)]">
      <ShopHeader hasLogo={hasLogo} />
      <BookingStudio initialTodayIST={todayIST} pastClosingIST={pastClosingIST} hasLogo={hasLogo} />
      <PortfolioStrip availableWorks={availableWorks} />
    </div>
  );
}
