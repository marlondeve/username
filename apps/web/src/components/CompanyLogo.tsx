import React from 'react';
import { COMPANIES, CompanyId } from '@meritum/protocol';
import { withBase } from '../basePath.js';

export type CompanyLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const SIZE_CLASSES: Record<CompanyLogoSize, string> = {
  xs: 'h-4 w-4 rounded p-[1px]',
  sm: 'h-6 w-6 rounded-md p-0.5',
  md: 'h-8 w-8 rounded-lg p-1',
  lg: 'h-12 w-12 rounded-xl p-1.5',
  xl: 'h-16 w-16 rounded-2xl p-2',
};

export interface CompanyLogoProps {
  companyId: CompanyId;
  size?: CompanyLogoSize;
  className?: string;
}

export const CompanyLogo: React.FC<CompanyLogoProps> = ({
  companyId,
  size = 'sm',
  className = '',
}) => {
  const company = COMPANIES[companyId];
  return (
    <span
      style={{ borderColor: company.color }}
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden border bg-white shadow-sm ${SIZE_CLASSES[size]} ${className}`}
      title={company.name}
    >
      <img
        src={withBase(company.logoUrl)}
        alt={company.name}
        draggable={false}
        className="h-full w-full object-contain"
      />
    </span>
  );
};
