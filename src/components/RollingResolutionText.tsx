import React, { useEffect, useState } from 'react';

interface RollingResolutionTextProps {
  /** Confirmed real resolution string extracted by the player (empty while waiting). */
  value: string;
}

const LTR_STYLE: React.CSSProperties = {
  direction: 'ltr',
  unicodeBidi: 'isolate'
};

/**
 * Instant, zero-animation display for the Live resolution indicator.
 * - Keeps the last confirmed resolution completely static while waiting (`value === ''`).
 * - Immediately replaces it when a new confirmed resolution arrives.
 * - Always renders in isolated LTR order with `achour-glossy-text`.
 */
export const RollingResolutionText: React.FC<RollingResolutionTextProps> = ({ value }) => {
  const [displayed, setDisplayed] = useState<string>(value || '');

  useEffect(() => {
    if (!value) return;
    setDisplayed(prev => (prev === value ? prev : value));
  }, [value]);

  if (!displayed) {
    return (
      <span dir="ltr" style={LTR_STYLE}>
        {'\u00A0'}
      </span>
    );
  }

  return (
    <span
      dir="ltr"
      style={LTR_STYLE}
      className="inline-block achour-glossy-text text-center tabular-nums"
    >
      {displayed}
    </span>
  );
};
