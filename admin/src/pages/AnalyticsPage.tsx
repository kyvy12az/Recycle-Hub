import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Recycle, Users, Banknote, Leaf } from "lucide-react";
import { StatCard } from "@/components/dashboard/StatCard";
import { StatsPage, Trend, WasteTypes } from "@/components/dashboard/Stats";
import { money, numberVN } from "@/lib/statsFormat";

function comparison(current: number, previous: number) {
  if (!previous) return "Tháng trước không phát sinh";
  const change = (current / previous - 1).toLocaleString("vi-VN", {
    style: "percent", signDisplay: "exceptZero", maximumFractionDigits: 1,
  });
  return change + " so với cả tháng trước";
}

export default function AnalyticsPage() {
  return (
    <StatsPage title="Thống kê & Phân tích">
      {({ daily, hourly, monthly, types }) => {
        const [previous, current] = monthly.slice(-2);
        return (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard title="Thu gom tháng này" value={numberVN(current.kg) + " kg"} change={comparison(current.kg, previous.kg)} icon={<Recycle />} />
              <StatCard title="Đăng ký tháng này" value={numberVN(current.users)} change={comparison(current.users, previous.users)} icon={<Users />} />
              <StatCard title="Giá trị bán tháng này" value={money(current.amount)} change={comparison(current.amount, previous.amount)} icon={<Banknote />} />
              <StatCard title="Điểm đã cộng tháng này" value={numberVN(current.points)} change={comparison(current.points, previous.points)} icon={<Leaf />} />
            </div>
            <Tabs defaultValue="overview" className="space-y-4">
              <TabsList className="flex flex-wrap h-auto w-fit">
                <TabsTrigger value="overview">Tổng quan</TabsTrigger>
                <TabsTrigger value="waste">Rác thải</TabsTrigger>
                <TabsTrigger value="users">Người dùng</TabsTrigger>
                <TabsTrigger value="activity">Hoạt động</TabsTrigger>
              </TabsList>
              <TabsContent value="overview" className="grid lg:grid-cols-2 gap-4">
                <Trend title="Giao dịch bán và điểm đã cộng trong 12 tháng" rows={monthly} bar="amount" line="points" />
                <Trend title="Thu gom và bài đăng trong 7 ngày" rows={daily} bar="kg" line="posts" />
              </TabsContent>
              <TabsContent value="waste">
                <div className="grid lg:grid-cols-2 gap-4">
                  <WasteTypes types={types} />
                  <Trend title="Thu gom từ đơn hoàn tất trong 12 tháng" rows={monthly} bar="kg" />
                </div>
              </TabsContent>
              <TabsContent value="users">
                <Trend title="Đăng ký mới trong 12 tháng" rows={monthly} bar="users" />
              </TabsContent>
              <TabsContent value="activity">
                <Trend title="Hoạt động hôm nay theo giờ" rows={hourly} bar="posts" line="sales" />
              </TabsContent>
            </Tabs>
            <p className="text-sm text-muted-foreground">Khối lượng thu gom dùng số cân thực tế của đơn hoàn tất, hoặc ước tính nếu chưa cân. Giá trị bán chỉ tính giao dịch thành công.</p>
          </>
        );
      }}
    </StatsPage>
  );
}
