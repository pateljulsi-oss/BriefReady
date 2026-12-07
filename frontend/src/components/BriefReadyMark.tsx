export function BriefReadyIcon({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="32" height="32" rx="7" fill="#40263B" />
      <rect
        x="0.75"
        y="0.75"
        width="30.5"
        height="30.5"
        rx="6.25"
        stroke="#E8C5B7"
        strokeOpacity="0.28"
        strokeWidth="1.5"
      />
      <path
        d="M6.5 11.5H12"
        stroke="#E8C5B7"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="2 3"
      />
      <path
        d="M6.5 16H11"
        stroke="#E8C5B7"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="2 3"
      />
      <path
        d="M6.5 20.5H12"
        stroke="#E8C5B7"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="2 3"
      />
      <path
        d="M15.5 8V24"
        stroke="#FFF9F1"
        strokeOpacity="0.28"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      <path
        d="M19 11.5H25.5"
        stroke="#FFF9F1"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M19 16H24"
        stroke="#FFF9F1"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M19 20.5H25.5"
        stroke="#C65D3B"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface BriefReadyBrandProps {
  subtitle?: string;
  compactOnMobile?: boolean;
}

export default function BriefReadyBrand({
  subtitle,
  compactOnMobile = false,
}: BriefReadyBrandProps) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <BriefReadyIcon size={32} />
      <span className="flex flex-col leading-none">
        <span className="font-serif text-[21px] font-semibold tracking-[-0.02em] text-plum">
          Brief<span className="text-terracotta">Ready</span>
        </span>
        {subtitle && (
          <span
            className={`mt-0.5 text-[11px] font-medium tracking-wide text-umber ${
              compactOnMobile ? 'hidden sm:inline' : ''
            }`}
          >
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );
}