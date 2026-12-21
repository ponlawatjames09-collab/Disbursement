import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { OFFICE_LOGO_PATH, OFFICE_NAME } from '../lib/sheetsConfig';

interface OfficeLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<OfficeLogoProps['size']>, string> = {
  sm: 'h-9 w-9',
  md: 'h-12 w-12',
  lg: 'h-16 w-16',
  xl: 'h-24 w-24',
};

export function OfficeLogo({ size = 'md', className = '' }: OfficeLogoProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center rounded-full border border-[#b4861e]/40 bg-[#edf7f1] text-[#0f5132] ${SIZE_CLASSES[size]} ${className}`}
        aria-label={OFFICE_NAME}
      >
        <ShieldCheck className="h-1/2 w-1/2" />
      </div>
    );
  }

  return (
    <img
      src={OFFICE_LOGO_PATH}
      alt={`ตราสัญลักษณ์ ${OFFICE_NAME}`}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`rounded-full object-contain bg-white ring-1 ring-[#b4861e]/35 ${SIZE_CLASSES[size]} ${className}`}
    />
  );
}
