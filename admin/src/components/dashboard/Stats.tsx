import { useQuery } from "@tanstack/react-query";
import { ReactNode } from "react";
import { CartesianGrid, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, PieChart, Pie, Cell } from "recharts";
import { Button } from "@/components/ui/button";

type Month = { label: string; users: number; kg: number; amount: number; points: number };
type Stats = {
  totals: { users: number; balance: number; posts: number; pending: number; orders: number; kg: number };
  types: { name: string; value: number }[];
  monthly: Month[];
  daily: { label: string; posts: number; kg: number }[];
  hourly: { label: string; posts: number; sales: number }[];
};

import { numberVN } from "@/lib/statsFormat";


async function fetchStats({ signal }: { signal: AbortSignal }): Promise<Stats> {
  const base = import.meta.env.VITE_API_URL || "http://localhost:5000";
  const response = await fetch(base + "/api/admin/management/stats", {
    signal,
    headers: { Authorization: "Bearer " + localStorage.getItem("admin_auth_token") },
  });
  if ([401, 403].includes(response.status)) throw new Error("Vui lòng đăng nhập lại bằng tài khoản quản trị.");
  if (!response.ok) throw new Error("Không tải được thống kê từ máy chủ.");
  const data = await response.json();
  if (!data?.totals || data.monthly?.length !== 12 || data.daily?.length !== 7 ||
      data.hourly?.length !== 24 || !Array.isArray(data.types)) throw new Error("Dữ liệu thống kê không hợp lệ.");
  return data;
}

export function StatsPage({ title, children }: { title: string; children: (stats: Stats) => ReactNode }) {
  const query = useQuery({ queryKey: ["admin-stats"], queryFn: fetchStats, refetchInterval: 60000, retry: 1 });
  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="text-sm text-muted-foreground">
            Giờ Việt Nam · {query.data ? "Cập nhật lúc " + new Date(query.dataUpdatedAt).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "DaNang Recycle Hub"}
          </p>
        </div>
        <Button variant="outline" disabled={query.isFetching} onClick={() => query.refetch()}>
          {query.isFetching ? "Đang tải…" : "Làm mới"}
        </Button>
      </div>
      {query.isError && <p role="alert" className="text-destructive">{query.error.message}</p>}
      {!query.isError && query.data && children(query.data)}
    </div>
  );
}

const colors = ["#16a34a", "#0284c7", "#d97706", "#9333ea", "#0d9488", "#db2777"];
const names = { users: "Người dùng mới", amount: "Giá trị bán (₫)", points: "Điểm xanh", kg: "Thu gom (kg)", posts: "Bài đăng", sales: "Giao dịch bán" };
type Metric = keyof typeof names;
const compact = (n: number) => n.toLocaleString("vi-VN", { notation: "compact" });

export function Trend<T extends { label: string }>({ title, rows, bar, line }: {
  title: string; rows: T[]; bar: Metric & keyof T; line?: Metric & keyof T;
}) {
  const label = (s: string) => s.length === 2 ? s + "h" : s.split("-").reverse().slice(0, 2).join("/");
  return (
    <section className="bg-card border rounded-lg p-5 min-w-0">
      <h3 className="font-semibold mb-4">{title}</h3>
      <ResponsiveContainer width="100%" height={280}>
        <ComposedChart data={rows}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" fontSize={12} tickFormatter={label} />
          <YAxis fontSize={12} tickFormatter={compact} width={55} allowDecimals={bar === "kg"} />
          {line && <YAxis yAxisId="right" orientation="right" fontSize={12} width={45} tickFormatter={compact} allowDecimals={false} />}
          <Tooltip labelFormatter={label} formatter={numberVN} />
          <Legend />
          <Bar dataKey={bar} name={names[bar]} fill={colors[0]} radius={[4,4,0,0]} maxBarSize={42} />
          {line && <Line dataKey={line} yAxisId="right" name={names[line]} stroke={colors[1]} strokeWidth={2} />}
        </ComposedChart>
      </ResponsiveContainer>
    </section>
  );
}

export function WasteTypes({ types }: Pick<Stats, "types">) {
  return (
    <section className="bg-card border rounded-lg p-5 min-w-0">
      <h3 className="font-semibold mb-4">Khối lượng theo loại trên tất cả bài đăng (kg)</h3>
      {!types.length ? <p>Chưa có dữ liệu phân loại.</p> :
        <ResponsiveContainer width="100%" height={280}>
          <PieChart>
            <Pie data={types} dataKey="value" nameKey="name" outerRadius="80%" innerRadius="45%">
              {types.map((item, i) => <Cell key={item.name} fill={colors[i % colors.length]} />)}
            </Pie>
            <Tooltip formatter={numberVN} />
            <Legend wrapperStyle={{ maxHeight: 80, overflowY: "auto" }} />
          </PieChart>
        </ResponsiveContainer>}
    </section>
  );
}
