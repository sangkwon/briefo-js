// 홈화면 앱의 당겨서 새로고침. 손가락 이동 거리를 화면에 보일 거리로 바꾼다.
/** 이만큼 당긴 뒤 놓으면 갱신한다 (화면에 보이는 px) */
export const PULL_TRIGGER_PX = 56;
const PULL_MAX_PX = 88;
const RESISTANCE = 0.45;

/** 손가락 이동(dx, dy)으로 당겨진 거리. 위로 밀거나 옆으로 더 많이 움직이면 0 */
export function pullDistance(dx, dy) {
  if (dy <= 0 || Math.abs(dx) > dy) return 0;
  return Math.min(PULL_MAX_PX, Math.ceil(dy * RESISTANCE));
}
