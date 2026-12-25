import React from 'react';

interface SimmerlyLogoProps {
  className?: string;
}

export function SimmerlyLogo({ className = 'h-10 w-10' }: SimmerlyLogoProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/icon-192.png"
      alt="Simmerly"
      className={`${className} rounded-2xl object-cover shadow-md shadow-simmerly-accent/25`}
    />
  );
}
