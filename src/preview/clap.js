// Distances are normalized by shoulder width. A held contact counts only once.
export function doubleClap() {
  let armed = false, first = -Infinity, last = -Infinity, lock = -Infinity;
  return (distance, now) => {
    if (now - last > 420 || !Number.isFinite(distance)) {
      armed = false;
      first = -Infinity;
    }
    last = now;
    if (now < lock) return false;
    if (distance > .7) armed = true;
    if (!armed || !(distance < .38)) return false;
    armed = false;
    const gap = now - first;
    if (gap >= 150 && gap <= 900) {
      lock = now + 2600;
      first = -Infinity;
      return true;
    }
    if (gap > 900) first = now;
    return false;
  };
}
