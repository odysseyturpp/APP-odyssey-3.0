import React, { useEffect, useState } from 'react';
import { centsToInputBRL, parseBRLToCents } from '../../domain/money';

interface MoneyInputProps {
  id?: string;
  valueCents: number;
  onChangeCents: (cents: number) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

export const MoneyInput: React.FC<MoneyInputProps> = ({
  id,
  valueCents,
  onChangeCents,
  disabled = false,
  placeholder = '0,00',
  className = '',
}) => {
  const [text, setText] = useState(() =>
    valueCents > 0 ? centsToInputBRL(valueCents) : ''
  );
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(valueCents > 0 ? centsToInputBRL(valueCents) : '');
    }
  }, [valueCents, focused]);

  return (
    <div className={`relative flex items-center ${className}`}>
      <span className="absolute left-3 text-xs font-medium text-slate-500 select-none pointer-events-none">
        R$
      </span>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        disabled={disabled}
        value={text}
        placeholder={placeholder}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          const cents = parseBRLToCents(text);
          onChangeCents(cents);
          setText(cents > 0 ? centsToInputBRL(cents) : '');
        }}
        onChange={(e) => {
          const val = e.target.value;
          setText(val);
          onChangeCents(parseBRLToCents(val));
        }}
        className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm font-mono tabular-nums text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B3B60]/25 focus:border-[#0B3B60] disabled:bg-slate-100 disabled:text-slate-500"
      />
    </div>
  );
};
