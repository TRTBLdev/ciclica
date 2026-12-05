import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Ellipsis } from 'lucide-react';

export default function CareActions({ label, className, children }: {
  label: string; className: string; children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    if (!open) return;
    const button = trigger.current!;
    const menu = panel.current!;
    const viewport = window.visualViewport;
    function position() {
      const rect = button.getBoundingClientRect();
      const mobileNav = document.querySelector('[data-mobile-nav]');
      const navTop = mobileNav?.getBoundingClientRect().top || Infinity;
      const top = (viewport?.offsetTop ?? 0) + 8;
      const bottom = Math.min(navTop, (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight)) - 8;
      const above = Math.max(0, rect.top - top - 4);
      const below = Math.max(0, bottom - rect.bottom - 4);
      const upward = below < menu.scrollHeight && above > below;
      menu.style.maxHeight = Math.max(0, upward ? above : below) + 'px';
      menu.style.top = (upward ? rect.top - 4 : rect.bottom + 4) + 'px';
      menu.style.transform = upward ? 'translateY(-100%)' : '';
      menu.style.left = Math.max(8, Math.min(rect.right - menu.offsetWidth, window.innerWidth - menu.offsetWidth - 8)) + 'px';
    }
    function outside(event: PointerEvent) {
      const target = event.target as Node;
      if (!menu.contains(target) && !button.contains(target)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      close();
    }
    position();
    menu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return <>
    <button ref={trigger} type="button" className={className} aria-label={label}
      aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
      <Ellipsis size={18} />
    </button>
    {open && createPortal(
      <div ref={panel} id={id} role="group" aria-label={label}
        onBlur={event => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)
            && event.relatedTarget !== trigger.current) setOpen(false);
        }}
        className="fixed z-[100] flex w-48 max-w-[calc(100vw-16px)] flex-col overflow-y-auto overscroll-contain rounded-lg border border-border-line bg-base p-1 text-text-main shadow-lg">
        {children(close)}
      </div>, document.body)}
  </>;
}
