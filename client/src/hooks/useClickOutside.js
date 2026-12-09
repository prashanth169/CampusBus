import { useEffect } from 'react';

/**
 * Reusable outside-click and Escape-key hook for dropdowns and menus.
 * Works across desktop mouse events and mobile touch events.
 *
 * @param {React.RefObject|React.RefObject[]} refs Ref or array of refs considered "inside"
 * @param {Function} onClose Callback invoked when clicking outside or pressing Escape
 * @param {boolean} active Whether the menu/dropdown is currently open
 */
export default function useClickOutside(refs, onClose, active = true) {
  useEffect(() => {
    if (!active) return;

    const refList = Array.isArray(refs) ? refs : [refs];

    const handlePointerDown = (event) => {
      const clickedInside = refList.some((ref) => ref?.current && ref.current.contains(event.target));
      if (!clickedInside) {
        onClose();
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [refs, onClose, active]);
}
