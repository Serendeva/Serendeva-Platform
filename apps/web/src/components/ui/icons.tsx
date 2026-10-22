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
