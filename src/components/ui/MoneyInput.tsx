import React, { useEffect, useRef, useState } from 'react';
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
  const lastEmittedCentsRef = useRef<number>(valueCents);

  useEffect(() => {
    const externalChange = valueCents !== lastEmittedCentsRef.current;
    if (externalChange) {
      lastEmittedCentsRef.current = valueCents;
      setText(valueCents > 0 ? centsToInputBRL(valueCents) : '');
    } else if (!focused) {
      const formatted = valueCents > 0 ? centsToInputBRL(valueCents) : '';
      setText((prev) => (prev === formatted ? prev : formatted));
    }
  }, [valueCents, focused]);

  return (
    <div className={`relative flex items-center ${className}`}>
      <span className="absolute left-3 text-xs font-medium text-slate-400 select-none pointer-events-none">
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
          lastEmittedCentsRef.current = cents;
          if (cents !== valueCents) {
            onChangeCents(cents);
          }
          setText(cents > 0 ? centsToInputBRL(cents) : '');
        }}
        onChange={(e) => {
          const val = e.target.value;
          setText(val);
          const cents = parseBRLToCents(val);
          lastEmittedCentsRef.current = cents;
          onChangeCents(cents);
        }}
        className="odyssey-input pl-10 pr-3 font-mono tabular-nums"
      />
    </div>
  );
};
