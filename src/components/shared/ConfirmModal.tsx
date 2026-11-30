import React, { useEffect, useRef, useState } from 'react';

interface ConfirmModalProps {
  open: boolean;
  theme?: 'foundry' | 'velvet';
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  inputLabel?: string;
  inputDefaultValue?: string;
  inputPlaceholder?: string;
  requiredConfirmText?: string;
  onConfirm: (inputValue?: string) => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  theme = 'foundry',
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  inputLabel,
  inputDefaultValue = '',
  inputPlaceholder = '',
  requiredConfirmText,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const [value, setValue] = useState(inputDefaultValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setValue(inputDefaultValue);
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open, inputDefaultValue]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  const isVelvet = theme === 'velvet';
  const requiresTypedMatch = Boolean(requiredConfirmText);
  const canConfirm = requiresTypedMatch
    ? value.trim().toUpperCase() === requiredConfirmText!.trim().toUpperCase()
    : inputLabel !== undefined
    ? Boolean(value.trim())
    : true;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="na-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        className={`w-full max-w-md rounded-xl border p-6 shadow-2xl ${
          isVelvet
            ? 'border-[#795062] bg-[#21151d] text-[#f4e9e7]'
            : 'border-[#3b4448] bg-[#202527] text-[#e7e9e8]'
        }`}
      >
        <h3
          id="na-modal-title"
          className={`text-lg font-semibold ${isVelvet ? 'font-serif-display text-2xl font-medium' : ''}`}
        >
          {title}
        </h3>
        <p
          className={`mt-2 text-xs leading-relaxed ${
            isVelvet ? 'text-[#b69da7]' : 'text-[#929b9f]'
          }`}
        >
          {description}
        </p>

        {inputLabel !== undefined && (
          <div className="mt-4">
            <label
              className={`block text-[11px] font-medium uppercase tracking-wider ${
                isVelvet ? 'text-[#e6c9a0]' : 'text-[#d9c09a]'
              }`}
            >
              {inputLabel}
            </label>
            <input
              ref={inputRef}
              type="text"
              value={value}
              placeholder={inputPlaceholder}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (canConfirm) onConfirm(value.trim());
                }
              }}
              className={`mt-2 w-full rounded-md border px-3 py-2 text-xs outline-none ${
                isVelvet
                  ? 'border-[#553746] bg-[#160e13] text-[#f4e9e7] focus:border-[#d58b9c]'
                  : 'border-[#41494d] bg-[#171c1e] text-[#e7e9e8] focus:border-[#d47745]'
              }`}
            />
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className={`rounded-md border px-4 py-2 text-xs font-medium transition-colors ${
              isVelvet
                ? 'border-[#62404e] bg-transparent text-[#d9bdc7] hover:bg-[#2a1a24]'
                : 'border-[#485055] bg-[#2a3033] text-[#d8ddde] hover:bg-[#343b3f]'
            }`}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={() => onConfirm(inputLabel !== undefined ? value.trim() : undefined)}
            className={`rounded-md border px-4 py-2 text-xs font-medium text-white transition-colors disabled:opacity-45 ${
              danger
                ? 'border-red-500/70 bg-red-700 hover:bg-red-600'
                : isVelvet
                ? 'border-[#c27d91] bg-[#a85e75] hover:bg-[#b86d84]'
                : 'border-[#c56d40] bg-[#a95630] hover:bg-[#bc6238]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
