import { useId, type SVGProps } from 'react';

type FlagProps = SVGProps<SVGSVGElement>;

export function FlagEs(props: FlagProps) {
  return (
    <svg viewBox="0 0 24 16" aria-hidden="true" {...props}>
      <rect width="24" height="16" fill="#aa151b" />
      <rect y="4" width="24" height="8" fill="#f1bf00" />
    </svg>
  );
}

export function FlagCa(props: FlagProps) {
  return (
    <svg viewBox="0 0 24 16" aria-hidden="true" {...props}>
      <rect width="24" height="16" fill="#fcdd09" />
      <rect y="1.78" width="24" height="1.78" fill="#da121a" />
      <rect y="5.33" width="24" height="1.78" fill="#da121a" />
      <rect y="8.89" width="24" height="1.78" fill="#da121a" />
      <rect y="12.44" width="24" height="1.78" fill="#da121a" />
    </svg>
  );
}

export function FlagUk(props: FlagProps) {
  const clipId = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 60 30" aria-hidden="true" {...props}>
      <clipPath id={clipId}>
        <path d="M0,0 h60 v30 h-60 z" />
      </clipPath>
      <path d="M0,0 h60 v30 h-60 z" fill="#012169" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#C8102E" strokeWidth="4" clipPath={`url(#${clipId})`} />
      <path d="M30,0 v30 M0,15 h60" stroke="#fff" strokeWidth="10" />
      <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth="6" />
    </svg>
  );
}
