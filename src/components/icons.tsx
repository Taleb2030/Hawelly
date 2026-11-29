// أيقونات SVG بسيطة (بدون مكتبة خارجية). currentColor للون.
import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;
const base = (p: P) => ({
  width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true, ...p,
});

export const HomeIcon = (p: P) => (<svg {...base(p)}><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h5v-6h4v6h5V9.5" /></svg>);
export const SwapIcon = (p: P) => (<svg {...base(p)}><path d="M4 8h13l-4-4" /><path d="M20 16H7l4 4" /></svg>);
export const ChatIcon = (p: P) => (<svg {...base(p)}><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" /></svg>);
export const UserIcon = (p: P) => (<svg {...base(p)}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>);
export const SendIcon = (p: P) => (<svg {...base(p)}><path d="M5 12h13" /><path d="m13 6 6 6-6 6" /></svg>);
export const MicIcon = (p: P) => (<svg {...base(p)}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0" /><path d="M12 18v3" /></svg>);
export const ClipIcon = (p: P) => (<svg {...base(p)}><path d="m20 11-8.5 8.5a5 5 0 0 1-7-7L13 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L14 7" /></svg>);
export const CameraIcon = (p: P) => (<svg {...base(p)}><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>);
export const BackIcon = (p: P) => (<svg {...base(p)}><path d="M15 5l-7 7 7 7" /></svg>);
export const CloseIcon = (p: P) => (<svg {...base(p)}><path d="M6 6l12 12M18 6 6 18" /></svg>);
export const ReplyIcon = (p: P) => (<svg {...base(p)}><path d="M10 9 5 14l5 5" /><path d="M5 14h9a5 5 0 0 0 5-5V5" /></svg>);
export const PlayIcon = (p: P) => (<svg {...base(p)} fill="currentColor" stroke="none"><path d="M8 5v14l11-7z" /></svg>);
export const PauseIcon = (p: P) => (<svg {...base(p)} fill="currentColor" stroke="none"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>);
export const ClockIcon = (p: P) => (<svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>);
export const AlertIcon = (p: P) => (<svg {...base(p)}><path d="M12 3 2 20h20L12 3Z" /><path d="M12 10v4M12 17h.01" /></svg>);
export const BellIcon = (p: P) => (<svg {...base(p)}><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10 20a2 2 0 0 0 4 0" /></svg>);
export const LockIcon = (p: P) => (<svg {...base(p)}><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>);
export const ShieldIcon = (p: P) => (<svg {...base(p)}><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z" /><path d="m9 12 2 2 4-4" /></svg>);
export const BanIcon = (p: P) => (<svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="m5.6 5.6 12.8 12.8" /></svg>);
export const PlusIcon = (p: P) => (<svg {...base(p)}><path d="M12 5v14M5 12h14" /></svg>);
export const SparkIcon = (p: P) => (<svg {...base(p)}><path d="M3 17l5-5 4 4 8-8" /><path d="M15 8h5v5" /></svg>);
export const CheckIcon = (p: P) => (<svg {...base(p)} viewBox="0 0 16 16" strokeWidth={1.8}><path d="m3 8.5 3 3 7-7" /></svg>);
export const CheckCheckIcon = (p: P) => (<svg {...base(p)} viewBox="0 0 20 16" strokeWidth={1.8}><path d="m1.5 8.5 3 3 7-7" /><path d="m9 11 .5.5 7-7" /></svg>);
