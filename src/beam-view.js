// 光学棋盘主线视口映射单一真值：
// 将 PLAY_BOUNDS (x: 24..696, y: 202..1106) 等比微缩至屏幕安全区 (y: 196..1014)，
// 为底部全 60 关统一的 3 秒保持进度条 (y: 1052..1078) 留出充裕呼吸间距，
// 同时保持所有光学关卡原始几何、射线、门与解法零改动。

export const BEAM_FRAME = {
  scale: 0.905,
  cx: 360,
  sy0: 202,
  dy0: 196,
};

export function beamWorldToScreen(x, y) {
  const { scale, cx, sy0, dy0 } = BEAM_FRAME;
  return {
    x: cx + (x - cx) * scale,
    y: dy0 + (y - sy0) * scale,
  };
}

export function beamScreenToWorld(x, y) {
  const { scale, cx, sy0, dy0 } = BEAM_FRAME;
  return {
    x: cx + (x - cx) / scale,
    y: sy0 + (y - dy0) / scale,
  };
}
