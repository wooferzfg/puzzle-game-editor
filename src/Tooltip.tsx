import _ from 'lodash';
import { useId } from 'react';
import { createPortal } from 'react-dom';
import { Tooltip as ReactTooltip } from 'react-tooltip';
import { TooltipProps } from './types';

export function Tooltip({ children, tooltipContent }: TooltipProps) {
  const tooltipId = useId();

  if (_.isNil(tooltipContent)) {
    return <>{children}</>;
  }

  return (
    <div
      className="tooltip-wrapper"
      data-tooltip-id={tooltipId}
      data-tooltip-place="top"
      data-tooltip-variant="light"
    >
      {children}
      {createPortal(
        <ReactTooltip
          id={tooltipId}
          className="tooltip-element"
          positionStrategy="fixed"
        >
          {tooltipContent}
        </ReactTooltip>,
        document.body,
      )}
    </div>
  );
}
