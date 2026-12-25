// Tìm thứ tự đi có tổng chi phí nhỏ nhất (Held-Karp). Kết quả là tối ưu tuyệt đối
// trên ma trận chi phí, không phải ước lượng gần đúng.
//   cost[i][j]: chi phí đi từ i đến j (Infinity nếu không có đường)
//   end: null = kết thúc ở đâu cũng được, "round" = quay về start, hoặc chỉ số điểm cuối
// Trả về mảng chỉ số theo thứ tự đi, hoặc null nếu không có lộ trình nào.
function solveRoute(cost, start, end) {
  const n = cost.length;
  const full = (1 << n) - 1;
  const best = Array.from({ length: 1 << n }, () => new Array(n).fill(Infinity));
  const prev = Array.from({ length: 1 << n }, () => new Array(n).fill(-1));
  best[1 << start][start] = 0;

  for (let mask = 1; mask <= full; mask++) {
    for (let i = 0; i < n; i++) {
      const c = best[mask][i];
      if (c === Infinity) continue;
      for (let j = 0; j < n; j++) {
        if (mask & (1 << j)) continue;
        const next = mask | (1 << j);
        if (c + cost[i][j] < best[next][j]) {
          best[next][j] = c + cost[i][j];
          prev[next][j] = i;
        }
      }
    }
  }

  let last = -1;
  let total = Infinity;
  for (let i = 0; i < n; i++) {
    if (typeof end === "number" && i !== end) continue;
    const t = best[full][i] + (end === "round" ? cost[i][start] : 0);
    if (t < total) {
      total = t;
      last = i;
    }
  }
  if (last < 0) return null;

  const order = [];
  for (let mask = full, i = last; i >= 0; ) {
    order.push(i);
    const p = prev[mask][i];
    mask ^= 1 << i;
    i = p;
  }
  order.reverse();
  if (end === "round") order.push(start);
  return order;
}

if (typeof module !== "undefined") module.exports = { solveRoute };
