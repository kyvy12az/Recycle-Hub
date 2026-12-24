export const numberVN = (n: number) => n.toLocaleString("vi-VN");
export const money = (n: number) => numberVN(n) + " ₫";
