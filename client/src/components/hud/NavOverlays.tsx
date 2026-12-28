import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { PreferencesProps } from './TopNavBar';

export function Dialog({
  title,
  children,
  onClose,
  className,
  hideHeader = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
  hideHeader?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={className}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className={'sheet' + (className ? ' ' + className + '-sheet' : '')}>
        {!hideHeader && (
          <div className="sheet-heading">
            <h2>{title}</h2>
            <button className="sheet-close" onClick={onClose} aria-label="Close">
              <X />
            </button>
          </div>
        )}
        {children}
      </div>
    </dialog>
  );
}

export function Nickname({ preferences: p, onUpdatePreferences: update }: PreferencesProps) {
  return (
    <label>
      Nickname
      <input
        maxLength={18}
        value={p.nickname}
        placeholder="Sam"
        autoComplete="off"
        onChange={(e) => update({ nickname: e.target.value })}
        onBlur={() => update({ nickname: p.nickname.trim() || 'Sam' })}
      />
    </label>
  );
}
