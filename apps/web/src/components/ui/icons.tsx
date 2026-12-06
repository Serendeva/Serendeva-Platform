import type { ReactNode, SVGProps } from 'react';

// Stand-ins for lucide-react until it is installed (AGENTS/DESIGN_SYSTEM.md §3.3). 24 px grid, 1.5 stroke.
type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'> & { readonly size?: number };

function svgProps({ size = 24, ...rest }: IconProps): SVGProps<SVGSVGElement> {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    ...rest,
  };
}

export function SparklesIcon(props: IconProps): ReactNode {
  return (
    <svg {...svgProps(props)}>
      <path d="M9.5 4 11 8.5 15.5 10 11 11.5 9.5 16 8 11.5 3.5 10 8 8.5 9.5 4Z" />
      <path d="M18 3v4M16 5h4M18 15v4M16 17h4" />
    </svg>
  );
}

export function ChartIcon(props: IconProps): ReactNode {
  return (
    <svg {...svgProps(props)}>
      <path d="M5 20V10M12 20V4M19 20v-7" />
    </svg>
  );
}

export function CalendarIcon(props: IconProps): ReactNode {
  return (
    <svg {...svgProps(props)}>
      <rect x="4" y="5" width="16" height="15" rx="3" />
      <path d="M4 10h16M8 3v4M16 3v4" />
    </svg>
  );
}

// `data-icon` names the glyph for tests and for assistive-technology-free state checks; the SVG itself stays decorative.
export function CheckCircleIcon(props: IconProps): ReactNode {
  return (
    <svg {...svgProps(props)} data-icon="check">
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.5 2.5 2.5 4.5-5" />
    </svg>
  );
}

export function AlertCircleIcon(props: IconProps): ReactNode {
  return (
    <svg {...svgProps(props)} data-icon="alert">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4.5M12 16h.01" />
    </svg>
  );
}

export function CloseIcon(props: IconProps): ReactNode {
  return (
    <svg {...svgProps(props)} data-icon="close">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function ArrowUpIcon(props: IconProps): ReactNode {
  return (
    <svg {...svgProps(props)} data-icon="arrow-up">
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
  );
}

export function ArrowDownIcon(props: IconProps): ReactNode {
  return (
    <svg {...svgProps(props)} data-icon="arrow-down">
      <path d="M12 5v14M6 13l6 6 6-6" />
    </svg>
  );
}

export function LockIcon(props: IconProps): ReactNode {
  return (
    <svg {...svgProps(props)} data-icon="lock">
      <rect x="4" y="10.5" width="16" height="10" rx="2" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
    </svg>
  );
}
