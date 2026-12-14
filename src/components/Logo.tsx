import { useId } from 'react';

export function Logo({ size = 72 }: { size?: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 72 72" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="8" y1="4" x2="64" y2="68">
          <stop stopColor="#60a5fa" />
          <stop offset="1" stopColor="#a78bfa" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="64" height="64" rx="20" fill={`url(#${id})`} />
      <path
        fill="#07111f"
        d="M36 16.5c-8.8 0-15.2 5.6-15.2 13.2 0 5.8 3.8 9.8 9.2 12l-.6 11.8h13.2l-.6-10.4c6-1.6 9.8-6.2 9.8-13.2 0-7.6-6.6-13.4-15.8-13.4Zm0 7.6c4.2 0 7 2.6 7 6.1s-2.8 6-7 6-7-2.6-7-6 2.8-6.1 7-6.1Z"
      />
    </svg>
  );
}
