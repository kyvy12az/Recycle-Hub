import { Users, FileText, ArrowLeftRight, Wallet, Recycle, Clock, TrendingUp, Weight } from "lucide-react";
import { StatCard } from "@/components/dashboard/StatCard";
import { StatsPage, Trend, WasteTypes } from "@/components/dashboard/Stats";
import { money, numberVN } from "@/lib/statsFormat";

export default function Dashboard() {
  return (
    <StatsPage title="Dashboard">
      {({ totals, daily, hourly, monthly, types }) => (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard title="Tổng người dùng" value={numberVN(totals.users)} icon={<Users />} />
            <StatCard title="Bài đăng bán rác" value={numberVN(totals.posts)} icon={<FileText />} />
            <StatCard title="Giao dịch bán hôm nay" value={numberVN(hourly.reduce((sum, h) => sum + h.sales, 0))} icon={<ArrowLeftRight />} />
            <StatCard title="Tổng số dư ví" value={money(totals.balance)} icon={<Wallet />} />
            <StatCard title="Khối lượng thu gom" value={numberVN(totals.kg) + " kg"} icon={<Weight />} change="Đơn hoàn tất, gồm cân nặng ước tính nếu chưa cân" />
            <StatCard title="Bài đăng đang chờ" value={numberVN(totals.pending)} icon={<Clock />} />
            <StatCard title="Đơn đã hoàn tất" value={numberVN(totals.orders)} icon={<Recycle />} />
            <StatCard title="Người dùng mới tháng này" value={numberVN(monthly[11].users)} icon={<TrendingUp />} />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Trend title="Thu gom 7 ngày gần nhất" rows={daily} bar="kg" />
            <WasteTypes types={types} />
          </div>
          <Trend title="Giá trị giao dịch và đăng ký mới trong 12 tháng" rows={monthly} bar="amount" line="users" />
        </>
      )}
    </StatsPage>
  );
}
