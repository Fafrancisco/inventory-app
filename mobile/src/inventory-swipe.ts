export type InventorySwipeDirection = 'shopping' | 'archive';
type Movement = { dx: number; dy: number; numberActiveTouches: number };
type Available = { shopping: boolean; archive: boolean };

const horizontal = (dx: number, dy: number) => Math.abs(dx) > Math.abs(dy) * 2;

// Keep vertical scrolling and taps on the stock controls unaffected.
export function captureInventorySwipe(
  movement: Movement,
  available: Available,
): InventorySwipeDirection | null {
  const { dx, dy, numberActiveTouches } = movement;
  if (numberActiveTouches !== 1 || Math.abs(dx) <= 18 || !horizontal(dx, dy))
    return null;
  if (dx > 0 && available.shopping) return 'shopping';
  if (dx < 0 && available.archive) return 'archive';
  return null;
}

export function inventorySwipeOffset(direction: InventorySwipeDirection, dx: number) {
  return direction === 'shopping'
    ? Math.max(0, Math.min(168, dx))
    : Math.max(-144, Math.min(0, dx));
}

// Commit only on release, in the original direction. Reversing the gesture
// cannot accidentally invoke the opposite operation.
export function completeInventorySwipe(
  direction: InventorySwipeDirection | null,
  movement: Pick<Movement, 'dx' | 'dy'>,
  cancelled: boolean,
): InventorySwipeDirection | null {
  const { dx, dy } = movement;
  if (cancelled || Math.abs(dx) < 96 || !horizontal(dx, dy)) return null;
  if (direction === 'shopping' && dx > 0) return direction;
  if (direction === 'archive' && dx < 0) return direction;
  return null;
}
