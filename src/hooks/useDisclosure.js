import { useState, useCallback } from 'react';

export function useDisclosure(props = {}) {
  const [isOpen, setIsOpen] = useState(props.defaultOpen || false);

  const onOpen = useCallback(() => setIsOpen(true), []);
  const onClose = useCallback(() => setIsOpen(false), []);
  const onOpenChange = useCallback((open) => setIsOpen(open), []);
  const onToggle = useCallback(() => setIsOpen((prev) => !prev), []);

  return {
    isOpen,
    onOpen,
    onClose,
    onOpenChange,
    onToggle
  };
}
