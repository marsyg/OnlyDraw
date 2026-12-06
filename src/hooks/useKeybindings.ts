'use client';

import { useEffect, useRef } from 'react';
import { KEYBINDINGS } from '@/lib/keybindings';

export type KeybindingActionMap = Partial<Record<string, (e: KeyboardEvent) => void>>;

interface UseKeybindingsOptions {
  actionMap: KeybindingActionMap;
  onSpaceDown?: () => void;
  onSpaceUp?: () => void;
  onGlideDown?: () => void;
  onGlideUp?: () => void;
  isEnabled?: boolean;
}

export function useKeybindings({
  actionMap,
  onSpaceDown,
  onSpaceUp,
  onGlideDown,
  onGlideUp,
  isEnabled = true,
}: UseKeybindingsOptions) {
  const actionMapRef = useRef(actionMap);
  const onSpaceDownRef = useRef(onSpaceDown);
  const onSpaceUpRef = useRef(onSpaceUp);
  const onGlideDownRef = useRef(onGlideDown);
  const onGlideUpRef = useRef(onGlideUp);

  useEffect(() => {
    actionMapRef.current = actionMap;
    onSpaceDownRef.current = onSpaceDown;
    onSpaceUpRef.current = onSpaceUp;
    onGlideDownRef.current = onGlideDown;
    onGlideUpRef.current = onGlideUp;
  });

  useEffect(() => {
    if (!isEnabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = document.activeElement as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      // Special handling for Space key (panning)
      if (e.code === 'Space') {
        if (!e.repeat && onSpaceDownRef.current) {
          onSpaceDownRef.current();
        }
        // Don't scroll page
        e.preventDefault();
        return;
      }

      // Hold W: Glide-to-Write (draw without holding mouse/trackpad click)
      if (e.code === 'KeyW' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (!e.repeat && onGlideDownRef.current) {
          onGlideDownRef.current();
        }
        return;
      }

      const isCtrl = e.ctrlKey || e.metaKey;
      const isShift = e.shiftKey;
      const isAlt = e.altKey;
      const pressedKey = e.key;

      const match = KEYBINDINGS.find((kb) => {
        const requiresCtrl = !!kb.ctrl;
        const requiresShift = !!kb.shift;
        const requiresAlt = !!kb.alt;

        if (requiresCtrl !== isCtrl) return false;
        if (requiresAlt !== isAlt) return false;

        const isHelpKey = kb.key === '?';
        const matchesKey = isHelpKey
          ? pressedKey === '?' || (pressedKey === '/' && isShift)
          : kb.key.toLowerCase() === pressedKey.toLowerCase();

        // '?' is produced with Shift on most layouts, so don't require the
        // binding to declare shift explicitly.
        const expectsShift = isHelpKey ? true : requiresShift;
        if (expectsShift !== isShift) return false;

        if (kb.code && kb.code === e.code) return true;

        return matchesKey;
      });

      if (match) {
        const handler = actionMapRef.current[match.action];
        if (handler) {
          if (match.action !== 'edit.paste') {
            e.preventDefault();
          }
          handler(e);
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        if (onSpaceUpRef.current) {
          onSpaceUpRef.current();
        }
      }
      if (e.code === 'KeyW') {
        if (onGlideUpRef.current) {
          onGlideUpRef.current();
        }
      }
    };

    const handleWindowBlur = () => {
      onSpaceUpRef.current?.();
      onGlideUpRef.current?.();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [isEnabled]);
}
